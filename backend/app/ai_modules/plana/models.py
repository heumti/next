import json
from datetime import datetime

from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean
from app.ai_modules.plana.db import PlanaBase as Base

# 결재란 기본 칸 (AI 가 정하지 못했을 때 쓰는 일반적인 직책)
DEFAULT_APPROVERS = ["담당", "팀장", "본부장", "임원"]

# 현황 분석의 핵심 요약 칸 이름
SUMMARY_KEYS = ("goal", "effect", "period")

# 추진 일정 한 줄의 진행 상태 (예정 / 진행 중 / 완료)
SCHEDULE_STATUS = ("todo", "doing", "done")

# 담당자 문서 (추진 체계) 한도 - routers/projects.py, 화면(TeamSheet.jsx)과 같아야 해요
MAX_TEAM = 20          # 담당자 수
MAX_RR_ROWS = 20       # 역할 분담표 업무 줄 수
MAX_COMM_ROWS = 20     # 소통 계획 줄 수
MAX_ASSIGN = 60        # 일정별 담당 (추진 일정 줄 수와 같아요)
TEAM_FIELDS = (("name", 20), ("dept", 30), ("rank", 20), ("role", 30), ("task", 100), ("phone", 30))
COMM_FIELDS = (("kind", 30), ("cycle", 30), ("target", 30), ("content", 200))
RR_TASK_LEN = 50       # 역할 분담표 업무 이름
RR_CELL_LEN = 20       # 역할 분담표 칸 한 개
ASSIGN_LEN = 20        # 일정 한 줄의 담당자 이름


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    email = Column(String(255), unique=True, index=True)
    name = Column(String(100))
    password_hash = Column(String(255), nullable=True)   # 간편 로그인 계정은 비어 있음
    provider = Column(String(20), default="email")       # email / google / kakao / naver
    provider_id = Column(String(255), nullable=True)


class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True)
    idea = Column(String(255))
    overview = Column(Text)
    market_analysis = Column(Text)
    schedule = Column(Text)
    expected_effect = Column(Text)
    team = Column(Text, default="")           # 팀원 역할 목록
    user_id = Column(Integer, nullable=True)  # 이 기획서를 만든 사람
    category = Column(String(50), default="")    # (이제 쓰지 않아요. 예전 기획서 때문에 칸만 남겨 둬요)
    department = Column(String(50), default="")  # (이제 쓰지 않아요. 칸만 남겨 둬요)
    created_at = Column(DateTime, default=datetime.now)   # 작성일 (새 기획서는 자동으로 들어가고, 직접 고칠 수도 있어요)
    org_info = Column(Text, default="")       # 문서 정보 (회사명·작성부서·작성자·결재란·핵심 요약·문서번호·일정 정보·담당자 문서) 를 JSON 글자로 저장


class TutorChat(Base):
    """AI Tutor 대화 한 묶음 (이전 대화 목록에 쓰여요). 말풍선들은 JSON 글자로 저장해요."""
    __tablename__ = "tutor_chats"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, index=True)                 # 누구의 대화인지
    project_id = Column(Integer, index=True, nullable=True)   # 어느 기획서 얘기였는지
    title = Column(String(120), default="")               # 목록에 보이는 제목 (첫 질문)
    messages = Column(Text, default="[]")                 # 말풍선 목록 (JSON)
    created_at = Column(DateTime, default=datetime.now)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now)


class PlanAnalysis(Base):
    """AI 가 기획서를 자동으로 읽고 정리한 결과 (기획서 하나에 하나). 같은 내용이면 다시 읽지 않아요."""
    __tablename__ = "plan_analysis"
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, unique=True, index=True)  # 어느 기획서인지
    content_hash = Column(String(64), default="")          # 읽을 때의 기획서 내용 지문 (바뀌었는지 비교해요)
    items = Column(Text, default="[]")                     # 알림 목록 (JSON)
    dismissed = Column(Text, default="[]")                 # 사용자가 [무시]한 알림 번호들 (JSON)
    seen = Column(Boolean, default=False)                  # 서랍에서 이미 봤는지 (배지 숫자에 써요)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now)


def clean_date(value):
    """YYYY-MM-DD 모양이면 그대로, 아니면 빈 글자로 돌려줘요."""
    text = str(value or "").strip()
    try:
        datetime.strptime(text, "%Y-%m-%d")
        return text
    except ValueError:
        return ""


def clean_members(value):
    """담당자 명단. 아직 한 번도 저장하지 않았으면 None, 저장했으면 목록(비어 있을 수도 있어요)."""
    if not isinstance(value, list):
        return None
    out = []
    for m in value[:MAX_TEAM]:
        if isinstance(m, dict):
            out.append({k: str(m.get(k) or "").strip()[:n] for k, n in TEAM_FIELDS})
    return out


def clean_rr(value):
    """역할 분담표: [{task, cells:[칸 글자…]}]. 칸은 담당자 순서와 같아요."""
    if not isinstance(value, list):
        return []
    out = []
    for r in value[:MAX_RR_ROWS]:
        if not isinstance(r, dict):
            continue
        cells = r.get("cells")
        cells = cells if isinstance(cells, list) else []
        out.append({"task": str(r.get("task") or "").strip()[:RR_TASK_LEN],
                    "cells": [str(c or "").strip()[:RR_CELL_LEN] for c in cells[:MAX_TEAM]]})
    return out


