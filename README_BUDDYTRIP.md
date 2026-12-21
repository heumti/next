# BuddyTrip 반려동물 동반 여행 (next-buddytrip)

**우리 아이랑 같이 가는 여행.**
반려동물과 함께 갈 수 있는 관광지 · 식당 · 숙소를 찾고, 여행 코스와 준비물을 챙기고,
다녀온 곳을 사진 · 메모로 남기는 앱이에요.

> 장소 정보는 한국관광공사 공공데이터예요. 방문 전에 동반 조건을 꼭 확인해 주세요.

## 주요 기능

- **처음 화면 · 프로필**: 우리 아이 이름과 크기 저장, 위쪽 탭 🐾 프로필에서 언제든 바꾸기
- **홈**: 인사말, 오늘 날씨와 한마디, 장소 검색, 지역 고르기, 종류(관광지 · 식당 · 숙소 등), 내 주변 장소
- **지역**: 시 · 군 · 구별 장소, 더보기
- **지도**: 장소 핀, 내 위치, 이 지역 다시 찾기
- **장소 상세**: 사진, 반려동물 동반 정보, 날씨, 소개, 찜 · 코스에 담기 · 다녀왔어요
- **코스**: 장소 순서 바꾸기 · 빼기, 지도에 번호와 길 표시, 준비물 체크리스트
- **기록**: 달력, 다녀온 곳 · 찜 목록, 사진(최대 3장) · 메모
- **내 기록은 로그인한 계정별로 저장**돼요 (전용 DB)
- **움직임 줄이기**: 저절로 계속 움직이는 효과 없음
- **반응형 화면**: 컴퓨터와 휴대폰 모두

> 로그인 · 헤더 · 뒤로가기 · 이용 시간은 **포털(NEXT)** 이 맡아요.

## 사용한 기술

| 영역 | 기술 |
|---|---|
| 백엔드 | Python, FastAPI, SQLAlchemy, SQLite (서비스 전용 DB), httpx |
| 프론트엔드 | React, Vite, 포털 공용 `apiClient`, Leaflet(cdnjs) + OpenStreetMap |
| AI | 사용하지 않아요 → **AI 비용이 들지 않아요** |
| 외부 API | 공공데이터포털 (반려동물 동반여행, 기상청 단기예보) — 키가 없으면 예시 장소로 작동 |

## 포털 정보

| 항목 | 값 |
|---|---|
| slug | `next-buddytrip` |
| 주소 | `/apps/next-buddytrip` |
| 카테고리 | 일상생활 |
| 대시보드 아이콘 | `frontend/public/service-icons/next-buddytrip.svg` |
| API | `POST /api/ai-apps/next-buddytrip/run` (action 목록은 `backend/app/ai_modules/next_buddytrip/README.md`) |

## 인증키 (선택)

`backend/.env` 에만 넣어요. 화면이나 오류 메시지에 키 글자가 나오지 않게 숨겨요.

```
BUDDYTRIP_PET_KEY=반려동물_동반여행_인증키
BUDDYTRIP_WEATHER_KEY=기상청_단기예보_인증키
```

| 이름 | 쓰는 곳 | 비어 있으면 |
|---|---|---|
| `BUDDYTRIP_PET_KEY` | 한국관광공사 반려동물 동반여행 (장소 · 상세) | `BUDDYTRIP_DATA_KEY` → `GREENWAYS_DATA_KEY` |
| `BUDDYTRIP_WEATHER_KEY` | 기상청 단기예보 (날씨) | `BUDDYTRIP_PET_KEY` → `BUDDYTRIP_DATA_KEY` → `GREENWAYS_DATA_KEY` |

- 키 하나로 모두 쓰려면 `BUDDYTRIP_DATA_KEY` 만 넣어도 돼요. 이것도 없으면 `GREENWAYS_DATA_KEY` 를 같이 써요.
- 모두 없으면 **예시 장소 8곳**(서울 · 강원 · 경기 · 제주 · 부산)으로 작동하고, 화면에 안내가 나와요.

## 파일 구조

```
backend/
├── app/ai_modules/next_buddytrip/
│   ├── handler.py     # 요청 받기, 입력 확인 (422)
│   ├── public_api.py  # 공공데이터 API, 캐시, 날씨
│   ├── samples.py     # 예시 장소 8곳
│   ├── db.py          # 전용 DB (service_dbs/next_buddytrip.db)
│   └── README.md      # 백엔드 action 설명
└── tests/test_next_buddytrip.py

frontend/
├── src/ai_apps/BuddyTripApp/
│   ├── index.jsx      # 위쪽 탭(홈 · 지도 · 코스 · 기록 · 프로필), 화면 이동, 찜 · 다녀옴 · 코스 저장
│   ├── Home.jsx       # 홈
│   ├── Region.jsx     # 지역별 장소
│   ├── MapTab.jsx     # 지도
│   ├── Place.jsx      # 장소 상세
│   ├── Course.jsx     # 코스 · 준비물
│   ├── Record.jsx     # 기록 · 달력 · 사진 · 메모
│   ├── Onboard.jsx    # 처음 화면 · 프로필
│   ├── shared.jsx     # 카드 · 하트 버튼 등 공용 조각
│   ├── data.js        # 종류 · 지역 · 크기 · 준비물
│   ├── leaflet.js     # 지도 불러오기
│   ├── api.js         # 백엔드 부르기
│   └── styles.js      # 꾸미기 (모든 이름 앞에 bt-, .bt 안에서만 적용)
└── public/service-icons/next-buddytrip.svg

e2e/tests/apps/next-buddytrip.spec.ts
```

