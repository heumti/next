# 기술 면접 모의 코치 (interview-coach)

신입 개발자가 직무별 기술 면접 질문에 답하면, 채점표 기준으로 다룬 포인트와 빠진 포인트를 보여 주고 꼬리질문으로 한 번 더 끌어내는 연습 서비스입니다. 포털의 네 번째 자리(`app-04`)를 씁니다.

| 기능 | 하는 일 | 요청 `action` |
| :--- | :--- | :--- |
| 연습 시작 | 트랙(AI 서비스 개발·백엔드·프론트엔드)과 문항 수(3~5)를 받아 세션을 만들고 첫 질문을 냄. 자주 놓친 질문을 먼저 냄 | `start` |
| 답변 채점 | 포인트별 다룸·부분·안 다룸, 근거 문장, 점수·등급, 피드백, 꼬리질문. 사용자당 하루 30개·전체 하루 600개(넘으면 429, 꼬리질문은 답변당 1회라 따로 세지 않음) | `answer` |
| 꼬리질문 | 꼬리질문 답변으로 그 포인트만 다시 채점 / 건너뛰기. 끝나면 모범 답안 요지 공개 | `followup`, `skip` |
| 다음 문항 | 다음 질문, 마지막이면 세션 요약 | `next` |
| 용어 사전 | 질문 속 배경 용어에 밑줄 → 누르면 짧은 설명. 답하기 전에 연 용어는 `용어 도움`으로 표시(점수 불변). 채점 뒤 이 문항의 용어 전체 공개 | `answer`의 `opened_terms` |
| 코드 점검 | 내 코드를 붙여 넣으면 점수 없이 함께 살펴봄. 규칙 검사의 확정 지적 + AI 의견, 먼저 짚어 본 곳과 비교, 단계별 힌트, 고쳐서 다시 확인(규칙만). 규칙 결과를 먼저(1초 안) 보여 주고 AI 의견은 뒤이어 채움. AI 의견은 사용자당 하루 10회·전체 하루 200회(넘어도 규칙 결과는 받음) | `review` → `review_ai`, `recheck` |
| 내 기록 | 트랙별 평균, 자주 빠뜨린 포인트 Top 5, 최근 추이, 코드 점검에서 자주 나온 실수 Top 3 (AI 없이 집계) | `report` |

## 바꾸면 안 되는 원칙
1. **점수는 코드가 매긴다.** 질문·채점표(`bank.py`)는 코드에 고정하고, 점수·등급·꼬리질문 후보·출제 순서는 `scoring.py`가 정합니다. AI는 포인트별 판정과 근거 문장, 설명 문장만 만듭니다.
2. **근거는 답변에서 다시 확인한다.** AI가 낸 인용문을 답변에서 찾지 못하면 그 포인트는 인정하지 않습니다(같은 답 = 같은 점수).
3. **정답을 먼저 보여 주지 않는다.** 꼬리질문은 채점표 문구를 담지 않고, 모범 답안 요지는 꼬리질문을 마치거나 건너뛴 뒤에만 서버가 보냅니다.
4. **용어 설명은 정답을 알려 주지 않는다.** 질문이 묻는 개념(`glossary.CORE_TERMS`)과 채점 단어와 겹치는 용어는 답하기 전에 서버가 빼고 보냅니다. 설명 문장은 테스트가 전수 검사합니다.
5. **질문 문장만 바꾼다.** 문장 암기를 줄이려고 같은 채점표로 묻는 실무 상황 질문을 만들되, 원래 질문에 없던 채점 단어가 새로 들어가면 거부하고 원래 질문을 씁니다.
6. **코드 점검의 확정 지적은 규칙이 정하고, 코드 원문은 저장하지 않는다.** 애매한 것은 규칙으로 잡지 않고 AI 의견(틀릴 수 있음 표시, '꼭 고치기' 불가)으로 넘깁니다. AI에는 비밀 키를 가린 사본을 보내고, DB에는 규칙 id·곳 수·시각만 남깁니다.

