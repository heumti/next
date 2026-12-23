import json, re
from datetime import date
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.ai_modules.plana.ai_runtime import get_plana_ai_runtime, my_project
from app.ai_modules.plana.db import get_plana_db as get_db
from app.ai_modules.plana.models import Project, load_org
from app.ai_modules.plana.tutor import build_doc, members_of, schedule_rows
from app.core.security import get_current_user as current_user
from app.db.database import get_db as get_core_db
from app.models.user import User

router = APIRouter(prefix="/tutor", tags=["plana-tutor"])

DAILY_LIMIT = 100        # 한 사람이 하루에 쓸 수 있는 AI 도우미 횟수 (비용을 지키기 위한 한도)
_used = {}               # (사람 번호, 날짜) -> 쓴 횟수 (서버를 다시 켜면 0 부터 다시 세요)

SYSTEM = """너는 PLANA 의 AI 튜터이고, 회사 업무 기획서를 함께 다듬는 기획 선배야.
- 아래 [기획서]에 적힌 내용만 근거로 해. 적혀 있지 않은 사람, 날짜, 실적, 통계는 절대 지어내지 마.
- 숫자 목표나 기준을 제안할 때는 반드시 문장 끝에 '(추정)'을 붙여.
- 쉬운 말로, 회사 업무 과제에 맞게 써. 앱이나 서비스 개발로 해석하지 마.
- 일정 내용에는 부서 이름을 쓰지 마.
- 반드시 JSON 객체 하나만 출력해. 설명 글이나 코드 블록은 쓰지 마."""

PROMPTS = {
    "direction": """[요청] 이 기획서가 갈 수 있는 서로 다른 방향 3가지를 제안해.
출력 형식: {"options":[{"title":"방향 이름(10자 이내)","pros":"장점 한 문장","cons":"단점 한 문장"}]}
- 3개, 서로 겹치지 않게. 기획서의 주제에 맞는 구체적인 방향이어야 해.
- 가장 추천하는 방향을 맨 앞에, 그다음 순서대로 써.""",
    "direction_apply": """[요청] 사용자가 고른 방향은 '{choice}' ({detail}) 이야.
이 방향에 맞게 기획서에 넣을 문장을 2개 만들어.
출력 형식: {"suggestions":[{"target":"overview","label":"개요에 넣을 방향 문장","text":"완성된 글 2~3문장"},{"target":"expected_effect","label":"기대 효과를 이 방향에 맞게","text":"완성된 글 2~3문장"}]}
- target 은 overview 와 expected_effect 두 개만 써. 기존 내용에 이어 붙일 새 글만 써.""",
    "questions": """[요청] 이 기획서를 결재할 팀장·임원·재무 담당자가 물어볼 만한 질문 4개를 뽑아.
출력 형식: {"questions":[{"q":"질문 한 문장","who":"팀장|임원|재무 중 하나","level":"high|mid|low 중 하나"}]}
- 기획서에 근거가 약하거나 빠진 부분을 짚는 질문 위주로.
- level 은 결재에 미치는 영향이 클수록 high. 가장 중요한 질문부터 순서대로 써.""",
    "answer": """[요청] 결재자가 이렇게 물었어: '{question}'
기획서에 적힌 내용으로 답변 문단을 써. 적혀 있지 않은 내용은 '(확인 필요)'라고 표시해.
출력 형식: {"title":"항목 제목(10자 이내)","text":"답변 2~4문장"}""",
    "risks": """[요청] 이 기획서를 실행할 때 막힐 만한 곳 3가지와 대응 방법을 알려줘.
출력 형식: {"risks":[{"title":"막힐 곳(15자 이내)","detail":"왜 막히는지 한 문장","fix":"대응 방법 한 문장","level":"high|mid|low 중 하나"}]}
- 담당자, 일정, 예산 등 기획서에 보이는 근거가 있는 것만.
- level 은 막혔을 때 피해가 클수록 high. 가장 중요한 것부터 순서대로 써.""",
    "steps": """[요청] 이 기획서의 추진을 '빠른 성과 -> 확장 -> 정착' 3단계로 나눠 줘.
출력 형식: {"steps":[{"title":"1단계 · 기간과 이름","detail":"한 문장"}],"schedule":["1주차: 추진 내용","2주차: 추진 내용"]}
- steps 는 3개. schedule 은 4~8줄이고, 각 줄은 '숫자주차: 내용' 모양으로 써. 부서 이름은 쓰지 마.""",
}


class AssistRequest(BaseModel):
    kind: str                  # direction / direction_apply / questions / answer / risks / steps
    project_id: int
    choice: str = ""           # direction_apply: 고른 방향 이름
    detail: str = ""           # direction_apply: 고른 방향 설명
    question: str = ""         # answer: 결재자의 질문


