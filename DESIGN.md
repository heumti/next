# 통합 AI App Service 플랫폼 설계서

## 1. 프로젝트 개요

### 1.1 목적

다양한 AI 애플리케이션 서비스(OpenAI API 활용)를 단일 진입점(Portal)에서 이용할 수 있는 **통합 AI App Service 웹 플랫폼**을 설계합니다.
회원가입 및 로그인을 완료한 인증 사용자에게만 서비스를 개방하며, 사용자의 서비스별 **클릭 수(이용 빈도)**와 **연결 시간(체류 시간)** 데이터를 수집·분석하여 **개인별 추천 Top 3** 및 **전체 추천 Top 3** 서비스를 화면 최상단에 제공합니다.

### 1.2 핵심 요구사항 요약

| 구분                            | 요구사항                                                                                                                          | 설계 반영 방향                                                                                                                                       |
| :------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| **기술 스택**             | Backend: FastAPI + DB + OpenAIFrontend: React(Vite) + Tailwind CSS                                                                | RESTful API 기반 분리형 아키텍처 및 공통 OpenAI 서비스 모듈 구성                                                                                     |
| **실행 환경 격리**        | 모든 구현·실행·검증은 **Virtual Env(`.venv`)** 기반으로 제공                                                            | 호스트 전역 환경 오염 방지를 위해 `backend/.venv` 가상환경 필수 구축, 패키지 목록(`requirements.txt`, `package.json`) 및 `.gitignore` 표준화 |
| **환경변수 및 시크릿**    | **API Key(`OPENAI_API_KEY`)와 `ADMIN_PASSWORD`** 등은 모두 **`.env`**에서 입력받고 **`.env-example`**로 템플릿 관리 | `config.py`에서 기본값 하드코딩 금지(미입력 시 기동 차단), `.env`는 `.gitignore` 제외 및 `.env-example` 버전 관리                            |
| **회원가입 및 인증**      | 일반 회원은 **사용자 ID, 이름, E-mail**(및 비밀번호) 입력, **동일 E-mail 중복 가입 불가**, 비로그인 이용 전면 차단    | SQLite `UNIQUE` 제약(소문자 정규화) + JWT 인증 + Frontend/Backend 이중 가드                                                                        |
| **관리자(Admin) 기능**    | `.env` 비밀번호 기반 `admin` 계정 생성/동기화, 일반 사용자의 **정보 변경/삭제**, **특정 E-mail 가입 차단 설정**   | Role(`ADMIN`/`USER`) 권한 분리, 회원 관리 API/UI 및 `blocked_emails` 차단 정책 테이블 운영                                                     |
| **AI App 진입점**         | 구체적인 AI App 종류 미정, 연결 가능한 아이콘 버튼만 우선 구성                                                                    | DB 메타데이터 기반의 동적 아이콘 버튼 렌더링 및 플러그인형 라우트 슬롯 구조                                                                          |
| **이용 로그 수집**        | 아이콘 버튼 클릭 시 **클릭 수**와 **연결 시간** 저장                                                                  | 세션 시작(`start`), 주기적 갱신(`heartbeat`), 종료(`end`/`keepalive`) 이벤트 트래킹                                                          |
| **추천 및 화면 배치**     | 클릭 수·연결 시간 기준 **개인별/전체 각 3개 추천 서비스** 최상단 배치, 그 아래 **전체 서비스 버튼** 배치             | 가중 정규화 점수 산식 적용, 상단 추천 섹션(개인 Top 3 / 전체 Top 3) + 하단 전체 아이콘 그리드 구성                                                   |
| **서비스 간 무영향 격리** | 서비스 종류별 설계·구현·검증 시 **다른 서비스에 영향 0% 보장**                                                            | 서비스별 독립 패키지·전용 DB 네임스페이스 분리, `ErrorBoundary`·예외 격리, 서비스 단위 단독 검증 스펙 분리                                       |
| **Web 자동화 검증**       | Playwright 기반 E2E 웹 동작 검증                                                                                                  | 비로그인 차단, 이메일 중복·차단 정책, Admin 관리, 클릭·연결시간, 추천 배치 및 서비스 격리 자동 검증                                                |

---

### 1.3 Actor 기반 UML 설계 (`User` & `Admin User`)

현재까지의 모든 설계 요구사항을 기준으로 **일반 사용자(`User`)**와 **관리자(`Admin User`)** 두 Actor의 권한·상속 관계 및 시스템 상호작용을 UML 다이어그램으로 정의합니다.

#### 1) Actor별 역할 및 권한 매트릭스

| 기능 영역                                                       |        비로그인 방문자        |     `User` (일반 사용자)     |            `Admin User` (관리자)            |
| :-------------------------------------------------------------- | :----------------------------: | :----------------------------: | :--------------------------------------------: |
| **회원가입 (`ID`, `이름`, `E-mail`, `비밀번호`)** | O *(차단·중복 이메일 제외)* |               -               | `.env` (`ADMIN_PASSWORD`) 자동 시딩/동기화 |
| **로그인 / 로그아웃 (JWT)**                               |         로그인만 가능         |               O               |                       O                       |
| **추천 서비스 조회 (개인 Top 3 / 전체 Top 3)**            |       X *(접근 차단)*       |               O               |                  O *(상속)*                  |
| **전체 AI 서비스 아이콘 조회 및 앱 이용**                 |       X *(접근 차단)*       | O *(클릭 수·연결시간 기록)* |                  O *(상속)*                  |
| **가입 사용자 목록 조회 / 정보 변경 / 삭제**              |               X               |      X *(`403` 차단)*      |               **O (전용)**               |
| **특정 E-mail / 도메인 가입 차단 설정·해제**             |               X               |      X *(`403` 차단)*      |               **O (전용)**               |

#### 2) UML Use Case Diagram (유스케이스 다이어그램)

`Admin User`는 `User`의 모든 유스케이스를 일반화(상속)하며, 추가로 사용자 관리 및 가입 차단 이메일 정책 유스케이스를 수행합니다.

```mermaid
flowchart LR
    User(["👤 User\n(일반 사용자)"])
    Admin(["👑 Admin User\n(관리자)"])

    Admin -- "권한 상속 (Generalization)" --> User

    subgraph Portal["통합 AI App Service 플랫폼 (System Boundary)"]
        subgraph AuthUC["인증 및 가입 검증"]
            UC_Reg(["회원가입\n(ID, 이름, E-mail, 비밀번호)"])
            UC_Login(["로그인 / 로그아웃"])
            UC_CheckEmail(["차단 E-mail 및\n동일 E-mail 중복 검증"])
        end

        subgraph ServiceUC["포털 대시보드 및 AI App 이용 (로그인 필수)"]
            UC_Rec(["최상단 추천 서비스 조회\n(개인별 Top 3 / 전체 Top 3)"])
            UC_All(["하단 전체 AI 서비스\n아이콘 버튼 조회"])
            UC_UseApp(["개별 AI App 연결 및 실행"])
            UC_Track(["클릭 수(+1) 및 연결시간\n자동 측정·저장"])
            UC_OpenAI(["OpenAI API 연동 실행\n(.env API Key)"])
        end

        subgraph AdminUC["관리자 전용 운영 콘솔 (/admin)"]
            UC_EnvSync([".env (ADMIN_PASSWORD)\n기반 관리자 인증"])
            UC_UserList(["가입 사용자 목록 조회"])
            UC_UserEdit(["사용자 정보 변경\n(이름, E-mail, 권한, 비밀번호)"])
            UC_UserDel(["사용자 삭제\n(본인·최후 Admin 보호)"])
            UC_Cascade(["삭제 사용자 이용 통계\nCASCADE 자동 정리"])
            UC_BlockEmail(["특정 E-mail / 도메인\n가입 차단 등록 및 해제"])
        end
    end

    User --> UC_Reg
    User --> UC_Login
    User --> UC_Rec
    User --> UC_All
    User --> UC_UseApp

    Admin --> UC_EnvSync
    Admin --> UC_UserList
    Admin --> UC_UserEdit
    Admin --> UC_UserDel
    Admin --> UC_BlockEmail

    UC_Reg -. "include" .-> UC_CheckEmail
    UC_UseApp -. "include" .-> UC_Track
    UC_UseApp -. "extend (앱 구현 시)" .-> UC_OpenAI
    UC_UserEdit -. "include" .-> UC_CheckEmail
    UC_UserDel -. "include" .-> UC_Cascade
```

#### 3) UML Sequence Diagram (`User` & `Admin User` 전체 상호작용 흐름)

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Admin User
    actor User as User (일반 사용자)
    participant FE as Frontend (React)
    participant BE as Backend (FastAPI)
    participant DB as SQLite DB

    Note over BE,DB: 서버 시작 시 .env(ADMIN_PASSWORD) 해싱 및 Admin 계정 시딩/동기화

    rect rgb(245, 243, 255)
        Note over Admin,DB: [1] Admin 로그인 및 특정 E-mail 가입 차단 설정
        Admin->>FE: 로그인 (ADMIN_USERNAME / .env ADMIN_PASSWORD)
        FE->>BE: POST /api/auth/login
        BE->>DB: Admin 인증 확인 (role=ADMIN)
        BE-->>FE: JWT 발급 (role=ADMIN)
        Admin->>FE: 특정 이메일(bad@spam.com) 차단 추가 (/admin)
        FE->>BE: POST /api/admin/blocked-emails
        BE->>DB: blocked_emails INSERT
        BE-->>FE: 차단 등록 완료
    end

    rect rgb(240, 253, 244)
        Note over User,DB: [2] 일반 User 회원가입 (차단·중복 검증) 및 로그인
        User->>FE: 회원가입 요청 (ID, 이름, E-mail, 비밀번호)
        FE->>BE: POST /api/auth/register
        BE->>DB: 1) blocked_emails 매칭 조회 -> 2) users.email UNIQUE 중복 조회
        alt 차단된 E-mail 또는 중복 E-mail인 경우
            BE-->>FE: 403 Forbidden (차단) / 409 Conflict (이메일 중복)
            FE-->>User: 사용자 추가 불가 안내 메시지 표시
        else 유효한 신규 E-mail인 경우
            BE->>DB: users INSERT (role=USER)
            BE-->>FE: 201 Created
            User->>FE: 로그인 수행
            FE->>BE: POST /api/auth/login
            BE-->>FE: JWT 발급 (role=USER)
        end
    end

    rect rgb(239, 246, 255)
        Note over User,DB: [3] 추천 조회 및 AI App 클릭 수 · 연결시간 기록
        User->>FE: 메인 대시보드(/) 진입
        FE->>BE: GET /api/services/dashboard (JWT 포함)
        BE->>DB: 클릭 수·연결시간 가중 점수 계산
        BE-->>FE: 최상단 [개인 Top 3 / 전체 Top 3] + 하단 [전체 서비스 아이콘]
        User->>FE: 특정 AI App 아이콘 버튼 클릭
        FE->>BE: POST /api/usage/start
        BE->>DB: click_count + 1 & 세션 시작 시각 기록
        User->>FE: 앱 이용 후 대시보드 복귀(또는 탭 종료)
        FE->>BE: POST /api/usage/end (또는 Heartbeat)
        BE->>DB: 연결시간(duration_seconds) 누적 반영
    end

    rect rgb(254, 242, 242)
        Note over Admin,DB: [4] Admin의 사용자 정보 변경 및 삭제
        Admin->>FE: 사용자 정보 변경 요청 (이름/이메일 수정)
        FE->>BE: PATCH /api/admin/users/{id}
        BE->>DB: 이메일 중복·차단 검증 후 users UPDATE
        Admin->>FE: 특정 사용자 삭제 요청
        FE->>BE: DELETE /api/admin/users/{id}
        BE->>DB: users DELETE (이용 통계 ON DELETE CASCADE 정리)
        BE-->>FE: 삭제 완료 (해당 User 기존 토큰 즉시 무효화)
    end
