# 통합 AI App Service 플랫폼 (AI App Portal)

다양한 AI 애플리케이션 서비스(OpenAI API 활용)를 단일 포털에서 이용할 수 있는 **통합 AI App Service 웹 플랫폼**입니다.회원가입 및 로그인을 완료한 사용자에게만 서비스를 개방하며, 서비스별 **클릭 수(이용 빈도)**와 **연결 시간(체류 시간)** 데이터를 수집·분석하여 **개인별 추천 Top 3** 및 **전체 인기 Top 3** 서비스를 대시보드 최상단에 제공합니다.

> 상세 아키텍처, DB ERD, REST API 및 테스트 명세는 [DESIGN.md](./DESIGN.md)를 참고하세요.

---

## 1. 주요 기능

- **회원가입 · 로그인 및 비로그인 접근 차단**
  - 회원가입 시 **사용자 ID(`username`), 이름(`name`), E-mail(`email`), 비밀번호(`password`)**를 입력받습니다.
  - E-mail은 소문자 정규화(`strip().lower()`) 후 DB `UNIQUE` 제약으로 **동일 E-mail 중복 가입을 차단(`409 Conflict`)**합니다.
  - Frontend(`ProtectedRoute`)와 Backend(`get_current_user` JWT 검증 + DB 실존 확인) 이중 가드로 비로그인 접근을 전면 차단합니다.
- **관리자(Admin) 기능 (`/admin`)**
  - 서버 시작 시 `backend/.env`의 `ADMIN_USERNAME`, `ADMIN_PASSWORD` 등 설정값으로 관리자 계정을 자동 생성 및 비밀번호 동기화합니다.
  - 등록된 일반 사용자의 **이름, E-mail, 권한(`USER`/`ADMIN`), 비밀번호** 변경 및 삭제를 지원합니다(본인·최후 Admin 보호 및 삭제 시 이용 로그 `ON DELETE CASCADE` 정리).
  - 특정 E-mail(`EXACT`, 예: `bad@spam.com`) 또는 도메인(`DOMAIN`, 예: `@temp-mail.org`)의 **가입 차단 등록 및 해제**를 실시간 관리합니다(`403 Forbidden`).
- **이용 로그 수집 및 추천 대시보드 (`/`)**
  - 서비스 아이콘 클릭 시 세션을 시작(`POST /api/usage/start`)해 클릭 수(+1)를 기록하고, 앱 체류 중 주기적 `heartbeat` 및 이탈/탭 닫기 시 `end`(`keepalive: true`) 호출로 연결 시간을 누적 저장합니다.
  - 누적 클릭 수와 연결 시간에 로그 완화 + 정규화 가중 합산을 적용하여 대시보드 최상단에 **나의 추천 Top 3(개인별)**와 **전체 인기 Top 3(전체 사용자)**를 배치하고, 하단에 **전체 AI 서비스 아이콘 그리드**를 제공합니다.
- **서비스 간 무영향(Zero Cross-Impact) 격리 구조**
  - 현재 단계에서는 추후 연결될 8개 AI 서비스 아이콘 슬롯(`app-01` ~ `app-08`)과 `PlaceholderApp` 화면이 제공됩니다.
  - 신규 AI 서비스 추가 시 Backend(`backend/app/ai_modules/{slug}/`, `registry.py`)와 Frontend(`frontend/src/ai_apps/{AppName}/`, `registry.js`)를 독립 폴더로 분리하며, `ServiceErrorBoundary`와 백엔드 예외 격리 래퍼(`/api/ai-apps/{slug}/run`)로 특정 서비스 장애가 다른 서비스에 전파되지 않도록 보장합니다.

---

## 2. 기술 스택 및 디렉토리 구조

- **Backend**: Python 3.13, FastAPI, SQLAlchemy, SQLite, PyJWT, bcrypt, OpenAI Python SDK (`backend/.venv` 가상환경 격리)
- **Frontend**: React 18, Vite, Tailwind CSS, React Router, Axios, Lucide React
- **E2E Verification**: Playwright (`@playwright/test`)

