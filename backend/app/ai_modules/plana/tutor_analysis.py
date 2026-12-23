import json, re, hashlib
from datetime import date, datetime
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.ai_modules.plana.ai_runtime import get_plana_ai_runtime, my_project
from app.ai_modules.plana.db import get_plana_db as get_db
from app.ai_modules.plana.models import Project, PlanAnalysis, load_org
from app.ai_modules.plana.tutor import build_doc, members_of, schedule_rows
from app.ai_modules.plana.tutor_assist import parse_json, rows, s
from app.core.security import get_current_user as current_user
from app.db.database import get_db as get_core_db
from app.models.user import User

router = APIRouter(prefix="/tutor/analysis", tags=["plana-tutor"])

DAILY_LIMIT = 30         # 한 사람이 하루에 AI 가 기획서를 자동으로 읽는 횟수 (규칙 점검은 공짜라 세지 않아요)
MAX_ITEMS = 8            # 한 기획서에 보여 줄 알림 수
_used = {}

SEV_ORDER = {"high": 0, "mid": 1, "low": 2}

SYSTEM = """너는 PLANA 의 기획 검토자야. 회사 업무 기획서를 읽고 결재 전에 고치면 좋을 곳을 찾아.
- 아래 [기획서]에 실제로 적힌 내용만 근거로 해. 없는 사실, 통계, 사람은 지어내지 마.
- 반드시 근거(evidence)에 기획서에 적힌 문장이나 항목을 그대로 짚어서 써. 근거를 못 대면 그 항목은 빼.
- 이미 다음 점검은 따로 하고 있으니 반복하지 마: 개요가 짧음, 기대 효과에 숫자 없음, 일정 줄 수 부족, 담당자 없음, 담당 미지정.
- 반드시 JSON 객체 하나만 출력해. 설명 글이나 코드 블록은 쓰지 마."""

PROMPT = """[요청] 이 기획서에서 서로 앞뒤가 맞지 않거나, 결재자가 걸고넘어질 만한 곳을 최대 3개 찾아.
출력 형식: {"items":[{"severity":"high|mid|low","title":"짧은 제목(20자 이내)","detail":"왜 문제인지 한 문장","evidence":"기획서에 적힌 근거 문장"}]}
- 문제가 없으면 {"items":[]} 로 답해."""

PEOPLE = re.compile(r"(?:팀원|담당자|인원|참여자|인력)\s*(\d{1,2})\s*명|(\d{1,2})\s*명(?:의)?\s*(?:팀원|담당자|인력|인원|참여자)")


class ProjReq(BaseModel):
    project_id: int
    force: bool = False


class DismissReq(BaseModel):
    project_id: int
    item_id: str


def item(id, sev, title, detail, evidence, ask=None, where=None):
    """ask: [채우기]를 눌렀을 때 이어서 도와줄 일 (direction / step / risk / questions / None)
       where: 고치는 곳 (overview / expected_effect / schedule / team / market_analysis)"""
    return {"id": id, "sev": sev, "title": title, "detail": detail, "evidence": evidence,
            "ask": ask, "where": where, "ai": False}


