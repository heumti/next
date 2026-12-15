from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import get_current_user
from app.core.service_model_specs import build_active_ai_config
from app.db.database import get_db
from app.models.user import User

from . import ai_service, chat_service as chat, db, document_search as rag
from .document_analyzer import analyze, days_left, due_status, today_kst
from .document_rules import task_category, task_due_unsure, task_time
from .text_extractor import ExtractError, extract_text

MAX_UPLOAD = 5 * 1024 * 1024


def _build_life_doc_ai_ctx(core_db: Session, user_id: int) -> dict:
    settings = get_settings()
    active_cfg = build_active_ai_config(core_db, user_id, service_key="app-17")
    provider = active_cfg.provider
    slot_models = getattr(active_cfg, "slot_models", None) or {}
    model = (slot_models.get("text") or active_cfg.model or settings.OPENAI_DEFAULT_MODEL or "gpt-4o-mini").strip()

    if provider == "nvidia":
        default_emb = settings.NVIDIA_EMBEDDING_MODEL or "nvidia/nemotron-3.5-embed-8b"
        api_key = (settings.NVIDIA_API_KEY or "").strip()
        base_url = (settings.NVIDIA_BASE_URL or "https://integrate.api.nvidia.com/v1").strip()
    elif provider == "custom":
        default_emb = settings.CUSTOM_AI_EMBEDDING_MODEL or "qwen3-embedding-4b"
        api_key = (settings.CUSTOM_AI_API_KEY or "").strip() or "custom-local-key"
        base_url = (
            active_cfg.custom_base_url or settings.CUSTOM_AI_BASE_URL or "http://localhost:11434/v1"
        ).strip()
    else:
        default_emb = settings.OPENAI_EMBEDDING_MODEL or "text-embedding-3-small"
        api_key = (settings.OPENAI_API_KEY or "").strip()
        base_url = (settings.OPENAI_BASE_URL or "https://api.openai.com/v1").strip() or "https://api.openai.com/v1"

    emb_model = (slot_models.get("embedding") or default_emb).strip()

    if settings.OPENAI_MOCK_MODE:
        return {
            "mock": True,
            "api_key": "",
            "base_url": base_url,
            "model": model,
            "embedding_model": emb_model,
        }

    return {
        "mock": not bool(api_key),
        "api_key": api_key,
        "base_url": base_url,
        "model": model,
        "embedding_model": emb_model,
    }