```text
next/
├── DESIGN.md                 # 전체 시스템 설계서
├── README.md                 # 프로젝트 소개 및 실행 가이드
├── .gitignore                # .venv, .env, *.db, node_modules 등 제외
├── backend/
│   ├── .venv/                # Python 가상환경 (직접 생성)
│   ├── .env-example          # 백엔드 환경변수 템플릿
│   ├── .env                  # 실제 환경변수 (Git 제외)
│   ├── requirements.txt      # 백엔드 패키지 목록
│   ├── app/
│   │   ├── main.py           # FastAPI 엔트리포인트 및 lifespan 시딩
│   │   ├── core/             # config.py(.env 검증), security.py(JWT/bcrypt), openai_client.py
│   │   ├── db/               # database.py(SQLite PRAGMA FK), seed.py
│   │   ├── models/           # user, blocked_email, service, usage
│   │   ├── schemas/          # 요청/응답 Pydantic 스키마
│   │   ├── services/         # email_policy, tracker, recommendation
│   │   ├── ai_modules/       # 개별 AI 서비스 독립 패키지 및 registry.py
│   │   └── routers/          # auth, admin, services, usage, ai_apps
│   └── tests/                # pytest 단위/통합 테스트 및 apps/ 단독 테스트
├── frontend/
│   ├── .env-example          # 프론트엔드 환경변수 템플릿
│   ├── .env                  # 프론트엔드 로컬 설정 (Git 제외)
│   ├── package.json
│   └── src/
│       ├── api/              # Axios 클라이언트 (JWT 헤더 자동 첨부)
│       ├── context/          # AuthContext.jsx
│       ├── components/       # ProtectedRoute, AdminRoute, Header, RecommendBanner, ServiceIconCard, ServiceErrorBoundary
│       ├── hooks/            # useUsageTracker.js
│       ├── ai_apps/          # 개별 AI 서비스 UI 플러그인, registry.js, PlaceholderApp.jsx
│       └── pages/            # LoginPage, RegisterPage, DashboardPage, AdminPage, AppWorkspacePage
└── e2e/
    ├── package.json
    ├── playwright.config.ts  # Backend(.venv) + Frontend(Vite) 자동 기동 및 test_app.db 격리
    ├── fixtures/             # auth.fixture.ts (.env 참조 및 DB 초기화)
    └── tests/                # TC-01 ~ TC-07 E2E 스펙 및 apps/ 단독 스펙
```

---

## 3. 사전 준비 및 환경변수 설정

### 3.1 Backend 환경변수 (`backend/.env`)

`backend/.env-example`을 복사해 `backend/.env`를 생성한 뒤 실제 값을 입력합니다.

```powershell
Copy-Item backend\.env-example backend\.env
```

> **중요**: `OPENAI_API_KEY`, `JWT_SECRET_KEY`, `ADMIN_PASSWORD`는 `config.py`에 기본값이 없으며, 비어 있거나 `.env-example`의 예시 문자열(`change-this-...`, `sk-your-openai-api-key-here`)이 그대로 남아 있으면 서버가 기동되지 않습니다.

| 변수명                                         | 설명                                  | 비고                             |
| :--------------------------------------------- | :------------------------------------ | :------------------------------- |
| `OPENAI_API_KEY`                             | OpenAI API 키                         | 필수 (플레이스홀더 불가)         |
| `OPENAI_DEFAULT_MODEL`                       | 기본 OpenAI 모델                      | 기본값 `gpt-4o-mini`           |
| `OPENAI_MOCK_MODE`                           | OpenAI 모킹 모드 (`true`/`false`) | 로컬/테스트 시 `true` 권장     |
| `OPENAI_BASE_URL`                            | OpenAI 호환 제공자 접속 주소          | 비우면 OpenAI (예: 엔비디아 NIM `https://integrate.api.nvidia.com/v1`) |
| `OPENAI_JSON_STRATEGY`                       | JSON 응답 방식 (`schema`/`json_object`/`prompt`) | 기본값 `schema`. 스키마 강제를 지원하지 않는 모델이면 `json_object` 또는 `prompt` |
| `DART_API_KEY`                               | DART OpenAPI 인증키                   | 선택 (쓰는 서비스만 필요)        |
| `DATA_GO_KR_API_KEY`                         | 공공데이터포털 서비스키               | 선택 (쓰는 서비스만 필요)        |
| `EXTERNAL_DATA_MOCK_MODE`                    | 외부 공공 데이터 모킹 (`true`/`false`) | 테스트는 자동으로 `true`        |
| `DATABASE_URL`                               | SQLite DB 경로                        | 기본값 `sqlite:///./app.db`    |
| `JWT_SECRET_KEY`                             | JWT 서명 비밀키                       | 필수 (플레이스홀더 불가)         |
| `ADMIN_USERNAME`                             | 초기 관리자 ID                        | 기본값 `admin`                 |
| `ADMIN_NAME`                                 | 초기 관리자 표시 이름                 | 기본값 `시스템관리자`          |
| `ADMIN_EMAIL`                                | 초기 관리자 이메일                    | 기본값 `admin@example.com`     |
| `ADMIN_PASSWORD`                             | 초기 관리자 비밀번호                  | 필수 (플레이스홀더 불가)         |
| `REC_WEIGHT_CLICK` / `REC_WEIGHT_DURATION` | 추천 점수 가중치                      | 기본값 각 `0.5`                |
| `MAX_SESSION_DURATION_SECONDS`               | 단일 세션 최대 인정 시간(초)          | 기본값 `3600`                  |
| `CORS_ORIGINS`                               | 허용 프론트엔드 Origin                | 기본값 `http://localhost:5173` |

### 3.2 Frontend 환경변수 (`frontend/.env`)

