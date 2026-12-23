# next-pickit · Pickit 취향 월드컵

음식 · 영화 · 책 · 여행 32강 월드컵. 월드컵 진행과 취향 계산은 프론트엔드
(`frontend/src/ai_apps/PickitApp/`)에서 하고, 백엔드는 **로그인한 사용자의 결과 기록**만 다뤄요.
AI(OpenAI) 호출이 없어서 API 비용이 들지 않아요.

## 파일
- `handler.py`: `run_next_pickit(payload, user_id)` — `POST /api/ai-apps/next-pickit/run`
- `db.py`: 서비스 전용 DB `backend/service_dbs/next_pickit.db` (`NEXT_PICKIT_DATABASE_URL` 또는 `SERVICE_DB_DIR`로 바꿀 수 있음), `purge_user_data(user_id)`

## action
| action | 보내는 값 | 돌려주는 값 |
|---|---|---|
| `init` | - | `records`(최근 20개), `stats`(전체·주제별 횟수), `topics` |
| `save_result` | `topic`, `champion_id`, `champion_name`, `runner_up_name`, `type_name`, `taste[{tag,pct}]`, `picks_count` | `record` + `records`, `stats` |
| `delete` | `record_id` | `deleted_id` + `records`, `stats` |

- 입력 오류는 422, 모르는 action은 400, 남의 기록·없는 기록은 404를 돌려줘요.
- 테스트: `backend/tests/test_next_pickit.py`
