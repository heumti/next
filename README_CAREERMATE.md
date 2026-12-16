# CareerMate 직업 흥미 검사 (next-careermate)

**나와 닮은 직업 캐릭터 찾기.**
홀랜드(Holland) RIASEC 직업 흥미 이론을 바탕으로, 36개 질문에 답하면 나의 흥미 유형과 잘 맞는 직업을 캐릭터와 함께 알려주는 앱이에요.

> 재미와 자기 탐색을 위한 **참고용 검사**예요. 공식 진로 검사를 대신하지 않아요.

## 주요 기능

- **36문항 흥미 검사**: 6가지 유형별 6문항씩, 5단계 응답 (전혀 아니에요 ~ 매우 그래요)
- **이전 / 다음 이동**, **키보드로 답하기** (`1`~`5` 고르기, `Enter` 다음, `Backspace` 이전)
- **나의 유형 캐릭터**: 1순위 유형 캐릭터 + 2 · 3순위
- **유형별 점수 막대**와 **육각형 그래프** (6개 합계 100%)
- **추천 직업**: 120개 직업 중 1순위 유형의 직업 20개를 일치율(%) 순으로 (TOP 5 / 더보기)
- **직업 상세 창**: 하는 일, 필요한 성향과 나의 점수, 나와 잘 맞는 이유
- **결과 이미지 저장** (1080 x 1350 PNG), **결과 복사하기**
- **내 검사 기록**: 검사를 끝내면 자동 저장, 홈에서 다시 보기 · 지우기 (로그인한 계정별)
- **반응형 화면**: 컴퓨터와 휴대폰 모두에서 볼 수 있어요

> 로그인 · 헤더 · 뒤로가기 · 이용 시간은 **포털(NEXT)** 이 맡아요.

## 6가지 유형

| 코드 | 유형 | 캐릭터 |
|---|---|---|
| R | 현실형 | 손재주 장인 |
| I | 탐구형 | 호기심 박사 |
| A | 예술형 | 자유 아티스트 |
| S | 사회형 | 다정한 상담가 |
| E | 진취형 | 당찬 리더 |
| C | 관습형 | 꼼꼼 관리자 |

## 사용한 기술

| 영역 | 기술 |
|---|---|
| 백엔드 | Python, FastAPI, SQLAlchemy, SQLite (서비스 전용 DB) |
| 프론트엔드 | React, Vite, axios (포털 공용 `apiClient`), SVG(그래프), Canvas API(결과 이미지) |
| AI | 사용하지 않아요 → **API 비용이 들지 않아요** |
| 외부 API · 인증키 | 쓰지 않아요 |

## 포털 정보

| 항목 | 값 |
|---|---|
| slug | `next-careermate` |
| 주소 | `/apps/next-careermate` |
| 카테고리 | 역량강화 |
| 대시보드 아이콘 | `frontend/public/service-icons/next-careermate.svg` |
| API | `POST /api/ai-apps/next-careermate/run` (action 목록은 `backend/app/ai_modules/next_careermate/README.md`) |

## 파일 구조

```
backend/
├── app/ai_modules/next_careermate/
│   ├── handler.py     # 요청 받기: init · save_result · delete, 입력 확인 (422/400/404)
│   ├── db.py          # 서비스 전용 DB (service_dbs/next_careermate.db, 표 careermate_results)
│   └── README.md      # 백엔드 action 설명
└── tests/test_next_careermate.py

frontend/
├── src/ai_apps/CareerMateApp/
│   ├── index.jsx      # 화면: 홈(캐릭터 · 내 기록) → 검사 → 결과, 직업 상세 창
│   ├── logic.js       # 점수 계산, 직업 일치율, 어울리는 이유, 그래프 좌표, 결과 복사 글, 결과 이미지(PNG)
│   ├── data.js        # 유형 6개, 답 5단계, 문항 36개, 직업 120개
│   ├── api.js         # 백엔드 부르기 (포털 apiClient)
│   └── styles.js      # 꾸미기 (모든 이름 앞에 cm-, .cm 안에서만 적용)
└── public/
    ├── careermate/    # 유형 캐릭터 6개 + jobs/ 직업 캐릭터 120개
    └── service-icons/next-careermate.svg

e2e/tests/apps/next-careermate.spec.ts
```

