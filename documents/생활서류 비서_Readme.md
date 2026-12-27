# 생활서류 비서 (`app-17`)

## 1. 서비스 개요

건강보험 고지서·세금·공공 안내문 등의 **PDF 또는 텍스트 서류를 업로드하면 AI와 규칙 기반 검증기가 함께 분석**해 핵심 요약, **받는 돈(지원금·환급금) / 내는 돈(납부금) / 확인 필요 금액 분류**, **확정 기한·마감 시각·D-Day**, **필요 서류 및 처리 절차**, **할 일 체크리스트**, **서류 기반 RAG 챗봇**을 제공하는 생활 서류 관리 서비스입니다.

- **서비스 슬롯 / 경로**: `app-17` / `/apps/app-17`
- **카테고리**: 일상생활
- **독립 DB**: 사용자별 물리 격리 SQLite (`backend/service_dbs/life_doc/user_{user_id}.db`)
- **지원 AI 모델 슬롯**: `text` (서류 분석·챗봇), `embedding` (서류 원문 및 안내 지식 검색 임베딩)

---

## 실제 화면

![생활서류 비서 실제 화면](./screenshots/app-17.png)

---

## 2. 구조

```text
backend/app/ai_modules/life_doc/
├── router.py             # /api/life-doc/* 라우터 (JWT 인증 + 사용자별 DB 격리 + Model 설정 바인딩)
├── db.py                 # 사용자별 독립 SQLite DB (documents, tasks, chunks, knowledge_chunks, messages)
├── ai_service.py         # 포털 Model 설정(OpenAI/NVIDIA/Custom) 및 OPENAI_MOCK_MODE 연동 REST 클라이언트
├── document_analyzer.py  # AI 분석 + 원문 근거 검증(cross_check) + 규칙 기반 폴백
├── document_rules.py     # 금액 분류, 날짜·시각 역할, 확정 기한 판단(deadline_confirmed/task_due_unsure)
├── document_search.py    # 서류 원문 및 knowledge/*.txt 벡터/한글 2-gram 하이브리드 RAG 검색
├── chat_service.py       # 서류 질문 응답 + Tool Calling (할 일 체크/기한 수정 연동)
├── money_plan.py         # 금액·납부 합계 정리 로직
├── text_extractor.py     # PDF(pypdf) / TXT 텍스트 추출 (최대 5MB)
├── safe_log.py           # 민감정보·원문·키 마스킹 로깅
├── knowledge/            # 건강보험 정산 분할납부 등 일반 안내 지식 문서
└── handler.py            # /api/ai-apps/app-17/run 포털 레지스트리 진입점

frontend/src/ai_apps/LifeDocApp/
├── index.jsx             # Redux Provider 래퍼
├── App.jsx               # 서류함 + 분석 결과 / 할 일 관리 탭 메인 화면
├── api.js                # 포털 apiClient 기반 /api/life-doc/* 호출 래퍼
├── store/                # Redux Toolkit appSlice (비동기 응답 경합 방지)
├── utils/display.js      # 합계·확정 기한·진행률 화면 표시 규칙
└── components/           # UploadPanel, DocumentList, AnalysisView, TaskBoard, TaskItem, ChatPanel, DdayBadge
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 서류 분석·챗봇·임베딩용 API 키 | 미설정/실패 시 규칙 기반 분석·한글 2-gram 검색으로 자동 폴백 |
| `LIFE_DOC_DB_DIR` | 사용자별 SQLite DB 저장 폴더 | 미지정 시 `SERVICE_DB_DIR/life_doc` |
| `LIFE_DOC_KNOWLEDGE_DIR` | 안내 지식 문서 폴더 | 미지정 시 `backend/app/ai_modules/life_doc/knowledge` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | `true` 시 외부 AI 호출 없이 규칙 기반 분석·로컬 검색으로 동작 |

### 기타 설정
- 상단 헤더 **`Model 설정`**에서 `생활서류 비서`의 `text` 모델과 `embedding` 모델을 각각 변경할 수 있습니다.
- PDF 업로드를 위해 `backend/requirements.txt`에 `pypdf>=4.0`이 포함되어 있어야 합니다.

---

## 4. 주요 구현내용

- **AI 분석 + 원문 근거 코드 검증**: AI가 추출한 기한·금액·필요서류·할 일의 근거(`evidence`)를 원문과 코드로 대조 검증(`verified`)하고, 근거 없는 항목이나 불확실한 연도는 `확인 필요`로 분리 표시합니다.
- **정확한 D-Day 및 마감 시각 관리**: 한국 시간(KST) 기준으로 확정된 기한과 마감 시각(`HH:MM`)을 계산해 서류함 배지·할 일 관리 탭·챗봇에 동일한 기준을 적용합니다.
- **서류 기반 RAG 챗봇**: 업로드한 서류 원문과 `knowledge/` 일반 안내 자료를 구분해 답변하며, 대화로 할 일 완료 체크나 기한 수정도 바로 반영할 수 있습니다.
- **사용자별 DB 물리 격리**: 포털 로그인 계정의 `user_id`별로 별도 SQLite 파일(`user_{id}.db`)에 저장되어 개인 고지서·안내문이 다른 사용자와 절대 섞이지 않습니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [일상생활] 카테고리 → [생활서류 비서]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_life_doc.py -v
```

### 실행 시 주의할 점
- 업로드 가능한 파일은 **5MB 이하의 PDF 또는 TXT**이며, 스캔 이미지 전용 PDF(텍스트 레이어 없음)는 텍스트 추출이 제한될 수 있습니다.
- 외부 AI 호출이 비활성화(`OPENAI_MOCK_MODE=true`)되거나 실패하더라도 규칙 기반 분석기와 한글 2-gram 원문 검색으로 정상 동작합니다.
