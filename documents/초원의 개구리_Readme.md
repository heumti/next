# 초원의 개구리 (`app-08`)

## 1. 서비스 개요

20×20 이상의 초원 격자 맵에서 개구리가 **기존 물길과 3초간 유지되는 임시 물 흔적(최대 10칸 이동 제한)**을 활용해 고속 순찰하는 코브라를 피해 제한시간 내 모든 먹이를 사냥하는 아케이드 퍼즐 게임입니다. 오프라인 11개 난이도 프리셋과 **AI 맞춤형 다음 스테이지 생성**을 지원합니다.

- **서비스 슬롯 / 경로**: `app-08` / `/apps/app-08`
- **카테고리**: 게임
- **독립 DB**: `backend/service_dbs/aqua_quest.db`
- **지원 AI 모델 슬롯**: `text` (AI 다음 스테이지 맵·난이도 생성)

---

## 실제 화면

![초원의 개구리 실제 화면](./screenshots/app-08.png)

---

## 2. 구조

```text
backend/app/ai_modules/aqua_quest/
├── handler.py      # get_state / record_result / generate_next_stage / select_stage
├── stages.py       # 오프라인 11단계 프리셋 맵(초원·물길·장애물·코브라·먹이 배치)
├── ai_generator.py # 직전 클리어 난이도/게임오버 + 사용자 커스텀 옵션 기반 LLM 맵 생성
└── db.py           # aqua_quest.db (스테이지 및 플레이 기록 저장)

frontend/src/ai_apps/AquaQuestApp/
├── index.jsx       # 게임 루프, 시작/게임오버 화면, 방향키·터치 조작, AI 스테이지 생성 옵션
├── sprites.js      # 개구리·코브라·먹이·물길·장애물 캔버스 그래픽
├── GameIcons.jsx   # 게임 UI 아이콘
└── api.js          # /api/ai-apps/app-08/run 호출 래퍼
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | AI 다음 스테이지 생성용 API 키 | 필수 (오프라인 11단계 플레이는 AI 미호출) |
| `OPENAI_GAME_MODEL` | 초원의 개구리 전용 텍스트 모델 | 비우면 `OPENAI_DEFAULT_MODEL` 사용 |
| `AQUA_QUEST_DATABASE_URL` | 전용 DB URL 개별 지정 | 미지정 시 `SERVICE_DB_DIR/aqua_quest.db` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

---

## 4. 주요 구현내용

- **물길·임시 물 흔적 메커니즘**: 개구리는 물길 위에서는 자유롭게 이동하고, 초원 위에서는 3초간 유지되는 임시 물 흔적을 남기며 최대 10칸까지만 연속 이동할 수 있어 전략적인 경로 설계가 필요합니다.
- **시작·게임오버 화면 흐름**: 진입 시 즉시 게임이 시작되지 않고 **Game Start** 클릭 시 시작하며, Game Over 시 첫 화면(Game Start 대기)으로 복귀하거나 재시도할 수 있습니다.
- **AI 적응형 스테이지 생성**: 직전 판 결과(쉬운 클리어/보통/어려운 클리어/게임오버)와 사용자 지정 옵션(적 수·장애물 수/크기·먹이 수·Comment)을 반영해 도달 가능한 유효 맵을 생성합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [게임] 카테고리 → [초원의 개구리]
# 조작: 방향키(↑↓←→) 또는 WASD
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_aqua_quest.py -v
```

### 실행 시 주의할 점
- 오프라인 11개 프리셋은 외부 API 호출 없이 즉시 플레이 가능하며, AI 다음 스테이지 생성 시에만 LLM API가 호출됩니다.
- 방향키 입력이 페이지 스크롤과 겹치지 않도록 게임 영역 포커스 상태에서 플레이하세요.