async def life_doc_context(
    core_db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Per-request dependency: enforces portal JWT auth, isolates user SQLite DB, and binds active AI settings."""
    user_token = db.set_active_user_id(current_user.id)
    ai_token = ai_service.set_active_ai_ctx(_build_life_doc_ai_ctx(core_db, current_user.id))
    try:
        newly_created = db.ensure_initialized()
        if newly_created:
            rag.index_knowledge()
        yield current_user
    finally:
        ai_service.reset_active_ai_ctx(ai_token)
        db.reset_active_user_id(user_token)


router = APIRouter(
    prefix="/api/life-doc",
    tags=["LifeDoc"],
    dependencies=[Depends(life_doc_context)],
)


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class TaskPatch(BaseModel):
    done: bool | None = None
    title: str | None = None
    due_date: str | None = None


def _add_dday(task: dict, time: str | None = None, deadlines: list | None = None) -> dict:
    unsure = task_due_unsure(task, deadlines or [])
    task["days_left"] = None if unsure else days_left(task.get("due_date"))
    task["due_state"] = due_status(task.get("due_date"), time, needs_check=unsure)
    task["category"] = task_category(str(task.get("title") or ""))
    return task


def _task_time(task: dict, deadlines: list) -> str | None:
    return task_time(task, deadlines)


def _decorate_doc(doc: dict) -> dict:
    analysis = doc["analysis"] if isinstance(doc.get("analysis"), dict) else {}
    deadlines = [d for d in (analysis.get("deadlines") or []) if isinstance(d, dict)]
    for d in deadlines:
        d["days_left"] = days_left(d.get("date"))
        d["due_state"] = due_status(d.get("date"), d.get("time"), bool(d.get("needs_check")))
    doc["tasks"] = [_add_dday(t, _task_time(t, deadlines), deadlines) for t in doc["tasks"]]
    return doc


@router.get("/health")
def health():
    return {"status": "ok", "today": today_kst().isoformat()}


@router.post("/documents", status_code=201)
def upload_document(
    file: UploadFile | None = File(None),
    text: str | None = Form(None),
):
    if file is not None:
        data = file.file.read(MAX_UPLOAD + 1)
        if len(data) > MAX_UPLOAD:
            raise HTTPException(413, "파일은 5MB 이하만 올릴 수 있습니다")
        try:
            body = extract_text(file.filename or "", data)
        except ExtractError as e:
            raise HTTPException(400, str(e))
        filename = file.filename or "업로드 문서"
    elif text and text.strip():
        body = text
        filename = "붙여넣은 텍스트"
    else:
        raise HTTPException(400, "파일 또는 텍스트를 입력하세요")

    if len(body.strip()) < 20:
        raise HTTPException(400, "분석하기에 내용이 너무 짧습니다")

    analysis = analyze(body)
    doc_id = db.create_document(filename, body, analysis)
    rag.index_document(doc_id, body)
    return _decorate_doc(db.get_document(doc_id))


@router.get("/documents")
def list_documents():
    docs = db.list_documents()
    for d in docs:
        d["next_due_days_left"] = days_left(d["next_due"])
        d["doc_due_days_left"] = days_left(d.get("doc_due"))
        d["next_due_state"] = due_status(d["next_due"], d.get("next_due_time"))
        if d["next_due"] is None and d.get("unsure_count"):
            d["next_due_state"] = "check"
        time = d.get("doc_due_time") if isinstance(d.get("doc_due_time"), str) else None
        d["doc_due_state"] = due_status(d.get("doc_due"), time)
        if not isinstance(d.get("title"), str):
            d["title"] = ""
    return docs


@router.get("/documents/{doc_id}")
def get_document(doc_id: int):
    doc = db.get_document(doc_id)
    if not doc:
        raise HTTPException(404, "문서를 찾을 수 없습니다")
    return _decorate_doc(doc)


@router.delete("/documents/{doc_id}", status_code=204)
def delete_document(doc_id: int):
    if not db.delete_document(doc_id):
        raise HTTPException(404, "문서를 찾을 수 없습니다")


@router.get("/documents/{doc_id}/messages")
def list_messages(doc_id: int):
    if not db.get_document(doc_id):
        raise HTTPException(404, "문서를 찾을 수 없습니다")
    return db.list_messages(doc_id)


@router.post("/documents/{doc_id}/chat")
def chat_with_document(doc_id: int, body: ChatIn):
    if not db.get_document(doc_id):
        raise HTTPException(404, "문서를 찾을 수 없습니다")
    if not body.message.strip():
        raise HTTPException(400, "질문을 입력하세요")
    return chat.run_chat(doc_id, body.message.strip())


@router.delete("/documents/{doc_id}/messages", status_code=204)
def clear_messages(doc_id: int):
    if not db.get_document(doc_id):
        raise HTTPException(404, "문서를 찾을 수 없습니다")
    db.clear_messages(doc_id)


@router.get("/tasks")
def list_tasks():
    deadlines = db.deadlines_by_document()
    out = []
    for t in db.list_tasks():
        dl = deadlines.get(t.get("document_id"), [])
        out.append(_add_dday(t, _task_time(t, dl), dl))
    return out


@router.patch("/tasks/{task_id}")
def patch_task(task_id: int, body: TaskPatch):
    fields = body.model_dump(exclude_unset=True)
    due = fields.get("due_date")
    if due:
        try:
            date.fromisoformat(due)
        except ValueError:
            raise HTTPException(400, "due_date는 YYYY-MM-DD 형식이어야 합니다")
    task = db.update_task(task_id, fields)
    if not task:
        raise HTTPException(404, "할 일을 찾을 수 없습니다")
    dl = db.deadlines_by_document([task.get("document_id")]).get(task.get("document_id"), [])
    return _add_dday(task, _task_time(task, dl), dl)