# ---------- 규칙 점검 (AI 없이, 공짜로, 항상 같은 결과) ----------
def rule_items(p):
    org = load_org(p.org_info)
    members = members_of(p, org)
    sch = schedule_rows(p, org)
    out = []
    overview = (p.overview or "").strip()
    effect = (p.expected_effect or "").strip()

    if not members:
        out.append(item("no_members", "high", "담당자가 정해지지 않았어요",
                        "맡을 사람이 없으면 일정이 시작되지 않아요.",
                        "담당자 명단이 비어 있어요.", None, "team"))
    else:
        names = {m["name"] for m in members}
        ghost = sorted({r[2] for r in sch if r[2] and r[2] not in names})
        if ghost:
            out.append(item("ghost_assignee", "high", "명단에 없는 담당자가 일정에 있어요",
                            "일정과 담당자 문서가 서로 달라요. 명단을 고치거나 일정 담당을 바꿔 주세요.",
                            "일정 담당: " + ", ".join(ghost[:3]) + " / 명단: " + ", ".join(sorted(names)[:5]), None, "team"))
        want = set()
        for text in (overview, effect, p.schedule or ""):
            for m in PEOPLE.finditer(text):
                want.add(int(m.group(1) or m.group(2)))
        diff = sorted(n for n in want if n != len(members))
        if diff:
            out.append(item("people_mismatch", "mid", "글에 적힌 인원과 명단이 달라요",
                            "문서마다 사람 수가 다르면 결재받을 때 질문이 나와요.",
                            f"글에는 {diff[0]}명, 담당자 명단은 {len(members)}명이에요.", None, "team"))
    if len(sch) < 4:
        out.append(item("few_steps", "mid", "추진 일정이 아직 짧아요",
                        "4줄 이상 적으면 결재자가 흐름을 이해하기 쉬워요.",
                        f"지금 일정은 {len(sch)}줄이에요.", "step", "schedule"))
    un = sum(1 for r in sch if not r[2])
    if members and un:
        out.append(item("unassigned", "mid", f"담당이 없는 일정이 {un}건 있어요",
                        "누가 할지 정해지지 않은 일정은 밀리기 쉬워요.",
                        f"전체 {len(sch)}줄 중 {un}줄에 담당자가 없어요.", "risk", "team"))
    if len(overview) < 100:
        out.append(item("overview_short", "mid", "프로젝트 개요가 짧아요",
                        "목적과 방향이 한눈에 보이도록 조금 더 적어 보세요.",
                        f"개요가 {len(overview)}자예요. (100자 이상 권장)", "direction", "overview"))
    if not re.search(r"\d", effect):
        out.append(item("effect_no_number", "mid", "기대 효과에 숫자가 없어요",
                        "숫자 기준이 있으면 결재자가 성과를 상상하기 쉬워요.",
                        "기대 효과에 숫자가 하나도 없어요.", "direction", "expected_effect"))
    if len((p.market_analysis or "").strip()) < 60:
        out.append(item("analysis_short", "low", "현황 분석이 짧아요",
                        "지금 상황과 필요한 이유를 조금 더 적으면 설득력이 올라가요.",
                        f"현황 분석이 {len((p.market_analysis or '').strip())}자예요.", None, "market_analysis"))
    return out


# ---------- AI 점검 (내용이 바뀌었을 때만, 하루 한도 안에서) ----------
def clean_ai(d):
    out = []
    for r in rows(d, "items", {"title": 30, "detail": 150, "evidence": 150, "severity": 10}, 3):
        if not r["evidence"]:
            continue                                          # 근거가 없으면 버려요
        sev = r["severity"] if r["severity"] in SEV_ORDER else "mid"
        key = hashlib.md5(r["title"].encode("utf-8")).hexdigest()[:8]
        it = item("ai_" + key, sev, r["title"], r["detail"], r["evidence"])
        it["ai"] = True
        out.append(it)
    return out


def over_limit(uid):
    today = date.today().isoformat()
    for k in [k for k in _used if k[1] != today]:
        del _used[k]
    n = _used.get((uid, today), 0)
    if n >= DAILY_LIMIT:
        return True
    _used[(uid, today)] = n + 1
    return False


def ai_items(proj, uid, rt):
    if rt.mock or over_limit(uid):
        return []
    try:
        res = rt.client.chat.completions.create(
            model=rt.model, temperature=0.3, response_format={"type": "json_object"},
            messages=[{"role": "system", "content": SYSTEM},
                      {"role": "user", "content": "[기획서]\n" + build_doc(proj) + "\n\n" + PROMPT}])
        data = parse_json(res.choices[0].message.content)
    except Exception:
        return []
    return clean_ai(data) if data else []


# ---------- 저장된 결과 읽기/보여 주기 ----------
def loads(text, default):
    try:
        v = json.loads(text or "")
    except (ValueError, TypeError):
        return default
    return v if isinstance(v, type(default)) else default


