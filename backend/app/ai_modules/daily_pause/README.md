# 오늘의 쉼표 (daily-pause)

포털을 쓰다 지쳤을 때 1~2분 쉬어 가는 서비스입니다. 별자리·사주 오늘의 운세, 타로 「오늘의 카드」, '나의 일하는 스타일' 성향테스트, 물을 주며 꽃을 키우는 「쉼 화분」을 한 화면의 탭 5개로 묶었습니다. 포털의 여섯 번째 자리(`app-06`)를 씁니다.

| 탭 | 하는 일 | 요청 `mode` | AI 사용 |
| :--- | :--- | :--- | :--- |
| 별자리 | 생일(월·일) → 12별자리, 오늘의 총운·일·관계·휴식 점수와 행운의 색·숫자·키워드 | `zodiac` | 운세 문장만 |
| 사주 | 생년월일(+선택: 태어난 시) → 일주·시주, 오늘 일진과의 오행 관계, 점수·행운 항목 | `saju` | 운세 문장만 |
| 타로 | 주제(오늘 하루·일·관계)와 방식(한 장 / 세 장: 지금·조언·흐름)을 고른 뒤, 섞기 → 뒷면 22장 펼치기 → 직접 고르기. 1909년 라이더-웨이트 그림으로 뒤집어 보여 줌. 주제·방식마다 하루 한 번 | `tarot_today`, `tarot` | 풀이 문장만 |
| 일하는 스타일 | 40문항(4축 × 10문항, 5단계 척도) → 16유형, 축별 비율, 잘 맞는/부딪히기 쉬운 동료, 강점이 드러나는 역할, 업무 장면 4개 | `test_list`, `test_submit` | 쓰지 않음 |
| 쉼 화분 | 씨앗(무작위 10종 / 직접 고르는 10종)을 심고 「물 주기」로 키움(매일 기본 물 3번 + 오늘의 미션 하나마다 1번, 하루 최대 10번). 30방울에 만개(씨앗·발아·새싹·줄기·꽃몽우리·꽃·만개). 화분 아래 응원 글귀, 만개 때 꽃말 카드, 꽃 도감과 뱃지. 앱 머리말에 작은 화분 | `garden`, `garden_plant`, `garden_water`, `garden_collect`, `garden_claim` | 포털 미션 판정에 코어 `usage_summary`(읽기 전용) |

## 바꾸면 안 되는 원칙
1. **판정은 코드가, 문장은 AI가 한다.** 별자리·일주·점수·행운 항목·성향 유형은 모두 코드가 정합니다. AI는 정해진 내용을 3~4문장으로 풀어 쓰기만 합니다.
2. **같은 날 같은 입력이면 같은 결과.** 점수와 행운 항목은 `날짜|모드|별자리(또는 일주)`의 sha256 값으로 뽑습니다. 기준 날짜는 한국 시간(KST)입니다. 타로는 `날짜|사용자 번호|주제`로 하루 한 번 섞은 덱을 펼치고, 사용자가 고른 자리 번호(`picks`)의 카드가 결과가 됩니다. 처음 고른 자리는 (날짜, 사용자, 주제, 방식)마다 저장해 잠그므로, 다시 골라도 같은 카드가 나옵니다(사용자 번호는 AI에게 보내지 않음). AI 문장도 같은 날 같은 대상이면 처음 받은 글을 서버 메모리에 두고 다시 씁니다(`message_cache.py`, 날짜가 바뀌면 비움).
3. **생년월일은 저장하지 않고, AI에게도 보내지 않는다.** AI에게는 계산된 별자리 이름이나 일주만 보냅니다. 포털 DB는 쓰지 않고, 타로 고른 자리만 서비스 전용 DB에 둡니다(아래 '저장하는 것').
4. **AI가 실패해도 결과는 보여 준다.** 미리 써 둔 기본 문장으로 바꾸고 `message_source: "fallback"`으로 표시합니다. 로그에는 예외 종류만 남깁니다.
5. **성향테스트 결과로 사람을 판단하지 않게 한다.** 시작 전 주의 문구(따돌림·평가 금지)와 결과 하단 안내 문구를 반드시 보여 줍니다.
6. **쉼 화분은 벌주지 않는다.** 오래 안 와도 시들거나 줄지 않고, 연속 출석도 세지 않습니다. 남은 물·미션 완료는 화면이 아니라 서버가 저장된 기록으로 판정합니다(새로고침·여러 창으로 늘릴 수 없음). 무작위 씨앗의 꽃은 심을 때 정해 저장합니다. 그림은 씨앗부터 그 꽃대로 자라고(꽃마다 씨앗·잎 모양·키·몽우리 색이 다름, `GardenArt.jsx`의 `GROWTH`), 이름만 만개 전까지 숨깁니다(`flower_name`이 null).