## 작동 방식

### 1. 요청 흐름

```
화면(React) ──apiClient──▶ POST /api/ai-apps/next-buddytrip/run  { action: "..." }
                                   │  (포털이 로그인 확인 후 user_id 와 함께 넘겨줘요)
                                   ▼
                        handler.py: run_next_buddytrip(payload, user_id)
                           ├─ 장소 · 날씨 → public_api.py → 공공데이터포털 (키가 없으면 samples.py)
                           └─ 내 기록   → db.py → service_dbs/next_buddytrip.db
```

- 인증키는 **백엔드에서만** 써요. 화면(브라우저)으로는 키가 가지 않고, 오류 메시지에서도 키 글자를 지워요.
- 테스트는 외부 API 를 부르지 않아요.

### 2. 공공데이터 캐시

같은 요청을 여러 번 보내지 않도록, 받은 결과를 DB 표 `buddytrip_cache` 에 잠깐 저장해요.

| 무엇 | 저장 시간 |
|---|---|
| 내 주변 장소 | 30분 |
| 장소 검색 | 1시간 |
| 추천 장소 · 지역별 장소 | 6시간 |
| 장소 상세 | 하루 |
| 날씨 | 1시간 |

- 공공데이터 서버에 문제가 생기면, 시간이 지났더라도 **저장해 둔 결과**를 대신 보여줘요.

### 3. 내 기록 (계정별)

| 표 | 저장하는 것 |
|---|---|
| `buddytrip_profiles` | 우리 아이 이름 · 크기 |
| `buddytrip_places` | 찜(like) · 다녀온 곳(visit), 장소 요약, 메모(200자), 사진(최대 3장) |
| `buddytrip_courses` | 코스 이름 · 장소 순서 · 준비물 체크 (최대 30개) |

- 모든 표에 `user_id` 가 있어서, 다른 사용자의 기록은 볼 수도, 바꿀 수도 없어요.
- 사진은 화면에서 640px JPEG 로 줄인 다음 저장해요.
- 포털 코어 DB(`app.db`)는 쓰지 않아요 (restriction.md 규칙). 회원 탈퇴 때는 `purge_user_data` 로 내 기록을 지워요.

### 4. 날씨

- 내 위치(위도 · 경도)를 기상청 격자 좌표로 바꿔서 **단기예보**를 불러요.
- 오늘 기온 · 최저 · 최고 · 하늘 상태 · 비 올 확률로 날씨 아이콘과 산책 한마디를 만들어요.

### 5. 화면 · 꾸미기

- 모든 꾸미기는 `bt-` 이름으로 `.bt` 안에서만 적용돼서 다른 서비스 화면에 영향이 없어요.
- 화면 너비는 앱 영역 너비(`@container`)로 판단해요: 넓으면 카드 여러 칸, 휴대폰은 1칸.
- 저절로 계속 움직이는 효과는 넣지 않았어요.

## 원래 BuddyTrip 앱과 다른 점

BuddyTrip 은 처음에 혼자 쓰는 앱(Node.js + Express, HTML · CSS · JavaScript)으로 만들었고, 팀 포털에 넣으면서 백엔드(Python FastAPI)와 프론트엔드(React)로 나눠 다시 만들었어요.

| 항목 | 팀 포털 버전 |
|---|---|
| 장소 찾기 · 지도 · 날씨 · 코스 · 준비물 · 기록 | 원래 앱과 **같은 기능** (React 로 옮김) |
| 내 기록 · 프로필 | 브라우저(localStorage) → **로그인한 계정별 서버 DB** 에 저장 |
| 공공데이터 캐시 | `cache.json` 파일 → 서비스 DB 표 `buddytrip_cache` |
| 메뉴 | 옆 메뉴 · 아래 메뉴 → **위쪽 탭** (홈 · 지도 · 코스 · 기록 · 🐾 프로필) |
| 로그인 · 헤더 · 뒤로가기 | 포털이 맡아요 |

## 테스트

```
cd backend
.venv\Scripts\python.exe -m pytest tests/test_next_buddytrip.py
```

- 테스트는 외부 API 를 부르지 않아요 (가짜 응답 사용).
- 확인하는 것: 키 없을 때 예시 장소, 계정별 기록 저장 · 분리, 잘못된 입력 4xx, 전용 DB · 지우기, 키 숨기기, 캐시 · 날씨 계산.

화면 자동 테스트 (e2e):

```
cd e2e
npx playwright test tests/apps/next-buddytrip.spec.ts
```

## 참고

- 장소 정보: 한국관광공사 반려동물 동반여행 서비스 (공공데이터포털)
- 날씨: 기상청 단기예보 조회서비스 (공공데이터포털)
- 지도: © OpenStreetMap contributors, Leaflet
- 예시 장소 8곳은 키가 없을 때 앱을 확인하기 위한 **예시**예요. 실제 동반 가능 여부와 다를 수 있어요.
- 반려동물 동반 조건(크기 · 목줄 · 실내 입장 등)은 바뀔 수 있으니 방문 전에 장소에 꼭 확인해 주세요.