```

#### 4) UML State Diagram (Actor 인증 및 화면 접근 상태 전이)

```mermaid
stateDiagram-v2
    [*] --> Unauthenticated : 최초 접속 (비로그인)

    state "비로그인 상태 (/login, /register)" as Unauthenticated
    state "인증된 대시보드 (/)\n상단: 개인·전체 Top 3 / 하단: 전체 아이콘" as Dashboard
    state "개별 AI App 연결 중 (/apps/:slug)\n클릭+1 & 연결시간 타이머 작동" as AppConnected
    state "관리자 콘솔 (/admin)\n회원 변경·삭제 & 차단 E-mail 설정" as AdminConsole

    Unauthenticated --> Unauthenticated : 미인증 상태로 서비스 URL 접근 시 차단·리다이렉트
    Unauthenticated --> Unauthenticated : 회원가입 실패 (차단 E-mail / 중복 E-mail)
    Unauthenticated --> Dashboard : 로그인 성공 (User 또는 Admin)

    Dashboard --> AppConnected : AI App 아이콘 클릭 (usage/start)
    AppConnected --> Dashboard : 뒤로가기 / 종료 (usage/end 누적)
    AppConnected --> Dashboard : 앱 내부 에러 시 ServiceErrorBoundary 복귀 (타 서비스 무영향)

    Dashboard --> AdminConsole : [관리자 설정] 진입 (role == ADMIN 만 허용)
    AdminConsole --> Dashboard : 대시보드로 복귀

    Dashboard --> Unauthenticated : 로그아웃 (또는 Admin에 의한 계정 삭제 시)
    AdminConsole --> Unauthenticated : 로그아웃
```

---

## 2. 시스템 아키텍처 및 디렉토리 구조

### 2.1 전체 시스템 아키텍처

```mermaid
flowchart LR
    subgraph Client["Frontend (React + Vite + Tailwind CSS)"]
        AuthUI["로그인 / 회원가입 UI\n(ID, 이름, E-mail)"]
        Guard["ProtectedRoute / AdminRoute"]
        RecSec["최상단 추천 영역\n(개인별 Top 3 / 전체 Top 3)"]
        AllSec["전체 AI 서비스 아이콘 그리드"]
        AppSlot["개별 AI App 연결 화면\n(연결시간 타이머 & OpenAI 연동 슬롯)"]
        AdminUI["관리자 페이지 (/admin)\n(회원 변경·삭제 / 차단 이메일 설정)"]
    end

    subgraph Server["Backend (FastAPI)"]
        EnvCfg["Config Loader (.env)\n(OPENAI_API_KEY, JWT_SECRET 등)"]
        AuthAPI["Auth Router\n(가입 중복·차단 검증 / JWT)"]
        AdminAPI["Admin Router\n(회원 관리 / 이메일 블랙리스트)"]
        ServiceAPI["Service & Recommendation Router\n(목록 / 추천 점수 계산)"]
        UsageAPI["Usage Tracking Router\n(Click 수 / 연결시간 기록)"]
        AIGateway["AI App Router\n(향후 개별 AI 서비스 확장)"]
    end

    subgraph Storage["Database & External API"]
        SQLite[("SQLite DB\n(users, blocked_emails,\nai_services, usage_logs)")]
        OpenAI["OpenAI API"]
    end

    AuthUI -->|회원가입/로그인| AuthAPI
    Guard -->|토큰/권한 검증| AuthAPI
    AdminUI -->|ADMIN 전용 요청| AdminAPI
    RecSec & AllSec -->|대시보드 데이터 조회| ServiceAPI
    AllSec -->|아이콘 클릭 이벤트| UsageAPI
    AppSlot -->|체류시간 Heartbeat / 종료| UsageAPI
    AppSlot -->|프롬프트/기능 요청| AIGateway

    EnvCfg -.->|시크릿/API 키 주입| AuthAPI & AIGateway
    AuthAPI & AdminAPI & ServiceAPI & UsageAPI --> SQLite
    AIGateway --> OpenAI
```

### 2.2 권장 디렉토리 구조

```text
next/
├── .gitignore                      # .venv, .env, *.db, node_modules, playwright-report 등 제외
├── backend/
│   ├── .venv/                      # [Git 제외] 프로젝트 전용 Python Virtual Environment
│   ├── .env                        # [Git 제외] 실제 API Key 및 시크릿 환경변수 파일
│   ├── .env-example                # [Git 포함] 백엔드 필수 환경변수 가이드 템플릿
│   ├── app/
│   │   ├── main.py                 # FastAPI 엔트리포인트, CORS 설정, 라우터 등록
│   │   ├── core/
│   │   │   ├── config.py           # pydantic-settings 기반 .env 자동 로드 및 필수값 검증
│   │   │   ├── security.py         # 비밀번호 해싱(bcrypt), JWT 생성/검증, get_current_admin 가드
│   │   │   └── openai_client.py    # .env의 OPENAI_API_KEY를 주입받는 공통 클라이언트 래퍼
│   │   ├── db/
│   │   │   ├── database.py         # SQLite Engine, SessionLocal 설정 (PRAGMA foreign_keys=ON)
│   │   │   └── seed.py             # .env 기반 초기 Admin 계정 및 Placeholder 아이콘 시딩
│   │   ├── models/                 # SQLAlchemy ORM 모델
│   │   │   ├── user.py             # users 테이블 (username, name, email UNIQUE, role)
│   │   │   ├── blocked_email.py    # blocked_emails 테이블 (가입 차단 이메일/도메인)
│   │   │   ├── service.py
│   │   │   └── usage.py
│   │   ├── schemas/                # Pydantic Request/Response 스키마
│   │   │   ├── auth.py
│   │   │   ├── admin.py            # 회원 수정 및 차단 이메일 관리 스키마
│   │   │   ├── service.py
│   │   │   ├── usage.py
│   │   │   └── ai_apps/            # [확장 지점] 개별 AI 서비스별 입출력 스키마
│   │   ├── services/               # 포털 공통 비즈니스 로직 계층
│   │   │   ├── email_policy.py     # 이메일 정규화, 중복 확인, 차단 목록(Blocklist) 매칭 로직
│   │   │   ├── recommendation.py   # 개인별/전체 Top 3 추천 점수 계산 로직
│   │   │   └── tracker.py          # 클릭 수 및 연결시간 세션 집계 로직
│   │   ├── ai_modules/             # [독립 격리] 서비스별 자기완결형 패키지 (타 서비스 import 금지)
│   │   │   ├── registry.py         # slug <-> AI 서비스 핸들러 매핑 레지스트리
│   │   │   └── doc_summary/        # (예시) 개별 서비스 전용 폴더 (handler, schema, prompt, model 응집)
│   │   └── routers/                # API 엔드포인트
│   │       ├── auth.py
│   │       ├── admin.py            # 관리자 전용 API (회원 조회·변경·삭제, 차단 이메일 설정)
│   │       ├── services.py
│   │       ├── usage.py
│   │       └── ai_apps.py          # 개별 AI App 공통 실행 및 서비스별 예외 격리 래퍼
│   ├── tests/
│   │   └── apps/                   # [독립 검증] 서비스 종류별 단독 백엔드 테스트 (test_{slug}.py)
│   ├── app.db                      # [Git 제외] SQLite 데이터베이스 파일
│   └── requirements.txt            # 백엔드 가상환경(.venv) 설치 패키지 명세
│
├── frontend/
│   ├── node_modules/               # [Git 제외] 프론트엔드 로컬 의존성 디렉토리
│   ├── .env                        # [Git 제외] 프론트엔드 로컬 환경변수 (API 서버 주소 등)
│   ├── .env-example                # [Git 포함] 프론트엔드 환경변수 템플릿 (API Key 미포함)
│   ├── src/
│   │   ├── api/                    # Axios 인스턴스 (VITE_API_BASE_URL 참조, JWT 첨부)
│   │   ├── context/
│   │   │   └── AuthContext.jsx     # 로그인 상태 및 사용자 정보(role 포함) 전역 관리
│   │   ├── components/
│   │   │   ├── ProtectedRoute.jsx  # 비로그인 접근 차단 가드
│   │   │   ├── AdminRoute.jsx      # 비관리자(role !== 'ADMIN') 접근 차단 가드
│   │   │   ├── ServiceErrorBoundary.jsx # [장애 격리] 개별 AI 앱 렌더링 오류의 타 서비스 전파 차단
│   │   │   ├── Header.jsx          # 사용자 이름, 관리자 페이지 버튼(Admin 전용), 로그아웃
│   │   │   ├── ServiceIconCard.jsx # 공통 AI App 아이콘 버튼 컴포넌트
│   │   │   └── RecommendBanner.jsx # 최상단 개인별 Top 3 / 전체 Top 3 섹션
│   │   ├── hooks/
│   │   │   └── useUsageTracker.js  # 클릭 기록 및 연결시간 자동 측정 커스텀 훅
│   │   ├── ai_apps/                # [독립 격리] 개별 AI 서비스 전용 UI 플러그인 폴더 (타 앱 참조 금지)
│   │   │   ├── registry.js         # slug <-> React.lazy 청크 매핑 (미등록 시 Placeholder 노출)
│   │   │   ├── PlaceholderApp.jsx  # 미정의 AI 서비스용 기본 연결 화면
│   │   │   └── SummaryApp/         # (예시) 신규 AI 서비스 전용 UI 폴더
│   │   ├── pages/
│   │   │   ├── LoginPage.jsx
│   │   │   ├── RegisterPage.jsx    # 사용자 ID, 이름, E-mail, 비밀번호 입력 폼
│   │   │   ├── DashboardPage.jsx   # 메인 포털 (추천 영역 + 전체 서비스 아이콘)
│   │   │   ├── AdminPage.jsx       # 관리자 콘솔 (사용자 변경/삭제 + 차단 이메일 관리)
│   │   │   └── AppWorkspacePage.jsx# 공통 래퍼 (타이머 + ServiceErrorBoundary + 앱 마운트)
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json                # 프론트엔드 의존성 패키지 명세
│   ├── tailwind.config.js
│   └── vite.config.js
│
└── e2e/                            # Playwright 기반 Web E2E 검증 스위트
    ├── node_modules/               # [Git 제외] E2E 검증 로컬 패키지 디렉토리
    ├── package.json                # @playwright/test 패키지 명세
    ├── playwright.config.ts        # Backend(.venv python) + Frontend 자동 기동 설정
    ├── fixtures/
    │   └── auth.fixture.ts         # 일반/Admin 계정 헬퍼 및 테스트 DB 초기화 픽스처
    └── tests/
        ├── auth-guard.spec.ts      # 비로그인 차단, 회원가입(ID/이름/이메일) 및 중복 이메일 거부 검증
        ├── admin-management.spec.ts# Admin 회원 변경·삭제 및 특정 이메일 가입 차단 검증
        ├── usage-tracking.spec.ts  # 아이콘 클릭 수 및 연결시간(체류시간) 누적 검증
        ├── recommendation.spec.ts  # 개인별 Top 3 / 전체 Top 3 순위 변동 및 상·하단 레이아웃 검증
        ├── ai-apps-routing.spec.ts # 전체 AI 서비스 아이콘 라우팅 기본 검증
        ├── service-isolation.spec.ts # 특정 서비스 오류 시 장애 격리 및 타 서비스 무영향 검증
        └── apps/                   # [독립 검증] 서비스 종류별 전용 E2E 스펙 ({slug}.spec.ts)