## 작동 방식

### 1. 요청 흐름

```
화면(React) ──apiClient──▶ POST /api/ai-apps/next-careermate/run  { action: "..." }
                                   │  (포털이 로그인 확인 후 user_id 와 함께 넘겨줘요)
                                   ▼
                        handler.py: run_next_careermate(payload, user_id)
                           └─ 내 기록 → db.py → service_dbs/next_careermate.db
```

- 검사 진행 · 점수 계산 · 직업 추천은 **모두 화면(브라우저)** 에서 해요. 백엔드는 **결과 기록만** 저장해요.
- 외부 API · AI 를 부르지 않아서 비용도, 인증키도 필요 없어요.

### 2. 점수 계산

1. 문항마다 1~5점. 유형마다 6문항이라 유형별 점수는 6~30점이에요.
2. 6개 유형 점수를 **퍼센트(합계 100%)** 로 바꿔요. 반올림 때문에 100이 안 되면, 소수점이 큰 유형부터 1%씩 나눠 줘요.
3. 점수 높은 순으로 **순위**를 매겨요 (같으면 R-I-A-S-E-C 순서).

### 3. 직업 추천 (일치율)

- 직업마다 성향 코드 2글자가 있어요 (예: `IR` = 중심 성향 탐구형 + 함께 필요한 성향 현실형).
- **1순위 유형의 직업 20개**만 골라서 일치율을 계산해요.
  - 일치율 = `60 + (내 점수[중심] + 내 점수[함께]) ÷ (내 1순위 + 2순위 점수) × 39` (최대 99%)
- 일치율 높은 순으로 TOP 5, "직업 더보기"로 20개 전체를 보여줘요.
- 직업 상세 창의 "잘 맞는 이유"는 내 순위와 직업 코드를 비교해서 만들어요.

### 4. 내 검사 기록 (계정별)

| 칸 | 내용 |
|---|---|
| `user_id` | 포털 사용자 번호 |
| `top1`, `top2`, `ranking` | 1 · 2순위 유형, 전체 순위 (예: `IASECR`) |
| `pct_json` | 6개 유형 % (합계 100) |
| `jobs_json` | 저장할 때의 추천 직업 TOP 5 |

- 검사를 끝내면 **자동으로 저장**돼요. 홈에서 기록을 누르면 `pct` 와 `ranking` 으로 결과 화면을 **똑같이 다시** 만들어요.
- 다른 사용자의 기록은 볼 수도, 지울 수도 없어요. 포털 코어 DB(`app.db`)는 쓰지 않아요 (restriction.md 규칙).

### 5. 화면 · 꾸미기

- 모든 꾸미기는 `cm-` 이름으로 `.cm` 안에서만 적용돼서 다른 서비스 화면에 영향이 없어요.
- 화면 너비는 앱 영역 너비(`@container`)로 판단해요: 넓으면 결과 3칸, 중간 2칸, 휴대폰 1칸 (휴대폰에서는 이전/다음 버튼이 아래에 붙어요).
- 결과 이미지는 Canvas 로 1080 x 1350 세로 카드를 그려서 PNG 로 내려받아요.

## 원래 CareerMate 앱과 다른 점

CareerMate 는 처음에 혼자 쓰는 앱(Node.js + Express, HTML · CSS · JavaScript)으로 만들었고, 팀 포털에 넣으면서 백엔드(Python FastAPI)와 프론트엔드(React)로 나눠 다시 만들었어요.

| 항목 | 팀 포털 버전 |
|---|---|
| 검사 · 계산 · 그래프 · 직업 추천 · 이미지 저장 | 원래 앱과 **같은 방식** (React 로 옮김) |
| 내 검사 기록 | **새로 생겼어요.** 로그인한 계정별로 서버(전용 DB)에 저장돼요 |
| 글꼴 | 포털 글꼴을 그대로 써요 (Google 글꼴을 따로 불러오지 않아요) |
| 결과 화면 "다시 하기" | "처음으로" (홈에서 내 기록과 함께 다시 시작해요) |

## 테스트

```
cd backend
python -m pytest tests/test_next_careermate.py
```

e2e: `e2e/tests/apps/next-careermate.spec.ts` (36문항을 끝까지 답하고, 기록 저장 · 다시 보기 · 삭제까지 확인해요)