## 파일 지도
| 파일 | 하는 일 |
| :--- | :--- |
| `team_entry.py` | **팀 포털 라우터가 부르는 입구** `run_team(payload, user_id)` |
| `_compat.py` | 실행 환경 차이를 모은 곳 (`ServiceContext`, `redact`, `JsonChat`, `ServiceSettings`) |
| `handler.py` | 요청을 `mode`별로 나눠 처리, AI 문장 받기와 기본 문장 대체 |
| `zodiac.py` / `saju.py` | 별자리 표 / 일주·시주 계산과 오행 관계 (AI를 쓰지 않음) |
| `fortune_seed.py` / `clock.py` | 날짜 씨앗으로 점수·행운 항목 뽑기 / 한국 시간 기준 오늘 |
| `work_style_questions.py` / `work_style_types.py` / `work_style.py` | 40문항과 주의 문구 / 16유형 결과 글 / 채점(동점 처리 포함) |
| `tarot_cards.py` / `tarot.py` | 카드 22장 문구 / 섞기·방향(역방향 약 1/3)·자리 계산 (AI를 쓰지 않음) |
| `prompt.py` / `mock.py` | AI 지시문과 기본 문장 / 테스트용 가짜 AI 답 |
| `message_cache.py` | 하루 단위 AI 문장 저장 |
| `db.py` | 서비스 전용 DB: 타로 '오늘 고른 자리' 잠금 기록, 쉼 화분·물·미션 수령 기록, 오늘 한 일(운세·테스트) 표시 |
| `garden.py` / `garden_db.py` | 쉼 화분 규칙(단계·꽃 20종과 꽃말·뱃지·응원 글귀, 기본 물·미션 표, DB 없음) / 물 주기·심기·도감 담기·미션 판정과 상태 계산 |
| `portal_usage.py` | 포털 이용 기록을 코어 `app.core.usage_summary.get_user_service_usage`로만 읽기 (코어 DB 직접 접근 없음, 못 읽으면 포털 미션만 '확인할 수 없음') |
| `schema.py` | 요청·응답 형식 (`mode`로 구분) |

프론트는 `frontend/src/ai_apps/DailyPauseApp/`에 있습니다. 카드 그림은 `tarot/00.jpg`~`21.jpg`입니다. 쉼 화분은 화분·흙·씨앗·발아를 `GardenArt.jsx`의 SVG로 그리고, 새싹~만개 식물은 `garden/<꽃 id>-<단계>.webp`(꽃 20종 × 5단계 100장) 그림을 흙 위에 얹습니다. 그림이 없는 꽃·단계는 SVG로 그립니다.

## 저장하는 것 (Database-per-Service)
- 파일: `service_dbs/daily_pause.db` (`DAILY_PAUSE_DATABASE_URL` → `SERVICE_DB_DIR` → 포털 DB 옆 `service_dbs/` 순서로 정함, interview-coach `db.py`와 같은 규칙)
- 표: `app_daily_pause_tarot_draws(user_id, day, topic, spread, picks)` — (user_id, day, topic, spread) 유일. 생년월일 등 개인정보는 없습니다.
- 쉼 화분: `app_daily_pause_garden_pots(user_id, pot_no, seed_kind, flower, planted_at, collected_at)` — (user_id, pot_no) 유일, `app_daily_pause_garden_waters(user_id, pot_id, day, seq, watered_at)` — (user_id, day, seq) 유일(같은 순간 두 번 눌러도 한 방울). 단계·도감·뱃지는 저장하지 않고 이 기록으로 계산합니다. 시각은 시간대 없는 UTC로 적습니다.
- 미션: `app_daily_pause_garden_missions(user_id, day, mission_id, slot, target, claimed_at)` — (user_id, day, mission_id, slot)·(user_id, day, mission_id, target) 유일(같은 미션 두 번 수령 불가). `app_daily_pause_activity(user_id, day, kind)` — 오늘 운세·테스트를 했는지 표시, 30일 지나면 지움.
  - 물 기록의 `pot_id`에는 외래키를 걸지 않았습니다. 팀 E2E 초기화(`resetTestDb`)가 외래키 검사를 켠 채 표를 만든 순서대로 비우기 때문입니다.
