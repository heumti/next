# 비서 챗봇 (`assistant`)

## 1. 서비스 개요

포털 메인 대시보드(`/`)에 상시 배치되어 **로그인 시 오늘의 날씨와 주요 뉴스(RSS)를 요약 브리핑**하고, 포털 내 서비스 추천 및 일상 질문에 자유롭게 답변해 주는 개인 비서 챗봇입니다.

- **서비스 키 / 위치**: `assistant` / 메인 대시보드 (`/`)
- **카테고리**: 포털 공통
- **독립 DB**: 사용자별 로컬 캐시 DB (`backend/user_cache_dbs/user_{id}.db`)
- **지원 AI 모델 슬롯**: `text` (브리핑 인사 및 자유 대화)

---

## 실제 화면

![비서 챗봇 실제 화면](./screenshots/assistant-chatbot.png)

---

## 2. 구조

```text
backend/app/
├── routers/assistant.py     # GET /api/assistant/history, DELETE /history, GET /greeting, POST /chat
├── services/assistant.py    # 날씨·뉴스·등록 서비스 컨텍스트 기반 브리핑 및 대화 생성
├── services/weather.py      # 실시간 날씨 조회 및 사용자별 시간 단위 캐시
├── services/news_rss.py     # Google 뉴스 RSS 수집 및 캐시
└── db/user_cache_db.py      # 사용자별 SQLite 캐시 DB (대화 이력·날씨·뉴스, 날짜 변경 시 자동 초기화)

frontend/src/components/
├── AssistantChatbot.jsx     # 대시보드 비서 챗봇 UI (빠른 질문 버튼, 대화 초기화, 위치 연동)
└── LocationSettingsModal.jsx# 헤더 [위치 설정] 모달 (비서 챗봇 날씨 기준 도시 변경)
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 비서 브리핑·대화 생성용 API 키 | 필수 |
| `OPENAI_ASSISTANT_MODEL` | 비서 챗봇 전용 텍스트 모델 | 비우면 `OPENAI_DEFAULT_MODEL` 사용 |
| `WEATHER_DEFAULT_CITY` / `WEATHER_CACHE_TTL_SECONDS` | 기본 날씨 도시 및 캐시 유지 시간(초) | `수원` / `600` |
| `RSS_FEED_URL` / `RSS_NEWS_LIMIT` / `RSS_CACHE_TTL_SECONDS` | 오늘의 뉴스 RSS 주소·개수·캐시(초) | Google 뉴스 KR / `5` / `300` |
| `USER_CACHE_DB_DIR` | 사용자별 캐시 DB 저장 폴더 | 기본 `backend/user_cache_dbs` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

### 기타 설정
- 상단 헤더의 **`위치 설정`** 버튼에서 도시를 변경하면 비서 챗봇의 날씨 브리핑과 대화 컨텍스트에 즉시 반영됩니다.
- 상단 헤더의 **`Model 설정`** 모달에서 `비서 챗봇` 텍스트 모델을 개별 변경할 수 있습니다.

---

## 4. 주요 구현내용

- **매일 자동 초기화 & 당일 대화 유지**: 같은 날 다른 서비스 화면을 이용하고 대시보드로 돌아오면 기존 대화가 유지되며, 날짜가 바뀌어 다음 날 접속하면 이전 날짜의 대화 내역은 자동으로 초기화되어 새 브리핑으로 시작합니다.
- **실시간 날씨 + 뉴스 RSS 컨텍스트 결합**: 사용자별 시간 단위 캐시 DB(`user_{id}.db`)에 날씨와 RSS 헤드라인을 캐싱해 빠르고 일관된 브리핑과 질의응답을 제공합니다.
- **포털 서비스 안내 연동**: 현재 포털에 등록된 전체 서비스 목록을 컨텍스트로 참고해 사용자 요청에 맞는 서비스를 안내할 수 있습니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 시 메인 대시보드(/)에서 자동 실행
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_assistant.py -v
```

### 실행 시 주의할 점
- 외부 네트워크가 차단된 환경에서는 실시간 날씨·RSS 뉴스 수집이 폴백 데이터로 동작할 수 있습니다.
- `USER_CACHE_DB_DIR` 하위에 사용자별 `user_{id}.db` 파일이 자동 생성되므로 백엔드 프로세스에 쓰기 권한이 있어야 합니다.
