# 주식 정보 30초 체크 (`app-03`)

## 1. 서비스 개요

리딩방·커뮤니티 등에서 접한 주식 정보 글을 **주장 단위로 분리해 공개 자료(DART 공시, 금융위원회 주식 시세)와 대조 검증**하고, 회사명·날짜를 가린 과거 공시 사례로 **결과 예상 퀴즈**와 **모의 투자 대응 훈련**을 제공하는 서비스입니다.

- **서비스 슬롯 / 경로**: `app-03` / `/apps/app-03`
- **카테고리**: 주식
- **독립 DB**: 전용 테이블(`app_stock_check_*`, `models.py`)
- **지원 AI 모델 슬롯**: `text` (주장 분리 및 검증 결과 해설)

---

## 실제 화면

![주식 정보 30초 체크 실제 화면](./screenshots/app-03.png)

---

## 2. 구조

```text
backend/app/ai_modules/stock_check/
├── team_entry.py   # 포털 라우터 진입점 run_team(payload, user_id) (422 검증, 502 보안 마스킹)
├── _compat.py      # ServiceContext, 비밀값 마스킹(redact), JsonChat, 설정 래퍼
├── handler.py      # action(check / quiz_next / quiz_answer / sim_start / sim_decide) 분기
├── rules.py        # 판정 규칙·등급·체결·손익 계산 (100% 코드 결정, AI 미사용)
├── providers.py    # OpenDART 공시·재무 및 공공데이터포털 시세 조회 (캐시·Mock 지원)
├── charting.py     # 일봉/주봉/월봉 차트 생성 및 지수화(공시 전날 종가=100) 마스킹
├── quiz.py         # 과거 공시 결과 예상 문제 출제·채점
├── sim.py          # 가상 자금 1,000만 원 3회 매매 모의 투자 대응
├── capture.py      # 화면 캡처/텍스트 입력 보조 처리
├── prompt.py       # AI 주장 분리·해설 프롬프트
├── mock.py         # 테스트용 모의 응답
├── schema.py       # Pydantic 요청/응답 스키마
└── models.py       # 상장사·시세·체크 결과(원문 해시)·퀴즈·모의투자 테이블

frontend/src/ai_apps/StockCheckApp/
├── index.jsx         # 실전 체크 · 결과 예상 · 모의 투자 대응 탭 UI
├── CaptureUpload.jsx # 글/캡처 입력 영역
├── ResultCard.jsx    # 주장별 일치·불일치·확인불가·판단제외 결과 카드
├── FigureTable.jsx   # 공시·재무·시세 수치 대조표
├── CandleChart.jsx   # 지수화 캔들 차트
├── QuizPanel.jsx     # 과거 공시 20거래일 방향 예상 훈련
├── SimPanel.jsx      # 3단계 모의 투자 대응 패널
└── SummaryCard.jsx   # 종합 위험 신호 요약 카드
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | AI 주장 분리·해설용 API 키 | 필수 |
| `OPENAI_STOCK_MODEL` | 주식 체크 전용 텍스트 모델 | 비우면 `OPENAI_DEFAULT_MODEL` 사용 |
| `DART_API_KEY` | 금융감독원 OpenDART(`opendart.fss.or.kr`) 인증키 | 미설정 시 부분 결과, 훈련 신규 사례 생성 불가 |
| `DATA_GO_KR_API_KEY` | 공공데이터포털 금융위원회 주식시세정보 서비스키 | 미설정 시 시세 대조 불가 |
| `EXTERNAL_DATA_MOCK_MODE` | 외부 공시·시세 조회 모킹 여부 | 테스트 시 `true`, 운영 시 `false` |
| `OPENAI_MOCK_MODE` | AI 응답 모킹 여부 | 테스트 시 `true`, 운영 시 `false` |

### 기타 설정
- 운영 서버에서 `opendart.fss.or.kr` 및 `apis.data.go.kr`로의 아웃바운드 HTTPS 통신이 허용되어야 합니다.
- 외부 호출 절감을 위해 상장사 목록 7일, 종목 시세 6시간, 동일 글 체크 결과 24시간 캐싱이 적용됩니다.

---

## 4. 주요 구현내용

- **코드 기반 객관 판정 원칙**: 일치·불일치·확인불가·판단제외(전망/목표가) 등급, 퀴즈 정답, 모의 투자 체결·손익은 `rules.py`가 계산하며 AI는 주장 분리와 해설만 수행합니다.
- **투자 권유 금지 및 블라인드 훈련**: 현재 종목 매수·매도 추천을 금지하며, 훈련 모드는 종목명·날짜·미래 데이터를 숨기고 공시 전날 종가를 `100`으로 지수화해 표시합니다.
- **원문 비저장 보안 설계**: 사용자가 붙여 넣은 원문은 DB에 저장하지 않고 중복 캐시용 해시만 저장하며, 외부 API 예외 발생 시 API 키가 노출되지 않도록 마스킹 후 안전한 502 응답을 반환합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [주식] 카테고리 → [주식 정보 30초 체크]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/apps/test_stock_check.py -v
```
- E2E 테스트: `Set-Location e2e; npx playwright test tests/apps/stock-check.spec.ts`

### 실행 시 주의할 점
- `DART_API_KEY`와 `DATA_GO_KR_API_KEY`가 비어 있고 `EXTERNAL_DATA_MOCK_MODE=false`이면 실전 체크가 "조회 실패" 부분 결과로 동작하고 신규 훈련 사례를 생성할 수 없습니다.
- 본 서비스는 공개 자료 대조 및 투자 판단 훈련 도구이며, 특정 종목에 대한 투자 자문·매매 추천을 제공하지 않습니다.
