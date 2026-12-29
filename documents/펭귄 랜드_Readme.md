# 펭귄 랜드 (`next-penguin-land`)

## 1. 개요
얼음 동굴 속 황금 알을 깨뜨리지 않고 바닥의 둥지(`GOAL`)까지 안전하게 옮기는 **8스테이지 HD 레트로 퍼즐 액션 게임**입니다. (기존 `app-07` 몬스터 디펜스를 대체)

- **서비스 슬롯 / 경로**: `next-penguin-land` / `/apps/next-penguin-land`
- **카테고리**: `게임`
- **독립 DB**: `backend/service_dbs/next_penguin_land.db` (최고 점수, 최고 스테이지, 클리어 목록, 플레이 횟수)
- **외부 AI 모델**: 클리어/실패 후 **AI 맞춤 스테이지 생성** 요청 시에만 활성 LLM을 호출하며, `OPENAI_MOCK_MODE=true` 또는 호출 실패 시 결정론적 절차 생성으로 안전하게 폴백합니다.

## 실제 화면

![펭귄 랜드 실제 화면](./screenshots/next-penguin-land.png)

---

## 2. 디렉토리 구조
```text
backend/app/ai_modules/penguin_land/
├── __init__.py
├── db.py              # next_penguin_land.db (penguin_land_progress)
├── handler.py         # init / stage_clear / save_score / save_settings / generate_ai_stage / reset_progress
└── ai_generator.py    # 결과 분석(fail / fast_clear / clear) · AI 스테이지 생성 · 맵 검증/보정

frontend/src/ai_apps/PenguinLandApp/
├── index.jsx          # HiDPI 캔버스 · 오른쪽 세로 1칸 스테이지 선택 · AI 스테이지 제안 바
├── engine.js          # 물리·충돌·적/바위 AI·파티클·Web Audio 효과음 엔진
├── constants.js       # 해상도·물리·팔레트·타일 상수
├── levels.js          # 기본 8스테이지 맵 데이터
└── api.js             # /api/ai-apps/next-penguin-land/run 호출 래퍼

frontend/public/penguin-land/                # 스프라이트 PNG 에셋 (12종)
frontend/public/service-icons/next-penguin-land.svg  # 대시보드 서비스 아이콘
```

## 3. 조작 방법
- **이동 / 알·바위 밀기**: `←` `→` / `A` `D`
- **점프**: `Space` / `↑` / `W` / `Z`
- **얼음 파기**: `X` 또는 `C` (동일 기능, 대각선 아래 → 정면 → 발 아래 순서), `↓` / `S` (발 아래 파기)
- **일시정지 / 재시작**: `P` / `R`
- **게임 규칙**: 알이 단단한 바닥으로 **3칸 이상** 떨어지면 깨지며, 분홍 쿠션(`=`) 위에서는 안전하게 튕겨 올라갑니다.

## 4. AI 맞춤 스테이지 생성 규칙
- **실패 (`fail`)**: 난이도 1단계 하향 (`expert → hard → normal → easy`), 적·바위·깨지는 얼음 감소, 안전 쿠션 및 제한 시간 증가
- **빠른 클리어 (`fast_clear`)**: 제한 시간의 **55% 이하**로 클리어 시 난이도 1단계 상향 (`easy → normal → hard → expert`), 동굴 높이·적·바위·깨지는 얼음 증가
- **일반 클리어 (`clear`)**: 현재 난이도 유지, 새로운 동굴 구조 생성

## 5. 테스트 실행
```powershell
# Backend 단위·통합 테스트 (OPENAI_MOCK_MODE=true)
Set-Location backend
$env:OPENAI_MOCK_MODE='true'
.\.venv\Scripts\python.exe -m pytest tests\test_penguin_land.py -v

# Playwright E2E 테스트
Set-Location e2e
$env:E2E_BACKEND_PORT='18000'; $env:E2E_FRONTEND_PORT='15173'; $env:OPENAI_MOCK_MODE='true'
npx.cmd playwright test tests/apps/next-penguin-land.spec.ts --reporter=list
```