# ---------- AI 답변 정리 (모양이 틀리면 버려요) ----------
def s(v, n):
    return str(v or "").strip()[:n]


def parse_json(text):
    """AI 가 준 글에서 JSON 을 꺼내요. 코드 블록이 붙어 있어도 읽어요."""
    text = (text or "").strip()
    try:
        data = json.loads(text)
    except ValueError:
        m = re.search(r"\{.*\}", text, re.S)
        if not m:
            return None
        try:
            data = json.loads(m.group(0))
        except ValueError:
            return None
    return data if isinstance(data, dict) else None


def rows(data, key, fields, limit):
    """data[key] 목록에서 fields(이름: 최대 글자 수)만 골라요. 첫 칸이 비어 있으면 그 줄은 버려요."""
    out = []
    first = next(iter(fields))
    for r in (data.get(key) if isinstance(data.get(key), list) else [])[:limit]:
        if isinstance(r, dict):
            item = {k: s(r.get(k), n) for k, n in fields.items()}
            if item[first]:
                out.append(item)
    return out


LEVELS = ("high", "mid", "low")


def by_level(items):
    """level 을 high -> mid -> low 로 바로잡고, 같은 level 안에서는 AI 가 준 순서를 지켜요."""
    for r in items:
        if r.get("level") not in LEVELS:
            r["level"] = "mid"
    return sorted(items, key=lambda r: LEVELS.index(r["level"]))      # 정렬은 순서를 바꾸지 않아요(안정 정렬)


def clean_direction(d):
    o = rows(d, "options", {"title": 20, "pros": 100, "cons": 100}, 3)
    return {"options": o} if len(o) >= 2 else None


def clean_apply(d):
    out, seen = [], set()
    for r in rows(d, "suggestions", {"target": 20, "label": 40, "text": 700}, 4):
        if r["target"] in ("overview", "expected_effect") and r["target"] not in seen and r["text"]:
            seen.add(r["target"])
            out.append(r)
    return {"suggestions": out} if out else None


def clean_questions(d):
    q = rows(d, "questions", {"q": 150, "who": 10, "level": 10}, 5)
    for r in q:
        if r["who"] not in ("팀장", "임원", "재무"):
            r["who"] = "팀장"
    return {"questions": by_level(q)} if q else None


def clean_answer(d):
    text = s(d.get("text"), 700)
    return {"title": s(d.get("title"), 20) or "답변", "text": text} if text else None


def clean_risks(d):
    r = rows(d, "risks", {"title": 30, "detail": 150, "fix": 180, "level": 10}, 4)
    return {"risks": by_level(r)} if r else None


def clean_steps(d):
    steps = rows(d, "steps", {"title": 40, "detail": 120}, 4)
    lines = []
    for line in (d.get("schedule") if isinstance(d.get("schedule"), list) else [])[:12]:
        m = re.match(r"^\s*(\d{1,2})\s*주차\s*[:：]\s*(\S.*)$", str(line or ""))
        if m:
            lines.append(f"{int(m.group(1))}주차: {m.group(2).strip()[:60]}")
    lines.sort(key=lambda l: int(l.split("주차")[0]))
    return {"steps": steps, "schedule": lines} if steps else None


CLEANERS = {"direction": clean_direction, "direction_apply": clean_apply, "questions": clean_questions,
            "answer": clean_answer, "risks": clean_risks, "steps": clean_steps}