- 새로 저장할 때 30일 지난 타로 기록을 함께 지웁니다(쉼 화분은 성장 기록이라 지우지 않음, 한 사람 하루 최대 10줄).
- 회원 삭제 때 지울 수 있게 `db.purge_user_data(user_id)`를 둡니다(타로·화분·물·미션·활동 기록 모두). 팀 포털에 서비스별 삭제 훅이 생기면 여기에 등록하면 됩니다(지금은 `users.id`를 재사용하지 않아 기록이 섞이지 않습니다).

## 뱃지 통계 말풍선
뱃지에 마우스를 올리거나(키보드 포커스·휴대폰은 눌러서 열고 닫기) 누르면 그 뱃지를 **몇 명이 받았는지, 나는 몇 번째인지, 화분 키우는 사람 중 몇 %인지** 보여 줍니다(`badges[]`의 `holders`·`my_rank`·`percent`).
- 순위: 그 꽃을 처음 도감에 담은 시각 순(같은 시각이면 같은 순위). 큰 뱃지는 무작위 10종 중 마지막 종을 담은 시각.
- %: 받은 사람 ÷ 쉼 화분을 한 번이라도 심어 본 사람. 심어 본 사람이 5명 미만이면 `null`("아직 함께 키우는 사람이 적어요").
- 쉼표 전용 DB만 읽습니다(코어 DB의 회원 수는 쓰지 않음). 다른 사람의 이름·번호는 응답에 싣지 않습니다.

## 쉼 화분 식물 그림 출처
GPT 이미지 생성으로 직접 만든 그림입니다(꽃마다 단계별로 한 장씩, 화분 없이 식물만 투명 배경으로). 원본 1254px PNG를 320px WebP로 줄이고 밑동을 아래 가운데로 맞췄습니다. 원본은 저장소에 넣지 않습니다.

## 테스트 모드 (미리보기 전용)
환경 변수 `DAILY_PAUSE_GARDEN_TEST_MODE=true`로 서버를 띄우면 쉼 화분의 '하루 최대 10번'·'남은 물' 제한만 건너뜁니다(꽃이 단계마다 자라는 모습을 바로 확인하는 용도). 기본은 꺼짐이고 배포 설정에는 넣지 않습니다. 켜져 있으면 응답의 `test_mode: true`와 화면의 "🧪 테스트 모드" 띠로 알립니다.

## 카드 그림 출처
Rider–Waite tarot (1909), 그림 Pamela Colman Smith, public domain — 위키미디어 공용 `File:RWS Tarot 00 Fool.jpg` ~ `File:RWS Tarot 21 World.jpg`의 폭 330px 축소판. 1971년 이후 다시 채색한 판본은 별도 저작권이 있을 수 있어 쓰지 않습니다. 화면 하단에 출처를 표시합니다.

## 쉼 화분 꽃과 꽃말
화분에서 키우는 꽃 중 꽃말이 위로·응원이 되는 꽃만 골랐고, 꽃말이 색마다 다른 꽃은 위로가 되는 색으로 그립니다. 꽃말은 출처마다 조금씩 달라 화면에는 "전해 오는 꽃말"로 적습니다. 전체 목록은 `garden.py`의 `RANDOM_FLOWERS`·`CHOSEN_FLOWERS`에 있습니다. 응원 글귀는 모두 직접 쓴 문장입니다.

## 테스트
- 백엔드: `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/apps/test_daily_pause.py`
- E2E: `cd e2e; npx playwright test tests/apps/daily-pause.spec.ts`
- 테스트는 Mock 모드라 실제 AI를 부르지 않습니다.
