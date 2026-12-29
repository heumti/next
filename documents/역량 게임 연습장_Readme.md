# 역량 게임 연습장 (`app-12`)

## 1. 서비스 개요

작업기억·규칙 추론·주의력·공간지각·계획력·기억폭 6가지 인지 영역을 **기억 짝 찾기(N-back), 규칙 찾기(도형 수열), 색 글자 집중(Stroop), 도형 회전, 원판 옮기기(하노이), 숫자 순서 기억** 6종 게임과 **종합 모의 세트**로 연습하고, 코드가 산출한 객관적 점수를 바탕으로 **AI 맞춤형 해설과 성장 그래프**를 제공하는 서비스입니다.

- **서비스 슬롯 / 경로**: `app-12` / `/apps/app-12`
- **카테고리**: 게임, 역량강화
- **독립 DB**: `backend/service_dbs/brain_check.db`
- **지원 AI 모델 슬롯**: `text` (게임 결과 요약·잘한 점·보완점·연습 팁 해설 생성)

---

## 실제 화면

![역량 게임 연습장 실제 화면](./screenshots/app-12.png)

---

## 2. 구조

```text
backend/app/ai_modules/brain_check/
├── team_entry.py / _compat.py  # 포털 라우터 진입점 및 호환 계층
├── handler.py                  # start / submit / history / explain / set_start / set_status / set_report / growth
├── games.py                    # N-back, 규칙 찾기 문제 생성(결정적 시드) 및 채점
├── stroop.py / rotation.py / hanoi.py / digits.py  # 4종 추가 인지 게임 생성·채점 엔진
├── sets.py                     # 6개 게임 종합 모의 세트 진행·만료·역량 리포트·성장 데이터
├── prompt.py                   # AI 해설 프롬프트 및 Mock 응답
├── schema.py                   # 요청·응답 스키마
└── db.py                       # brain_check.db (개별 기록·종합 세트 테이블)

frontend/src/ai_apps/BrainCheckApp/
├── index.jsx                   # 개별 게임 · 종합 모의 세트 · 성장 그래프 메인 UI
├── NbackGame.jsx / RuleGame.jsx / StroopGame.jsx / RotationGame.jsx / HanoiGame.jsx / DigitsGame.jsx
├── SetViews.jsx / ResultView.jsx / Charts.jsx / PracticeParts.jsx / Shapes.jsx
├── gameInfo.js / useGameKeys.js / useQuestionRunner.js
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 게임 결과 AI 해설 생성용 API 키 | 필수 (게임 진행·채점 자체는 코드로 동작) |
| `BRAIN_CHECK_DATABASE_URL` | 전용 DB URL 개별 지정 | 미지정 시 `SERVICE_DB_DIR/brain_check.db` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

---

## 4. 주요 구현내용

- **6종 인지 게임 & 종합 모의 세트**: 개별 게임 연습뿐 아니라 6개 게임을 순서대로 완주하는 종합 모의 세트를 통해 영역별 균형과 추이를 확인할 수 있습니다.
- **코드 기반 결정적 채점**: 문제 생성(seed 기반)과 점수·반응시간·난이도 추천(예: N-back 85점 이상 상향, 60점 미만 하향)은 100% 코드가 계산하며, AI는 결과 해설과 연습 팁만 생성합니다.
- **성장 그래프 및 기록 관리**: `brain_check.db`에 사용자별 게임 기록과 세트 리포트를 저장해 시간에 따른 역량 변화를 차트로 시각화합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [게임] 또는 [역량강화] → [역량 게임 연습장]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/apps/test_brain_check.py -v
```
- E2E 테스트: `Set-Location e2e; npx playwright test tests/apps/brain-check.spec.ts` (URL에 `?speed=fast` 추가 시 도형 전환 0.3초 가속)

### 실행 시 주의할 점
- 특정 상용 적성검사를 복제한 것이 아니며, 모든 점수와 AI 해설은 개인 연습용 참고 자료입니다.
- 키보드 단축키로 빠르게 응답할 수 있으므로 게임 시작 시 브라우저 포커스를 유지해 주세요.
