import json, re
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.ai_modules.plana.ai_runtime import get_plana_ai_runtime, my_project
from app.ai_modules.plana.db import get_plana_db as get_db
from app.ai_modules.plana.models import Project, TutorChat, load_org, MAX_TEAM, TEAM_FIELDS
from app.ai_modules.plana.rag import build_knowledge
from app.ai_modules.plana.schemas import ChatRequest, ChatSave
from app.core.security import get_current_user as current_user
from app.db.database import get_db as get_core_db
from app.models.user import User

router = APIRouter(prefix="/tutor", tags=["plana-tutor"])

TUTOR_PROMPT = """너는 PLANA 의 AI 튜터이고, 회사 업무 기획서 작성을 돕는 기획 선배야.
- 아래 [현재 기획서]에 적힌 내용만 근거로 그 기획서에 맞게 구체적으로 답해. 일반적인 말은 피해.
- 기획서에 적혀 있지 않은 사실(사람, 날짜, 숫자, 실적)은 절대 지어내지 마.
  적혀 있지 않으면 '기획서에 적혀 있지 않아요'라고 말하고, 필요하면 무엇을 추가하면 좋을지 한 가지만 제안해.
- 앞 대화를 참고해서 '그거', '두 번째', '더 자세히' 같은 말의 뜻을 이해해.
- 쉬운 말로 아주 짧게 답해. 일반 답은 3문장 이내로 쓰고, 비유나 군더더기 설명은 빼.
- 서로 다른 항목이 2개 이상인 답(부족한 점, 위험한 곳, 추천, 할 일 등)은 이렇게 써.
  맨 앞에 한 문장 소개를 쓰고, 항목마다 한 줄씩 [높음] 제목 :: 내용과 고치는 방법
  모양으로 써. 중요도는 높음, 보통, 낮음 중 하나야. 가장 중요한 것부터 순서대로 3개만 써.
  제목은 20자 이내, 내용은 한두 문장(80자 이내)으로 써. 항목이 하나이거나 단순한 대답은 평소처럼 문장으로만 답해.
- 답 맨 마지막에 사용자가 이어서 물어보면 좋을 질문을 2개 추천해. 한 줄에 하나씩
  ▶ 질문 모양으로 쓰고, 질문은 25자 이내의 쉬운 말로 써. 일정이나 담당자를 고친 답에는 쓰지 마.
- 이 문서는 회사 업무 과제의 기획서야. 앱이나 서비스 개발로 해석하지 마.
- 출처 없는 통계나 실제 회사의 실적을 지어내지 마.
- 일정이나 담당자를 추가하거나 삭제해 달라는 요청이면 도구를 사용해.
  '마지막 주' 같은 말은 아래 현재 일정을 보고 몇 주차인지 판단해.
- 기획서의 담당 부서는 하나뿐이야. 부서를 바꿔 달라는 요청이면 도구를 사용해.
  일정 내용에는 부서 이름을 쓰지 마."""

# 비용과 안전을 위한 한도
MAX_Q = 500          # 질문 한 번의 글자 수
MAX_HISTORY = 10     # 기억하는 앞 대화 줄 수
MAX_TURN = 700       # 앞 대화 한 줄에서 쓰는 글자 수

STATUS_LABEL = {"todo": "예정", "doing": "진행 중", "done": "완료"}

# '이 주차 일정을 통째로 삭제'라는 뜻으로 쓰는 말들
ALL_WORDS = {"", "전체", "전부", "모두", "일정", "항목", "다", "것"}

# 부서 이름으로 인정하는 끝말 (이 중 하나로 끝나지 않으면 '팀'을 붙여요)
DEPT_ENDINGS = ("팀", "부", "실", "본부", "센터", "처", "과")


# ---------- AI 가 쓸 수 있는 도구 ----------
def week_no(line):
    m = re.search(r"(\d+)\s*주차", line)
    return int(m.group(1)) if m else 999


def split_lines(value):
    return [l for l in (value or "").split("\n") if l.strip()]


def clean_dept(text):
    """부서 이름을 '딱 하나'로 다듬어요. (예: '인사' -> '인사팀', '인사팀·재무팀.' -> '인사팀')"""
    t = (text or "").strip()
    for sep in ("·", "/", ",", "，", "、", "&", "및", "|"):
        t = t.split(sep)[0]
    t = t.strip().strip(".。 ")[:20]
    if t and not t.endswith(DEPT_ENDINGS):
        t += "팀"
    return t


