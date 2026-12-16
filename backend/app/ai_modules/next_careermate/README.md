# next_careermate (CareerMate 백엔드)

`POST /api/ai-apps/next-careermate/run` 하나로 검사 결과 기록을 다뤄요. `payload.action` 으로 할 일을 정해요.

| action | 보내는 값 | 하는 일 |
|---|---|---|
| `init` | - | 내 최근 기록 20개 + 통계(전체 횟수, 1순위 유형별 횟수) |
| `save_result` | `ranking`(예: "IASECR"), `pct`({R, I, A, S, E, C} 합계 100), `jobs`(추천 직업 TOP 5 `[{id, name, match}]`) | 검사 결과 1개 저장 |
| `delete` | `record_id` | 내 기록 1개 삭제 |

- 입력 오류는 `422`, 모르는 action 은 `400`, 남의 기록 · 없는 기록은 `404`.
- 문항 · 점수 계산 · 직업 추천은 프론트엔드에서 해요. 백엔드는 기록만 저장해요.
- 전용 DB: `service_dbs/next_careermate.db` (표 `careermate_results`). 포털 코어 DB(`app.db`)는 쓰지 않아요.
- 회원 삭제 시 `purge_user_data(user_id)` 로 개인 기록을 지울 수 있어요.
