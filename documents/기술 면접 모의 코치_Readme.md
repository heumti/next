# 기술 면접 모의 코치 (`app-04`)

## 1. 서비스 개요

직무별(AI 서비스 개발·백엔드·프론트엔드) 기술 면접 질문에 답변하면 **고정 채점표 기준으로 다룬 포인트·빠진 포인트·근거 문장을 분석**하고, **꼬리질문**, **배경 용어 사전**, **내 코드 규칙+AI 점검**, **약점 리포트**까지 제공하는 실전 면접 훈련 서비스입니다.

- **서비스 슬롯 / 경로**: `app-04` / `/apps/app-04`
- **카테고리**: 역량강화
- **독립 DB**: `backend/service_dbs/interview_coach.db`
- **지원 AI 모델 슬롯**: `text` (면접 답변 판정·꼬리질문·코드 점검 의견)

---

## 실제 화면

![기술 면접 모의 코치 실제 화면](./screenshots/app-04.png)

---

## 2. 구조

```text
backend/app/ai_modules/interview_coach/
├── team_entry.py     # 포털 라우터 진입점 run_team(payload, user_id)
├── _compat.py        # ServiceContext, redact, JsonChat, ServiceSettings
├── handler.py        # start / answer / followup / skip / next / resume / report / review / review_ai / recheck
├── bank.py           # 트랙별 질문 은행(각 12문항), 채점표, 꼬리질문, 모범 답안 요지
├── scoring.py        # 근거 인용 재검증, 점수·등급 산출, 정답 누출 방지, 약점 집계 (AI 미사용)
├── glossary.py       # 배경 용어 사전 83개 및 질문 핵심 개념(CORE_TERMS) 필터링
├── review_rules.py   # Python(ast)·JS(정규식) 확정 코드 점검 규칙 11개 및 비밀값 마스킹
├── outline.py        # 최대 1,000줄 코드 지도(함수/클래스 구조) 및 AI 전송 범위 추출
├── code_review.py    # 코드 점검 처리, AI 의견 검증, 일일 호출 제한 관리
├── prompt.py / review_prompt.py  # 면접·코드 점검 프롬프트
├── mock.py / review_mock.py      # Mock 모드 결정적 응답
├── schema.py         # 요청·응답 스키마
└── db.py             # interview_coach.db 독립 SQLite 세션 및 테이블

frontend/src/ai_apps/InterviewCoachApp/
├── index.jsx         # 트랙 선택, 면접 진행, 코드 점검, 내 기록 메인 UI
├── QuestionPanel.jsx # 질문·답변 입력·용어 밑줄 팝오버
├── ScoreCard.jsx     # 포인트별 다룸/부분/안 다룸 점수 카드
├── WaitingPanel.jsx  # 채점 대기 중 배경 용어 학습 카드
├── SummaryPanel.jsx  # 세션 종합 요약
├── ReportPanel.jsx   # 트랙별 평균·자주 빠뜨린 포인트 Top 5·코드 실수 Top 3
├── ReviewPanel.jsx   # 코드 점검·힌트·재확인 패널
├── CodeView.jsx / OutlinePanel.jsx / TermText.jsx
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | AI 채점·꼬리질문·코드 점검 API 키 | 필수 |
| `OPENAI_INTERVIEW_MODEL` | 면접 코치 전용 텍스트 모델 | 비우면 `OPENAI_DEFAULT_MODEL` 사용 |
| `INTERVIEW_COACH_AI_VARIANTS` | `true` 시 AI가 실무 상황 변형 질문 생성 | 기본 `false` (고정 시나리오 사용) |
| `INTERVIEW_COACH_DATABASE_URL` | 전용 DB URL 개별 지정 | 미지정 시 `SERVICE_DB_DIR/interview_coach.db` |
| `OPENAI_MOCK_MODE` | 모의 모드 (키워드 규칙 기반 결정적 동작) | 테스트 시 `true`, 운영 시 `false` |

---

## 4. 주요 구현내용

- **코드 중심 공정 채점 & 근거 검증**: 채점표와 점수·등급 계산은 `scoring.py`가 수행하며, AI가 제시한 근거 인용문이 실제 사용자 답변에 없으면 해당 포인트를 인정하지 않습니다.
- **정답 누출 차단**: 모범 답안 요지는 꼬리질문 완료/건너뛰기 후에만 공개되며, 질문 핵심 개념(`CORE_TERMS`)과 겹치는 용어 설명은 답변 전 서버에서 자동 제외됩니다.
- **세션 이어 하기(`resume`)**: 채점 중 연결 끊김이나 새로고침 시 AI 재호출이나 일일 한도 차감 없이 이전 상태를 복원합니다.
- **2단계 코드 점검**: 최대 1,000줄까지 1초 내 규칙 검사(AST/정규식)와 코드 지도를 먼저 제공하고, 선택 범위(200줄·6,000자)에 한해 비밀값을 마스킹해 AI 의견을 추가 제공합니다. 코드 원문은 DB에 저장하지 않습니다.
- **호출 한도 보호**: 면접 채점(사용자당 하루 30회 / 전체 600회), 코드 점검 AI 의견(사용자당 하루 10회 / 전체 200회) 제한을 적용합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [역량강화] 카테고리 → [기술 면접 모의 코치]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest -q tests/apps/test_interview_coach.py
```
- E2E 테스트: `Set-Location e2e; npx playwright test tests/apps/interview-coach.spec.ts`

### 실행 시 주의할 점
- 일일 AI 호출 한도를 초과하면 HTTP `429`가 반환되며, 코드 점검의 경우 AI 한도를 초과해도 규칙 검사 결과는 계속 이용할 수 있습니다.
- `INTERVIEW_COACH_AI_VARIANTS=true`를 켜면 문항당 AI 호출이 1회 추가되므로 비용 관리가 필요한 경우 기본값(`false`) 유지를 권장합니다.