# ---------- 일정 줄과 함께 다니는 정보 (진행 상태, 담당자) ----------
def schedule_rows(p, org):
    """추진 일정 줄마다 [글, 진행 상태, 담당자 이름] 을 묶어요. (상태·담당자는 줄 순서와 같아요)"""
    lines = split_lines(p.schedule)
    status = org["sch_status"]
    assign = org["team_assign"]
    return [[line,
             status[i] if i < len(status) else "todo",
             assign[i] if i < len(assign) else ""] for i, line in enumerate(lines)]


def save_schedule_rows(p, org, rows):
    p.schedule = "\n".join(r[0] for r in rows)
    org["sch_status"] = [r[1] for r in rows]
    org["team_assign"] = [r[2] for r in rows]
    p.org_info = json.dumps(org, ensure_ascii=False)


def add_schedule_item(db, project_id, week, task):
    p = db.get(Project, project_id)
    if not p:
        return "프로젝트를 찾을 수 없어요. 먼저 기획서를 만들어 주세요."
    task = (task or "").split("|")[0].strip()      # 혹시 붙은 '| 부서' 는 떼어내요
    if not task:
        return "추가할 일정 내용을 알려 주세요."
    org = load_org(p.org_info)
    rows = schedule_rows(p, org)
    rows.append([f"{week}주차: {task}", "todo", ""])
    rows.sort(key=lambda r: week_no(r[0]))          # 상태·담당자도 줄과 같이 움직여요
    save_schedule_rows(p, org, rows)
    db.commit()
    return f"{week}주차 일정에 '{task}'를 추가했어요."


def remove_schedule_item(db, project_id, week, task=""):
    p = db.get(Project, project_id)
    if not p:
        return "프로젝트를 찾을 수 없어요. 먼저 기획서를 만들어 주세요."
    task = (task or "").strip()
    remove_all = task in ALL_WORDS          # 주차만 말한 경우: 그 주 전체 삭제
    org = load_org(p.org_info)
    kept, removed = [], []
    for row in schedule_rows(p, org):
        if week_no(row[0]) == week and (remove_all or task in row[0]):
            removed.append(row)
        else:
            kept.append(row)
    if not removed:
        if remove_all:
            return f"{week}주차 일정이 없어요."
        return f"{week}주차에서 '{task}'가 들어간 항목을 찾지 못했어요."
    save_schedule_rows(p, org, kept)
    db.commit()
    return f"{week}주차 일정에서 {len(removed)}개 항목을 삭제했어요."


# ---------- 담당자 (담당자 문서의 명단과 같은 곳에 저장해요) ----------
def seed_members(text):
    """명단을 한 번도 저장하지 않았을 때: 예전 '역할: 이름' 줄들을 명단으로 바꿔요."""
    out, seen = [], set()
    for line in split_lines(text):
        line = line.strip()
        m = re.search(r"[:：]", line)
        role = line[:m.start()].strip() if m else ""
        name = (line[m.end():] if m else line).strip()[:20]
        if not name or name in seen:
            continue
        seen.add(name)
        out.append({"name": name, "dept": "", "rank": "", "role": role[:30], "task": "", "phone": ""})
    return out[:MAX_TEAM]


def members_of(p, org):
    members = org["team_members"]
    if members is None:
        members = seed_members(p.team)
    return members


def save_members(p, org, members):
    """명단을 저장하고, AI Tutor 가 보는 team 글도 같이 맞춰요."""
    org["team_members"] = members
    p.team = "\n".join(f"{m['role'] or m['rank'] or '담당자'}: {m['name']}" for m in members)
    p.org_info = json.dumps(org, ensure_ascii=False)


def add_team_role(db, project_id, role, name):
    p = db.get(Project, project_id)
    if not p:
        return "프로젝트를 찾을 수 없어요. 먼저 기획서를 만들어 주세요."
    role = (role or "").strip()[:30]
    name = (name or "").strip()[:20]
    if not name:
        return "추가할 담당자 이름을 알려 주세요."
    org = load_org(p.org_info)
    members = members_of(p, org)
    if any(m["name"] == name for m in members):
        return f"'{name}'은(는) 이미 담당자 목록에 있어요."
    if len(members) >= MAX_TEAM:
        return f"담당자는 {MAX_TEAM}명까지 추가할 수 있어요."
    members.append({k: "" for k, _ in TEAM_FIELDS} | {"name": name, "role": role})
    for r in org["team_rr"]:                       # 역할 분담표에도 이 사람의 빈 칸을 만들어요
        old = len(members) - 1                      # 새 사람이 들어오기 전 인원
        r["cells"] = (r["cells"] + [""] * old)[:old] + [""]
    save_members(p, org, members)
    db.commit()
    return f"담당자에 '{role}: {name}'을(를) 추가했어요." if role else f"담당자에 '{name}'을(를) 추가했어요."