```

### 2.3 환경변수(`.env`) 및 `.env-example` 설계

1. **보안 및 관리 원칙**:

   - **API Key 및 `ADMIN_PASSWORD` 하드코딩 전면 금지**: `OPENAI_API_KEY`, `JWT_SECRET_KEY`, **`ADMIN_PASSWORD`**는 소스코드(`config.py`, `seed.py` 등)에 기본값(Default Fallback)을 절대 두지 않고 반드시 `backend/.env`로부터 입력받도록 `pydantic-settings`(`BaseSettings`) 필수(Required) 필드로 선언합니다.
   - **미입력·예시값 방어 검증**: `.env`에 `ADMIN_PASSWORD`(또는 `OPENAI_API_KEY`)가 누락되었거나, `.env-example`의 플레이스홀더 문자열(`change-this-...`)이 그대로 남아 있을 경우 서버 시작 단계에서 즉시 `ValidationError`를 발생시켜 취약한 기본 비밀번호로 운영되는 사고를 원천 차단합니다.
   - **프론트엔드 시크릿 노출 차단**: `VITE_` 접두사가 붙은 프론트엔드 환경변수는 브라우저 번들에 포함되므로, **`OPENAI_API_KEY`와 `ADMIN_PASSWORD`는 반드시 `backend/.env`에만 배치**합니다.
   - **`.env` vs `.env-example` 분리 운영**:
     - `.gitignore`에 `backend/.env`, `frontend/.env`를 등록하여 실제 비밀번호와 API Key가 저장소에 커밋되지 않도록 차단합니다.
     - 개발 환경 세팅 가이드를 위해 필요한 모든 키 목록이 담긴 **`backend/.env-example`**, **`frontend/.env-example`** 파일을 작성하여 저장소에 포함합니다(초기 구축 시 `.env-example`을 `.env`로 복사 후 실제 값 입력).
2. **`backend/.env-example` 명세 (설계안)**

```ini
# ==========================================
# 1. OpenAI API 설정 (AI App Service 공통 사용)
# ==========================================
OPENAI_API_KEY=sk-your-openai-api-key-here
OPENAI_DEFAULT_MODEL=gpt-4o-mini
OPENAI_MOCK_MODE=false

# ==========================================
# 2. 데이터베이스 설정 (SQLite)
# ==========================================
DATABASE_URL=sqlite:///./app.db

# ==========================================
# 3. JWT 인증 및 보안 설정
# ==========================================
JWT_SECRET_KEY=change-this-to-a-secure-random-64-char-secret
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60

# ==========================================
# 4. 초기 Admin 계정 자동 시딩 정보 (seed.py 참조)
# ==========================================
ADMIN_USERNAME=admin
ADMIN_NAME=시스템관리자
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=change-this-strong-admin-password

# ==========================================
# 5. 추천 알고리즘 가중치 및 세션 제한 설정
# ==========================================
REC_WEIGHT_CLICK=0.5
REC_WEIGHT_DURATION=0.5
MAX_SESSION_DURATION_SECONDS=3600

# ==========================================
# 6. 서버 및 CORS 허용 도메인
# ==========================================
CORS_ORIGINS=http://localhost:5173
```

3. **`frontend/.env-example` 명세 (설계안)**

```ini
# 백엔드 FastAPI 서버 기본 URL (주의: API Key 등 비밀정보 절대 기재 금지)
VITE_API_BASE_URL=http://localhost:8000

# 개별 AI App 진입 시 연결시간 갱신(Heartbeat) 전송 주기 (ms)
VITE_HEARTBEAT_INTERVAL_MS=15000
```

---

### 2.4 가상환경(Virtual Env), 필수 설치 패키지 및 `.gitignore` 설계

#### 1) 가상환경(Virtual Environment) 격리 구축 원칙

- **전역 Python 오염 원천 차단**: 모든 구현, 서버 실행, DB 시딩, 단위 테스트 및 Playwright 백엔드 구동은 호스트 OS의 글로벌 Python이 아닌 **`backend/.venv` 가상환경 내부**에서만 수행합니다.
- **프론트엔드 및 E2E 의존성 격리**: Node.js 패키지 역시 전역(`npm install -g`) 설치를 지양하고 `frontend/node_modules`, `e2e/node_modules` 로컬 프로젝트 환경에 격리 설치합니다.

```powershell
# [Windows PowerShell 기준 백엔드 가상환경(.venv) 생성 및 패키지 설치 절차]
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt

# (참고: macOS / Linux 환경 활성화 명령어: source .venv/bin/activate)
```

---

#### 2) 영역별 필수 설치 패키지(Packages) 명세

##### ① Backend 패키지 (`backend/requirements.txt`)

| 분류                             | 패키지명                                                      | 용도 및 선정 사유                                                                                                           |
| :------------------------------- | :------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------- |
| **웹 프레임워크 / 서버**   | `fastapi`, `uvicorn[standard]`                            | 비동기 REST API 서버 및 ASGI 구동 엔진                                                                                      |
| **데이터베이스 ORM**       | `sqlalchemy`                                                | SQLite(`app.db`) 테이블 매핑, 트랜잭션 및 `CASCADE` 관계 관리 *(SQLite 드라이버 `sqlite3`는 Python 표준 내장 사용)* |
| **환경변수 / 데이터 검증** | `pydantic[email]`, `pydantic-settings`, `python-dotenv` | `.env` 자동 로드·검증 및 회원가입 `EmailStr`(이메일 형식) 유효성 검사                                                  |
| **인증 / 암호화**          | `PyJWT`, `bcrypt`, `python-multipart`                   | JWT Access Token 발급·검증, 비밀번호 단방향 해싱, 로그인 폼 파싱                                                           |
| **AI 연동**                | `openai`                                                    | 개별 AI App 서비스에서 공통으로 사용하는 공식 OpenAI Python SDK                                                             |
| **백엔드 단독 테스트**     | `pytest`, `pytest-asyncio`, `httpx`                     | FastAPI `TestClient` 및 서비스별 독립 단위/통합 테스트 실행                                                               |

```txt
# backend/requirements.txt 설계안
fastapi>=0.115.0,<1.0.0
uvicorn[standard]>=0.30.0,<1.0.0
sqlalchemy>=2.0.30,<3.0.0
pydantic[email]>=2.8.0,<3.0.0
pydantic-settings>=2.4.0,<3.0.0
python-dotenv>=1.0.1,<2.0.0
PyJWT>=2.9.0,<3.0.0
bcrypt>=4.2.0,<5.0.0
python-multipart>=0.0.9,<1.0.0
openai>=1.50.0,<2.0.0
pytest>=8.3.0,<9.0.0
pytest-asyncio>=0.24.0,<1.0.0
httpx>=0.27.0,<1.0.0
```

##### ② Frontend 패키지 (`frontend/package.json`)

| 구분                      | 패키지명                                       | 용도                                                                                    |
| :------------------------ | :--------------------------------------------- | :-------------------------------------------------------------------------------------- |
| **dependencies**    | `react`, `react-dom`                       | 코어 UI 렌더링 및 `ErrorBoundary`, `React.lazy` 코드 스플리팅                       |
| **dependencies**    | `react-router-dom`                           | `/login`, `/register`, `/`, `/admin`, `/apps/:slug` 클라이언트 라우팅 및 가드 |
| **dependencies**    | `axios`                                      | 백엔드 REST API 통신 및 JWT Authorization 헤더 인터셉터                                 |
| **dependencies**    | `lucide-react`                               | AI App 서비스 연결 아이콘 버튼 렌더링                                                   |
| **devDependencies** | `vite`, `@vitejs/plugin-react`             | 프론트엔드 번들러 및 고속 개발 서버                                                     |
| **devDependencies** | `tailwindcss`, `postcss`, `autoprefixer` | 유틸리티 기반 반응형 스타일링                                                           |

```powershell
# 프론트엔드 로컬 패키지 설치 명령어 (frontend/ 디렉토리)
npm install react react-dom react-router-dom axios lucide-react
npm install -D vite @vitejs/plugin-react tailwindcss postcss autoprefixer
```

##### ③ Web E2E 검증 패키지 (`e2e/package.json`)

| 구분                      | 패키지명 / 바이너리                 | 용도                                                    |
| :------------------------ | :---------------------------------- | :------------------------------------------------------ |
| **devDependencies** | `@playwright/test`                | 멀티 브라우저 컨텍스트 기반 E2E 자동 검증 러너          |
| **브라우저 엔진**   | `npx playwright install chromium` | 로컬 격리 실행용 헤드리스/헤디드 브라우저 바이너리 설치 |

---

#### 3) 루트 `.gitignore` 명세 (설계안)

가상환경(`.venv`), 실제 API Key가 담긴 `.env`, 로컬 SQLite DB 파일, 빌드·테스트 산출물이 Git에 커밋되지 않도록 차단하되, **`.env-example` 템플릿은 명시적으로 추적 허용(`!`)**합니다.

```gitignore
# ==========================================
# 1. Python Virtual Environment & Cache
# ==========================================
.venv/
venv/
env/
backend/.venv/
__pycache__/
*.py[cod]
*$py.class
.pytest_cache/

