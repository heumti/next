# next_greenways (GreenWays 백엔드)

`POST /api/ai-apps/next-greenways/run` 하나로 모든 일을 해요. `payload.action` 으로 할 일을 정해요.

| action | 보내는 값 | 하는 일 |
|---|---|---|
| `init` | - | 공공데이터 키가 있는지 + 내 기록(완주한 길, 종주 상태) |
| `walks` | - | 둘레길 목록 (두루누비). 키가 없으면 예시 길 5개 |
| `bikes` | - | 자전거길 목록 (`data/bike_roads.csv`, 키 필요 없음) |
| `route` | `id` | 길 하나의 자세한 정보 + 지도 모양 |
| `shapes` | - | 지도 탭용 둘레길 모양 (받아 둔 것만, 나머지는 뒤에서 받아요) |
| `photo` | `id` | 길 사진 (장소 → 관광사진 → 시·군 → 시·도 순서로 찾아요) |
| `place_photo` | `keyword`, `sido` | 장소 이름으로 사진 (종주 탭 고정 사진) |
| `weather` | `lat`, `lng` | 오늘 · 내일 날씨 (기상청 단기예보) |
| `mark` | `kind`(done/jongju), `item_id`, `status`(go/done/none), `name`, `route_type`, `region`, `km` | 내 기록 바꾸기 |

- 입력 오류는 `422`, 모르는 action 은 `400`, 없는 길은 `404`.
- 내 기록은 로그인한 사용자별로 저장되고, 다른 사람의 기록은 볼 수 없어요.

## 파일

| 파일 | 하는 일 |
|---|---|
| `handler.py` | action 나누기, 입력 확인 |
| `public_api.py` | 공공데이터 API (두루누비 · 관광정보 · 관광사진 · 기상청), 사진 · 길 모양 · 날씨 |
| `bikes.py` | 자전거길 CSV 읽기 |
| `samples.py` | 키가 없을 때 보여줄 예시 둘레길 |
| `db.py` | 서비스 전용 DB (`service_dbs/next_greenways.db`) |
| `data/bike_roads.csv` | 전국자전거도로표준데이터 (공공데이터포털, UTF-8) |

## DB (`service_dbs/next_greenways.db`)

- `greenways_marks` : 사용자별 기록 (완주한 길, 종주 목표 · 완주)
- `greenways_cache` : 공공데이터에서 받은 사진 · 길 모양 (하루 사용 횟수 절약, 사용자 정보 없음)

포털 코어 DB(`app.db`)는 쓰지 않아요. 회원 삭제 시 `purge_user_data(user_id)` 로 개인 기록을 지울 수 있어요.

## 공공데이터 키 (선택)

`backend/.env` 에 아래 키를 넣으면 진짜 둘레길 · 사진 · 날씨가 나와요. 없으면 예시 둘레길 + 자전거길만 나와요.

```
GREENWAYS_DURUNUBI_KEY=두루누비_인증키
GREENWAYS_TOUR_KEY=국문관광정보_인증키
GREENWAYS_PHOTO_KEY=관광사진_인증키
GREENWAYS_WEATHER_KEY=기상청_단기예보_인증키
```

- 사진 · 날씨 키가 비면 `GREENWAYS_TOUR_KEY` 를 같이 써요.
- 예전 이름 `GREENWAYS_DATA_KEY` 하나만 넣어도 4개 API 에 모두 그 키를 써요.

키를 받을 API (data.go.kr 활용신청, 모두 무료):
한국관광공사_두루누비 정보 서비스_GW · 한국관광공사_국문 관광정보 서비스_GW · 한국관광공사_관광사진 정보_GW · 기상청_단기예보 ((구)_동네예보) 조회서비스

테스트는 키 이름 5개(`GREENWAYS_DURUNUBI_KEY` · `_TOUR_KEY` · `_PHOTO_KEY` · `_WEATHER_KEY` · `GREENWAYS_DATA_KEY`)를 모두 빈 값으로 두어서 외부 API 를 부르지 않아요.