def remove_team_member(db, project_id, name):
    p = db.get(Project, project_id)
    if not p:
        return "프로젝트를 찾을 수 없어요. 먼저 기획서를 만들어 주세요."
    name = (name or "").strip()
    if not name:                              # 빈 이름이면 아무도 지우지 않음
        return "삭제할 담당자 이름을 알려 주세요."
    org = load_org(p.org_info)
    members = members_of(p, org)
    hit = [i for i, m in enumerate(members) if m["name"] == name]         # 이름이 똑같은 사람 먼저
    if not hit:
        hit = [i for i, m in enumerate(members) if name in m["name"] or m["name"] in name]
    if not hit:
        return f"담당자 목록에서 '{name}'을(를) 찾지 못했어요."
    if len(hit) > 1:
        names = ", ".join(members[i]["name"] for i in hit)
        return f"'{name}'에 해당하는 담당자가 여러 명이에요 ({names}). 정확한 이름으로 말씀해 주세요."
    i = hit[0]
    gone = members[i]["name"]
    members = members[:i] + members[i + 1:]
    for r in org["team_rr"]:                       # 역할 분담표에서 이 사람의 칸을 지워요
        r["cells"] = r["cells"][:i] + r["cells"][i + 1:]
    org["team_assign"] = ["" if a == gone else a for a in org["team_assign"]]   # 맡았던 일정은 '선택 안 함'
    save_members(p, org, members)
    db.commit()
    return f"담당자에서 '{gone}'을(를) 삭제했어요."


def set_department(db, project_id, department):
    p = db.get(Project, project_id)
    if not p:
        return "프로젝트를 찾을 수 없어요. 먼저 기획서를 만들어 주세요."
    dept = clean_dept(department)
    if not dept:
        return "바꿀 담당 부서 이름을 알려 주세요. 예: 인사팀"
    p.department = dept
    db.commit()
    return f"담당 부서를 '{dept}'(으)로 바꿨어요."


# AI 에게 "이런 도구가 있어"라고 알려주는 설명서 (도구 5개)
TOOLS = [
    {"type": "function", "function": {
        "name": "add_schedule_item",
        "description": "기획서의 추진 일정에 항목을 추가한다. 부서 이름은 넣지 않는다",
        "parameters": {"type": "object", "properties": {
            "week": {"type": "integer", "description": "몇 주차인지"},
            "task": {"type": "string", "description": "추가할 추진 내용 (예: 임원 보고)"}},
            "required": ["week", "task"]}}},
    {"type": "function", "function": {
        "name": "remove_schedule_item",
        "description": "기획서의 추진 일정에서 항목을 삭제한다. 주차만 말하면 task 는 빈 문자열로 보내 그 주차 전체를 삭제한다",
        "parameters": {"type": "object", "properties": {
            "week": {"type": "integer", "description": "몇 주차인지"},
            "task": {"type": "string", "description": "삭제할 항목에 들어 있는 핵심 단어. 주차 전체를 지울 때는 빈 문자열"}},
            "required": ["week"]}}},
    {"type": "function", "function": {
        "name": "add_team_role",
        "description": "기획서의 담당자와 담당 역할을 추가한다",
        "parameters": {"type": "object", "properties": {
            "role": {"type": "string", "description": "담당 역할 (예: 채용 담당, 예산 담당)"},
            "name": {"type": "string", "description": "담당자 이름"}},
            "required": ["role", "name"]}}},
    {"type": "function", "function": {
        "name": "remove_team_member",
        "description": "기획서의 담당자를 목록에서 삭제한다",
        "parameters": {"type": "object", "properties": {
            "name": {"type": "string", "description": "삭제할 담당자 이름"}},
            "required": ["name"]}}},
    {"type": "function", "function": {
        "name": "set_department",
        "description": "기획서의 담당 부서를 바꾼다. 담당 부서는 기획서마다 하나뿐이다",
        "parameters": {"type": "object", "properties": {
            "department": {"type": "string", "description": "새 담당 부서 이름 하나 (예: 인사팀, 재무팀)"}},
            "required": ["department"]}}},
]


def run_tool(db, project_id, name, args):
    # AI 가 고른 도구 이름에 맞는 함수를 실행해 주는 안내원
    try:
        if name == "add_schedule_item":
            return add_schedule_item(db, project_id, int(args["week"]), args["task"])
        if name == "remove_schedule_item":
            return remove_schedule_item(db, project_id, int(args["week"]), args.get("task", ""))
        if name == "add_team_role":
            return add_team_role(db, project_id, args["role"], args["name"])
        if name == "remove_team_member":
            return remove_team_member(db, project_id, args.get("name", ""))
        if name == "set_department":
            return set_department(db, project_id, args.get("department", ""))
    except (KeyError, ValueError, TypeError):
        return "요청을 이해하지 못했어요. 주차와 내용을 함께 말씀해 주세요."
    return "알 수 없는 도구예요."


