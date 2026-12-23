import base64
import io
import os
import zipfile
from pathlib import Path
from typing import Any

from fastapi import HTTPException, status

from app.ai_modules.formeter.db import FormeterRule, get_formeter_session
from app.ai_modules.formeter.rule_engine import (
    generate_prompt_from_examples,
    transform_text_with_prompt,
)
from app.core.openai_client import get_openai_client

MAX_FILES_PER_BATCH = 20
MAX_CHARS_PER_FILE = 120_000


def _serialize_rule(r: FormeterRule) -> dict[str, Any]:
    return {
        "id": r.id,
        "name": r.name,
        "description": r.description,
        "system_prompt": r.system_prompt,
        "output_extension": r.output_extension,
        "before_example": r.before_example,
        "after_example": r.after_example,
        "provider": r.provider,
        "model": r.model,
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "updated_at": r.updated_at.isoformat() if r.updated_at else None,
    }


def _output_filename(original_name: str, output_extension: str) -> str:
    safe_base = Path(original_name or "output.txt").name
    stem, old_ext = os.path.splitext(safe_base)
    ext = (output_extension or "").strip()
    if ext and not ext.startswith("."):
        ext = f".{ext}"
    if not ext:
        ext = old_ext or ".txt"
    return f"{stem}_formatted{ext}"