## 파일 지도
| 파일 | 하는 일 |
| :--- | :--- |
| `team_entry.py` | **팀 포털 라우터가 부르는 입구** `run_team(payload, user_id)` |
| `_compat.py` | 실행 환경 차이를 모은 곳 (`ServiceContext`, `redact`, `JsonChat`, `ServiceSettings`) |
| `handler.py` | 요청을 `action`별로 나눠 처리 |
| `bank.py` | 질문 은행(트랙당 12개), 채점표, 꼬리질문용 면접관 질문, 모범 답안 요지, 상황 변형 문장 |
| `scoring.py` | 근거 확인·점수·등급·꼬리질문 후보·출제 순서·약점 집계·변형 질문과 꼬리질문의 정답 누출 검사·보여 줄 용어 고르기 (AI를 쓰지 않음) |
| `review_rules.py` | 코드 점검 규칙 11개(Python은 `ast`, JS는 주석·문자열을 지운 뒤 정규식)와 고정 설명 문장, 면접 질문 연결표, 비밀 값 가리기 |
| `code_review.py` / `review_prompt.py` / `review_mock.py` | 코드 점검 처리·AI 의견 검증·하루 제한 / AI 지시문 / 테스트용 가짜 AI 답 |
| `glossary.py` | 용어 사전 83개와 질문별 개념 용어(`CORE_TERMS`), 단어 경계 매칭 |
| `prompt.py` / `mock.py` | AI에게 보내는 지시문 / 테스트용 가짜 AI 답 |
| `schema.py` / `db.py` | 요청·응답 형식 / 서비스 전용 DB |

프론트는 `frontend/src/ai_apps/InterviewCoachApp/`에 있습니다. 화면에 들어갈 때는 API를 부르지 않고 트랙 선택 화면부터 보여 줍니다.

## 데이터 저장 (서비스 전용 DB)
`restriction.md`의 Database-per-Service 규칙대로 포털 `app.db`에 테이블을 만들지 않습니다.
- 위치 우선순위: `INTERVIEW_COACH_DATABASE_URL` → `SERVICE_DB_DIR/interview_coach.db` → 포털 DB 옆 `service_dbs/interview_coach.db`
- 테이블: `app_interview_coach_sessions`, `app_interview_coach_answers`, `app_interview_coach_term_opens`(열어 본 용어. 기존 테이블에 컬럼을 더하지 않으려고 따로 둠), `app_interview_coach_reviews`·`app_interview_coach_review_findings`(코드 점검. 원문 없이 규칙 id·곳 수·시각만). 포털 `users`와 다른 파일이라 외래키 없이 `user_id`만 저장합니다.
- 회원 삭제 시 기록 정리용 `db.purge_user_data(user_id)`가 있습니다(포털 회원 삭제 흐름에는 아직 연결하지 않음).

## 포털과 붙는 곳
- **입구**: 팀 라우터는 `handler(payload, user_id)`로 부릅니다. `team_entry.run_team`이 입력 검사(422)를 하고 서비스 본체 `run(req, ctx)`를 부릅니다.
- **오류**: 예기치 못한 예외는 키를 가린 로그만 남기고 내용 없는 502로 바꿉니다(팀 라우터는 예외 내용을 응답에 담기 때문).
- **AI 제공자**: 팀 AI 래퍼를 쓰므로 사용자가 화면에서 고른 제공자·모델을 따릅니다. `OPENAI_MOCK_MODE=true`면 AI를 부르지 않고 키워드 규칙으로 결정적으로 동작합니다(테스트용).
- **AI 호출 수**: 문항당 답변 1회(판정·꼬리질문·피드백을 한 번에) + 꼬리질문 답변 1회입니다. 상황 질문은 직접 써 둔 시나리오를 써서 호출하지 않습니다.
- **호출 한도**: 제공자가 한도 초과(429, 또는 403 + `rate_limit`·`concurrent_limit`)를 돌려주면 429와 "잠시 뒤 다시" 안내를 돌려줍니다. 화면은 입력한 답변을 그대로 둡니다. 한도 중 반복 호출은 제공자 차단을 늘리므로 자동 재시도는 하지 않습니다.

## 설정 (서버 환경 변수)
| 키 | 뜻 | 기본값 |
| :--- | :--- | :--- |
| `INTERVIEW_COACH_AI_VARIANTS` | `true`면 AI가 상황 질문을 새로 만듦(문항당 호출 1회 추가, 정답 단어가 들어가면 시나리오로 대체) | 꺼짐 |
| `INTERVIEW_COACH_DATABASE_URL` / `SERVICE_DB_DIR` | 전용 DB 위치 (위 "데이터 저장" 참고) | 포털 DB 옆 `service_dbs/` |

## 테스트
- 백엔드: `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/apps/test_interview_coach.py`
- E2E: `cd e2e; npx playwright test tests/apps/interview-coach.spec.ts`