# ==========================================
# 2. Environment Variables (API Keys 보호)
# ==========================================
.env
.env.*
backend/.env
frontend/.env
!.env-example
!backend/.env-example
!frontend/.env-example

# ==========================================
# 3. SQLite Database & Journal Files
# ==========================================
*.db
*.sqlite
*.sqlite3
*.db-journal
*.db-wal
*.db-shm

# ==========================================
# 4. Node.js / Vite Frontend & E2E
# ==========================================
node_modules/
dist/
dist-ssr/
.vite/
*.local

# ==========================================
# 5. Playwright Test Artifacts
# ==========================================
playwright-report/
test-results/
blob-report/
playwright/.cache/

# ==========================================
# 6. OS & IDE Metadata
# ==========================================
.DS_Store
Thumbs.db
.vscode/
.idea/
```

---

## 3. 데이터베이스 설계 (SQLite)

### 3.1 ERD (Entity-Relationship Diagram)

```mermaid
erDiagram
    USERS ||--o{ SERVICE_USAGE_LOGS : "records (CASCADE)"
    USERS ||--o{ USER_SERVICE_STATS : "aggregates (CASCADE)"
    USERS ||--o{ BLOCKED_EMAILS : "registers"
    AI_SERVICES ||--o{ SERVICE_USAGE_LOGS : "logged_in"
    AI_SERVICES ||--o{ USER_SERVICE_STATS : "aggregated_in"

    USERS {
        INTEGER id PK
        TEXT username UK "사용자 로그인 ID (중복 불가)"
        TEXT name "사용자 실명/표시 이름"
        TEXT email UK "사용자 E-mail (소문자 정규화, 중복 추가 불가)"
        TEXT password_hash "bcrypt 암호화 해시"
        TEXT role "USER | ADMIN (기본값 USER)"
        DATETIME created_at "가입 일시"
        DATETIME last_login_at "최근 로그인 일시"
    }

    BLOCKED_EMAILS {
        INTEGER id PK
        TEXT email_pattern UK "차단 대상 이메일(예: bad@a.com) 또는 도메인(예: @spam.com)"
        TEXT match_type "EXACT(정확 일치) | DOMAIN(도메인 일치)"
        TEXT reason "차단 사유 메모"
        INTEGER created_by FK "설정한 Admin user_id"
        DATETIME created_at "등록 일시"
    }

    AI_SERVICES {
        INTEGER id PK
        TEXT slug UK "라우팅 식별자 (예: app-01)"
        TEXT name "앱 표시명 (예: AI Service 01)"
        TEXT description "간단 설명 (미정 시 기본 문구)"
        TEXT icon_key "Lucide 아이콘 식별자"
        TEXT badge_color "아이콘 배경 테마 색상"
        TEXT route_path "연결 경로 (/apps/app-01)"
        BOOLEAN is_active "활성화 여부"
        INTEGER default_order "기본 정렬 순서"
        DATETIME created_at
    }

    SERVICE_USAGE_LOGS {
        INTEGER id PK
        INTEGER user_id FK
        INTEGER service_id FK
        DATETIME clicked_at "아이콘 클릭(진입) 시각"
        DATETIME last_active_at "마지막 활성(Heartbeat/종료) 시각"
        INTEGER duration_seconds "연결 유지 시간(초)"
        TEXT status "ACTIVE | CLOSED"
    }

    USER_SERVICE_STATS {
        INTEGER user_id PK, FK
        INTEGER service_id PK, FK
        INTEGER click_count "누적 클릭 수"
        INTEGER total_duration_seconds "누적 연결 시간(초)"
        DATETIME last_used_at "최근 이용 일시"
    }
```

### 3.2 테이블 설계 의도

1. **`users` (회원 및 Admin 통합 관리)**:
   - 일반 사용자는 가입 시 **사용자 ID(`username`), 이름(`name`), E-mail(`email`)**, 비밀번호를 필수로 등록합니다.
   - `email`은 저장 전 항상 `strip().lower()`로 소문자 정규화하고 DB 레벨 **`UNIQUE` 제약조건**을 부여하여, 대소문자만 다른 동일 이메일(예: `User@test.com` vs `user@test.com`)로도 중복 추가되지 않도록 원천 차단합니다.
   - 서버 기동 시 `seed.py`에서 `backend/.env`의 `ADMIN_USERNAME`, `ADMIN_NAME`, `ADMIN_EMAIL` 및 **`ADMIN_PASSWORD`**를 입력받아 `bcrypt` 해싱 후 기본 `ADMIN` 계정을 생성·동기화합니다(코드 내 비밀번호 하드코딩 없음).
2. **`blocked_emails` (가입 차단 이메일 정책)**:
   - Admin이 가입을 허용하지 않을 특정 이메일 주소(`EXACT`, 예: `abuser@example.com`)뿐만 아니라 필요시 특정 메일 도메인 전체(`DOMAIN`, 예: `@disposable.com`)까지 차단 등록할 수 있도록 설계합니다.
3. **회원 삭제 시 참조 무결성 (`ON DELETE CASCADE`)**:
   - SQLite 연결 시 `PRAGMA foreign_keys = ON`을 활성화하고 `service_usage_logs.user_id`, `user_service_stats.user_id`에 `ON DELETE CASCADE`를 설정합니다. Admin이 특정 사용자를 삭제하면 해당 사용자의 이용 기록도 함께 정리되어 고아 데이터가 남지 않으며 전체 추천 순위에도 즉시 반영됩니다.
4. **`ai_services` 및 이용 통계 이원화**:
   - `ai_services`는 서비스 종류 확정 전까지 플레이스홀더 아이콘을 시딩하며, `service_usage_logs`(세션 원본)와 `user_service_stats`(누적 집계)를 분리하여 추천 조회 속도를 최적화합니다.

---

## 4. 핵심 기능 상세 설계

### 4.1 회원가입(ID·이름·E-mail), 중복 방지 및 비로그인 차단 설계

- **회원가입 필수 입력 항목**: `사용자 ID (username)`, `이름 (name)`, `E-mail (email)`, `비밀번호 (password)` (Pydantic `EmailStr`로 이메일 형식 유효성 검증 수행).
- **가입/사용자 추가 시 3단계 검증 로직 (`email_policy.py`)**:
  1. **가입 차단 이메일(Blocklist) 검증**: 정규화된 `email`이 `blocked_emails` 테이블의 `EXACT` 항목과 일치하거나 `DOMAIN` 패턴에 해당하면 즉시 가입을 거부합니다 (`403 Forbidden`, *"관리자 정책에 의해 가입이 제한된 이메일입니다."*).
  2. **동일 E-mail 중복 검증**: `users.email`에 동일한 이메일이 이미 존재하면 사용자 추가를 거부합니다 (`409 Conflict`, *"이미 등록된 이메일 주소입니다."*).
  3. **사용자 ID 중복 검증**: `users.username`에 동일한 ID가 존재하면 거부합니다 (`409 Conflict`, *"이미 사용 중인 사용자 ID입니다."*).
- **비로그인 완벽 차단 (2중 방어)**:
  1. **Frontend 차원 (`ProtectedRoute`)**: 로그인 토큰이 없으면 대시보드(`/`) 및 모든 하위 경로 접근 시 즉시 `/login`으로 리다이렉트합니다.
  2. **Backend 차원 (`get_current_user` Dependency)**: 회원가입·로그인 외 모든 API에서 JWT 서명 및 DB 내 실제 사용자 존재 여부를 검증합니다(Admin에 의해 삭제된 사용자의 토큰은 즉시 무효화되어 `401 Unauthorized` 처리).

### 4.2 관리자(Admin) `.env` 비밀번호 주입 · 사용자 관리 및 특정 E-mail 차단 설정 설계

- **`.env` 기반 Admin 비밀번호 주입 및 동기화 (`seed.py`)**:
  - Admin 계정의 비밀번호는 코드 내에 기본 문자열을 두지 않고 **오직 `backend/.env`의 `ADMIN_PASSWORD` 값으로부터 입력**받습니다.
  - 서버 시작(`lifespan`) 시 `ADMIN_USERNAME` 계정이 DB에 없으면 `ADMIN_PASSWORD`를 `bcrypt` 해싱하여 신규 생성하고, 이미 존재하더라도 `.env`의 `ADMIN_PASSWORD`가 변경된 경우(`bcrypt.checkpw` 불일치 시) 새 해시값으로 자동 갱신(Sync)하여 운영자가 `.env` 수정만으로 Admin 비밀번호를 안전하게 교체·복구할 수 있도록 합니다.
- **권한 분리 (`get_current_admin` & `AdminRoute`)**:
  - 로그인 시 사용자 정보에 `role`(`USER` | `ADMIN`)이 포함됩니다.
  - 백엔드 `/api/admin/*` 하위 모든 엔드포인트는 `current_user.role == "ADMIN"`을 강제하며, 일반 회원이 호출 시 `403 Forbidden`을 반환합니다. 프론트엔드 역시 `AdminRoute`를 통해 비관리자의 `/admin` 진입을 차단합니다.
- **사용자 변경(수정) 기능 (`PATCH /api/admin/users/{user_id}`)**:
  - Admin은 등록된 사용자의 **이름(`name`), E-mail(`email`), 권한(`role`), 비밀번호 초기화(선택)**를 수정할 수 있습니다.
  - 이메일 변경 시에도 **기존 타 사용자의 이메일과 동일한지 중복 검사(`409 Conflict`)** 및 **차단 이메일 목록 해당 여부 검사**를 동일하게 적용하여 중복 이메일 발생을 막습니다.
- **사용자 삭제 기능 (`DELETE /api/admin/users/{user_id}`)**:
  - Admin은 문제 계정이나 탈퇴 요청 사용자를 삭제할 수 있습니다.
  - **안전장치**: 현재 로그인한 Admin **본인 계정 삭제 금지** 및 시스템 내 **최소 1명의 Admin 유지 보장** 규칙을 적용하여 관리자 권한 상실 사고를 방지합니다.
- **특정 E-mail 가입 차단 설정 (`POST / DELETE /api/admin/blocked-emails`)**:
  - Admin은 관리자 화면에서 특정 이메일(예: `blocked_user@test.com`) 또는 특정 도메인(예: `@spammail.com`)과 차단 사유를 입력해 실시간으로 등록·해제할 수 있습니다.
  - 차단 등록 이후 해당 이메일로는 신규 회원가입(및 이메일 변경)이 즉시 불가능해집니다.

### 4.3 클릭 수 및 연결시간 측정 메커니즘

사용자가 서비스 아이콘 버튼을 클릭한 시점부터 해당 앱에서 이탈할 때까지의 데이터를 누락 없이 기록합니다.

```mermaid
sequenceDiagram
    actor User as 로그인 사용자
    participant Dash as 대시보드 페이지
    participant AppView as 개별 AI App 페이지
    participant API as FastAPI (Usage Router)
    participant DB as SQLite

    User->>Dash: AI App 아이콘 버튼 클릭
    Dash->>API: POST /api/usage/start { service_id }
    API->>DB: usage_logs 생성(status=ACTIVE) & click_count + 1
    API-->>Dash: { session_id } 반환
    Dash->>AppView: /apps/{slug}?session={session_id} 이동

    loop 15~30초 주기 (연결 유지 중)
        AppView->>API: POST /api/usage/heartbeat { session_id }
        API->>DB: last_active_at 및 duration_seconds 증분 갱신
    end

    alt 뒤로가기 / '홈으로' 버튼 클릭 시
        User->>AppView: 앱 종료(이탈)
        AppView->>API: POST /api/usage/end { session_id }
        API->>DB: 최종 duration_seconds 확정 (status=CLOSED) & total_duration 갱신
    else 브라우저 탭 강제 닫기 / 새로고침 시
        AppView->>API: fetch('/api/usage/end', { keepalive: true })
        API->>DB: 최종 duration_seconds 확정 (status=CLOSED)
    end
```

- **예외 방어 설계 (유휴/비정상 종료 보정)**:
  - 브라우저 크래시 등으로 `end` 이벤트가 도달하지 못한 `ACTIVE` 세션은 `last_active_at - clicked_at` 값을 기준으로 연결 시간을 마감 처리합니다.
  - 탭을 켜둔 채 장시간 방치하여 추천 점수가 왜곡되는 현상을 막기 위해 **단일 세션 최대 인정 시간 Cap**(예: 최대 3,600초 = 1시간, 또는 일정 시간 무응답 시 Heartbeat 일시정지)을 둡니다.

### 4.4 추천 서비스 선정 알고리즘 (개인별 Top 3 / 전체 Top 3)

클릭 수(단위: 회)와 연결 시간(단위: 초)은 스케일이 다르므로, 단순 합산 시 연결 시간(초)이 점수를 지배하게 됩니다. 이를 방지하기 위해 **로그 완화 + Min-Max 정규화 가중 합산** 방식을 사용합니다.

#### 1) 지표 전처리 및 정규화

대상 집합(개인 통계 또는 전체 합산 통계) 내의 각 서비스 $i$에 대하여:

- 누적 클릭 수: $C_i$, 누적 연결 시간(초): $T_i$
- 연결 시간의 극단치 영향을 완화하기 위해 로그 변환 적용: $T'_i = \ln(1 + T_i)$, $C'_i = \ln(1 + C_i)$
- 집합 내 최대값 기준으로 $0 \sim 1$ 범위 정규화 (분모가 0일 경우 0 처리):

$$
\hat{C}_i = \frac{C'_i}{\max_k(C'_k)}, \quad \hat{T}_i = \frac{T'_i}{\max_k(T'_k)}
$$

#### 2) 최종 추천 점수 산식

$$
\text{Score}_i = w_c \cdot \hat{C}_i + w_t \cdot \hat{T}_i \quad (w_c = 0.5,\; w_t = 0.5)
$$

- 가중치 $w_c$(클릭 빈도 비중)와 $w_t$(연결 시간 비중)는 환경설정(`config.py`)으로 분리하여 운영 중 쉽게 튜닝할 수 있도록 설계합니다.
- **동점자 처리(Tie-breaker)**: `Score`가 동일할 경우 `최근 이용 시각(last_used_at) 최신순` → `기본 정렬 순서(default_order) 오름차순`으로 정렬하여 상위 3개를 확정합니다.

#### 3) 추천 구분 및 초기 데이터 부족(Cold Start) 처리 정책

| 추천 구분                   | 집계 기준                                                                                    | Cold Start (이용 이력 3개 미만 시) 처리                                                                                                                                                    |
| :-------------------------- | :------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **개인별 추천 Top 3** | 현재 로그인한 `user_id`의 서비스별 `(click_count, total_duration_seconds)` 기준 상위 3개 | 본인이 1회 이상 이용한 서비스를 우선 배치하고, 부족한 슬롯(예: 신규 가입자 0개)은 **전체 추천 순위(또는 기본 순서)**로 채우되 카드에 `기본 추천` 배지를 표시하여 개인화 전 상태임을 구분 |
| **전체 추천 Top 3**   | 모든 사용자의 서비스별 `(SUM(click_count), SUM(total_duration_seconds))` 기준 상위 3개     | 서비스 오픈 직후 전체 로그가 3개 미만인 경우 `ai_services.default_order` 상위 순으로 부족분 보충                                                                                         |

### 4.5 AI App 아이콘 구성 및 OpenAI 연동 확장 구조

- **현재 단계 (서비스 종류 미정)**:
  - 대시보드에는 각 서비스를 상징하는 깔끔한 아이콘 카드(예: `Sparkles`, `Bot`, `FileText`, `Code`, `Languages`, `Image`, `BarChart`, `Mic` 등 Lucide 아이콘 활용)만 렌더링합니다.
  - 아이콘 클릭 시 `/apps/:slug` 화면으로 연결되며, 연결 시간 측정이 즉시 시작됩니다. 해당 화면에는 앱 아이콘/타이틀, 실시간 연결 시간 표시 배지, 그리고 향후 실제 AI 인터페이스가 들어갈 **Placeholder 컨테이너**가 표시됩니다.
- **향후 확장 단계 (개별 OpenAI 서비스 정의 시)**:
  - 백엔드의 `core/openai_client.py`에 공통 `AsyncOpenAI` 클라이언트를 구성해 두며, 향후 서비스가 확정되면 `/api/ai-apps/{slug}/run` 라우터에 프롬프트 템플릿과 응답 스트리밍(SSE) 핸들러만 추가하면 기존 인증·추천·트래킹 인프라를 그대로 재사용할 수 있습니다.

---

## 5. REST API 명세

회원가입·로그인을 제외한 모든 API는 `Authorization: Bearer <access_token>` 헤더가 필수이며, **Admin** 도메인은 추가로 `role == "ADMIN"` 권한을 검증합니다.

| 도메인            |   Method   | Endpoint                                 | 설명                                                                                                                |       권한 요구       |
| :---------------- | :--------: | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------ | :--------------------: |
| **Auth**    |  `POST`  | `/api/auth/register`                   | 신규 회원가입 (`username`, `name`, `email`, `password` 필수 / 차단 이메일 `403`, 중복 이메일·ID `409`) |          공개          |
| **Auth**    |  `POST`  | `/api/auth/login`                      | 로그인(`username` + `password`) 및 JWT Access Token 발급                                                        |          공개          |
| **Auth**    |  `GET`  | `/api/auth/me`                         | 현재 로그인한 사용자 프로필 조회 (`id`, `username`, `name`, `email`, `role`)                              | **USER / ADMIN** |
| **Admin**   |  `GET`  | `/api/admin/users`                     | 전체 가입 사용자 목록 검색 및 조회                                                                                  |  **ADMIN 전용**  |
| **Admin**   | `PATCH` | `/api/admin/users/{user_id}`           | 사용자 정보 변경 (`name`, `email`[중복·차단 검증], `role`, 비밀번호 재설정)                                  |  **ADMIN 전용**  |
| **Admin**   | `DELETE` | `/api/admin/users/{user_id}`           | 사용자 삭제 (본인/최후 Admin 삭제 방지 + 이용 로그 CASCADE 삭제)                                                    |  **ADMIN 전용**  |
| **Admin**   |  `GET`  | `/api/admin/blocked-emails`            | 가입 차단 이메일/도메인 정책 목록 조회                                                                              |  **ADMIN 전용**  |
| **Admin**   |  `POST`  | `/api/admin/blocked-emails`            | 특정 E-mail(`EXACT`) 또는 도메인(`DOMAIN`) 가입 차단 추가                                                       |  **ADMIN 전용**  |
| **Admin**   | `DELETE` | `/api/admin/blocked-emails/{block_id}` | 등록된 가입 차단 E-mail 설정 해제                                                                                   |  **ADMIN 전용**  |
| **Service** |  `GET`  | `/api/services/dashboard`              | **개인별 추천 Top 3**, **전체 추천 Top 3**, **전체 서비스 목록** 일괄 조회                        | **USER / ADMIN** |
| **Service** |  `GET`  | `/api/services/{slug}`                 | 특정 AI App 메타데이터 상세 조회                                                                                    | **USER / ADMIN** |
| **Usage**   |  `POST`  | `/api/usage/start`                     | 아이콘 클릭 시 호출: 클릭 수 +1 증가 및 연결 세션 생성                                                              | **USER / ADMIN** |
| **Usage**   |  `POST`  | `/api/usage/heartbeat`                 | 연결 유지 중 주기적 호출: 세션 활성 시각 및 누적 시간 갱신                                                          | **USER / ADMIN** |
| **Usage**   |  `POST`  | `/api/usage/end`                       | 앱 이탈/종료 시 호출: 세션 종료 확정 및 최종 연결시간 반영                                                          | **USER / ADMIN** |
| **AI App**  |  `POST`  | `/api/ai-apps/{slug}/run`              | (확장 예약) 개별 앱에서 OpenAI API 호출 게이트웨이                                                                  | **USER / ADMIN** |

### 주요 요청/응답 페이로드 예시

#### 1) 일반 사용자 회원가입 요청 (`POST /api/auth/register`)

```json
{
  "username": "hong123",
  "name": "홍길동",
  "email": "hong@example.com",
  "password": "StrongPassword!123"
}
```

> - 동일 `email`이 이미 존재할 경우: `409 Conflict` (`{"detail": "이미 등록된 이메일 주소입니다."}`) 반환 및 사용자 추가 차단
> - `blocked_emails`에 등록된 `email`일 경우: `403 Forbidden` (`{"detail": "가입이 제한된 이메일 주소입니다."}`) 반환 및 사용자 추가 차단

#### 2) Admin 특정 이메일 차단 등록 요청 (`POST /api/admin/blocked-emails`)

```json
{
  "email_pattern": "blocked_user@spam.com",
  "match_type": "EXACT",
  "reason": "운영 정책 위반 계정 재가입 방지"
}
```

#### 3) 대시보드 조회 응답 (`GET /api/services/dashboard`)

```json
{
  "personal_top3": [
    {
      "id": 2,
      "slug": "app-02",
      "name": "AI Service 02",
      "icon_key": "Bot",
      "badge_color": "indigo",
      "route_path": "/apps/app-02",
      "my_clicks": 14,
      "my_duration_seconds": 1850,
      "score": 0.96,
      "is_fallback": false
    }
  ],
  "global_top3": [
    {
      "id": 5,
      "slug": "app-05",
      "name": "AI Service 05",
      "icon_key": "Sparkles",
      "badge_color": "emerald",
      "route_path": "/apps/app-05",
      "total_clicks": 128,
      "total_duration_seconds": 19400,
      "score": 1.0,
      "is_fallback": false
    }
  ],
  "all_services": [
    {
      "id": 1,
      "slug": "app-01",
      "name": "AI Service 01",
      "icon_key": "Layers",
      "badge_color": "blue",
      "route_path": "/apps/app-01"
    }
  ]
}
```

---

## 6. 프론트엔드 화면(UI/UX) 레이아웃 설계

### 6.1 화면 흐름도

1. **비로그인 접속 시**: 모든 경로(`/*`) → `/login` 화면으로 강제 이동.
   - `/register`(회원가입) 화면에서는 **사용자 ID, 이름, E-mail, 비밀번호**를 입력받으며, 중복 이메일이나 가입 차단된 이메일 입력 시 인라인 경고 메시지를 표시하고 가입을 차단합니다.
2. **로그인 완료 시**: 메인 대시보드(`/`) 진입.
   - **최상단**: 추천 AI App 영역 — **개인별 추천 3개**와 **전체 추천 3개**를 최상단에 배치.
   - **하단**: **전체 서비스** 영역 — 등록된 모든 AI App으로 연결되는 아이콘 버튼 그리드 배치.
   - **상단 헤더**: 로그인한 사용자 이름 표시, 로그아웃 버튼 제공. 로그인 계정이 **`ADMIN`인 경우에만 `[⚙️ 관리자 설정]` 버튼**이 추가 노출됩니다.
3. **아이콘 버튼 클릭 시**: 클릭 로그 전송과 동시에 `/apps/:slug` 화면으로 전환되며 상단 바에 연결 시간 타이머와 `← 전체 서비스로 돌아가기` 버튼 제공.
4. **관리자 콘솔(`/admin`, Admin 전용)**: 일반 회원 정보 변경·삭제 및 가입 차단 E-mail 정책을 실시간 관리합니다.

### 6.2 메인 대시보드 와이어프레임 구조

```text
+-----------------------------------------------------------------------------------+
|  [로고] 통합 AI App Portal        [⚙️ 관리자 설정(Admin전용)] 👤 홍길동님 [로그아웃] |
+-----------------------------------------------------------------------------------+
|                                                                                   |
|  ★ 추천 AI 서비스 (이용 빈도 및 연결시간 기반)                                       |
|  +---------------------------------------+ +------------------------------------+ |
|  | 👤 나의 추천 Top 3 (개인별)            | | 🌐 전체 인기 Top 3 (전체 사용자)    | |
|  |  +---------+  +---------+  +---------+| | +---------+  +---------+  +--------+ |
|  |  | [Icon2] |  | [Icon5] |  | [Icon1] || | | [Icon5] |  | [Icon3] |  | [Icon2]| |
|  |  | App 02  |  | App 05  |  | App 01  || | | App 05  |  | App 03  |  | App 02 | |
|  |  | 14회·30m|  |  8회·22m|  |  5회·10m|| | | 128회   |  |  95회   |  |  80회  | |
|  |  +---------+  +---------+  +---------+| | +---------+  +---------+  +--------+ |
|  +---------------------------------------+ +------------------------------------+ |
|                                                                                   |
|  -------------------------------------------------------------------------------  |
|                                                                                   |
|  ■ 전체 AI 서비스 (All Services)                                                   |
|  +-----------+  +-----------+  +-----------+  +-----------+  +-----------+        |
|  |  [Icon1]  |  |  [Icon2]  |  |  [Icon3]  |  |  [Icon4]  |  |  [Icon5]  |        |
|  |  App 01   |  |  App 02   |  |  App 03   |  |  App 04   |  |  App 05   |        |
|  +-----------+  +-----------+  +-----------+  +-----------+  +-----------+        |
|  +-----------+  +-----------+  +-----------+                                      |
|  |  [Icon6]  |  |  [Icon7]  |  |  [Icon8]  |                                      |
|  |  App 06   |  |  App 07   |  |  App 08   |                                      |
|  +-----------+  +-----------+  +-----------+                                      |
|                                                                                   |
+-----------------------------------------------------------------------------------+
```

> **참고**: 추천 영역의 아이콘 버튼을 클릭하더라도 동일하게 해당 서비스로의 클릭 수 및 연결 시간이 누적되어 다음 대시보드 진입 시 추천 순위에 실시간 반영됩니다.

### 6.3 관리자(Admin) 페이지 와이어프레임 구조 (`/admin`)

```text
+-----------------------------------------------------------------------------------+
|  [← 대시보드로]  ⚙️ 시스템 관리자 콘솔                            👑 관리자 (admin) |
+-----------------------------------------------------------------------------------+
|  [1. 가입 사용자 관리 (변경 / 삭제)]                                               |
|  +------------+----------+----------------------+--------+----------------------+ |
|  | 사용자 ID  | 이름     | E-mail (중복불가)    | 권한   | 관리 작업            | |
|  +------------+----------+----------------------+--------+----------------------+ |
|  | admin      | 관리자   | admin@portal.local   | ADMIN  | [정보변경] (삭제불가)| |
|  | hong123    | 홍길동   | hong@example.com     | USER   | [정보변경]  [삭제]   | |
|  | kim99      | 김철수   | kim@company.co.kr    | USER   | [정보변경]  [삭제]   | |
|  +------------+----------+----------------------+--------+----------------------+ |
|                                                                                   |
|  [2. 가입 차단 E-mail 설정 (특정 이메일/도메인 가입 제한)]                         |
|  차단 유형: [정확 일치(EXACT) ▼]  이메일/패턴: [bad@spam.com    ]  [+ 차단 추가]  |
|  +---------------------------+---------------+----------------------+-----------+ |
|  | 차단 대상 패턴            | 유형          | 사유                 | 관리      | |
|  +---------------------------+---------------+----------------------+-----------+ |
|  | bad@spam.com              | 특정 이메일   | 부정 가입 차단       | [차단해제]| |
|  | @temp-mail.org            | 도메인 전체   | 일회용 메일 차단     | [차단해제]| |
|  +---------------------------+---------------+----------------------+-----------+ |
+-----------------------------------------------------------------------------------+
```

---

## 7. 서비스 종류별 독립 설계·구현·검증 및 타 서비스 무영향(Isolation) 아키텍처

향후 구체적인 AI 서비스(예: 문서 요약기, 번역기, 이미지 생성기, 코드 리뷰어 등)를 종류별로 설계·구현·검증할 때 **포털 코어 기능은 물론 기존에 운영 중인 다른 AI 서비스에 단 1%의 영향(코드 충돌, DB 스키마 변경, 런타임 장애 전파, 테스트 간섭)도 주지 않도록** **격벽(Bulkhead) + 레지스트리(Registry)** 구조로 설계합니다.

### 7.1 서비스 간 무영향(Zero Cross-Impact) 격리 구조도

```mermaid
flowchart TB
    subgraph Core["포털 공통 코어 (변경 없음 / 전 서비스 공유)"]
        Auth["인증 / Admin 권한 / 이메일 정책"]
        Dash["대시보드 & 개인/전체 Top 3 추천"]
        Track["클릭 수 & 연결시간 수집 (AppWorkspacePage)"]
        ErrBound["ServiceErrorBoundary & API 예외 격리 래퍼"]
    end

    subgraph SvcA["AI Service A (예: doc-summary)"]
        UI_A["Frontend 청크\nsrc/ai_apps/SummaryApp/"]
        BE_A["Backend 패키지\nai_modules/doc_summary/"]
        DB_A[("전용 테이블 (선택)\napp_doc_summary_*")]
        Test_A["단독 테스트\napps/doc-summary.spec.ts"]
    end

    subgraph SvcB["AI Service B (예: code-review)"]
        UI_B["Frontend 청크\nsrc/ai_apps/CodeReviewApp/"]
        BE_B["Backend 패키지\nai_modules/code_review/"]
        DB_B[("전용 테이블 (선택)\napp_code_review_*")]
        Test_B["단독 테스트\napps/code-review.spec.ts"]
    end

    Core --> ErrBound
    ErrBound -->|독립 마운트 & 장애 차단| SvcA
    ErrBound -->|독립 마운트 & 장애 차단| SvcB
    SvcA x--x|"직접 참조/Import 절대 금지"| SvcB
```

---

### 7.2 단계별(설계 · 구현 · 검증) 타 서비스 무영향 보장 원칙

| 단계                                                          | 격리(Isolation) 설계 규칙                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 다른 서비스에 영향이 없는 이유                                                                                           |
| :------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------- |
| **1. 설계 격리***(코드 & DB)*                         | - **서비스 간 상호 Import 금지**: `ai_modules/{slug}/` 및 `src/ai_apps/{AppName}/` 내부 코드는 타 서비스 폴더를 절대 참조하지 않고 공통 코어 모듈만 단방향 호출- **전용 DB 테이블 네임스페이스 분리**: 특정 AI 서비스가 자체 저장소(예: 요약 기록, 채팅 내역)가 필요할 경우 기존 공통 테이블(`users`, `ai_services`, `usage_logs`)을 수정하지 않고 **`app_{slug}_*` 접두사 전용 테이블**로 독립 설계- **`is_active` 피처 플래그 제어**: 개발·점검 중인 서비스는 `ai_services.is_active=False`로 설정하여 운영 중인 타 서비스 노출·추천에 간섭 없이 배포 가능                                                                                                                                                                                                                                                                          | 특정 서비스의 기획 변경·스키마 수정·비활성화가 발생해도 다른 서비스의 DB 쿼리나 비즈니스 로직은 전혀 건드리지 않음     |
| **2. 구현 및 런타임 장애 격리***(Frontend & Backend)* | - **Frontend `ServiceErrorBoundary` 적용**: `AppWorkspacePage.jsx`에서 개별 앱 렌더링 영역을 `<ServiceErrorBoundary key={slug}>`로 감싸, 신규 서비스 UI에서 JS 런타임 에러가 발생해도 전체 화면 백지화(Crash)를 막고 해당 앱 내부에만 복구 안내 및 `[대시보드로 돌아가기]` 제공- **`React.lazy()` 번들 청크 분리**: 각 서비스 UI를 동적 import로 분리 빌드하여 특정 서비스의 무거운 라이브러리 추가가 타 서비스 초기 로딩 속도에 영향을 주지 않음- **전역 상태 오염 금지**: 서비스 고유 상태는 전역 Context에 올리지 않고 해당 앱 로컬 상태로만 관리하여 이탈 시 메모리 자동 해제- **Backend 핸들러 예외 캡슐화**: `routers/ai_apps.py`가 개별 `ai_modules/{slug}` 실행을 `try/except`로 감싸, 특정 AI 서비스의 프롬프트 오류·타임아웃 발생 시 해당 요청에만 `500/502` 표준 응답을 내려주고 FastAPI 서버나 타 서비스 API는 정상 유지 | 한 서비스에 버그나 외부 API 지연/오류가 발생하더라도 다른 AI 서비스 이용, 로그인, 추천, 연결시간 기록은 100% 정상 작동함 |
| **3. 검증 격리***(단독 테스트 & 모킹)*                | - **서비스별 독립 테스트 파일 분리**: 백엔드(`backend/tests/apps/test_{slug}.py`)와 Playwright(`e2e/tests/apps/{slug}.spec.ts`) 모두 서비스 단위로 파일을 분리하여 개발 중인 서비스만 단독 실행 가능- **URL 경로 한정 모킹**: 테스트에서 API 응답을 모킹할 때 전체(`**/api/ai-apps/**`)가 아닌 **`**/api/ai-apps/{slug}/**` 경로만 정밀 인터셉트**하여 타 서비스 테스트에 간섭 원천 차단                                                                                                                                                                                                                                                                                                                                                                                                                                                              | A 서비스 검증 중 테스트 데이터나 Mock 설정 때문에 B 서비스 검증이 깨지는 부작용이 발생하지 않음                          |

---

### 7.3 신규 AI 서비스 추가 시 영역별 작업 위치

#### 1) Database (`SQLite` / `backend/app/db/seed.py`)

대시보드의 **전체 서비스 그리드**와 **추천 후보군**은 `ai_services` 테이블을 읽어 동적으로 생성됩니다.

- **기존 Placeholder 아이콘 전환 시**: 해당 행의 `slug`, `name`, `description`, `icon_key`, `route_path`를 `UPDATE` 합니다.
- **신규 서비스 추가 시**: `ai_services` 테이블에 신규 행을 `INSERT` 합니다 (자체 DB 저장이 필요한 서비스라면 `app_{slug}_*` 전용 모델만 별도 추가).

#### 2) Backend (`FastAPI` + `OpenAI`) 작업 위치

| 구분                                         | 대상 파일 경로                                                        | 작업(추가/수정) 내용                                                                                                                                       |
| :------------------------------------------- | :-------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **① 전용 패키지 생성**                | `backend/app/ai_modules/{slug}/` *(신규)*                         | 해당 서비스 전용 `schema.py`(입출력 Pydantic 모델), `prompt.py`, `handler.py`(`core/openai_client.py` 호출 로직)를 하나의 독립 폴더 안에 응집 작성 |
| **② 레지스트리 등록**                 | `backend/app/ai_modules/registry.py` *(1줄 추가)*                 | `SERVICE_HANDLERS["{slug}"] = run_handler` 매핑 1줄만 추가 (기존 타 서비스 핸들러 코드는 수정하지 않음)                                                  |
| **③ 환경변수 추가***(필요 시 선택)* | `backend/app/core/config.pybackend/.env` & `backend/.env-example` | 신규 서비스 전용 옵션/외부 키가 필요한 경우에만 기존 키 변경 없이 신규 변수명을 추가하고 `backend/.env-example`에 함께 문서화                            |
| **④ 단독 백엔드 테스트**              | `backend/tests/apps/test_{slug}.py` *(신규)*                      | 타 서비스와 무관하게 해당 서비스의 입출력·프롬프트 예외 처리를 단독 검증 (`pytest tests/apps/test_{slug}.py`)                                           |

#### 3) Frontend (`React` + `Tailwind CSS`) 작업 위치

| 구분                            | 대상 파일 경로                                               | 작업(추가/수정) 내용                                                                                                                                                |
| :------------------------------ | :----------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **① 전용 UI 폴더 생성**  | `frontend/src/ai_apps/{AppName}/index.jsx` *(신규)*      | 해당 서비스 전용 화면·컴포넌트·전용 훅을 해당 폴더 내부에만 캡슐화하여 구현 (공통 헤더·타이머·`ServiceErrorBoundary`는 부모 `AppWorkspacePage`가 자동 제공) |
| **② 앱 레지스트리 매핑** | `frontend/src/ai_apps/registry.js` *(1줄 추가)*          | `'{slug}': lazy(() => import('./{AppName}'))` 1줄 추가 (미등록 `slug`는 자동으로 기본 `PlaceholderApp.jsx` 노출)                                              |
| **③ 아이콘 키 확인**     | `frontend/src/components/ServiceIconCard.jsx` *(필요시)* | 새 아이콘 사용 시에만 `ICON_MAP`에 `lucide-react` 아이콘 키 추가                                                                                                |

---

### 7.4 수정이 전혀 필요 없는 공통 및 타 서비스 파일

신규 AI 서비스(`Service N`)를 설계·구현·검증하는 동안 아래 파일들은 **단 한 줄도 건드리지 않습니다**.

- **기존 다른 모든 AI 서비스**: `backend/app/ai_modules/{기존_slug}/`, `frontend/src/ai_apps/{기존_App}/`, `e2e/tests/apps/{기존_slug}.spec.ts`
- **인증/보안 및 Admin 관리**: `LoginPage.jsx`, `RegisterPage.jsx`, `AdminPage.jsx`, `ProtectedRoute.jsx`, `AdminRoute.jsx`, `routers/auth.py`, `routers/admin.py`
- **대시보드 · 트래킹 · 추천 엔진**: `DashboardPage.jsx`, `RecommendBanner.jsx`, `useUsageTracker.js`, `routers/usage.py`, `services/recommendation.py`

### 7.5 서비스별 추가 및 무영향 2단계 검증 프로토콜

새로운 AI 앱을 개발·반영할 때는 아래 **단독 검증 → 무영향 회귀 검증** 순서를 따릅니다.

1. **[독립 구현]** DB `ai_services` 등록 + Backend `ai_modules/{slug}/` + Frontend `src/ai_apps/{AppName}/` 작성 및 양쪽 `registry` 1줄 매핑
2. **[1단계: 해당 서비스 단독 검증]** 개발한 서비스 전용 테스트만 빠르게 실행하여 기능 완성도 검증
   - Backend 단독: `pytest tests/apps/test_{slug}.py`
   - Web E2E 단독: `npx playwright test e2e/tests/apps/{slug}.spec.ts`
3. **[2단계: 타 서비스 무영향(Non-Regression) 전체 검증]** 포털 코어 및 기존 모든 서비스 스펙(`npx playwright test`)을 실행하여 기존 서비스와 추천·트래킹·인증에 영향이 0건임을 최종 확인

---

## 8. Playwright 기반 Web E2E 검증 설계

실제 브라우저 환경(Chromium / Firefox / WebKit)에서 프론트엔드(React)와 백엔드(FastAPI + SQLite)가 결합된 전체 사용자 시나리오와 **서비스 간 무영향 격리**를 자동으로 검증하기 위해 **Playwright** E2E 테스트 스위트를 설계합니다.

### 8.1 검증 환경 구성 및 DB 격리 전략

```mermaid
flowchart LR
    PW["Playwright Test Runner\n(코어 스펙 + 서비스별 단독 스펙)"]
    Vite["Frontend Dev Server\n(localhost:5173)"]
    FastAPI["Backend Test Server\n(localhost:8000)"]
    TestDB[("격리된 SQLite\n(test_app.db)")]
    MockAI["slug 단위 정밀 Mock\n(/api/ai-apps/{slug}/**)"]

    PW -->|실제 브라우저 조작 / 검증| Vite
    PW -->|API 상태 직접 검증 (request)| FastAPI
    Vite -->|REST API| FastAPI
    FastAPI --> TestDB
    FastAPI --> MockAI
```

1. **가상환경(`.venv`) 연동 듀얼 서버 자동 기동 (`playwright.config.ts`)**:
   - `webServer` 배열 설정을 통해 테스트 실행 시 **백엔드 가상환경 인터프리터**(`..\backend\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000`)와 프론트엔드(`npm run dev -- --port 5173`)를 자동으로 띄우고 테스트 종료 시 정리합니다.
2. **테스트용 SQLite 완전 격리 (`DATABASE_URL=sqlite:///./test_app.db`)**:
   - 개발·운영용 `app.db` 데이터가 오염되지 않도록 테스트 전용 `test_app.db`를 분리합니다.
   - 각 핵심 스펙 실행 전 픽스처(`auth.fixture.ts`)가 `backend/.env`에 설정된 `ADMIN_USERNAME`/`ADMIN_PASSWORD` 환경변수를 참조하여 SQLite 초기화 및 기본 `admin` 계정 + 초기 아이콘 시딩을 수행하므로 테스트 코드에도 Admin 비밀번호를 하드코딩하지 않습니다.
3. **서비스(`slug`) 단위 정밀 OpenAI 모킹 전략**:
   - 개별 AI 서비스 검증 시 실제 OpenAI 과금과 지연을 막으면서도 **다른 서비스 검증에 간섭하지 않도록**, 백엔드 `OPENAI_MOCK_MODE=true` 설정 또는 Playwright `page.route('**/api/ai-apps/{대상_slug}/**', ...)`처럼 **해당 서비스 경로에 한정된 모킹**만 적용합니다.

---

### 8.2 프론트엔드 컴포넌트 `data-testid` 부여 규약

Tailwind 스타일이나 텍스트 문구가 변경되더라도 Playwright 셀렉터가 깨지지 않도록 구현 시 아래 `data-testid` 속성을 표준으로 부여합니다.

| 화면 / 영역                    | `data-testid` 명칭                                                                                                                    | 검증 용도                                                                               |
| :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| **인증 / 가입 화면**     | `register-username`, `register-name`, `register-email`, `register-password`, `login-form`, `logout-btn`                     | ID·이름·E-mail 회원가입, 중복·차단 에러 메시지 및 로그인/로그아웃 검증               |
| **관리자(Admin) 화면**   | `admin-nav-btn`, `admin-user-edit-{username}`, `admin-user-delete-{username}`, `blocked-email-input`, `blocked-email-add-btn` | Admin 전용 회원 변경·삭제 및 특정 E-mail 가입 차단 등록/해제 검증                      |
| **개인별 추천 영역**     | `personal-top3-section`, `personal-rec-item-{0..2}`                                                                                 | 상단 개인별 추천 Top 3 노출 순서 및 개수(3개) 검증                                      |
| **전체 추천 영역**       | `global-top3-section`, `global-rec-item-{0..2}`                                                                                     | 상단 전체 인기 Top 3 노출 순서 및 개수(3개) 검증                                        |
| **전체 서비스 영역**     | `all-services-section`, `service-icon-{slug}`                                                                                       | 하단 전체 서비스 아이콘 그리드 위치 및 개별 클릭 트리거                                 |
| **개별 앱 및 장애 격리** | `app-workspace-{slug}`, `service-error-fallback`, `connection-timer`, `back-to-dashboard-btn`                                   | 앱 정상 진입, 특정 앱 오류 시 `ErrorBoundary` 격리 작동, 연결시간 타이머 및 복귀 검증 |

---

### 8.3 핵심 요구사항별 Playwright 테스트 케이스 명세

|    테스트 ID    | 스펙 파일                                              | 검증 목표                                                                    | 상세 수행 절차 및 합격 기준 (Assertion)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| :-------------: | :----------------------------------------------------- | :--------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-01** | `auth-guard.spec.ts`                                 | **비로그인 서비스 이용 전면 차단**                                     | 1. 비로그인(빈 스토리지) 상태에서 `/`, `/admin`, `/apps/app-01` 직접 접속 시도2. 즉시 `/login` URL로 리다이렉트되며 `all-services-section`이 DOM에 존재하지 않음을 검증3. `request.get('/api/services/dashboard')` 직접 호출 시 `401 Unauthorized` 반환 확인                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **TC-02** | `auth-guard.spec.ts`                                 | **회원가입(ID·이름·이메일) 및 동일 E-mail 중복 차단**                | 1. `/register`에서 `사용자 ID`, `이름`, `E-mail`, `비밀번호`로 신규 가입 후 로그인 및 헤더 내 사용자 이름 표시 확인2. 로그아웃 후 **다른 사용자 ID이지만 동일한 E-mail**(`대소문자 변형 포함`)로 재가입 시도 → `409 Conflict` 에러 표시 및 사용자 추가가 거부됨을 검증                                                                                                                                                                                                                                                                                                                                                                                                         |
| **TC-03** | `admin-management.spec.ts`                           | **Admin 회원 변경·삭제 및 특정 E-mail 가입 차단**                     | 1. **권한 차단**: 일반 `USER`로 로그인 시 헤더에 `admin-nav-btn`이 없고 `/admin` 직접 진입 시 차단(`403`/리다이렉트)됨을 검증2. **특정 E-mail 가입 차단**: `admin`으로 로그인 → `/admin`에서 `blocked@spam.com`을 차단 등록 → 비로그인 상태에서 해당 이메일로 회원가입 시도 시 `403` 에러와 함께 가입이 차단됨을 검증 (차단 해제 후에는 가입 가능 확인)3. **사용자 변경 및 삭제**: `admin`이 일반 회원의 이름·이메일을 변경(타 회원 이메일로 중복 변경 시도 시 `409` 거부 확인)한 뒤 반영 여부를 확인하고, 해당 회원을 `[삭제]` 처리 → 삭제된 계정으로 로그인 불가함을 검증                                                                             |
| **TC-04** | `usage-tracking.spec.ts`                             | **아이콘 클릭 수 및 연결시간 저장 정확성**                             | 1. 로그인 후 `service-icon-app-03` 클릭 → `/api/usage/start` 응답(`200 OK`) 대기 및 `/apps/app-03` 이동 확인2. 테스트 환경에서 3초 이상 체류(또는 Heartbeat 동작 확인) 후 `back-to-dashboard-btn` 클릭 → `/api/usage/end` 호출 확인3. 대시보드 재진입 시 `app-03`의 누적 클릭 수가 `+1` 증가하고 누적 연결시간(`duration_seconds >= 3`)이 저장되었는지 검증4. 브라우저 탭 강제 닫기(`page.close()`) 시에도 `keepalive` 또는 Heartbeat 기록으로 시간이 유실되지 않는지 검증                                                                                                                                                                                                  |
| **TC-05** | `recommendation.spec.ts`                             | **최상단 추천(개인 Top 3 / 전체 Top 3) 및 하단 전체 서비스 배치 검증** | 1. **레이아웃 상·하 위치 검증**: `personal-top3-section` 및 `global-top3-section`의 `boundingBox().y` 좌표가 `all-services-section`의 `boundingBox().y` 좌표보다 작은지(화면 맨 위에 놓이는지) 픽셀 단위로 검증 및 각 추천 카드 개수가 정확히 `3개`인지 확인2. **멀티 유저 교차 검증 (`browser.newContext()` 2개 생성)**:   - `User A`는 `app-05`, `app-06`, `app-07`을 반복 클릭·체류   - `User B`는 `app-02`만 집중 클릭·체류   - `User B` 대시보드 조회 시 **개인별 추천 1위**(`personal-rec-item-0`)는 `app-02`이고, **전체 추천 Top 3**(`global-rec-item-0..2`)에는 `User A + User B` 합산 상위 서비스가 정확히 노출되는지 검증 |
| **TC-06** | `ai-apps-routing.spec.ts`                            | **전체 AI App 아이콘 연결 및 기본 마운트 검증**                        | 1. `all-services-section` 내의 모든 아이콘 버튼을 순회 클릭2. 각 버튼이 지정된 `/apps/{slug}`로 오류 없이 연결되며 등록된 전용 UI 또는 기본 `PlaceholderApp`이 정상 렌더링되는지 검증                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **TC-07** | `service-isolation.spec.ts`& `apps/{slug}.spec.ts` | **서비스 종류별 단독 검증 및 장애 격리(타 서비스 무영향) 검증**        | 1. **단독 스펙 실행 검증**: `npx playwright test e2e/tests/apps/{slug}.spec.ts` 실행 시 타 서비스 의존성 없이 해당 서비스만 독립 검증 통과 확인2. **런타임 장애 격리 검증**: 특정 서비스(`app-01`)의 API에 강제 `500` 에러 또는 컴포넌트 예외를 주입하더라도 전체 앱이 멈추지 않고 `service-error-fallback`과 `back-to-dashboard-btn`이 정상 유지되는지 확인3. **타 서비스 무영향 확인**: 위 오류 직후 대시보드로 복귀하여 다른 서비스(`app-02`) 클릭 시 정상 진입·기능 동작·클릭 수 및 연결시간 측정이 아무 영향 없이 수행되는지 검증                                                                                                                              |

---

## 9. 단계별 구현 로드맵 (향후 개발 순서)

|       단계       | 작업 항목                                                           | 주요 산출물                                                                                                                                                                                             |
| :---------------: | :------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Phase 1** | **가상환경(`.venv`) · 환경변수 · 백엔드 인증/Admin 구축** | 루트 `.gitignore`, `backend/.venv` 생성 및 `requirements.txt` 설치, `backend/.env-example` 및 `config.py` 구성, SQLite `users`/`blocked_emails`, 회원가입 중복·차단 검증, Admin API 구현 |
| **Phase 2** | **서비스 시딩 및 이용 트래킹 API 구현**                       | Placeholder `ai_services` 초기 시딩, `start`/`heartbeat`/`end` 세션 트래킹 API 구현                                                                                                             |
| **Phase 3** | **추천 엔진 API 구현**                                        | 클릭 수·연결 시간 정규화 점수 계산 모듈 및 `/api/services/dashboard` 통합 응답 구현                                                                                                                  |
| **Phase 4** | **프론트엔드 패키지 세팅 · 인증 · Admin 콘솔 구축**         | `frontend/package.json` 로컬 설치, `frontend/.env-example` 작성, 로그인/회원가입(ID·이름·E-mail) UI, `ProtectedRoute`/`AdminRoute` 가드, `/admin` 콘솔 구현                                 |
| **Phase 5** | **대시보드 · 트래킹 · 서비스 격리 래퍼 구축**               | 상단 추천(개인 Top 3 / 전체 Top 3) + 하단 전체 아이콘 그리드 UI, `useUsageTracker`, `ServiceErrorBoundary` 및 백엔드 서비스별 예외 격리 래퍼 구현                                                   |
| **Phase 6** | **Playwright 패키지 세팅 및 Web E2E 검증 실행**               | `e2e/` `@playwright/test` 및 브라우저 로컬 설치, `backend/.venv` + `test_app.db` 연동 검증(`TC-01` ~ `TC-07`) 작성·통과                                                                    |
| **Phase 7** | **독립 패키지 기반 개별 AI App 순차 추가**                    | 서비스 종류 확정 시마다 `ai_modules/{slug}/`, `src/ai_apps/{AppName}/`, `e2e/tests/apps/{slug}.spec.ts` 단위로 타 서비스 무영향 개발·검증 배포                                                   |