# ---------- 테스트 모드(MOCK): 키 없이도 화면을 확인할 수 있는 예시 답 ----------
def mock_reply(kind, p, req):
    org = load_org(p.org_info)
    members = members_of(p, org)
    sch = schedule_rows(p, org)
    if kind == "direction":
        return {"options": [
            {"title": "빠른 실행형", "pros": "짧은 기간에 눈에 보이는 결과를 내요.", "cons": "세부 검증이 얕아질 수 있어요."},
            {"title": "꼼꼼한 검증형", "pros": "근거를 충분히 쌓아 결재받기 쉬워요.", "cons": "시작까지 시간이 더 걸려요."},
            {"title": "비용 절감형", "pros": "예산 부담이 작아 승인받기 쉬워요.", "cons": "범위가 좁아질 수 있어요."}]}
    if kind == "direction_apply":
        return {"suggestions": [
            {"target": "overview", "label": "개요에 넣을 방향 문장",
             "text": f"이 기획은 '{req.choice or '선택한'}' 방향으로 추진합니다. {req.detail or ''}".strip()},
            {"target": "expected_effect", "label": "기대 효과를 이 방향에 맞게",
             "text": f"'{req.choice or '선택한'}' 방향에 맞춰 성과 기준을 정하고 단계별로 확인합니다. (테스트 모드 예시)"}]}
    if kind == "questions":
        return {"questions": [
            {"q": "예산은 얼마나 필요하고, 근거는 무엇인가요?", "who": "재무", "level": "high"},
            {"q": "이 일을 누가 책임지고 진행하나요?", "who": "팀장", "level": "high"},
            {"q": "성과는 어떤 기준으로 확인하나요?", "who": "임원", "level": "mid"},
            {"q": "일정이 늦어지면 어떻게 대응하나요?", "who": "팀장", "level": "low"}]}
    if kind == "answer":
        return {"title": "추가 설명", "text": f"'{req.question}'에 대해서는 기획서에 적힌 내용을 바탕으로 답하고, 적혀 있지 않은 부분은 (확인 필요)로 표시합니다. (테스트 모드 예시)"}
    if kind == "risks":
        risks = []
        if not members:
            risks.append({"title": "담당자가 정해지지 않았어요", "detail": "맡을 사람이 없으면 일정이 시작되지 않아요.", "fix": "담당자 문서에서 담당자를 먼저 정해 주세요.", "level": "high"})
        un = sum(1 for r in sch if not r[2])
        if un:
            risks.append({"title": f"담당이 없는 일정 {un}건", "detail": "누가 할지 정해지지 않은 일정이 있어요.", "fix": "일정마다 담당자를 한 명씩 정해 주세요.", "level": "mid"})
        risks.append({"title": "결재 일정이 길어질 수 있어요", "detail": "보고 단계가 여러 개면 시작이 늦어져요.", "fix": "결재 일정을 추진 일정 앞쪽에 미리 넣어 두세요.", "level": "low"})
        return {"risks": risks[:3]}
    return {"steps": [
        {"title": "1단계 · 1개월 시범", "detail": "작은 범위에서 먼저 시도해 봐요."},
        {"title": "2단계 · 3개월 확대", "detail": "결과를 보고 범위를 넓혀요."},
        {"title": "3단계 · 6개월 정착", "detail": "성과를 확인하고 기준을 정리해요."}],
        "schedule": ["1주차: 시범 범위와 담당자 확정", "4주차: 시범 결과 점검", "8주차: 확대 범위 결정 및 보고", "12주차: 전체 적용 시작"]}


def over_limit(uid):
    today = date.today().isoformat()
    for k in [k for k in _used if k[1] != today]:      # 어제 이전 기록은 지워요
        del _used[k]
    n = _used.get((uid, today), 0)
    if n >= DAILY_LIMIT:
        return True
    _used[(uid, today)] = n + 1
    return False


@router.post("/assist")
def assist(
    req: AssistRequest,
    db: Session = Depends(get_db),
    core_db: Session = Depends(get_core_db),
    user: User = Depends(current_user),
):
    """AI 도우미 (방향 후보 / 팀장님 질문 / 막힐 곳 / 단계 나누기). 결과는 화면에 보여 주기만 하고, 기획서는 고치지 않아요."""
    kind = req.kind
    if kind not in PROMPTS:
        return {"ok": False, "error": "알 수 없는 요청이에요."}
    if not my_project(db, req.project_id, user):
        return {"ok": False, "error": "내 기획서가 아니에요."}
    proj = db.get(Project, req.project_id)
    if not proj:
        return {"ok": False, "error": "기획서를 찾을 수 없어요."}
    req.choice, req.detail, req.question = s(req.choice, 100), s(req.detail, 300), s(req.question, 200)
    if kind == "direction_apply" and not req.choice:
        return {"ok": False, "error": "어느 방향인지 알려 주세요."}
    if kind == "answer" and not req.question:
        return {"ok": False, "error": "어떤 질문에 답할지 알려 주세요."}

    rt = get_plana_ai_runtime(core_db, user.id)
    if rt.mock:
        data = mock_reply(kind, proj, req)
    else:
        if over_limit(user.id):
            return {"ok": False, "error": f"오늘은 AI 도우미를 {DAILY_LIMIT}번 모두 썼어요. 내일 다시 이용해 주세요."}
        prompt = (PROMPTS[kind].replace("{choice}", req.choice).replace("{detail}", req.detail)
                  .replace("{question}", req.question))      # 고른 방향·질문을 요청문에 끼워 넣어요
        try:
            res = rt.client.chat.completions.create(
                model=rt.model, temperature=0.5, response_format={"type": "json_object"},
                messages=[{"role": "system", "content": SYSTEM},
                          {"role": "user", "content": "[기획서]\n" + build_doc(proj) + "\n\n" + prompt}])
            data = parse_json(res.choices[0].message.content)
        except Exception:
            return {"ok": False, "error": "AI 에게 물어보지 못했어요. 잠시 뒤 다시 눌러 주세요."}
    cleaned = CLEANERS[kind](data) if data else None
    if not cleaned:
        return {"ok": False, "error": "AI 답변을 이해하지 못했어요. 한 번 더 눌러 주세요."}
    return {"ok": True, "kind": kind, "mock": bool(rt.mock), **cleaned}