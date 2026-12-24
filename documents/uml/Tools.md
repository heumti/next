> ← [메인 README.md](../../README.md) | [시스템/메인 UML](../README_UML.md)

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

---