# ---------- 어느 기획서 얘기인지 찾기 (내 기획서 안에서만 찾아요) ----------
STOP_WORDS = {"이", "그", "저", "내", "이번", "지금", "현재", "우리", "해당", "전체", "모든", "각",
              "다른", "새", "새로운", "최근", "마지막", "나의", "제", "이전", "위", "아래"}
PARTICLES = ("을", "를", "은", "는", "에서", "에게", "의", "으로", "과", "와", "도", "만")


def norm(text):
    """띄어쓰기와 기호를 뺀 소문자 글. 제목 비교에 써요."""
    return re.sub(r"[\s·,./()\[\]\-_'\"“”‘’]+", "", (text or "").lower())


def title_words(title):
    return [w for w in re.split(r"[\s·,/()\-]+", title or "") if len(w) >= 2]


def match_plans(message, projects):
    """질문 속 제목과 맞는 기획서들. 제목이 통째로 들어 있으면 그 기획서, 아니면 '기획서'를 말했을 때만 낱말로 찾아요."""
    nm = norm(message)
    exact = [p for p in projects if len(norm(p.idea)) >= 2 and norm(p.idea) in nm]
    if exact:   # 더 긴 제목 안에 들어 있는 짧은 제목은 빼요
        return [p for p in exact
                if not any(q is not p and norm(p.idea) != norm(q.idea) and norm(p.idea) in norm(q.idea) for q in exact)]
    if "기획" not in message:
        return []
    scored = []
    for p in projects:
        words = title_words(p.idea)
        if not words:
            continue
        hit = sum(1 for w in words if norm(w) in nm)
        if hit >= min(2, len(words)):
            scored.append((hit, p))
    if not scored:
        return []
    top = max(h for h, _ in scored)
    return [p for h, p in scored if h == top]


def named_phrase(message):
    """'해외 진출 기획서' 처럼 제목을 말한 것 같으면 그 말을, 아니면 빈 글자를 돌려줘요."""
    m = re.search(r"((?:[0-9A-Za-z가-힣·]+\s+){0,3}[0-9A-Za-z가-힣·]+)\s*(?:이라는\s*|라는\s*)?기획서", message)
    if not m:
        return ""
    got = []
    for tok in reversed(m.group(1).split()):
        if tok in STOP_WORDS or tok == "기획서" or tok.endswith(PARTICLES):
            break
        got.append(tok)
    return " ".join(reversed(got))


def plan_card(p):
    members = members_of(p, load_org(p.org_info))
    return {"id": p.id, "idea": p.idea,
            "created_at": p.created_at.strftime("%Y-%m-%d") if p.created_at else "",
            "members": len(members)}


def resolve_plan(mine, message, project_id):
    """질문을 어느 기획서로 답할지 정해요.
    ("ok", 기획서 또는 None) / ("ask", 후보들) / ("none", 찾던 제목)"""
    cur = next((p for p in mine if p.id == project_id), None)
    found = match_plans(message, mine)
    if found:
        if cur and any(p.id == cur.id for p in found):
            return "ok", cur            # 지금 보던 기획서도 후보면 그대로 둬요
        if len(found) == 1:
            return "ok", found[0]
        return "ask", found[:4]
    name = named_phrase(message)
    if name:
        return "none", name
    return "ok", cur


# ---------- 기획서 전체 내용을 AI 에게 알려줄 글 ----------
def short(text, n=700):
    text = (text or "").strip()
    return text if len(text) <= n else text[:n] + "…"


