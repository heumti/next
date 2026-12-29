# 스마트 일정 스케줄러 (`app-05`)

## 1. 서비스 개요

자연어 일정 메모를 입력하면 AI가 **목표 날짜·시각, 진행 상태(시작전/진행중/시작예정/지연중/미완료종료/완료), 핵심 할일**을 자동 추출해 월간 캘린더·일간 일정표에 등록하는 스케줄러 서비스입니다. 동일·유사 일정 자동 감지 및 병합 기능과 **카카오 로컬 API 기반 매장 전화번호·주소 자동 조회** 및 **카카오맵·네이버 지도·네이버 플레이스 링크**를 제공합니다.

- **서비스 슬롯 / 경로**: `app-05` / `/apps/app-05`
- **카테고리**: 일상생활
- **독립 DB**: `backend/service_dbs/smart_scheduler.db`
- **지원 AI 모델 슬롯**: `text` (일정 메모 분석 및 재분석)

---

## 실제 화면

![스마트 일정 스케줄러 실제 화면](./screenshots/app-05.png)

---

## 2. 구조

```text
backend/app/ai_modules/smart_scheduler/
├── handler.py      # list_items / create_from_memo / update_item / delete_item / merge_items / search_place
├── analyzer.py     # LLM 자연어 분석 + KST 14일 달력 기준 요일 보정 + 단독 'N일' 파싱
├── kakao_place.py  # 카카오 로컬 키워드 검색 API 연동 (매장명·전화번호·주소·카테고리·링크)
└── db.py           # smart_scheduler.db 독립 SQLite 테이블 및 컬럼 자동 마이그레이션

frontend/src/ai_apps/SmartSchedulerApp/
├── index.jsx       # 월간 캘린더, 일간 타임라인, 지연/미완료 패널, 상세·매장 검색·병합 모달
├── api.js          # /api/ai-apps/app-05/run 호출 래퍼
└── statusStyles.js # 6개 상태별 색상·배지 스타일 정의
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 일정 분석용 텍스트 모델 키 | 필수 |
| `OPENAI_SCHEDULER_MODEL` | 스케줄러 전용 텍스트 모델 | 비우면 `OPENAI_DEFAULT_MODEL` 사용 |
| `CUSTOM_AI_SCHEDULER_MODEL` | Custom 공급자 사용 시 기본 모델 | `solar-open-100b` |
| `KAKAO_REST_API_KEY` | 카카오 로컬 키워드 검색 API REST 키 | 상점·식당·병원 등 예약 전화번호/주소 자동 조회용 |
| `SMART_SCHEDULER_DATABASE_URL` | 전용 DB URL 개별 지정 | 미지정 시 `SERVICE_DB_DIR/smart_scheduler.db` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` (외부 카카오 API도 미호출) |

### 기타 설정 (카카오 디벨로퍼스)
- `KAKAO_REST_API_KEY`를 사용하려면 [카카오 디벨로퍼스 콘솔](https://developers.kakao.com/console/app)의 해당 앱에서 **[제품 설정] → [카카오맵] → 활성화 ON**이 켜져 있어야 합니다.
- 앱 화면 우측 상단 **`설정`** 버튼을 클릭해 현재 적용된 공급자·모델·DB 정보를 확인할 수 있습니다.

---

## 4. 주요 구현내용

- **정확한 날짜·요일 보정**: LLM 프롬프트에 오늘 기준 14일치 KST 날짜-요일 표를 제공하고, `"금요일 이사 예정"`, `"24일 12시"` 같은 상대 요일·단독 날짜 표현을 결정적 로직으로 후처리해 오차를 방지합니다.
- **자동 상태 분류 및 지연 감지**: 목표 시각이 경과한 미완료 일정은 자동으로 `지연중`으로 분류되어 상단 별도 주의 패널에 표시됩니다.
- **동일·유사 일정 감지 및 병합(`merge_items`)**: 제목·메모 문자열 유사도와 핵심 키워드 겹침 비율(중복 조사·불용어 제외)을 분석해 유사 일정 그룹을 자동 안내하고, 기준 일정 선택 및 메모 통합 병합 모달을 제공합니다.
- **매장·전화번호 자동 조회 및 지도 링크**: 예약/식사/방문/병원 등 장소성 메모에서 매장 검색어를 추출해 카카오 로컬 API로 상호명·전화번호(`tel:` 클릭 통화)·주소를 자동 저장하며, 상세 패널에서 **카카오맵 · 네이버 지도 · 네이버 플레이스** 바로가기 링크와 수동 **`카카오 검색`** 지점 변경을 지원합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [일상생활] 카테고리 → [스마트 일정 스케줄러]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_smart_scheduler.py -v
```

### 실행 시 주의할 점
- 카카오 디벨로퍼스 콘솔에서 **카카오맵(OPEN_MAP_AND_LOCAL)** 활성화가 꺼져 있으면 HTTP `403` 오류가 상세 패널에 표시됩니다. 활성화 후에는 서버 재시작 없이 바로 조회됩니다.
- `OPENAI_MOCK_MODE=true` 상태에서는 테스트 격리를 위해 카카오 외부 API를 호출하지 않습니다.
