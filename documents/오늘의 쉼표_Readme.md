# 오늘의 쉼표 (`app-06`)

## 1. 서비스 개요

업무나 학습 중 1~2분 쉬어 갈 수 있는 힐링 휴식 서비스입니다. **별자리 운세**, **사주 운세**, **타로 「오늘의 카드」**, **'나의 일하는 스타일' 40문항 성향테스트**, **「쉼 화분」 꽃 키우기** 5개 탭을 한 화면에서 제공합니다.

- **서비스 슬롯 / 경로**: `app-06` / `/apps/app-06`
- **카테고리**: 일상생활
- **독립 DB**: `backend/service_dbs/daily_pause.db`
- **지원 AI 모델 슬롯**: `text` (별자리·사주·타로 운세/풀이 문장 생성 전용, 성향테스트·화분은 AI 미사용)

---

## 실제 화면

![오늘의 쉼표 실제 화면](./screenshots/app-06.png)

---

## 2. 구조

```text
backend/app/ai_modules/daily_pause/
├── team_entry.py / _compat.py     # 포털 라우터 진입점 및 공통 호환 계층
├── handler.py                     # zodiac / saju / tarot_today / tarot / test_list / test_submit / garden_*
├── zodiac.py / saju.py            # 12별자리 표, 일주·시주 및 오늘 일진 오행 계산 (코드 결정)
├── fortune_seed.py / clock.py     # KST 날짜 기반 SHA-256 결정적 점수·행운 항목 생성
├── tarot.py / tarot_cards.py      # 22장 메이저 아르카나 덱 섞기·역방향 계산·카드 문구
├── work_style*.py                 # 40문항(4축 × 10문항) → 16유형 채점 및 결과 문구
├── garden.py / garden_db.py       # 쉼 화분 20종 꽃 성장(30방울 만개)·미션·도감·뱃지 로직
├── portal_usage.py                # 코어 usage_summary 읽기 전용 연동 (포털 미션 판정)
├── prompt.py / mock.py / message_cache.py  # AI 문장 생성, 폴백 기본 문장, 일일 메모리 캐시
└── db.py / schema.py              # daily_pause.db 타로 잠금·화분·물·미션 테이블

frontend/src/ai_apps/DailyPauseApp/
├── index.jsx                      # 5개 탭 메인 UI 및 상단 미니 화분
├── ZodiacTab.jsx / SajuTab.jsx / FortuneResult.jsx
├── TarotTab.jsx / TarotCard.jsx / CardBack.jsx / tarot/00.jpg~21.jpg
├── WorkStyleTab.jsx / WorkStyleResult.jsx
└── GardenTab.jsx / GardenArt.jsx / garden/*.webp (20종 × 5단계)
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 운세·타로 문장 생성용 API 키 | 필수 (실패 시 기본 문장으로 폴백) |
| `DAILY_PAUSE_DATABASE_URL` | 전용 DB URL 개별 지정 | 미지정 시 `SERVICE_DB_DIR/daily_pause.db` |
| `DAILY_PAUSE_GARDEN_TEST_MODE` | `true` 시 쉼 화분 일일 물 제한(최대 10회) 해제 | 기본 `false` (개발 미리보기 전용) |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true`, 운영 시 `false` |

---

## 4. 주요 구현내용

- **코드 판정 + AI 문장 분리**: 별자리·일주·점수·행운 항목·성향 유형은 모두 코드가 결정하며, AI는 정해진 결과를 3~4문장의 따뜻한 풀이로 작성합니다. AI 호출 실패 시 미리 준비된 기본 문장(`fallback`)으로 매끄럽게 대체됩니다.
- **개인정보 비저장 원칙**: 사용자가 입력한 생년월일·태어난 시는 DB에 저장하지 않으며 AI에도 전달하지 않습니다(계산된 별자리·일주만 전달).
- **KST 일일 일관성 & 타로 잠금**: 같은 날 같은 입력에는 동일한 점수와 캐시된 문장을 반환하며, 타로는 `(날짜, 사용자, 주제, 방식)` 단위로 처음 고른 카드 자리를 잠금 저장합니다.
- **부담 없는 쉼 화분**: 결석 페널티나 시듦 없이 매일 기본 물 3회 + 오늘의 미션 달성으로 최대 10회 물 주기가 가능하며, 30방울에 만개해 꽃말 카드와 도감·뱃지를 수집할 수 있습니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [일상생활] 카테고리 → [오늘의 쉼표]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest -q tests/apps/test_daily_pause.py
```
- E2E 테스트: `Set-Location e2e; npx playwright test tests/apps/daily-pause.spec.ts`

### 실행 시 주의할 점
- `DAILY_PAUSE_GARDEN_TEST_MODE=true`는 꽃 성장 단계 미리보기 전용이므로 운영 환경에서는 반드시 `false`(미설정)로 두어야 합니다.
- 성향테스트 결과는 가벼운 자기 이해용이며 타인 평가·차별 용도로 사용하지 않도록 시작 전·결과 하단에 안내 문구가 표시됩니다.