def clean_comm(value):
    """소통 계획: [{kind, cycle, target, content}]"""
    if not isinstance(value, list):
        return []
    out = []
    for r in value[:MAX_COMM_ROWS]:
        if isinstance(r, dict):
            out.append({k: str(r.get(k) or "").strip()[:n] for k, n in COMM_FIELDS})
    return out


def clean_assign(value):
    """일정 줄마다 맡은 담당자 이름 (추진 일정 줄 순서와 같아요)."""
    if not isinstance(value, list):
        return []
    return [str(a or "").strip()[:ASSIGN_LEN] for a in value[:MAX_ASSIGN]]


# 문서 모양 (항목 이름·순서, 번호 모양, 결재란, 정보표 등). 화면이 만든 글을 안전하게 정리해서 저장해요
LAYOUT_DOCS = ("plan", "ana", "sch", "team")   # 기획 노트 / 현황 분석 / 추진 일정 / 담당자
LAYOUT_MAX_JSON = 12000                        # 문서 하나의 모양 글자 수 한도


def _clean_layout_value(v, depth=0):
    """글자(600자까지)·숫자·참/거짓·목록·사전만 남겨요. 너무 깊거나 긴 것은 잘라요."""
    if isinstance(v, bool) or v is None:
        return v
    if isinstance(v, (int, float)):
        return v
    if isinstance(v, str):
        return v[:600]
    if depth >= 4:
        return None
    if isinstance(v, list):
        return [_clean_layout_value(x, depth + 1) for x in v[:40]]
    if isinstance(v, dict):
        return {str(k)[:20]: _clean_layout_value(x, depth + 1) for k, x in list(v.items())[:30]}
    return None


def clean_layouts(value):
    """{문서 종류: 모양} 을 정리해요. 모르는 문서 종류·너무 큰 모양은 버려요."""
    if not isinstance(value, dict):
        return {}
    out = {}
    for doc in LAYOUT_DOCS:
        v = value.get(doc)
        if not isinstance(v, dict):
            continue
        v = _clean_layout_value(v)
        if len(json.dumps(v, ensure_ascii=False)) <= LAYOUT_MAX_JSON:
            out[doc] = v
    return out


def load_org(text):
    """저장된 문서 정보를 읽어요. 비어 있거나 깨져 있어도 항상 같은 모양으로 돌려줘요."""
    try:
        data = json.loads(text) if text else {}
    except (ValueError, TypeError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    approvers = data.get("approvers")
    if not isinstance(approvers, list):
        approvers = []
    approvers = [str(a).strip() for a in approvers if str(a).strip()][:6]

    # 현황 분석의 핵심 요약 (비어 있으면 화면에서 기획서 내용으로 자동 문장을 만들어요)
    summary = data.get("summary")
    if not isinstance(summary, dict):
        summary = {}
    summary = {k: str(summary.get(k) or "").strip()[:500] for k in SUMMARY_KEYS}

    # 추진 일정: 줄마다 진행 상태 (모르는 값은 '예정'으로 봐요)
    status = data.get("sch_status")
    if not isinstance(status, list):
        status = []
    status = [s if s in SCHEDULE_STATUS else "todo" for s in status][:60]

    return {
        "company": str(data.get("company") or "").strip(),
        "dept": str(data.get("dept") or "").strip(),
        "author": str(data.get("author") or "").strip(),
        "approvers": approvers or list(DEFAULT_APPROVERS),
        "summary": summary,
        # 문서번호 (비어 있으면 화면에서 자동 번호를 만들어요)
        "doc_no": str(data.get("doc_no") or "").strip()[:30],          # 기획 노트 문서번호
        "ana_doc_no": str(data.get("ana_doc_no") or "").strip()[:30],  # 현황 분석 문서번호
        "sch_doc_no": str(data.get("sch_doc_no") or "").strip()[:30],  # 추진 일정 문서번호
        # 추진 일정 정보 (시작일·종료일은 비어 있을 수 있어요. 비우면 날짜 표시를 숨기거나 자동 계산해요)
        "sch_start": clean_date(data.get("sch_start")),
        "sch_end": clean_date(data.get("sch_end")),
        "sch_status": status,                                          # 줄별 진행 상태 (todo / doing / done)
        # 담당자 문서 (추진 체계)
        "team_doc_no": str(data.get("team_doc_no") or "").strip()[:30],   # 담당자 문서번호
        "team_members": clean_members(data.get("team_members")),         # 담당자 명단 (None = 아직 저장한 적 없음)
        "team_assign": clean_assign(data.get("team_assign")),            # 일정별 담당자 이름
        "team_rr": clean_rr(data.get("team_rr")),                        # 역할 분담표
        "team_comm": clean_comm(data.get("team_comm")),                  # 소통 계획
        "layouts": clean_layouts(data.get("layouts")),                   # 문서 모양 (항목 이름·순서·번호 모양·결재란 등)
    }


def to_dict(p):
    return {"id": p.id, "idea": p.idea, "overview": p.overview,
            "market_analysis": p.market_analysis, "schedule": p.schedule,
            "expected_effect": p.expected_effect, "team": p.team or "",
            "created_at": p.created_at.strftime("%Y-%m-%d") if p.created_at else "",
            "org": load_org(p.org_info)}


def user_dict(u):
    return {"id": u.id, "name": u.name, "email": u.email, "provider": u.provider or "email"}