async def run_formeter(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for Formeter (app-18): AI prompt generator & LLM-based text file formatter."""
    action = str(payload.get("action") or "list_rules").strip()
    client = get_openai_client()
    active_model = client.default_model

    db = get_formeter_session()
    try:
        if action == "list_rules":
            rows = (
                db.query(FormeterRule)
                .filter(FormeterRule.user_id == user_id)
                .order_by(FormeterRule.updated_at.desc(), FormeterRule.id.desc())
                .all()
            )
            return {
                "rules": [_serialize_rule(r) for r in rows],
                "provider": client.provider,
                "model": active_model,
            }

        if action == "generate_rule":
            before_example = str(payload.get("before_example") or "")
            after_example = str(payload.get("after_example") or "")
            instruction = str(payload.get("instruction") or "")
            if not before_example.strip() or not after_example.strip():
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="수정 전 예시와 수정 후 예시를 모두 입력해 주세요.",
                )
            generated = await generate_prompt_from_examples(
                before_example,
                after_example,
                instruction=instruction,
            )
            return {
                "rule": generated,
                "provider": client.provider,
                "model": active_model,
            }

        if action == "test_rule":
            text = str(payload.get("text") or "")
            expected = str(payload.get("expected") or "")
            system_prompt = str(payload.get("system_prompt") or "").strip()
            before_example = str(payload.get("before_example") or "")
            after_example = str(payload.get("after_example") or "")
            if not system_prompt:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="AI 변환 프롬프트(system_prompt)를 입력해 주세요.",
                )
            res = await transform_text_with_prompt(
                text,
                system_prompt,
                before_example=before_example,
                after_example=after_example,
            )
            exact_match = None
            if expected.strip():
                exact_match = (
                    res["output"].replace("\r\n", "\n").strip()
                    == expected.replace("\r\n", "\n").strip()
                )
            return {
                **res,
                "exact_match": exact_match,
                "provider": client.provider,
                "model": active_model,
            }

        if action == "save_rule":
            name = str(payload.get("name") or "").strip()[:160]
            system_prompt = str(payload.get("system_prompt") or "").strip()
            if not name or not system_prompt:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="프롬프트 이름과 AI 변환 프롬프트 내용을 입력해 주세요.",
                )
            output_ext = str(payload.get("output_extension") or ".txt").strip()[:16]
            if output_ext and not output_ext.startswith("."):
                output_ext = f".{output_ext}"

            rule_id = payload.get("rule_id")
            record = None
            if isinstance(rule_id, int):
                record = (
                    db.query(FormeterRule)
                    .filter(FormeterRule.id == rule_id, FormeterRule.user_id == user_id)
                    .first()
                )
            if record is None:
                record = FormeterRule(
                    user_id=user_id,
                    name=name,
                    system_prompt=system_prompt,
                    mode="ai_prompt",
                    pattern="",
                    template="",
                )

            record.name = name
            record.description = str(payload.get("description") or "").strip()[:1000]
            record.system_prompt = system_prompt[:20000]
            record.mode = "ai_prompt"
            record.output_extension = output_ext or ".txt"
            record.before_example = str(payload.get("before_example") or "")[:10000]
            record.after_example = str(payload.get("after_example") or "")[:10000]
            record.provider = client.provider
            record.model = active_model

            db.add(record)
            db.commit()
            db.refresh(record)

            rows = (
                db.query(FormeterRule)
                .filter(FormeterRule.user_id == user_id)
                .order_by(FormeterRule.updated_at.desc(), FormeterRule.id.desc())
                .all()
            )
            return {
                "saved": _serialize_rule(record),
                "rules": [_serialize_rule(r) for r in rows],
                "provider": client.provider,
                "model": active_model,
            }

        if action == "delete_rule":
            rule_id = payload.get("rule_id")
            if not isinstance(rule_id, int):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="삭제할 프롬프트 ID가 필요합니다.",
                )
            record = (
                db.query(FormeterRule)
                .filter(FormeterRule.id == rule_id, FormeterRule.user_id == user_id)
                .first()
            )
            if record is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="해당 프롬프트를 찾을 수 없습니다.",
                )
            db.delete(record)
            db.commit()
            rows = (
                db.query(FormeterRule)
                .filter(FormeterRule.user_id == user_id)
                .order_by(FormeterRule.updated_at.desc(), FormeterRule.id.desc())
                .all()
            )
            return {
                "deleted_id": rule_id,
                "rules": [_serialize_rule(r) for r in rows],
                "provider": client.provider,
                "model": active_model,
            }

        if action == "apply_files":
            system_prompt = str(payload.get("system_prompt") or "").strip()
            before_example = str(payload.get("before_example") or "")
            after_example = str(payload.get("after_example") or "")
            output_ext = str(payload.get("output_extension") or ".txt").strip()
            raw_files = payload.get("files")

            if not system_prompt:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="적용할 AI 변환 프롬프트를 먼저 생성하거나 입력해 주세요.",
                )
            if not isinstance(raw_files, list) or len(raw_files) == 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="변환할 텍스트 파일을 1개 이상 선택해 주세요.",
                )
            if len(raw_files) > MAX_FILES_PER_BATCH:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"한 번에 최대 {MAX_FILES_PER_BATCH}개 파일까지 변환할 수 있습니다.",
                )

            results: list[dict[str, Any]] = []
            zip_buf = io.BytesIO()
            used_zip_names: set[str] = set()

            with zipfile.ZipFile(zip_buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
                for idx, item in enumerate(raw_files):
                    if not isinstance(item, dict):
                        continue
                    fname = str(item.get("name") or f"file_{idx + 1}.txt").strip()
                    content = str(item.get("content") or "")
                    if len(content) > MAX_CHARS_PER_FILE:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"'{fname}' 파일 크기가 허용 한도(12만 자)를 초과했습니다.",
                        )
                    applied = await transform_text_with_prompt(
                        content,
                        system_prompt,
                        before_example=before_example,
                        after_example=after_example,
                    )

                    out_name = _output_filename(fname, output_ext)
                    zip_name = out_name
                    dup = 2
                    while zip_name in used_zip_names:
                        stem, ext = os.path.splitext(out_name)
                        zip_name = f"{stem}_{dup}{ext}"
                        dup += 1
                    used_zip_names.add(zip_name)
                    zf.writestr(zip_name, applied["output"].encode("utf-8"))

                    results.append(
                        {
                            "original_name": fname,
                            "output_name": zip_name,
                            "original_content": content,
                            "output_content": applied["output"],
                            "total_lines": applied["total_lines"],
                            "output_lines": applied["output_lines"],
                            "chunk_count": applied["chunk_count"],
                        }
                    )

            zip_b64 = base64.b64encode(zip_buf.getvalue()).decode("ascii")
            return {
                "results": results,
                "zip_base64": zip_b64,
                "zip_filename": "formeter_converted_files.zip",
                "provider": client.provider,
                "model": active_model,
            }

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"지원하지 않는 action입니다: {action}",
        )
    finally:
        db.close()