def build_doc(p):
    org = load_org(p.org_info)
    members = members_of(p, org)
    rows = schedule_rows(p, org)
    out = [f"[기획서 제목] {p.idea}",
           f"작성일: {p.created_at.strftime('%Y-%m-%d') if p.created_at else '-'} / 작성부서: {org['dept'] or '-'} / 작성자: {org['author'] or '-'}",
           f"담당 부서: {p.department or org['dept'] or '(미정)'}",
           f"개요: {short(p.overview, 1200)}",
           f"현황 및 시장 분석: {short(p.market_analysis, 1200)}",
           f"기대 효과: {short(p.expected_effect, 1000)}"]
    summary = org["summary"]
    if any(summary.values()):
        out.append(f"핵심 요약: 목표 {summary['goal'] or '-'} / 효과 {summary['effect'] or '-'} / 기간 {summary['period'] or '-'}")
    out.append("[추진 일정] (줄 번호. 내용 | 진행 상태 | 담당자)")
    out += [f"{i + 1}. {line} | {STATUS_LABEL.get(st, '예정')} | {who or '담당자 없음'}"
            for i, (line, st, who) in enumerate(rows)] or ["(없음)"]
    out.append("[담당자 명단] (이름 | 부서 | 직책 | 역할 | 맡은 업무)")
    out += [f"- {m['name']} | {m['dept'] or '-'} | {m['rank'] or '-'} | {m['role'] or '-'} | {m['task'] or '-'}"
            for m in members] or ["(없음)"]
    rr = [r for r in org["team_rr"] if r["task"]]
    if rr and members:
        out.append("[역할 분담표]")
        for r in rr:
            cells = [f"{m['name']}={r['cells'][j]}" for j, m in enumerate(members) if j < len(r["cells"]) and r["cells"][j]]
            out.append(f"- {r['task']}: {', '.join(cells) or '(비어 있음)'}")
    if org["team_comm"]:
        out.append("[소통 계획] (구분 | 주기 | 대상 | 내용)")
        out += [f"- {c['kind']} | {c['cycle']} | {c['target']} | {c['content']}" for c in org["team_comm"]]
    return short("\n".join(out), 7000)


def clean_history(history):
    """앞 대화에서 최근 10줄만, 한 줄은 700자까지만 AI 에게 보내요."""
    turns = []
    for h in (history or [])[-MAX_HISTORY:]:
        text = short(h.text, MAX_TURN)
        if text:
            turns.append({"role": "assistant" if h.sender == "ai" else "user", "content": text})
    return turns


# ---------- 목록형 답변 정리 ----------
# AI 가 "[높음] 제목 :: 내용" 줄을 2개 이상 썼으면, 중요한 순서(높음 -> 보통 -> 낮음)로 정렬해서 돌려줘요.
# 화면은 이 줄들을 "제목만 -> 누르면 내용" 목록으로 보여 줘요. 모양이 맞지 않으면 글을 그대로 돌려줘요.
LEVEL_ORDER = {"높음": 0, "보통": 1, "낮음": 2}
POINT_LINE = re.compile(r"^\s*(?:[-•·*]|\d+[.)])?\s*\[\s*(높음|보통|낮음)\s*\]\s*(.+?)\s*::\s*(.+)$")
MAX_POINTS = 4
NEXT_LINE = re.compile(r"^\s*[▶►]\s*(?:다음\s*질문\s*[:：]*\s*)?(.+?)\s*$")
MAX_NEXT = 2


def split_next(text):
    """답 끝에 붙은 '▶ 질문' 줄을 떼어 내요. (답 글, 추천 질문 목록) 으로 돌려줘요."""
    body, nxt = [], []
    for line in (text or "").split("\n"):
        m = NEXT_LINE.match(line)
        if m:
            q = m.group(1).strip().strip("\"'")
            if q and q not in nxt and len(nxt) < MAX_NEXT:
                nxt.append(short(q, 40))
        else:
            body.append(line)
    return "\n".join(body).strip(), nxt


def finish(text):
    """AI 답을 화면에 보낼 모양으로 정리해요: 추천 질문을 떼고, 목록형이면 중요도 순서로 맞춰요."""
    body, nxt = split_next(text)
    return tidy_points(body), nxt


def mock_next(message):
    """테스트 모드의 추천 질문 (질문 종류에 따라 이어서 물을 만한 것)."""
    if re.search(r"담당자|맡은|누가|누구", message):
        return ["일정 알려줘", "부족한 점을 알려줘"]
    if re.search(r"일정|주차|현황|언제", message):
        return ["담당자 알려줘", "부족한 점을 알려줘"]
    if re.search(r"부족|개선|점검|위험|문제", message):
        return ["일정 알려줘", "담당자 알려줘"]
    return ["일정 알려줘", "담당자 알려줘"]


def tidy_points(text):
    intro, points, outro = [], [], []
    for line in (text or "").split("\n"):
        m = POINT_LINE.match(line)
        if m:
            if outro:                       # 목록 중간에 다른 글이 끼면 모양이 섞인 거라 그대로 둬요
                return text
            points.append((m.group(1), short(m.group(2), 30), short(m.group(3), 150)))
        elif line.strip():
            (outro if points else intro).append(line.strip())
    if len(points) < 2:
        return text
    points = sorted(points[:MAX_POINTS], key=lambda x: LEVEL_ORDER[x[0]])     # 정렬은 순서를 바꾸지 않아요(안정 정렬)
    out = []
    if intro:
        out.append(short(" ".join(intro), 120))
    out += [f"[{lv}] {title} :: {body}" for lv, title, body in points]
    if outro:
        out.append(short(" ".join(outro), 120))
    return "\n".join(out)


