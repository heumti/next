# PLANA (`app-16`)

## 1. 서비스 개요

회사 업무 기획서 작성(개요·현황 분석·추진 일정·담당자/팀원 관리), A4 문서 레이아웃 편집(최대 5장), **AI Tutor**(대화·방향 후보·결재자 질문·막힐 곳·단계 로드맵 카드·자동 점검 알림), **문장 다듬기(맞춤법·띄어쓰기·문체)**, **PDF 및 Word(.docx) 내보내기**를 지원하는 업무 기획서 작성 서비스입니다.

- **서비스 슬롯 / 경로**: `app-16` / `/apps/app-16`
- **카테고리**: 일상생활, 역량강화
- **독립 DB**: `backend/service_dbs/plana.db`
- **지원 AI 모델 슬롯**: `text` (기획서 초안 생성, AI Tutor 상담·도우미·자동 분석, 문장 다듬기)

---

## 실제 화면

![PLANA 실제 화면](./screenshots/app-16.png)

---

## 2. 구조

```text
backend/app/ai_modules/plana/
├── router.py          # /api/plana/* 통합 라우터 (main.py 등록)
├── db.py              # plana.db 독립 SQLite 연결 및 테이블 자동 마이그레이션
├── ai_runtime.py      # 포털 Model 설정(OpenAI/NVIDIA/Custom) 및 OPENAI_MOCK_MODE 연동 브리지
├── models.py          # Project, TutorChat, PlanAnalysis 테이블 (user_id별 격리)
├── schemas.py         # 요청·응답 스키마
├── rag.py             # knowledge/*.txt 문단 기반 간단 RAG 검색
├── knowledge/         # guide_common.txt 참고 기획 가이드 자료
├── projects.py        # /api/plana/projects (생성·다듬기·목록·조회·수정·삭제)
├── tutor.py           # /api/plana/tutor (대화·도구 호출·이전 대화 저장/관리)
├── tutor_assist.py    # /api/plana/tutor/assist (방향·결재자 질문·막힐 곳·로드맵 카드)
├── tutor_analysis.py  # /api/plana/tutor/analysis (규칙 + AI 자동 점검 알림)
└── handler.py         # /api/ai-apps/app-16/run 포털 레지스트리 진입점

frontend/src/ai_apps/PlanaApp/
├── index.jsx          # 포털 AuthContext 연동 및 PlanaProvider 래퍼
├── store.jsx          # 경량 React Context 상태 관리 (activeMenu, currentProject, chat)
├── config.js / utils.js / polish.js / savepdf.js / saveWord.js
├── pages/             # Home.jsx, Planner.jsx
└── components/        # DocumentSheet, AnalysisSheet, ScheduleSheet, TeamSheet, TutorDrawer, PolishDrawer, PrintReport 등
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 기획서 생성·AI Tutor·다듬기 API 키 | 필수 (NVIDIA/Custom 선택 시 해당 공급자 키 사용) |
| `PLANA_DATABASE_URL` | 전용 DB URL 개별 지정 | 미지정 시 `SERVICE_DB_DIR/plana.db` |
| `OPENAI_MOCK_MODE` | 모의(Mock) 모드 여부 | `true` 시 API 호출 없이 테스트 응답 및 규칙 점검 동작 |

### 기타 설정
- 상단 헤더 **`Model 설정`** 모달에서 `PLANA`의 텍스트 모델과 공급자(`OpenAI`, `NVIDIA`, `Custom`)를 자유롭게 변경할 수 있습니다.
- 포털 JWT 로그인 계정의 `user_id` 기준으로 기획서와 AI Tutor 대화 기록이 사용자별로 완전 격리됩니다.

---

## 4. 주요 구현내용

- **4종 업무 기획 문서 통합 관리**: 개요(기획 노트), 현황 분석, 추진 일정, 담당자(팀원·R&R·소통 계획)를 한 프로젝트에서 편집하고 A4 페이지 단위로 미리 봅니다.
- **AI Tutor & 도우미 카드**: 현재 열려 있는 기획서를 근거로 상담하고, 일정/담당자 수정 도구 호출, 방향 후보·결재자 질문·막힐 곳·로드맵 카드, 이전 대화 저장 기능을 제공합니다.
- **자동 분석 알림 & 일일 비용 보호**: 규칙 기반 점검은 무료로 실행되며, AI 자동 분석(하루 30회)과 AI 도우미 카드(하루 100회)에 일일 한도가 적용됩니다.
- **PDF & Word(.docx) 내보내기**: `html2canvas-pro` + `jspdf`로 A4 PDF를 저장하고, `docx`로 맑은 고딕 기반 Word 문서를 내려받을 수 있습니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [일상생활] 또는 [역량강화] → [PLANA]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_plana.py -v
```

### 실행 시 주의할 점
- PDF/Word 내보내기를 위해 `frontend/package.json`에 `docx`, `html2canvas-pro`, `jspdf` 패키지가 설치되어 있어야 합니다(`npm install`).
- 기획서 자동 생성·다듬기·AI Tutor는 JSON/도구 호출을 사용하므로 `Model 설정`에서 JSON 출력과 도구 호출을 지원하는 모델을 사용하는 것을 권장합니다.