```powershell
Copy-Item frontend\.env-example frontend\.env
```

- `VITE_API_BASE_URL=http://localhost:8000`
- `VITE_HEARTBEAT_INTERVAL_MS=15000`
- 주의: `OPENAI_API_KEY`나 `ADMIN_PASSWORD` 같은 시크릿은 절대 `frontend/.env`에 넣지 마세요.

---

## 4. 설치 및 실행 방법 (Windows PowerShell 기준)

### 4.1 Backend 가상환경(`.venv`) 구축 및 실행

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# FastAPI 서버 실행 (http://localhost:8000)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- API Swagger 문서: `http://localhost:8000/docs`
- 헬스 체크: `GET http://localhost:8000/api/health`

### 4.2 Frontend 설치 및 실행

새 터미널을 열어 프론트엔드 개발 서버를 실행합니다.

```powershell
cd frontend
npm install
npm run dev
```

- 웹 포털 접속 주소: `http://localhost:5173`

---

## 5. 기본 사용 흐름

1. **초기 접속**: 비로그인 상태로 `http://localhost:5173` 접근 시 자동으로 `/login`으로 이동합니다.
2. **회원가입 (`/register`)**: `사용자 ID`, `이름`, `E-mail`, `비밀번호`를 입력해 가입 후 로그인합니다.
3. **메인 대시보드 (`/`)**:
   - 상단에 **나의 추천 Top 3 (개인별)**와 **전체 인기 Top 3 (전체 사용자)**가 표시됩니다(초기 이력이 3개 미만인 슬롯은 `기본 추천` 배지로 보충).
   - 하단에 **전체 AI 서비스** 아이콘 그리드(`AI Service 01` ~ `08`)가 표시됩니다.
4. **AI App 연결 (`/apps/:slug`)**:
   - 아이콘 클릭 시 클릭 수가 +1 기록되고 앱 화면으로 이동합니다.
   - 상단에서 실시간 **연결 시간 타이머**가 동작하며, `전체 서비스로 돌아가기` 클릭 또는 브라우저 탭 종료 시 누적 연결 시간이 저장되어 추천 순위에 반영됩니다.
5. **관리자 콘솔 (`/admin`)**:
   - `backend/.env`에 설정한 `ADMIN_USERNAME` / `ADMIN_PASSWORD`로 로그인하면 헤더에 **관리자 설정** 버튼이 표시됩니다.
   - 가입 사용자 목록에서 **정보변경**(이름/이메일/권한/비밀번호) 및 **삭제**를 수행할 수 있고, 특정 이메일(`EXACT`) 또는 도메인(`DOMAIN`)의 가입을 차단·해제할 수 있습니다.

---

## 6. 테스트 실행 방법

### 6.1 Backend 테스트 (`pytest`)

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### 6.2 Web E2E 테스트 (`Playwright`)

최초 1회 패키지 및 Chromium 브라우저를 설치한 뒤 실행합니다. E2E 실행 시 `playwright.config.ts`가 `backend/.venv`와 프론트엔드 서버를 격리된 `backend/test_app.db`로 자동 기동합니다.

```powershell
cd e2e
npm install
npx playwright install chromium

# 전체 E2E 테스트 실행 (TC-01 ~ TC-07)
npx playwright test

# 개별 스펙만 단독 실행 (예: app-01)
npx playwright test tests/apps/app-01.spec.ts
```

---

## 7. 신규 AI 서비스 추가 방법 (격리 개발 가이드)

새로운 AI 서비스(`{slug}`)를 추가할 때 기존 포털 코어나 다른 AI 서비스 코드는 수정하지 않습니다. 설계 배경은 [DESIGN.md](./DESIGN.md) §7을 참고하세요.

1. **브랜치**: `git checkout -b service/{slug}`
2. **스캐폴드**: `backend\.venv\Scripts\python.exe scripts\new_service.py {slug} --slot N --name "..." --description "..." --icon X --color Y`
   - `--slot` 1~8은 같은 번호의 placeholder(`app-0N`)를 이 서비스로 전환하고, 9 이상은 새 슬롯을 추가합니다.
   - 설계서(`docs/services/{slug}.md`), 백엔드 패키지(`backend/app/ai_modules/{pkg}/`), 프론트 UI(`frontend/src/ai_apps/{AppName}/`), 단독 테스트 2종을 만들고 두 레지스트리에 1줄씩 등록합니다.
3. **설계 → 구현**: 설계서를 채운 뒤 소유 경로 안에서만 구현합니다. 핸들러는 `async def run(req, ctx: ServiceContext)` 형태이며, 전용 테이블은 `app_{pkg}_*` 접두사를 씁니다.
4. **검증**: `backend\.venv\Scripts\python.exe scripts\verify.py --service {slug}` (1단계 단독 → 2단계 전체 회귀). `backend/.env` 실값 없이 동작합니다.