# ---------- 테스트 모드(MOCK): 키 없이도 기획서 내용으로 간단히 답해요 ----------
def mock_answer(p, message):
    org = load_org(p.org_info)
    members = members_of(p, org)
    rows = schedule_rows(p, org)
    if re.search(r"담당자|맡은|누가|누구", message):
        if not members:
            return "기획서에 담당자가 아직 적혀 있지 않아요. 담당자 메뉴에서 추가하거나 '담당자로 김민수 추가해줘'라고 말해 주세요."
        lines = []
        for m in members:
            mine = [r[0] for r in rows if r[2] == m["name"]]
            lines.append(f"· {m['name']}{(' ' + m['rank']) if m['rank'] else ''}"
                         f"{(' – ' + m['role']) if m['role'] else ''}"
                         f"{(' (맡은 일정 ' + str(len(mine)) + '건)') if mine else ''}")
        return f"담당자는 {len(members)}명이에요.\n" + "\n".join(lines)
    if re.search(r"일정|주차|현황|언제", message):
        if not rows:
            return "기획서에 추진 일정이 아직 적혀 있지 않아요."
        return "추진 일정이에요.\n" + "\n".join(
            f"· {r[0]} ({STATUS_LABEL.get(r[1], '예정')}{', ' + r[2] if r[2] else ''})" for r in rows)
    if re.search(r"부족|개선|점검|위험|문제", message):
        pts = []
        if not members:
            pts.append("[높음] 담당자가 아직 없어요 :: 맡을 사람이 없으면 일정이 시작되지 않아요. 담당자 메뉴에서 먼저 정해 주세요.")
        if not re.search(r"\d", p.expected_effect or ""):
            pts.append("[높음] 기대 효과에 숫자가 없어요 :: 결재자는 숫자를 봐요. 목표 수치를 한 줄 넣어 보세요. (추정)")
        if len(rows) < 4:
            pts.append("[보통] 추진 일정이 아직 짧아요 :: 단계별로 나눠 주차별 할 일을 더 적어 보세요.")
        if len((p.overview or "").strip()) < 100:
            pts.append("[낮음] 개요가 조금 짧아요 :: 목적과 대상을 한 문장씩 더 적어 보세요.")
        if len(pts) >= 2:
            return "중요한 순서대로 정리했어요.\n" + "\n".join(pts)
        return "큰 문제는 보이지 않아요. " + (pts[0] if pts else "지금 기획서는 잘 갖춰져 있어요.")
    if re.search(r"요약|정리|뭐야|무엇", message):
        done = sum(1 for r in rows if r[1] == "done")
        return (f"'{p.idea}' 기획서예요. 추진 일정 {len(rows)}건 중 {done}건이 완료됐고, 담당자는 {len(members)}명이에요.\n"
                f"개요: {short(p.overview, 120)}")
    return ("테스트 모드예요. 실제 AI 키를 넣으면 자유롭게 대답해요. 지금은 '담당자 알려줘', '일정 알려줘', '요약해줘', "
            "'7주차에 임원 보고를 추가해줘', '김민수 삭제해줘'처럼 말해 보세요.")


