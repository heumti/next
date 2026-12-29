# 스토리북 스튜디오 (`app-01`)

## 1. 서비스 개요

사용자가 작성한 짧은 초안과 지역·시간·참고 정보를 바탕으로 **3단계 자동 스토리 확장**, **트리 구조 및 1:1 문장 비교 편집**, **영문 프롬프트 자동 번역 및 맞춤 삽화 이미지 생성**, **로컬 파일 내보내기**를 지원하는 창작 스토리북 서비스입니다.

- **서비스 슬롯 / 경로**: `app-01` / `/apps/app-01`
- **카테고리**: 그림
- **독립 DB**: `backend/service_dbs/story_tree.db`
- **지원 AI 모델 슬롯**: `text` (스토리 확장·편집·영문 번역), `image` (삽화 이미지 생성)

---

## 실제 화면

![스토리북 스튜디오 실제 화면](./screenshots/app-01.png)

---

## 2. 구조

```text
backend/app/ai_modules/story_tree/
├── handler.py      # /api/ai-apps/app-01/run 액션 라우팅 및 프로젝트/노드 CRUD
├── ai_engine.py    # 3단계 자동 확장, 문장 편집, 영문 번역 및 이미지 생성 엔진
├── db.py           # story_tree.db 독립 SQLite 연결 및 테이블 정의
└── schemas.py      # 요청·응답 데이터 스키마

frontend/src/ai_apps/StoryTreeApp/
├── index.jsx               # 메인 작업 화면 (제목·설정 토글·단계 전환)
├── api.js                  # /api/ai-apps/app-01/run 호출 래퍼
├── DraftInputStep.jsx      # 초안·지역·시간·참고 정보 입력 단계
├── AutoStoryStageView.jsx  # 3단계 자동 확장 결과 뷰
├── StoryTreeView.jsx       # 분기 스토리 트리 탐색 뷰
├── SideBySideEditor.jsx    # 원문·수정본 1:1 비교 편집기
├── NodeEditorPanel.jsx     # 노드 편집 및 삽화 생성 패널
├── ReferenceInfoPanel.jsx  # 지역·시간·참고 정보 관리 패널
├── AiGenerationProgress.jsx# 생성 진행 상태 표시
└── StoryExportModal.jsx    # 로컬 파일 저장/내보내기 모달
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | OpenAI 텍스트·이미지 생성 키 | 필수 (플레이스홀더 불가) |
| `OPENAI_DEFAULT_MODEL` / `OPENAI_STORY_MODEL` | 스토리 확장용 텍스트 모델 | `gpt-6-luna` (미지정 시 기본 모델) |
| `OPENAI_IMAGE_MODEL` | 삽화 생성 기본 이미지 모델 | `gpt-image-2.5-flare` |
| `NVIDIA_API_KEY` / `NVIDIA_IMAGE_MODEL` | NVIDIA NIM 사용 시 키·이미지 모델 | `black-forest-labs/flux-3-image-klein` |
| `CUSTOM_AI_BASE_URL` / `CUSTOM_AI_STORY_MODEL` / `CUSTOM_AI_IMAGE_MODEL` | 커스텀 API 사용 시 엔드포인트·모델 | `solar-open-100b` / `Qwen-Image` |
| `OPENAI_MOCK_MODE` | 모의(Mock) 모드 여부 | 테스트 시 `true`, 운영 시 `false` |
| `SERVICE_DB_DIR` | 서비스 DB 저장 디렉터리 | 기본 `backend/service_dbs` |

### 기타 설정
- 상단 헤더 **`Model 설정`** 모달에서 `스토리북 스튜디오`의 `text` 모델과 `image` 모델을 각각 독립적으로 변경할 수 있습니다.
- 앱 화면 우측 상단 **`설정`** 버튼을 누르면 현재 적용된 공급자·모델 및 DB 정보를 확인할 수 있습니다.

---

## 4. 주요 구현내용

- **3단계 자동 스토리 확장**: 초안과 배경 정보(지역·시간·참고 메모)를 조합해 단계별로 분량과 묘사를 확장합니다.
- **트리 구조 및 1:1 비교 편집**: 분기별 스토리 노드를 관리하고, 이전 문장과 수정 문장을 나란히 비교하며 세부 수정할 수 있습니다.
- **맞춤 삽화 생성 파이프라인**: 한국어 장면 묘사를 영문 이미지 프롬프트로 자동 번역한 뒤, 선택된 공급자(OpenAI / NVIDIA GenAI / Custom)의 이미지 모델로 삽화를 생성합니다.
- **로컬 내보내기**: 완성된 스토리와 삽화를 사용자 로컬 파일로 저장할 수 있습니다.
- **독립 DB 격리**: `story_tree.db`에 사용자별(`user_id`) 프로젝트와 노드를 저장해 포털 코어 DB(`app.db`)와 물리적으로 분리됩니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 1) 백엔드 실행
Set-Location backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000

# 2) 프론트엔드 실행 (새 터미널)
Set-Location frontend
npm run dev
```
- 포털(`http://localhost:5173`) 로그인 후 **그림** 카테고리에서 **스토리북 스튜디오**를 클릭해 실행합니다.
- 단위 테스트: `Set-Location backend; ..\.venv\Scripts\python.exe -m pytest tests/test_story_tree.py -v`

### 실행 시 주의할 점
- 삽화 생성과 3단계 확장은 외부 텍스트/이미지 API를 호출하므로 `OPENAI_MOCK_MODE=false` 환경에서는 API 비용과 응답 지연(수 초~수십 초)이 발생할 수 있습니다.
- Custom 공급자 사용 시 스토리 확장 기본 모델은 `solar-open-100b`로 매핑되므로 로컬/커스텀 서버에 해당 모델이 로드되어 있거나 `Model 설정`에서 사용 가능한 모델로 변경해야 합니다.
