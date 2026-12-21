# next_buddytrip (BuddyTrip 백엔드)

`POST /api/ai-apps/next-buddytrip/run` 하나로 모든 일을 해요. `payload.action` 으로 할 일을 정해요.

| action | 보내는 값 | 하는 일 |
|---|---|---|
| `init` | - | 키가 있는지 + 내 프로필 · 다녀온 곳 · 찜 · 코스 |
| `near` | `lat`, `lng`, `type`, `radius` | 내 주변 장소 (키가 없으면 예시 장소를 가까운 순서로) |
| `search` | `q`, `type` | 장소 이름으로 찾기 |
| `list` | `type` | 추천 장소 목록 |
| `region` | `code`(시·도 2자리), `type`, `page` | 지역별 장소 |
| `place` | `id` | 장소 상세 (소개 · 반려동물 동반 정보 · 사진) |
| `weather` | `lat`, `lng` | 오늘 날씨 (기상청 단기예보) |
| `profile` | `name`(10자), `size` | 우리 아이 이름 · 크기 저장 |
| `like` / `visit` | `place`, `on` | 찜 / 다녀왔어요 켜고 끄기 |
| `memo` | `id`, `memo`(200자) | 다녀온 곳 메모 |
| `photo_add` / `photo_del` | `id`, `data`(JPEG) / `index` | 다녀온 곳 사진 (최대 3장) |
| `course_save` / `course_delete` | `course` / `id` | 여행 코스와 준비물 체크 (최대 30개) |

- 입력 오류 · 모르는 action 은 `422`.
- 내 기록은 로그인한 사용자별로 저장되고, 다른 사람의 기록은 볼 수 없어요.
- 공공데이터 응답은 DB 표 `buddytrip_cache` 에 잠깐 저장해 같은 요청을 줄여요 (30분 ~ 하루).

## 파일

| 파일 | 하는 일 |
|---|---|
| `handler.py` | action 나누기, 입력 확인 |
| `public_api.py` | 공공데이터 API (반려동물 동반여행 · 기상청), 캐시, 키 숨기기. 키: `BUDDYTRIP_PET_KEY` · `BUDDYTRIP_WEATHER_KEY` (비면 `BUDDYTRIP_DATA_KEY` → `GREENWAYS_DATA_KEY`) |
| `samples.py` | 키가 없을 때 보여줄 예시 장소 8곳 |
| `db.py` | 서비스 전용 DB (`service_dbs/next_buddytrip.db`), `purge_user_data` |

## DB 표

| 표 | 내용 |
|---|---|
| `buddytrip_profiles` | 우리 아이 이름 · 크기 |
| `buddytrip_places` | 찜(like) · 다녀온 곳(visit), 메모 · 사진 |
| `buddytrip_courses` | 코스 이름 · 장소 순서 · 준비물 |
| `buddytrip_cache` | 공공데이터 응답 캐시 |