@router.post("/chat")
def tutor(
    req: ChatRequest,
    db: Session = Depends(get_db),
    core_db: Session = Depends(get_core_db),
    user: User = Depends(current_user),
):
    message = (req.message or "").strip()
    if not message:
        return {"reply": "질문을 입력해 주세요.", "updated": False}
    if len(message) > MAX_Q:
        return {"reply": f"질문은 {MAX_Q}자까지 쓸 수 있어요. (지금 {len(message)}자) 조금 줄여서 다시 보내 주세요.", "updated": False}
    if req.project_id and not my_project(db, req.project_id, user):
        return {"reply": "내 기획서가 아니에요. 최근 프로젝트에서 다시 선택해 주세요.", "updated": False}

    # 어느 기획서 얘기인지 정해요 (내 기획서 안에서만 찾아요)
    mine = db.query(Project).filter_by(user_id=user.id).order_by(Project.id.desc()).limit(100).all()
    kind, found = resolve_plan(mine, message, req.project_id)
    if kind == "ask":
        return {"reply": "비슷한 제목의 기획서가 여러 개예요. 어느 기획서일까요?",
                "updated": False, "candidates": [plan_card(p) for p in found]}
    if kind == "none":
        if not mine:
            return {"reply": f"'{found}'이라는 제목의 기획서를 찾지 못했어요. 아직 만든 기획서가 없어요.", "updated": False}
        return {"reply": f"'{found}'이라는 제목의 기획서를 찾지 못했어요. 내 기획서는 이렇게 있어요.",
                "updated": False, "candidates": [plan_card(p) for p in mine[:6]]}
    proj = found                                    # 답할 기획서 (없을 수도 있어요)
    info = {"id": proj.id, "idea": proj.idea} if proj else None
    can_edit = bool(proj) and proj.id == req.open_id   # 대화로 고치는 건 지금 열려 있는 기획서만 돼요
    other_note = (f"'{proj.idea}' 기획서는 지금 열려 있지 않아서 여기서는 고치지 않아요. "
                  "그 기획서를 열고 다시 말씀해 주세요. (질문과 요약은 열려 있지 않아도 돼요)") if proj else ""

    rt = get_plana_ai_runtime(core_db, user.id)
    if rt.mock:
        # 테스트 모드: 정해진 문장 형태를 직접 해석
        edit_reply = None
        m = re.search(r"(?:담당\s*)?부서(?:는|를|을)?\s*(.+?)\s*(?:으로|로)\s*(?:바꿔|변경|수정|설정|지정)", message)
        if m and proj:
            edit_reply = lambda: set_department(db, proj.id, m.group(1))
        if not edit_reply:
            m = re.search(r"(\d+)주차(?:에서|에)?\s*(.*?)\s*(?:을|를)?\s*(?:삭제|지워|빼)", message)
            if m and proj:
                edit_reply = lambda: remove_schedule_item(db, proj.id, int(m.group(1)), m.group(2))
        if not edit_reply:
            m = re.search(r"(.+?)\s*(?:을|를)?\s*(?:팀|담당자)?(?:에서)?\s*(?:삭제|빼|제외|지워)", message)
            if m and proj:
                edit_reply = lambda: remove_team_member(db, proj.id, m.group(1))
        if not edit_reply:
            m = re.search(r"(\d+)주차에\s*(.+?)(?:을|를)?\s*추가", message)
            if m and proj:
                edit_reply = lambda: add_schedule_item(db, proj.id, int(m.group(1)), m.group(2))
        if not edit_reply:
            m = re.search(r"(.+?)\s*담당(?:자)?(?:으)?로\s*(.+?)(?:을|를)?\s*추가", message)
            if m and proj:
                edit_reply = lambda: add_team_role(db, proj.id, m.group(1).strip(), m.group(2).strip())
        if edit_reply:
            if not can_edit:
                return {"reply": other_note, "updated": False, "project": info}
            return {"reply": edit_reply(), "updated": True, "project": info}
        if proj:
            reply, _ = finish(mock_answer(proj, message))
            return {"reply": reply, "next": mock_next(message), "updated": False, "project": info}
        return {"reply": "테스트 모드예요. 먼저 기획서를 만들거나 고른 뒤 '담당자 알려줘', '일정 알려줘'처럼 물어보세요.", "updated": False}

    # 진짜 AI 모드: 기획서 전체 내용 + 질문과 비슷한 참고 자료 + 앞 대화를 AI 에게 알려줌
    context = f"\n현재 주제: {proj.idea if proj else req.current_idea}"
    if proj:
        context += "\n[현재 기획서]\n" + build_doc(proj)
    else:
        context += "\n[현재 기획서] (선택된 기획서가 없어요. 일반적인 기획 조언만 해 주세요)"
    context += build_knowledge(message, k=2, include_common=False)

    options = {}
    if proj:
        options["tools"] = TOOLS                    # 기획서가 있을 때만 고치는 도구를 줘요
    res = rt.client.chat.completions.create(
        model=rt.model, temperature=0.4, **options,
        messages=[{"role": "system", "content": TUTOR_PROMPT + context},
                  *clean_history(req.history),
                  {"role": "user", "content": message}])
    msg = res.choices[0].message
    if msg.tool_calls:
        if not proj:
            return {"reply": "먼저 기획서를 생성하거나 '최근 프로젝트'에서 하나를 선택해 주세요.", "updated": False}
        if not can_edit:
            return {"reply": other_note, "updated": False, "project": info}
        replies = []
        for call in msg.tool_calls:
            try:
                args = json.loads(call.function.arguments)
            except json.JSONDecodeError:
                args = {}
            replies.append(run_tool(db, proj.id, call.function.name, args))
        return {"reply": "\n".join(replies), "updated": True, "project": info}
    reply, nxt = finish(msg.content)
    return {"reply": reply or "답변을 만들지 못했어요. 다시 말씀해 주세요.", "next": nxt if reply else [], "updated": False, "project": info}