def get_row(db, pid):
    return db.query(PlanAnalysis).filter(PlanAnalysis.project_id == pid).first()


def view(row):
    """화면에 보여 줄 모양. [무시]한 알림은 빼고, 몇 개를 무시했는지만 알려 줘요."""
    if not row:
        return {"ok": True, "items": [], "ignored": 0, "unseen": 0, "analyzed": False}
    items = loads(row.items, [])
    gone = set(loads(row.dismissed, []))
    shown = [i for i in items if i.get("id") not in gone]
    return {"ok": True, "items": shown, "ignored": len(items) - len(shown),
            "unseen": 0 if row.seen else len(shown), "analyzed": True}


def mine(db, project_id, user):
    if not my_project(db, project_id, user):
        return None
    return db.get(Project, project_id)


@router.get("/{project_id}")
def read(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """저장된 알림만 보여 줘요 (AI 를 부르지 않아요. 배지 숫자에 써요)."""
    if not mine(db, project_id, user):
        return {"ok": False, "error": "내 기획서가 아니에요."}
    return view(get_row(db, project_id))


@router.post("/run")
def run(
    req: ProjReq,
    db: Session = Depends(get_db),
    core_db: Session = Depends(get_core_db),
    user: User = Depends(current_user),
):
    """기획서를 읽어서 알림을 만들어요. 내용이 그대로면 다시 읽지 않고 저장된 결과를 돌려줘요."""
    proj = mine(db, req.project_id, user)
    if not proj:
        return {"ok": False, "error": "내 기획서가 아니에요."}
    row = get_row(db, req.project_id)
    h = hashlib.sha256(build_doc(proj).encode("utf-8")).hexdigest()
    if row and row.content_hash == h and not req.force:
        return view(row)
    rt = get_plana_ai_runtime(core_db, user.id)
    items = rule_items(proj) + ai_items(proj, user.id, rt)
    items.sort(key=lambda i: SEV_ORDER.get(i["sev"], 1))
    items = items[:MAX_ITEMS]
    if not row:
        row = PlanAnalysis(project_id=req.project_id, items="[]", dismissed="[]", seen=False)
        db.add(row)
    old = {i.get("id") for i in loads(row.items, [])}
    ids = {i["id"] for i in items}
    row.items = json.dumps(items, ensure_ascii=False)
    row.content_hash = h
    row.dismissed = json.dumps([d for d in loads(row.dismissed, []) if d in ids], ensure_ascii=False)   # 사라진 알림의 무시 기록은 지워요
    if ids - old:                                 # 새 알림이 생겼을 때만 배지를 다시 켜요
        row.seen = False
    db.commit()
    return view(row)


@router.post("/seen")
def seen(req: ProjReq, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """서랍에서 알림을 봤어요 (배지 숫자를 지워요)."""
    if not mine(db, req.project_id, user):
        return {"ok": False, "error": "내 기획서가 아니에요."}
    row = get_row(db, req.project_id)
    if row:
        row.seen = True
        db.commit()
    return view(row)


@router.post("/dismiss")
def dismiss(req: DismissReq, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """알림 하나를 [무시]해요. 기획서 내용은 그대로예요."""
    if not mine(db, req.project_id, user):
        return {"ok": False, "error": "내 기획서가 아니에요."}
    row = get_row(db, req.project_id)
    if row:
        gone = loads(row.dismissed, [])
        if req.item_id not in gone and any(i.get("id") == req.item_id for i in loads(row.items, [])):
            gone.append(req.item_id)
            row.dismissed = json.dumps(gone, ensure_ascii=False)
            db.commit()
    return view(row)


@router.post("/restore")
def restore(req: ProjReq, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """[무시]한 알림을 다시 보여 줘요."""
    if not mine(db, req.project_id, user):
        return {"ok": False, "error": "내 기획서가 아니에요."}
    row = get_row(db, req.project_id)
    if row:
        row.dismissed = "[]"
        row.seen = False
        db.commit()
    return view(row)