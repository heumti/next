# 몬스터 디펜스 (`app-07`)

## 1. 서비스 개요

총병·경화병·중화병·포병 삼각 대형 스쿼드를 좌우로 조작해 아래로 진격하는 몬스터 군단과 파괴 가능한 장애물(바위·통나무)·물웅덩이·보물 상자를 상대하는 웨이브 전투 디펜스 게임입니다. 스테이지 클리어 후 **AI가 전투 결과와 사용자 커스터마이징 옵션(적 수·레벨·아이템·Comment)에 맞춰 다음 스테이지를 동적 생성**합니다.

- **서비스 슬롯 / 경로**: `app-07` / `/apps/app-07`
- **카테고리**: 게임
- **독립 DB**: `backend/service_dbs/squad_defense.db`
- **지원 AI 모델 슬롯**: `text` (AI 다음 전투 스테이지 웨이브 설계)

---

## 2. 구조

```text
backend/app/ai_modules/squad_defense/
├── handler.py      # get_state / record_result / generate_next_stage / select_stage 액션 처리
├── stages.py       # 기본 오프라인 스테이지 프리셋 및 무기·병과 규칙
├── ai_generator.py # 전투 결과 + 사용자 옵션 기반 LLM 다음 스테이지 생성 및 안전 클램핑
└── db.py           # squad_defense.db (스테이지·플레이 기록 저장)

frontend/src/ai_apps/SquadDefenseApp/
├── index.jsx       # HTML5 Canvas 실시간 전투 루프, 게임 시작/오버 오버레이, AI 다음판 설정 모달
├── sprites.js      # 아군 병과·몬스터·장애물·보물상자 스프라이트 렌더링
└── api.js          # /api/ai-apps/app-07/run 호출 래퍼
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | AI 다음 스테이지 생성용 API 키 | 필수 (오프라인 프리셋 플레이는 AI 호출 없음) |
| `OPENAI_BATTLE_MODEL` | 몬스터 디펜스 전용 텍스트 모델 | 비우면 `OPENAI_DEFAULT_MODEL` 사용 |
| `SQUAD_DEFENSE_DATABASE_URL` | 전용 DB URL 개별 지정 | 미지정 시 `SERVICE_DB_DIR/squad_defense.db` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

---

## 4. 주요 구현내용

- **시작·게임오버 흐름 제어**: 앱 진입 시 즉시 시작되지 않고 **Game Start** 버튼으로 전투를 시작하며, Game Over 시 첫 화면(Game Start 대기 화면)으로 돌아가거나 재도전할 수 있습니다.
- **실시간 스쿼드 전투 & 보물 상자**:
  - 적군은 항상 직선 아래 방향으로 진격합니다.
  - 보물 상자를 타격·파괴하면 아군 병력 증감(`+N` / `×N`) 또는 경화병·중화병·포병 무기가 즉시 적용됩니다.
  - 웨이브 종료 시 생존 아군(`squadCount > 0`)이 남아 있으면 클리어 판정됩니다.
- **AI 다음 스테이지 생성 규칙**:
  - 직전 전투 결과(클리어 여부, 잔여 아군 수, 처치율)와 사용자 선택 옵션(적 수·체력/레벨·아이템 빈도·자유 Comment)을 LLM에 전달해 다음 웨이브의 적 배치·장애물·보물 상자 구성을 JSON으로 생성합니다.
  - 생성된 수치는 백엔드에서 게임 밸런스 허용 범위로 자동 검증·보정됩니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [게임] 카테고리 → [몬스터 디펜스]
# 조작: 마우스 이동/드래그 또는 키보드 좌우 화살표(←/→, A/D)
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_squad_defense.py -v
```

### 실행 시 주의할 점
- 기본 스테이지 플레이 자체는 브라우저 캔버스에서 동작해 AI 호출 비용이 발생하지 않으며, **AI 다음 스테이지 생성** 버튼을 누를 때만 LLM API가 1회 호출됩니다.
- 60fps 캔버스 렌더링을 사용하므로 최신 Chrome/Edge 브라우저에서 플레이하는 것을 권장합니다.