# ---------- 대화 저장 (이전 대화 목록) ----------
MAX_CHATS = 100          # 한 사람이 저장할 수 있는 대화 수 (넘으면 가장 오래된 것부터 지워요)
MAX_SAVED_MSGS = 60      # 대화 하나에 저장하는 말풍선 수
MAX_SAVED_TEXT = 4000    # 말풍선 하나의 글자 수
MAX_SAVED_DATA = 20000   # 카드 내용 하나의 크기


def clean_saved(messages):
    """저장할 말풍선만 골라요. 안내 말풍선(plain)은 저장하지 않고, 너무 긴 것은 잘라요."""
    out = []
    for m in (messages or [])[-MAX_SAVED_MSGS:]:
        if m.plain:
            continue
        item = {"sender": "user" if m.sender == "user" else "ai", "text": (m.text or "")[:MAX_SAVED_TEXT]}
        if m.tag:
            item["tag"] = m.tag[:100]
        if m.kind:
            item["kind"] = m.kind[:30]
        if m.data is not None and len(json.dumps(m.data, ensure_ascii=False)) <= MAX_SAVED_DATA:
            item["data"] = m.data
        if item["text"].strip() or "data" in item:
            out.append(item)
    return out


def chat_title(msgs):
    """목록에 보일 제목: 내가 처음 한 질문 (40자까지)."""
    for m in msgs:
        if m["sender"] == "user" and m["text"].strip():
            return " ".join(m["text"].split())[:40]
    return "새 대화"


def load_msgs(text):
    try:
        data = json.loads(text) if text else []
    except (ValueError, TypeError):
        data = []
    return data if isinstance(data, list) else []


def my_chat(db, chat_id, user):
    chat = db.get(TutorChat, chat_id)
    if not chat or chat.user_id != user.id:      # 남의 대화는 없는 것처럼 대해요
        raise HTTPException(status_code=404, detail="대화를 찾을 수 없어요.")
    return chat


@router.get("/chats")
def list_chats(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """내 이전 대화 목록 (최근에 이야기한 순서)."""
    rows = (db.query(TutorChat).filter_by(user_id=user.id)
            .order_by(TutorChat.updated_at.desc()).limit(MAX_CHATS).all())
    ids = {c.project_id for c in rows if c.project_id}
    ideas = {p.id: p.idea for p in db.query(Project).filter(Project.id.in_(ids)).all()} if ids else {}
    return {"chats": [{
        "id": c.id, "title": c.title or "새 대화", "project_id": c.project_id,
        "idea": ideas.get(c.project_id, ""),
        "updated_at": c.updated_at.strftime("%Y-%m-%d %H:%M") if c.updated_at else "",
        "count": len(load_msgs(c.messages)),
    } for c in rows]}


@router.get("/chats/{chat_id}")
def get_chat(chat_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    chat = my_chat(db, chat_id, user)
    return {"id": chat.id, "project_id": chat.project_id, "title": chat.title,
            "messages": load_msgs(chat.messages)}


@router.put("/chats")
def save_chat(req: ChatSave, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """대화를 저장해요. id 가 없으면 새 대화로, 있으면 그 대화를 덮어써요."""
    msgs = clean_saved(req.messages)
    if not any(m["sender"] == "user" for m in msgs):      # 내가 한 말이 없으면 저장할 게 없어요
        return {"id": req.id}
    pid = req.project_id if req.project_id and my_project(db, req.project_id, user) else None
    chat = db.get(TutorChat, req.id) if req.id else None
    if chat and chat.user_id != user.id:                  # 남의 대화는 건드리지 않고 새로 만들어요
        chat = None
    if not chat:
        chat = TutorChat(user_id=user.id)
        db.add(chat)
    chat.project_id = pid
    chat.title = (req.title or "").strip()[:60] or chat_title(msgs)
    chat.messages = json.dumps(msgs, ensure_ascii=False)
    chat.updated_at = datetime.now()
    db.commit()
    # 너무 많이 쌓이면 가장 오래된 대화부터 지워요
    old = (db.query(TutorChat).filter_by(user_id=user.id)
           .order_by(TutorChat.updated_at.desc()).offset(MAX_CHATS).all())
    for c in old:
        db.delete(c)
    if old:
        db.commit()
    return {"id": chat.id}


@router.delete("/chats/{chat_id}")
def delete_chat(chat_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    chat = my_chat(db, chat_id, user)
    db.delete(chat)
    db.commit()
    return {"ok": True}