# Pickit 취향 월드컵 (next-pickit)

**둘 중 하나만 고르면, 내 취향이 보여요.**
음식 · 영화 · 책 · 여행 4가지 주제로 32강 월드컵을 하고, 결과로 나의 취향 유형과 추천을 알려주는 게임 앱이에요.

## 주요 기능

- **주제 4개**: 음식, 영화, 책, 여행 (주제마다 40개 중 32개가 무작위로 나와요)
- **32강 토너먼트**: 31번 고르면 우승이 정해져요. 라운드마다 "16강 시작!", "결승전!" 알림이 나와요
- **되돌리기**: 방금 고른 것을 취소할 수 있어요
- **키보드로 고르기**: `←` `→` 또는 `1` `2` 로 고르고, `Backspace` 로 되돌려요
- **결과 화면**
  - 우승 · 준우승 · 4강
  - 내 취향 분석 (고른 것 중 각 취향의 비율 %)
  - 취향 이름 (예: 🔥 불꽃 미식가, 🚀 상상력 여행자)
  - 이번 대진에 안 나온 것 중 추천 3개
  - 영화 · 책은 실제 영화 · 책 제목도 추천
  - 내가 고른 대진표
- **결과 이미지 저장**: 결과를 세로 카드 이미지(1080 x 1350 PNG)로 내려받아요
- **내 기록**: 월드컵이 끝나면 결과가 자동으로 저장되고, 홈 화면에서 다시 보거나 지울 수 있어요
- **효과**: 고를 때 '뿅!' 효과, 우승 화면 별 꽃가루
- **반응형 화면**: 컴퓨터와 휴대폰 모두에서 볼 수 있어요

> 로그인 · 헤더 · 뒤로가기 · 이용 시간은 **포털(NEXT)** 이 맡아요. Pickit 안에는 로그인 기능이 없어요.

## 사용한 기술

| 영역 | 기술 |
|---|---|
| 백엔드 | Python, FastAPI, SQLAlchemy, SQLite (서비스 전용 DB) |
| 프론트엔드 | React, Vite, axios (포털 공용 `apiClient`), Canvas API |
| AI | 사용하지 않아요 → **API 비용이 들지 않아요** |

## 포털 정보

| 항목 | 값 |
|---|---|
| slug | `next-pickit` |
| 주소 | `/apps/next-pickit` |
| 카테고리 | 게임 |
| 대시보드 아이콘 | `frontend/public/service-icons/next-pickit.svg` |
| API | `POST /api/ai-apps/next-pickit/run` |

### API (`payload.action`)

| action | 보내는 값 | 하는 일 |
|---|---|---|
| `init` | - | 내 최근 기록 20개 + 통계(전체 · 주제별 횟수) |
| `save_result` | `topic`, `champion_id`, `champion_name`, `runner_up_name`, `type_name`, `taste[{tag, pct}]`, `picks_count` | 월드컵 결과 1개 저장 |
| `delete` | `record_id` | 내 기록 1개 삭제 |

- 입력 오류는 `422`, 모르는 action 은 `400`, 남의 기록 · 없는 기록은 `404` 를 돌려줘요.
- 다른 사람의 기록은 볼 수도, 지울 수도 없어요.

## 실행하기

Pickit 은 **포털(NEXT) 안에서** 실행돼요. 따로 설치할 것은 없어요.

1. 포털 백엔드와 프론트엔드를 평소처럼 켜요.
2. 로그인하면 대시보드 **게임** 칸에 **Pickit 취향 월드컵** 이 보여요.
3. 누르면 `/apps/next-pickit` 으로 들어가요.

> 처음 넣었을 때는 포털 등록 줄을 넣고 **백엔드를 한 번 다시 켜야** 대시보드에 나와요. (`PICKIT_등록방법.md` 참고)

## 테스트

```
:: 백엔드 단독 테스트 (backend 폴더에서, 가상환경 켠 뒤)
python -m pytest tests/test_next_pickit.py

:: 화면 단독 테스트 (e2e 폴더에서)
npx playwright test tests/apps/next-pickit.spec.ts
```

## 폴더 구조

```
next/
├─ backend/
│  ├─ app/ai_modules/next_pickit/
│  │  ├─ __init__.py
│  │  ├─ handler.py       API 처리 (init / save_result / delete)
│  │  ├─ db.py            전용 DB (service_dbs/next_pickit.db), 회원 삭제용 purge_user_data
│  │  └─ README.md        백엔드 설명
│  └─ tests/
│     └─ test_next_pickit.py   백엔드 테스트
├─ frontend/
│  ├─ src/ai_apps/PickitApp/
│  │  ├─ index.jsx        화면 (홈 · 대결 · 결과 · 내 기록)
│  │  ├─ logic.js         월드컵 진행, 취향 계산, 결과 이미지 저장
│  │  ├─ api.js           백엔드 부르기
│  │  ├─ styles.js        꾸미기 (pk- 로 시작해서 다른 앱에 영향 없음)
│  │  └─ data/            주제별 데이터 (food, movie, book, travel)
│  └─ public/
│     ├─ pickit/          그림 160장 (foods, movie, book, travel 각 40장)
│     └─ service-icons/next-pickit.svg   대시보드 아이콘
└─ e2e/
   └─ tests/apps/next-pickit.spec.ts     화면 테스트
```

## 내용 바꾸는 방법

- 주제별 항목과 취향 이름은 `frontend/src/ai_apps/PickitApp/data/` 의 `food.js`, `movie.js`, `book.js`, `travel.js` 에 있어요.
- 따옴표(`" "`) 안의 글자만 고치고 저장하면 돼요.
- 새 항목을 넣을 때는 같은 이름(`id`)의 그림을 `frontend/public/pickit/{주제 폴더}/` 에 넣어요.

## 참고

- 결과 기록은 **서비스 전용 DB 파일**(`backend/service_dbs/next_pickit.db`)에 저장돼요. 포털 DB(`app.db`)와 분리되어 있어요 (`restriction.md` 규칙).
- DB 파일(`*.db`)은 팀 `.gitignore` 에 들어 있어서 GitHub 에 올라가지 않아요.
- 인증키 · 비밀 값을 쓰지 않아서 `.env` 에 추가할 것이 없어요.