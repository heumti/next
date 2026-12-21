# NEXT App Portal — 전체 시스템 및 24개 App 상세 UML Diagrams

본 문서는 **NEXT App Portal**의 **Main 화면(`DashboardPage`)**, 공통 코어(인증·관리자·사용량 추적·비서 챗봇·날씨·뉴스·설정), 그리고 **등록된 전체 24개 App 각각의 상세 UML 다이어그램**(구조/클래스 + 시퀀스)을 실제 코드베이스 기준으로 정리한 문서입니다.

---

## 목차

- [1. 전체 시스템 아키텍처 &amp; Main 화면](#1-전체-시스템-아키텍처--main-화면)
- [2. Portal 공통 실행 흐름 / 상태 / DB 모델](#2-portal-공통-실행-흐름--상태--db-모델)
- [3. 그림 카테고리 (3)](#3-그림-카테고리)
  - [app-01 스토리북 (`StoryTreeApp`)](#app-01-스토리북)
  - [app-02 그림해설 (`ArtDocentApp`)](#app-02-그림해설)
  - [app-09 그림일기 (`PictureDiaryApp`)](#app-09-그림일기)
- [4. 게임 카테고리 (4)](#4-게임-카테고리)
  - [app-07 몬스터 디펜스 (`SquadDefenseApp`)](#app-07-몬스터-디펜스)
  - [app-08 초원의 개구리 (`AquaQuestApp`)](#app-08-초원의-개구리)
  - [app-12 역량 게임 연습장 (`BrainCheckApp`)](#app-12-역량-게임-연습장)
  - [next-pickit Pickit 취향 월드컵 (`PickitApp`)](#next-pickit-pickit-취향-월드컵)
- [5. 주식 카테고리 (1)](#5-주식-카테고리)
  - [app-03 주식 정보 30초 체크 (`StockCheckApp`)](#app-03-주식-정보-30초-체크)
- [6. 일상생활 카테고리 (4)](#6-일상생활-카테고리)
  - [app-05 스케줄러 (`SmartSchedulerApp`)](#app-05-스케줄러)
  - [app-06 오늘의 쉼표 (`DailyPauseApp`)](#app-06-오늘의-쉼표)
  - [next-greenways GreenWays 둘레길·자전거길 (`GreenWaysApp`)](#next-greenways-greenways-둘레길자전거길)
  - [next-buddytrip BuddyTrip 반려동물 동반 여행 (`BuddyTripApp`)](#next-buddytrip-buddytrip-반려동물-동반-여행)
- [7. 역량강화 카테고리 (7)](#7-역량강화-카테고리)
  - [app-04 기술 면접 모의 코치 (`InterviewCoachApp`)](#app-04-기술-면접-모의-코치)
  - [app-10 독서 토론 (`ReadingClubApp`)](#app-10-독서-토론)
  - [app-11 영어 공부 (`EnglishStudyApp`)](#app-11-영어-공부)
  - [app-13 프랑스어 공부 (`FrenchStudyApp`)](#app-13-프랑스어-공부)
  - [app-14 일본어 공부 (`JapaneseStudyApp`)](#app-14-일본어-공부)
  - [app-15 스페인어 공부 (`SpanishStudyApp`)](#app-15-스페인어-공부)
  - [next-careermate CareerMate 직업 흥미 검사 (`CareerMateApp`)](#next-careermate-careermate-직업-흥미-검사)
- [8. Tools 카테고리 (5)](#8-tools-카테고리)
  - [app-16 PLANA (`PlanaApp`)](#app-16-plana)
  - [app-17 생활서류 비서 (`LifeDocApp`)](#app-17-생활서류-비서)
  - [app-18 Formeter (`FormeterApp`)](#app-18-formeter)
  - [app-19 SSH 터미널 (`SshTerminalApp`)](#app-19-ssh-터미널)
  - [app-20 EDA Tool (`EdaToolApp`)](#app-20-eda-tool)

---

## 1. 전체 시스템 아키텍처 & Main 화면

### 1.1 전체 아키텍처 (`flowchart TB`)

```mermaid
flowchart TB
    subgraph Client["Frontend (React + Vite + Tailwind)"]
        App["App.jsx (BrowserRouter + AuthProvider + DataDirectoryProvider)"]
        Header["Header.jsx (NEXT 로고 · 폴더설정 · 위치설정 · AI모델설정 · 프로필)"]
        Login["LoginPage (/login)"]
        Register["RegisterPage (/register)"]
        Main["DashboardPage (/)<br/>RecommendBanner · Category Tabs · ServiceIconCard(24) · AssistantChatbot"]
        Workspace["AppWorkspacePage (/apps/:slug)<br/>ServiceErrorBoundary · UsageTracker · Lazy Mount"]
        Admin["AdminPage (/admin)"]
        AppReg["ai_apps/registry.js (APP_REGISTRY: 24 Lazy Chunks)"]

        App --> Login
        App --> Register
        App --> Main
        App --> Workspace
        App --> Admin
        Main --> Header
        Workspace --> Header
        Workspace --> AppReg
    end

    subgraph Backend["Backend (FastAPI - backend/app/main.py)"]
        Core["Core Routers: auth / admin / services / usage / ai_settings / assistant / news / weather"]
        AiApps["ai_apps.py (/api/ai-apps/{slug}/run)"]
        Dedicated["Dedicated Routers: plana/router.py · life_doc/router.py"]
        Reg["ai_modules/registry.py (SERVICE_HANDLERS: 24 handlers)"]
        AIWrap["core/openai_client.py (OpenAIClientWrapper)"]
        TTS["core/kokoro_tts.py (로컬 Kokoro TTS)"]
        DB["SQLite (app.db) + Per-Service DBs (backend/service_dbs/)"]
        SPA["SPA Fallback (frontend/dist)"]

        AiApps --> Reg
        Reg --> AIWrap
        Reg --> TTS
        Core --> DB
    end

    subgraph Ext["External APIs"]
        LLM["OpenAI / NVIDIA / Custom API"]
        Kakao["Kakao Local API"]
        Pub["공공데이터 API (관광/둘레길/자전거길)"]
        Dart["DART / 주가 API"]
        SSH["Remote SSH Server"]
    end

    Main -->|"HTTP /api/*"| Core
    AppReg -->|"POST /api/ai-apps/{slug}/run"| AiApps
    AppReg -->|"전용 REST"| Dedicated
    AIWrap --> LLM
    Reg --> Kakao
    Reg --> Pub
    Reg --> Dart
    Reg --> SSH
```

### 1.2 Main 화면 및 공통 라우팅 클래스 (`classDiagram`)

```mermaid
classDiagram
    class App {
        +AuthProvider
        +DataDirectoryProvider
        +BrowserRouter
    }
    class DashboardPage {
        +dashboard: personal_top3, global_top3, all_services, category_order
        +readinessMap: dict
        +prereqWarning: object
        +selectedCategory: string
        +fetchDashboard()
        +fetchReadiness()
        +handleSelectService(service)
        +proceedOpenService(service)
    }
    class Header {
        +NextBrandIcon
        +DataDirectorySettings
        +LocationSettingsModal
        +AiModelSettingsModal
        +ProfileModal
    }
    class RecommendBanner {
        +personal_top3: Service[]
        +global_top3: Service[]
    }
    class ServiceIconCard {
        +service: Service
        +hasWarning: boolean
        +getServiceImageUrl(slug)
    }
    class AssistantChatbot {
        +뉴스/날씨/추천 Q&A
    }
    class AppWorkspacePage {
        +slug: string
        +isTerminalPopup: boolean
        +useUsageTracker(slug, sessionId)
    }
    class ServiceErrorBoundary {
        +slug: string
        +onReset()
    }
    App --> DashboardPage : "/"
    App --> AppWorkspacePage : "/apps/:slug"
    DashboardPage --> Header
    DashboardPage --> RecommendBanner
    DashboardPage --> ServiceIconCard
    DashboardPage --> AssistantChatbot
    AppWorkspacePage --> Header
    AppWorkspacePage --> ServiceErrorBoundary
```

---

## 2. Portal 공통 실행 흐름 / 상태 / DB 모델

### 2.1 로그인 → Main 로드 → 사전 점검 → App 진입 (`sequenceDiagram`)

```mermaid
sequenceDiagram
    actor User as 사용자
    participant Main as DashboardPage
    participant API as FastAPI Core
    participant WS as AppWorkspacePage
    participant App as Lazy App

    User->>Main: 로그인 후 "/" 진입
    par 초기화
        Main->>API: GET /api/services/dashboard
        API-->>Main: personal_top3, global_top3, all_services
    and 준비 상태 점검
        Main->>API: GET /api/services/readiness
        API-->>Main: 서비스별 누락 API Key / 설정 목록
    end
    User->>Main: 서비스 카드 클릭
    Main->>Main: readinessMap + LOCAL_FOLDER_REQUIRED_SLUGS(app-09, app-10) 확인
    alt 설정 누락
        Main-->>User: 사전 설정 안내 모달 표시
    else 정상 실행 가능
        Main->>API: POST /api/usage/start {service_id}
        API-->>Main: session_id
        Main->>WS: navigate("/apps/{slug}?session={session_id}")
        WS->>App: resolveAppComponent(slug) Lazy Mount
        App->>API: POST /api/ai-apps/{slug}/run {action, ...}
        API-->>App: {status: "ok", slug, result}
        User->>WS: 홈 복귀
        WS->>API: POST /api/usage/end {session_id}
    end
```

### 2.2 Portal 상태 전이 (`stateDiagram-v2`)

```mermaid
stateDiagram-v2
    [*] --> Unauthenticated
    Unauthenticated --> Authenticated : 로그인 성공
    Unauthenticated --> Registering : 회원가입
    Registering --> Unauthenticated : 가입 완료
    state Authenticated {
        [*] --> MainDashboard
        MainDashboard --> CategoryFiltered : 카테고리 탭 전환
        CategoryFiltered --> MainDashboard : 전체 선택
        MainDashboard --> PrereqModal : API Key/폴더 누락
        PrereqModal --> MainDashboard : 닫기
        MainDashboard --> AppWorkspace : App 클릭
        MainDashboard --> AdminPanel : 관리자 메뉴
        AppWorkspace --> SshPopup : app-19 ?mode=terminal
        AppWorkspace --> MainDashboard : 복귀
        AdminPanel --> MainDashboard : 복귀
    }
    Authenticated --> Unauthenticated : 로그아웃
```

### 2.3 공통 DB ER 다이어그램 (`erDiagram`)

```mermaid
erDiagram
    USERS ||--o{ USAGE_SESSIONS : "이용"
    AI_SERVICES ||--o{ USAGE_SESSIONS : "대상"
    USERS ||--o| USER_AI_SETTINGS : "개인 AI 설정"
    USERS ||--o{ ASSISTANT_CHATS : "챗봇 이력"

    USERS {
        int id PK
        string username UK
        string name
        string email UK
        string role "ADMIN | USER"
        string name_en
        string gender
    }
    AI_SERVICES {
        int id PK
        string slug UK
        string name
        string route_path
        bool is_active
        int default_order
    }
    USAGE_SESSIONS {
        int id PK
        int user_id FK
        int service_id FK
        datetime started_at
        datetime ended_at
        int duration_seconds
    }
    USER_AI_SETTINGS {
        int id PK
        int user_id FK
        string provider
        string api_key_encrypted
        string default_model
        text service_models_json
    }
    ASSISTANT_CHATS {
        int id PK
        int user_id FK
        string role
        text content
    }
```

---

## 3. 그림 카테고리

### `app-01` 스토리북

```mermaid
classDiagram
    class StoryTreeApp {
        +DraftInputStep
        +AutoStoryStageView
        +StoryTreeView
        +NodeEditorPanel
        +SideBySideEditor
        +ReferenceInfoPanel
        +StoryExportModal
        +AiGenerationProgress
    }
    class story_tree_handler {
        +run_story_tree(payload, user_id)
        actions: create_project, list_projects, get_project, delete_project
        actions: auto_expand_story, apply_auto_expansion_to_base
        actions: split_text, expand_node, expand_all, modify_node, modify_and_expand_node
        actions: request_round_expand, commit_round, re_expand_round_item
        actions: regenerate_story_image, add_reference, toggle_reference, compile_story
    }
    class ai_engine {
        +auto_expand_story_stages()
        +expand_single_sentence_guarded()
        +generate_expanded_story()
        +generate_story_illustration()
        +sentence_similarity()
    }
    class story_tree_db {
        +get_story_tree_session()
    }
    StoryTreeApp ..> story_tree_handler : api.js
    story_tree_handler --> ai_engine
    story_tree_handler --> story_tree_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as StoryTreeApp
    participant H as story_tree/handler.py
    participant AI as ai_engine.py
    User->>UI: 초안 + 지역/시간/참고정보 입력
    UI->>H: create_project + auto_expand_story
    H->>AI: 3단계 자동 스토리 확장 & 중복 문장 검사
    AI-->>H: 확장 스토리 + 삽화 생성
    H-->>UI: 프로젝트 트리 & 이미지 반환
    User->>UI: 노드 개별 수정/재확장/참고자료 토글
    UI->>H: modify_and_expand_node / commit_round / compile_story
    H-->>UI: 최종 스토리 내보내기 데이터
```

---

### `app-02` 그림해설

```mermaid
classDiagram
    class ArtDocentApp {
        +갤러리 10선 카드
        +이미지 업로더
        +해설 뷰어
    }
    class art_docent_handler {
        +run_art_docent(payload, user_id)
        actions: list_artworks, explain_image
    }
    class catalog {
        +list_masterpieces()
        +get_masterpiece()
        +load_masterpiece_data_url()
    }
    class docent_engine {
        +explain_artwork_with_vision()
    }
    ArtDocentApp ..> art_docent_handler : api.js
    art_docent_handler --> catalog
    art_docent_handler --> docent_engine
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as ArtDocentApp
    participant H as art_docent/handler.py
    participant Cat as catalog.py
    participant Eng as docent_engine.py
    UI->>H: list_artworks
    H->>Cat: 명화 10선 목록 조회 (FRONTEND_DIST_DIR 우선 확인)
    Cat-->>UI: artworks[]
    User->>UI: 명화 클릭 또는 직접 이미지 업로드
    UI->>H: explain_image
    H->>Eng: Vision 모델 도슨트 해설 생성
    Eng-->>UI: 작품 배경·기법·감상 포인트 해설
```

---

### `app-09` 그림일기

> **로컬 폴더 필수** (`DataDirectoryContext`를 통해 내 PC에 암호화 저장)

```mermaid
classDiagram
    class PictureDiaryApp {
        +diaryLocalStore.js (로컬 폴더 I/O)
        +diaryCrypto.js (암호화/복호화)
        +오늘 날짜/날씨 자동 입력
        +실시간 과거 유사 일기 추천
    }
    class picture_diary_handler {
        +run_picture_diary(payload, user_id)
        actions: init, prepare_diary, embed_query, seed_test_diaries
    }
    class paragraphs {
        +normalize_entry_date()
        +split_diary_paragraphs()
    }
    PictureDiaryApp ..> picture_diary_handler : api.js
    picture_diary_handler --> paragraphs
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as PictureDiaryApp
    participant Local as diaryLocalStore + diaryCrypto
    participant H as picture_diary/handler.py
    User->>UI: 일기 작성 (로컬 폴더 권한 확인)
    UI->>H: embed_query (문단 임베딩 요청)
    H-->>UI: 문단 벡터
    UI->>Local: 과거 일기 벡터 코사인 유사도 비교 & 추천
    User->>UI: 저장 및 그림 생성
    UI->>H: prepare_diary (그림 생성 + 요약)
    H-->>UI: 삽화 URL / 메타데이터
    UI->>Local: 암호화하여 내 PC 로컬 폴더에 저장
```

---

## 4. 게임 카테고리

### `app-07` 몬스터 디펜스

```mermaid
classDiagram
    class SquadDefenseApp {
        +index.jsx (Canvas 전투 루프)
        +sprites.js (총병/경화병/중화병/포병 스프라이트)
    }
    class squad_defense_handler {
        +run_squad_defense(payload, user_id)
        actions: init, generate_next_stage
    }
    class ai_generator {
        +generate_ai_battle_stage()
        +sanitize_stage_definition()
    }
    class stages {
        +get_initial_stage_1()
        +build_wave_stage()
        +compute_monster_radius()
    }
    SquadDefenseApp ..> squad_defense_handler : api.js
    squad_defense_handler --> ai_generator
    squad_defense_handler --> stages
    squad_defense_handler --> squad_defense_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as SquadDefenseApp
    participant H as squad_defense/handler.py
    participant Gen as ai_generator.py
    UI->>H: init
    H-->>UI: Stage 1 정의 및 유닛 스펙
    User->>UI: 웨이브 클리어
    UI->>H: generate_next_stage (전투 결과)
    H->>Gen: 난이도/장애물/몬스터 조합 AI 설계 및 검증
    Gen-->>UI: 다음 웨이브 스테이지 정의
```

---

### `app-08` 초원의 개구리

```mermaid
classDiagram
    class AquaQuestApp {
        +index.jsx (게임 보드 + 3초 임시 물길)
        +GameIcons.jsx
        +sprites.js
    }
    class aqua_quest_handler {
        +run_aqua_quest(payload, user_id)
        actions: get_preset_stage, record_result, generate_next_stage
    }
    class stages {
        +get_preset_stages()
        +is_stage_solvable()
        +validate_and_repair_stage()
        +build_procedural_stage()
    }
    class ai_generator {
        +compute_adaptation_plan()
        +generate_ai_next_stage()
    }
    AquaQuestApp ..> aqua_quest_handler : api.js
    aqua_quest_handler --> stages
    aqua_quest_handler --> ai_generator
    aqua_quest_handler --> aqua_quest_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as AquaQuestApp
    participant H as aqua_quest/handler.py
    participant St as stages.py
    UI->>H: get_preset_stage
    H-->>UI: 맵 / 먹이 / 순찰 코브라 배치
    User->>UI: 플레이 종료 (클리어/실패)
    UI->>H: record_result + generate_next_stage
    H->>St: 난이도 적응형 AI 생성 + 도달 가능성 검증/보정
    St-->>UI: 솔버블 보장 다음 스테이지
```

---

### `app-12` 역량 게임 연습장

```mermaid
classDiagram
    class BrainCheckApp {
        +NbackGame (기억 짝 찾기)
        +RuleGame (규칙 찾기)
        +StroopGame (색 글자 집중)
        +RotationGame (도형 회전)
        +HanoiGame (원판 옮기기)
        +DigitsGame (숫자 순서 기억)
        +Charts / ResultView / SetViews / LeaderboardViews / HabitViews / StandingViews
    }
    class brain_check_team {
        +team_entry.py (run_team)
        +handler.py
        +adaptive.py (난이도 조정)
        +prompt.py (AI 해설)
        +leaderboard.py / standing.py / habit.py / sets.py
        +games: nback, rotation, stroop, hanoi, digits
    }
    BrainCheckApp ..> brain_check_team : run_team
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as BrainCheckApp
    participant BE as brain_check/handler.py
    participant Adp as adaptive.py
    participant AI as prompt.py (LLM)
    User->>UI: 6종 게임 중 선택 또는 세트 도전
    UI->>BE: 시작 요청 (adaptive 난이도 산출)
    BE->>Adp: 최근 기록 기반 레벨 결정
    Adp-->>UI: 문제 세트
    User->>UI: 게임 완료 및 답안 제출
    UI->>BE: finish (정답률/반응시간/점수)
    BE->>AI: 인지능력 강·약점 AI 해설 생성
    BE-->>UI: ResultView + 리더보드 + 습관/성장 그래프
```

---

### `next-pickit` Pickit 취향 월드컵

```mermaid
classDiagram
    class PickitApp {
        +food.js / movie.js / book.js / travel.js (32강 후보 데이터)
        +logic.js (토너먼트 매칭/집계)
        +index.jsx (결과 이미지 저장)
    }
    class next_pickit_handler {
        +run_next_pickit(payload, user_id)
        actions: init, save_result, delete
    }
    class next_pickit_db {
        +get_next_pickit_session()
        +purge_user_data()
    }
    PickitApp ..> next_pickit_handler : api.js
    next_pickit_handler --> next_pickit_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as PickitApp
    participant H as next_pickit/handler.py
    UI->>H: init (기존 결과 이력 로드)
    H-->>UI: 저장된 월드컵 기록
    User->>UI: 음식/영화/책/여행 32강 토너먼트 진행
    UI->>H: save_result (우승 항목/취향 통계)
    H-->>UI: 저장 완료
    User->>UI: 결과 카드 이미지 저장 또는 삭제(delete)
```

---

## 5. 주식 카테고리

### `app-03` 주식 정보 30초 체크

```mermaid
classDiagram
    class StockCheckApp {
        +CaptureUpload (이미지/텍스트 캡처)
        +CandleChart (볼린저/차트)
        +FigureTable (재무 수치 표)
        +SummaryCard / ResultCard
        +QuizPanel / ReportPanel / SimPanel
    }
    class stock_check_team {
        +team_entry.py (run_team)
        +handler.py
        +actions: extract_text, quiz_next, report, sim_start
        +capture.py (OCR/추출)
        +providers.py (DART/주가)
        +rules.py (주장 검증 규칙)
        +charting.py (bollinger/build_chart)
        +quiz.py / report.py / sim.py
    }
    StockCheckApp ..> stock_check_team : run_team
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as StockCheckApp
    participant BE as stock_check/handler.py
    participant Prov as providers.py (DART/주가)
    participant Rules as rules.py + AI
    User->>UI: 리딩방 메시지 붙여넣기 또는 캡처 업로드
    UI->>BE: extract_text
    BE->>Prov: 종목 재무·주가·CB/희석률 조회
    BE->>Rules: 주장별 사실 대조 & 위험 경고 생성
    BE-->>UI: SummaryCard + FigureTable + CandleChart
    User->>UI: 퀴즈(quiz_next) / 시뮬레이션(sim_start) / 리포트(report)
    BE-->>UI: 판단 훈련 결과
```

---

## 6. 일상생활 카테고리

### `app-05` 스케줄러

> 복합 카테고리: `일상생활`, `Tools`

```mermaid
classDiagram
    class SmartSchedulerApp {
        +일정 메모 입력 UI
        +달력/리스트 보드 (statusStyles.js)
        +설정 모달 (모델 정보)
        +중복/유사 일정 병합 확인
    }
    class smart_scheduler_handler {
        +run_smart_scheduler(payload, user_id)
        actions: list_items, create_from_memo, update_item, delete_item, merge_items, search_place
    }
    class analyzer {
        +analyze_memo_with_llm()
        +current_kst_now()
        +normalize_status()
    }
    class kakao_place {
        +extract_place_query()
        +lookup_best_kakao_place_with_status()
        +search_kakao_local_places_with_status()
    }
    SmartSchedulerApp ..> smart_scheduler_handler : api.js
    smart_scheduler_handler --> analyzer
    smart_scheduler_handler --> kakao_place
    smart_scheduler_handler --> smart_scheduler_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as SmartSchedulerApp
    participant H as smart_scheduler/handler.py
    participant LLM as analyzer.py
    participant Kakao as kakao_place.py
    User->>UI: 자연어 메모 입력 (예: 정초손만두 식사 24일 12시)
    UI->>H: create_from_memo
    H->>LLM: 목표 날짜/시각/상태/할일 추출 (KST 기준)
    opt Kakao REST Key 설정 시
        H->>Kakao: 장소명 추출 & 전화번호/지도 링크 조회
        Kakao-->>H: 전화번호, 카카오/네이버 링크 정보
    end
    H->>H: 기존 일정과 동일/유사 여부 확인
    H-->>UI: 등록 결과 또는 merge_items 병합 제안
```

---

### `app-06` 오늘의 쉼표

```mermaid
classDiagram
    class DailyPauseApp {
        +ZodiacTab (별자리)
        +SajuTab (사주)
        +TarotTab / TarotCard (타로)
        +WorkStyleTab / WorkStyleResult (성향테스트)
        +GardenTab / GardenArt / DecorShop / ShowcaseViews
        +PeriodViews / FortuneResult
    }
    class daily_pause_team {
        +team_entry.py (run_team)
        +handler.py
        +saju.py / period.py / fortune_seed.py / message_cache.py
        +garden.py / garden_db.py / decor.py / decor_db.py / showcase.py
        +prompt.py / mock.py
    }
    DailyPauseApp ..> daily_pause_team : run_team
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as DailyPauseApp
    participant BE as daily_pause/handler.py
    participant Cache as message_cache.py
    participant AI as prompt.py (LLM)
    User->>UI: 생년월일/별자리/타로 카드 또는 성향테스트 선택
    UI->>BE: 운세/성향 분석 요청
    BE->>Cache: 캐시 조회 (미스 시 AI 생성)
    BE->>AI: 사주·별자리·타로·성향 메시지 생성
    BE-->>UI: FortuneResult + 포인트/정원(Garden) 보상
```

---

### `next-greenways` GreenWays 둘레길·자전거길

```mermaid
classDiagram
    class GreenWaysApp {
        +Home / Detail / Jongju / MapTab / Record
        +leaflet.js (지도 렌더)
        +data.js / shared.jsx
    }
    class next_greenways_handler {
        +run_next_greenways(payload, user_id)
        actions: init, walks, bikes, route, shapes, photo, place_photo, weather, mark
    }
    class public_api {
        +call_api()
        +get_courses()
        +get_shape()
        +get_weather()
        +find_photo()
    }
    GreenWaysApp ..> next_greenways_handler : api.js
    next_greenways_handler --> public_api
    next_greenways_handler --> next_greenways_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as GreenWaysApp
    participant H as next_greenways/handler.py
    participant Pub as public_api.py (공공데이터/샘플)
    UI->>H: init / walks / bikes
    H->>Pub: 코리아둘레길·자전거길 목록 조회 (키 없으면 샘플 제공)
    Pub-->>UI: 코스 목록 + 지도 경로(shapes)
    User->>UI: 코스 상세 조회 및 완주 체크
    UI->>H: weather + photo + mark
    H-->>UI: 날씨·사진·국토종주 완주 기록 저장
```

---

### `next-buddytrip` BuddyTrip 반려동물 동반 여행

```mermaid
classDiagram
    class BuddyTripApp {
        +Home / Onboard / Region / Place / Course / MapTab / Record
        +leaflet.js (지도)
        +data.js / shared.jsx
    }
    class next_buddytrip_handler {
        +run_next_buddytrip(payload, user_id)
        actions: init, region, search, near, place, weather, profile, course_save, course_delete, list, memo, photo_add, photo_del
    }
    class public_api {
        +call_pet()
        +near()
        +region()
        +recommend()
    }
    BuddyTripApp ..> next_buddytrip_handler : api.js
    next_buddytrip_handler --> public_api
    next_buddytrip_handler --> next_buddytrip_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as BuddyTripApp
    participant H as next_buddytrip/handler.py
    participant Pub as public_api.py
    User->>UI: 지역/내 주변 반려동물 동반 장소 검색
    UI->>H: region / search / near
    H->>Pub: 관광지·식당·숙소 조회
    Pub-->>UI: 장소 리스트 + 지도 마커 + 날씨
    User->>UI: 여행 코스 저장 및 방문 사진/메모 기록
    UI->>H: course_save / memo / photo_add
    H-->>UI: 내 기록(Record) 저장 완료
```

---

## 7. 역량강화 카테고리

### `app-04` 기술 면접 모의 코치

```mermaid
classDiagram
    class InterviewCoachApp {
        +OutlinePanel (면접 개요)
        +QuestionPanel (질문/답변)
        +CodeView (코드 리뷰)
        +ScoreCard (채점표)
        +ReviewPanel / ReportPanel / SummaryPanel / WaitingPanel
    }
    class interview_coach_team {
        +team_entry.py (run_team)
        +handler.py
        +bank.py (질문 은행)
        +scoring.py (채점)
        +code_review.py / review_rules.py
        +outline.py / glossary.py / prompt.py
    }
    InterviewCoachApp ..> interview_coach_team : run_team
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as InterviewCoachApp
    participant BE as interview_coach/handler.py
    participant Score as scoring.py + code_review.py
    User->>UI: 직무/트랙 선택 및 면접 시작
    UI->>BE: 질문 세트 요청 (bank.py)
    BE-->>UI: 기술 면접 질문
    User->>UI: 답변 또는 코드 제출
    UI->>BE: 답변 평가 요청
    BE->>Score: 채점표 기준 누락 포인트 & 꼬리질문 생성
    Score-->>UI: ScoreCard + 꼬리질문 + 최종 ReportPanel
```

---

### `app-10` 독서 토론

> **로컬 폴더 필수** · **Kokoro TTS** 연동

```mermaid
classDiagram
    class ReadingClubApp {
        +localBookStore.js (내 PC 도서/벡터 저장)
        +ReadAloud.jsx (Kokoro TTS 재생)
        +챕터 선택 · 스포일러 방지 토론 창
    }
    class reading_club_handler {
        +run_reading_club(payload, user_id)
        actions: init, analyze_txt, generate_outline, start_chapter, send_message, translate_message, speak
    }
    class txt_splitter {
        +decode_txt_bytes()
        +analyze_and_split_txt()
        +split_text_by_30k_paragraphs()
        +build_current_chapter_context()
    }
    class storage {
        +cosine_similarity()
        +rank_same_book_related_memories()
    }
    ReadingClubApp ..> reading_club_handler : api.js
    reading_club_handler --> txt_splitter
    reading_club_handler --> storage
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as ReadingClubApp
    participant Local as localBookStore.js
    participant H as reading_club/handler.py
    participant Split as txt_splitter.py
    participant TTS as Kokoro TTS
    User->>UI: 도서명 입력 또는 txt 파일 업로드
    UI->>H: analyze_txt / generate_outline
    H->>Split: 목차 및 30KB 문단 단위 자동 분할
    H-->>UI: 챕터 목록 (로컬 저장)
    User->>UI: 특정 챕터 선택 & 토론 메시지 전송
    UI->>H: send_message (현재 챕터까지만 컨텍스트 제한)
    H-->>UI: 영어 기본 응답 (+ translate_message 한국어 번역)
    User->>UI: 음성 듣기 클릭
    UI->>H: speak
    H->>TTS: 음성 합성 반환
```

---

### `app-11` / `app-13` / `app-14` / `app-15` 외국어 공부 (영어·프랑스어·일본어·스페인어)

> 공통 엔진 `english_study/handler.py`의 `run_language_study()`를 4개 언어가 재사용하며, **Kokoro TTS**를 지원합니다.

```mermaid
classDiagram
    class EnglishStudyApp {
        +api.js
        +languages.js
        +index.jsx (13개 장소·상황·장면 그림·회화 교정·TTS)
    }
    class FrenchStudyApp { +index.jsx }
    class JapaneseStudyApp { +index.jsx }
    class SpanishStudyApp { +index.jsx }

    class english_study_handler {
        +run_english_study(payload, user_id)
        +run_language_study(payload, user_id, lang_code)
        actions: init, generate_situations, generate_scene_image
        actions: start_conversation, send_message, add_second_partner
        actions: apply_special_condition, translate_message, speak
        actions: get_review_items, delete_review_item
    }
    class french_study_handler { +run_french_study() }
    class japanese_study_handler { +run_japanese_study() }
    class spanish_study_handler { +run_spanish_study() }
    class shared_modules {
        +languages.py (언어별 프로필)
        +scenarios.py (장소/상황 로컬라이즈)
        +interruptions.py (돌발 상황)
        +db.py (복습 노트 저장)
    }

    FrenchStudyApp ..> EnglishStudyApp : reuses UI
    JapaneseStudyApp ..> EnglishStudyApp : reuses UI
    SpanishStudyApp ..> EnglishStudyApp : reuses UI
    EnglishStudyApp ..> english_study_handler : api.js
    french_study_handler --> english_study_handler : lang="fr"
    japanese_study_handler --> english_study_handler : lang="ja"
    spanish_study_handler --> english_study_handler : lang="es"
    english_study_handler --> shared_modules
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as LanguageStudyApp (EN/FR/JA/ES)
    participant H as run_language_study()
    participant DB as english_study/db.py
    participant TTS as Kokoro TTS
    User->>UI: 장소(공항/식당 등) 및 상황 선택
    UI->>H: generate_situations / generate_scene_image / start_conversation
    H-->>UI: 장면 그림 + 첫 회화 문장
    User->>UI: 학습자 문장 입력
    UI->>H: send_message
    H->>DB: 부자연스러운 표현 교정 시 복습 노트(save_review_note) 저장
    H-->>UI: 상대 답변 + 자연스러운 예시문 교정
    opt 번역 / 음성 / 돌발상황
        UI->>H: translate_message / speak(TTS) / apply_special_condition / add_second_partner
    end
```

---

### `next-careermate` CareerMate 직업 흥미 검사

```mermaid
classDiagram
    class CareerMateApp {
        +data.js (36개 질문 · 홀랜드 6유형 · 120개 직업)
        +logic.js (흥미 점수 계산 및 직업 매칭)
        +index.jsx (캐릭터 결과 화면)
    }
    class next_careermate_handler {
        +run_next_careermate(payload, user_id)
        actions: init, save_result, delete
    }
    CareerMateApp ..> next_careermate_handler : api.js
    next_careermate_handler --> next_careermate_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as CareerMateApp
    participant H as next_careermate/handler.py
    UI->>H: init (저장된 검사 기록 로드)
    User->>UI: 36개 문항 응답
    UI->>UI: logic.js로 홀랜드 6유형 점수 & 추천 직업 계산
    UI->>H: save_result
    H-->>UI: 결과 저장 및 이력 갱신
```

---

## 8. Tools 카테고리

### `app-16` PLANA

> 공통 핸들러 외에 **전용 REST Router (`plana/router.py`)** 제공

```mermaid
classDiagram
    class PlanaApp {
        +Home / ProjectBrowser / Planner / TopNav / TopicTiles
        +DocumentSheet / AnalysisSheet / ScheduleSheet / TeamSheet
        +TutorDrawer / PolishDrawer / PrintReport (PDF/Word)
    }
    class plana_router {
        +ROUTE: /, /{project_id}, /run, /generate, /polish
        +ROUTE: /assist, /chat, /chats, /chats/{chat_id}
        +ROUTE: /dismiss, /restore, /seen
    }
    class plana_backend {
        +handler.py (run_plana)
        +projects.py / models.py / schemas.py
        +tutor.py / tutor_analysis.py / tutor_assist.py
        +rag.py / ai_runtime.py / db.py
    }
    PlanaApp ..> plana_router : REST API
    plana_router --> plana_backend
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as PlanaApp
    participant R as plana/router.py
    participant Tutor as tutor.py + rag.py
    User->>UI: 기획서 프로젝트 생성 및 섹션 편집
    UI->>R: POST /generate 또는 /polish
    R->>Tutor: 기획서 초안 생성·윤문·현황분석
    Tutor-->>UI: DocumentSheet / ScheduleSheet / TeamSheet 갱신
    User->>UI: AI Tutor 질문 또는 PDF/Word 인쇄
    UI->>R: POST /chat
    R-->>UI: TutorDrawer 답변
```

---

### `app-17` 생활서류 비서

> 공통 핸들러 외에 **전용 REST Router (`life_doc/router.py`)** 제공

```mermaid
classDiagram
    class LifeDocApp {
        +UploadPanel / DocumentList
        +AnalysisView / DdayBadge
        +TaskBoard / TaskItem
        +ChatPanel (서류 챗봇)
    }
    class life_doc_router {
        +ROUTE: /health, /documents, /documents/{doc_id}
        +ROUTE: /documents/{doc_id}/chat, /documents/{doc_id}/messages
        +ROUTE: /tasks, /tasks/{task_id}
    }
    class life_doc_backend {
        +text_extractor.py (PDF/텍스트 추출)
        +document_analyzer.py / document_rules.py
        +document_search.py / money_plan.py
        +chat_service.py / ai_service.py / db.py
    }
    LifeDocApp ..> life_doc_router : REST API
    life_doc_router --> life_doc_backend
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as LifeDocApp
    participant R as life_doc/router.py
    participant Ext as text_extractor + document_analyzer
    User->>UI: 고지서/안내문 PDF 또는 텍스트 업로드
    UI->>R: POST /documents
    R->>Ext: 텍스트 추출 → 기한·금액·필요서류·할일 체크리스트 생성
    Ext-->>UI: AnalysisView + DdayBadge + TaskBoard
    User->>UI: 서류 내용 챗봇 질문
    UI->>R: POST /documents/{doc_id}/chat
    R-->>UI: 근거 기반 답변 (ChatPanel)
```

---

### `app-18` Formeter

```mermaid
classDiagram
    class FormeterApp {
        +수정 전·후 예시 입력기
        +AI 변환 프롬프트 편집기
        +파일 업로드 및 일괄 변환/다운로드
        +저장된 변환 규칙 목록
    }
    class formeter_handler {
        +run_formeter(payload, user_id)
        actions: list_rules, save_rule, delete_rule, generate_rule, test_rule, apply_files
    }
    class rule_engine {
        +generate_prompt_from_examples()
        +transform_text_with_prompt()
    }
    FormeterApp ..> formeter_handler : api.js
    formeter_handler --> rule_engine
    formeter_handler --> formeter_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as FormeterApp
    participant H as formeter/handler.py
    participant Eng as rule_engine.py
    User->>UI: 수정 전·후 예시 입력 후 규칙 생성
    UI->>H: generate_rule
    H->>Eng: AI 모델용 변환 프롬프트 생성
    Eng-->>UI: 변환 프롬프트 (저장 가능: save_rule)
    User->>UI: 텍스트 파일 선택 및 변환 실행
    UI->>H: apply_files
    H->>Eng: AI 모델로 파일 일괄 변환
    Eng-->>UI: 변환 결과 미리보기 및 다운로드
```

---

### `app-19` SSH 터미널

> 접속 시 **새 창(`/apps/app-19?mode=terminal`)**으로 분리되며, **서버 디스크 로그 저장 없이 내 PC `<폴더 설정>/sshlog/`에 1MB 줄 단위 분할 저장**

```mermaid
classDiagram
    class SshTerminalApp {
        +접속 설정 창 (/apps/app-19)
        +새 터미널 창 (?mode=terminal)
        +ansiRenderer.jsx (ANSI 색상/제어문자 렌더)
        +폰트(22px 기본)/창 크기 localStorage 저장
        +한줄 입력 / Single Key 모드
        +전체 보기 / Filter 보기 / 트리거 로깅(메모리)
    }
    class ssh_terminal_handler {
        +run_ssh_terminal(payload, user_id)
        actions: init, save_profile, delete_profile, generate_filter
        actions: term_connect, term_send, term_poll, term_clear, term_disconnect
        actions: update_logging, download_log
    }
    class session_mgr {
        +start_terminal() / stop_terminal()
        +send_terminal_input()
        +get_terminal_snapshot()
        +process_remote_data()
        +update_logging_config()
    }
    SshTerminalApp ..> ssh_terminal_handler : api.js
    ssh_terminal_handler --> session_mgr
    ssh_terminal_handler --> ssh_terminal_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant Setup as /apps/app-19
    participant Popup as /apps/app-19?mode=terminal
    participant H as ssh_terminal/handler.py
    participant SM as session_mgr.py
    participant Remote as Remote SSH
    participant LocalFS as 내 PC <폴더 설정>/sshlog/

    opt 자연어 필터 설정
        User->>Setup: 예: "#으로 시작하고 VISUAL 포함 라인만 출력"
        Setup->>H: generate_filter
        H-->>Setup: AI 생성 필터 명령어 반환
    end
    User->>Setup: 연결 클릭
    Setup->>H: term_connect
    H->>SM: start_terminal (xterm-256color)
    SM->>Remote: SSH 접속
    Setup->>Popup: window.open(?mode=terminal)
    loop 폴링 (term_poll)
        Remote-->>SM: 수신 데이터
        SM->>SM: 수신 스트림 Filter / 메모리 트리거 매칭 & 카운트 집계
        SM-->>Popup: 표시 라인(로그인쉘·입력 항상 포함) + 전체 로그 라인
        Popup->>LocalFS: 1MB 줄 단위 분할 저장 (_part001.log, _part002.log)
    end
```

---

### `app-20` EDA Tool

```mermaid
classDiagram
    class EdaToolApp {
        +datasets: DatasetSummary[]
        +activeTab: preview | analysis | ai_search | split
        +timeColumn / timeUnit (기본: s)
        +mainColumn / selectedElement / colValuesCacheRef
        +subColumn / subSelectedElement / valueColumn / bucketSize
        +aiSearchQuery / pythonCode / searchColorColumn
        +Charts.jsx (BarChartCard / LineChartCard)
        +EVENT_ROW_PALETTE (10색 EVENT 구분)
    }
    class eda_handler {
        -_USER_DATASETS: dict (최대 60개/유저)
        +run_eda_tool(payload, user_id)
        actions: init, load_files, get_preview, get_column_values
        actions: update_time_config, analyze
        actions: ai_analyze_search, python_search, ai_split
        actions: download_dataset, remove_dataset, clear_datasets
    }
    class parser {
        +parse_tabular_file()
        +rows_to_csv_text()
    }
    class time_detector {
        +DERIVED_TIME_SEC_COL: "time_sec"
        +detect_time_column_with_ai()
        +heuristic_detect_time_column()
        +apply_time_seconds()
    }
    class analyzer {
        +analyze_columns()
    }
    class python_search {
        +generate_python_search_with_ai()
        +execute_python_search()
        -_validate_safe_ast()
    }
    class splitter {
        +generate_and_apply_split()
        -_eval_rule()
    }
    EdaToolApp ..> eda_handler : api.js
    eda_handler --> parser
    eda_handler --> time_detector
    eda_handler --> analyzer
    eda_handler --> python_search
    eda_handler --> splitter
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as EdaToolApp
    participant H as eda_tool/handler.py
    participant TD as time_detector.py
    participant AN as analyzer.py
    participant PS as python_search.py
    participant SP as splitter.py
    participant AI as AI Model API

    User->>UI: CSV/Excel 파일 또는 폴더 로드
    UI->>H: load_files
    H->>TD: 상위 100줄 AI Time 컬럼 감지 + 초(time_sec, 기본 단위 s) 자동 생성
    H-->>UI: datasets + preview (최대 100줄)

    User->>UI: 기준 Column 선택 (청크 5000행 집계 & 메모리 캐시)
    UI->>H: get_column_values
    H-->>UI: values (cached 플래그 포함)
    User->>UI: Element + Sub Column + Sub Filter + 집계 대상 Column 선택 후 Analysis
    UI->>H: analyze
    H->>AN: 1차/2차 필터 기반 Sub 통계, 시간(초)/행 구간 집계, 미리보기 100줄
    AN-->>UI: KPI + 그래프 + 필터 미리보기

    User->>UI: 자연어 검색 (예: ue_context_id별 RA_001~003 이후 RA_004 누락/FAIL)
    UI->>H: ai_analyze_search
    H->>PS: AI Python 코드 생성 (def search(rows))
    PS->>AI: 상위 15행 + 조건 전달
    PS->>PS: AST 검증 + 제한 샌드박스 실행
    PS-->>UI: 관련 로그 전체 + 요약 통계 (EVENT별 색상 구분 + 범례)

    User->>UI: CSV 분리 기준 입력
    UI->>H: ai_split
    H->>SP: group_by / rules 선언적 JSON 계획 실행
    SP-->>UI: 분리된 CSV 데이터셋 등록 (time_config 상속)
```
