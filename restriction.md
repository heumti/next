# 신규 AI Service 항목 추가 시 제약사항 및 참고 가이드 (`restriction.md`)

본 문서는 통합 AI App Service 플랫폼에 **새로운 AI 서비스 항목을 추가하거나 기존 슬롯(`Placeholder`)에 실제 기능을 연결할 때**, 포털 코어(인증, Admin 관리, 클릭 수·연결시간 트래킹, 개인/전체 Top 3 추천) 및 **다른 AI 서비스에 영향을 주지 않기 위해 반드시 준수해야 할 제약사항(Restrictions)과 구현 참고 레퍼런스**를 정리한 문서입니다.

---

## 1. 핵심 금지 및 필수 제약사항 요약 (Golden Rules)

| 구분 | 반드시 지켜야 할 규칙 (MUST) | 절대 금지 사항 (MUST NOT) |
| :--- | :--- | :--- |
| **모듈 의존성** | 각 서비스 코드는 `backend/app/ai_modules/{slug}/` 및 `frontend/src/ai_apps/{AppName}/` 내부에 자기완결적으로 작성 | 다른 AI 서비스 폴더의 코드를 직접 `import` 하거나 공유 상태를 참조하는 행위 |
| **공통 래퍼/트래킹** | 상단 헤더, 뒤로가기, 연결시간 측정, 에러 격리는 부모 컨테이너(`AppWorkspacePage.jsx`)에 위임 | 개별 앱 컴포넌트 내부에서 `<Header />` 또는 `useUsageTracker`를 중복 호출하는 행위 **(클릭 수 2중 집계 발생)** |
| **DB 물리적 완전 분리**<br>*(Database-per-Service)* | 서비스 고유 데이터 저장이 필요한 경우 **포털 User 관리 DB(`app.db`)와 완전히 분리된 전용 DB 파일(`backend/service_dbs/{slug}.db`)** 및 전용 `DeclarativeBase`·`Engine`을 생성하여 사용 | 1) 포털 코어 DB(`app.db` / `app.db.database.Base`)에 서비스 테이블을 생성하거나 접근하는 행위<br>2) 서로 다른 AI 서비스끼리 동일한 DB 파일을 공유하는 행위 |
| **포털 이용 기록 읽기** | 서비스가 "이 사용자가 어떤 서비스를 언제·얼마나 썼는지"가 필요하면 코어의 읽기 전용 함수 `app.core.usage_summary.get_user_service_usage(user_id, start, end)`만 사용 (값만 돌려주며 DB 세션을 넘기지 않음, §2.4) | `service_usage_logs`·`user_service_stats` 등 코어 표를 직접 조회하거나 `SessionLocal`로 코어 세션을 여는 행위 |
| **OpenAI & 보안** | 백엔드에서 `get_openai_client()` 공통 래퍼를 통해 `.env`의 `OPENAI_API_KEY` 및 `OPENAI_MOCK_MODE`를 상속받아 호출 | 프론트엔드 코드나 `frontend/.env`(`VITE_*`)에 API Key를 노출하거나, 백엔드 모듈에서 `AsyncOpenAI`를 임의 하드코딩 키로 직접 생성하는 행위 |
| **런타임 안정성** | 초기 화면 진입(Mount) 시에는 사용자 입력 폼을 먼저 렌더링하고, 실행 버튼 클릭 시 AI API 호출 | 화면 진입 즉시 무거운 호출이나 미입력 에러(500)를 발생시켜 `ServiceErrorBoundary`를 트리거하는 행위 |
| **환경 격리** | 추가 Python 패키지는 반드시 가상환경(`.venv`) 내에서 설치 후 `backend/requirements.txt`에 반영 | 호스트 글로벌 Python에 설치하거나 코어 패키지(`fastapi`, `sqlalchemy`, `pydantic`) 메이저 버전을 임의 변경하는 행위 |

---

## 2. 데이터베이스 분리 원칙(Database-per-Service) 및 시딩 고려사항

### 2.1 User/포털 관리 DB와 서비스별 DB의 물리적 완전 분리 구조
본 플랫폼은 **회원·포털 공통 DB(`app.db`)**와 **개별 AI 서비스 전용 DB(`service_dbs/{slug}.db`)**를 물리적으로 분리하며, **서로 다른 AI 서비스 간에도 동일한 DB를 절대 공유하지 않습니다.**

```mermaid
flowchart LR
    subgraph CoreDB["포털 코어 / User 관리 DB (backend/app.db)"]
        U[("users\nblocked_emails\nai_services\nservice_usage_logs\nuser_service_stats")]
    end

    subgraph SvcDB_A["서비스 A 전용 DB (backend/service_dbs/doc_summary.db)"]
        DBA[("summary_histories\n(DocSummaryBase / 전용 Engine)")]
    end

    subgraph SvcDB_B["서비스 B 전용 DB (backend/service_dbs/code_review.db)"]
        DBB[("review_reports\n(CodeReviewBase / 전용 Engine)")]
    end

    CoreRouter["Auth / Admin / Usage / Dashboard 라우터"] --> CoreDB
    ModA["ai_modules/doc_summary/"] --> SvcDB_A
    ModB["ai_modules/code_review/"] --> SvcDB_B

    ModA x--x|"접근 및 테이블 생성 금지"| CoreDB
    ModA x--x|"타 서비스 DB 공유 금지"| SvcDB_B
```

#### 왜 DB를 물리적으로 분리하는가?
1. **회원 정보(User DB) 보호 및 스키마 오염 방지**: 개별 AI 서비스 개발·수정 중 실수로 `users`(비밀번호 해시, 권한), `blocked_emails`, 이용 통계 테이블을 변경하거나 훼손할 가능성을 원천 차단합니다.
2. **SQLite Write Lock 경합 제거**: 특정 AI 서비스에서 대량의 텍스트/로그 쓰기가 발생하더라도 로그인·회원가입(`app.db`)이나 다른 AI 서비스(`{other_slug}.db`)에서 `database is locked` 지연이 발생하지 않습니다.
3. **서비스 단위 독립 폐기·초기화·이관 용이성**: 특정 서비스만 리뉴얼하거나 DB를 초기화(또는 추후 PostgreSQL 등 별도 RDBMS로 단독 이전)할 때 해당 `{slug}.db` 파일만 교체하면 되며 타 서비스에 영향이 0%입니다.

---

### 2.2 서비스 전용 DB 구축 시 필수 준수 사항
자체 데이터 저장이 필요한 AI 서비스를 구현할 때는 아래 **5가지 규칙**을 반드시 지켜야 합니다.

1. **코어 `Base` 및 `get_db` Import 금지**:
   - `backend/app/db/database.py`의 `Base`, `engine`, `SessionLocal`, `get_db`는 **오직 포털 코어(User·인증·추천·트래킹) 전용**입니다.
   - 개별 서비스 모듈에서 코어 `Base`를 상속받으면 서버 시작 시 `app.db` 내부에 서비스 테이블이 섞여 생성되므로 **절대 import 하지 마세요.**
2. **서비스 패키지 내부에 전용 `db.py` 구성 (`1 Service = 1 DB File`)**:
   - 파일 위치: `backend/app/ai_modules/{slug}/db.py`
   - DB 파일 저장 경로: `backend/service_dbs/{slug}.db` (하이픈은 언더스코어로 치환 권장, 예: `doc_summary.db`).
   - 루트 `.gitignore`에 `*.db`, `*.db-wal`, `*.db-shm`이 이미 등록되어 있으므로 `backend/service_dbs/` 하위의 DB 파일들도 자동으로 Git 추적에서 제외됩니다.
3. **User 관리 DB와의 결합 제거 (`ForeignKey("users.id")` 사용 불가)**:
   - User 테이블(`app.db`)과 서비스 테이블(`{slug}.db`)은 서로 다른 물리적 DB 파일에 존재하므로 **DB 레벨의 외래키(`ForeignKey("users.id")`)를 선언할 수 없습니다.**
   - 대신 핸들러(`run_handler(payload, user_id)`)가 인자로 전달받는 검증된 정수 `user_id`를 일반 인덱스 컬럼(`user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)`)으로 저장합니다.
   - *(참고: `users.id`는 `autoincrement=True`로 생성되므로 Admin이 특정 회원을 삭제하더라도 삭제된 `user_id` 번호가 신규 가입자에게 재사용되지 않아 데이터 혼선이 발생하지 않습니다. 회원 삭제 시 서비스 DB 내 개인 데이터 즉시 파기가 필요한 경우에는 해당 서비스 모듈에 `purge_user_data(user_id: int)` 클린업 함수를 제공하고 선택적 삭제 훅에 등록합니다.)*
4. **자체 테이블 초기화 (코어 `main.py` 수정 금지)**:
   - `backend/app/main.py`나 `backend/app/models/__init__.py`에 서비스 모델을 등록하지 마세요.
   - 대신 해당 서비스의 `db.py` 내부에 `init_service_db()` 함수를 두고(테이블 `create_all` 수행), 핸들러 최초 실행 시(Lazy Init) 보장되도록 캡슐화합니다.
5. **테스트 실행 시 DB 경로 분리 지원**:
   - 테스트(Playwright / `pytest`) 실행 중 운영용 `service_dbs/{slug}.db`가 오염되지 않도록 환경변수(예: `SERVICE_DB_DIR` 또는 `{SLUG}_DATABASE_URL`)로 테스트용 DB 디렉토리 오버라이드를 허용합니다.

#### 서비스 전용 `db.py` 표준 참고 템플릿
```python
# 파일 위치 예시: backend/app/ai_modules/doc_summary/db.py
import os
from pathlib import Path
from datetime import datetime, timezone
from sqlalchemy import DateTime, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

# 테스트 격리를 위해 SERVICE_DB_DIR 환경변수 오버라이드 지원 (기본값: backend/service_dbs)
BACKEND_DIR = Path(__file__).resolve().parents[3]
DB_DIR = Path(os.getenv("SERVICE_DB_DIR", str(BACKEND_DIR / "service_dbs")))
DB_DIR.mkdir(parents=True, exist_ok=True)

SERVICE_DB_URL = os.getenv(
    "DOC_SUMMARY_DATABASE_URL",
    f"sqlite:///{(DB_DIR / 'doc_summary.db').as_posix()}",
)


# [필수] 코어 Base와 완전히 분리된 서비스 전용 DeclarativeBase 선언
class DocSummaryBase(DeclarativeBase):
    pass


class SummaryHistory(DocSummaryBase):
    __tablename__ = "summary_histories"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    # app.db의 users 테이블과 물리적으로 분리되어 있으므로 ForeignKey 없이 논리적 user_id만 인덱스 저장
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    source_text: Mapped[str] = mapped_column(Text, nullable=False)
    summary_text: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


service_engine = create_engine(
    SERVICE_DB_URL,
    connect_args={"check_same_thread": False} if SERVICE_DB_URL.startswith("sqlite") else {},
)
ServiceSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=service_engine)

_initialized = False


def get_doc_summary_session():
    global _initialized
    if not _initialized:
        DocSummaryBase.metadata.create_all(bind=service_engine)
        _initialized = True
    return ServiceSessionLocal()
```

---

### 2.4 포털 이용 기록이 필요한 서비스 (읽기 전용 요약 함수)
서비스는 코어 DB에 접근할 수 없으므로, 포털 이용 기록(클릭·연결시간)이 필요하면 코어가 제공하는 함수 하나만 씁니다.

```python
from app.core.usage_summary import get_user_service_usage

items = get_user_service_usage(user_id, start, end)  # start·end: 시간대 있는 datetime, [start, end)
for u in items:  # 켜져 있는 서비스마다 하나, 포털 진열 순서
    u.slug, u.name, u.route_path      # 서비스 정보
    u.first_used_at                   # 이 사용자가 처음 연 시각(UTC) 또는 None
    u.seconds_in_range                # 기간 안에 시작된 이용의 시간 합(초)
    u.opened_in_range                 # 기간 안에 한 번이라도 열었는지
```

- 요청한 사용자 본인의 기록만 돌려줍니다. 서비스는 다른 사용자의 기록을 볼 수 없습니다.
- 돌려주는 값은 고정된 값(frozen dataclass)이라 서비스가 코어 표를 바꿀 수 없습니다.
- 이용 시간은 클라이언트의 heartbeat로 쌓이므로(`useUsageTracker`), 판정 기준은 "대략 몇 분 이상"처럼 넉넉하게 잡습니다.
- 코어 DB를 읽지 못하면 예외가 납니다. 서비스는 이 부분을 감싸서, 이용 기록 없이도 나머지 기능이 동작하게 합니다.

### 2.3 포털 아이콘 카탈로그 시딩(`seed.py`) 주의사항
> **구분 유의**: 서비스 **실행 데이터**는 위의 `service_dbs/{slug}.db`에 분리 저장하지만, 대시보드에 아이콘 버튼을 노출하기 위한 **최소 메타데이터 1행(`slug`, `name`, `icon_key`, `route_path`)**은 포털 카탈로그(`app.db`의 `ai_services`)에 등록되어야 대시보드 및 추천 엔진이 인식합니다.

1. **`slug` 및 `route_path` 규칙**:
   - 영문 소문자, 숫자, 하이픈(`-`)만 사용하며 `route_path`는 반드시 **`/apps/{slug}`**와 일치해야 합니다.
2. **신규 서비스 슬롯 추가 (가장 권장)**:
   - 기존 `app-01` ~ `app-08`을 유지하고 `backend/app/db/seed.py`의 `DEFAULT_SERVICES` 하단에 새 항목(예: `slug: "doc-summary"`, `default_order: 9`)을 추가하면 기존 E2E 테스트(`TC-01`~`TC-07`)에 **영향이 전혀 없습니다.**
3. **기존 Placeholder 슬롯(`app-01` ~ `app-08`) 활용 시 주의**:
   - 기본 E2E 테스트들이 특정 슬롯(`app-01`~`app-03`, `app-05`~`app-07`)을 참조하므로 기존 슬롯 활용 시 `slug` 값은 유지한 채 `name`, `description` 및 핸들러·컴포넌트만 매핑하는 것이 안전합니다.
   - `seed.py`는 이미 존재하는 `slug` 행을 덮어쓰지 않으므로(`if existing is None`), 이미 생성된 로컬 `app.db`에서 기존 슬롯의 표시명을 바꿀 때는 DB 행을 `UPDATE` 해야 반영됩니다.

---

## 3. Backend (`FastAPI` + `OpenAI`) 추가 시 고려사항 및 참고 규격

### 3.1 핸들러 함수 시그니처 및 서비스 전용 DB 연동 예시 (`registry.py`)
`backend/app/routers/ai_apps.py`의 공통 엔드포인트(`POST /api/ai-apps/{slug}/run`)는 등록된 핸들러를 아래 시그니처로 호출합니다. 데이터 저장이 필요한 경우 포털 `get_db()`가 아닌 **해당 서비스의 전용 DB 세션**만 열어서 닫습니다.

```python
# 파일 위치 예시: backend/app/ai_modules/doc_summary/handler.py
from typing import Any
from fastapi import HTTPException, status
from pydantic import BaseModel, Field, ValidationError
from app.core.openai_client import get_openai_client
from app.ai_modules.doc_summary.db import SummaryHistory, get_doc_summary_session


class DocSummaryRequest(BaseModel):
    text: str = Field(..., min_length=10, max_length=10000)


async def run_doc_summary(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    # 1) 입력값 검증 실패는 반드시 4xx HTTPException으로 반환 (502 장애로 오인 방지)
    try:
        req = DocSummaryRequest(**payload)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=exc.errors(),
        )

    # 2) 반드시 공통 get_openai_client() 사용 (.env 키 및 OPENAI_MOCK_MODE 자동 대응)
    ai_client = get_openai_client()
    summary = await ai_client.chat_completion(
        messages=[
            {"role": "system", "content": "다음 문서를 핵심 3줄로 요약하세요."},
            {"role": "user", "content": req.text},
        ]
    )

    # 3) 포털 app.db가 아닌 서비스 전용 DB(service_dbs/doc_summary.db)에만 독립 저장
    svc_db = get_doc_summary_session()
    try:
        record = SummaryHistory(
            user_id=user_id,
            source_text=req.text,
            summary_text=summary,
        )
        svc_db.add(record)
        svc_db.commit()
        svc_db.refresh(record)
        history_id = record.id
    finally:
        svc_db.close()

    # 4) dict 형태로 반환하면 라우터가 {"slug": slug, "status": "ok", "result": ...}로 래핑함
    return {"history_id": history_id, "summary": summary}
```

### 3.2 레지스트리 매핑 방법 (`backend/app/ai_modules/registry.py`)
```python
from app.ai_modules.doc_summary.handler import run_doc_summary

SERVICE_HANDLERS: dict[str, ServiceHandler] = {
    "doc-summary": run_doc_summary,
}
```

### 3.3 백엔드 예외 처리 주의사항 (`4xx` vs `5xx` 구분)
- `routers/ai_apps.py`는 핸들러 내부에서 발생한 **`HTTPException`은 상태코드 그대로 통과**시키고, 처리되지 않은 **일반 `Exception`은 `502 Bad Gateway`로 캡슐화**하여 타 서비스 전파를 차단합니다.
- 따라서 사용자 입력 오류(빈 문자열, 글자 수 초과 등)는 반드시 `HTTPException(status_code=400 또는 422)`로 던져야 하며, 일반 `ValueError`나 `Exception`을 그대로 던지면 `502` 응답이 내려가 프론트엔드에서 서비스 장애로 판단할 수 있으니 주의하세요.

### 3.4 환경변수(`.env` / `.env-example`) 추가 규칙
- 기본 `OPENAI_API_KEY`와 `OPENAI_DEFAULT_MODEL`만 사용하는 서비스는 환경변수 수정이 필요 없습니다.
- 만약 신규 서비스 전용 환경변수가 필요하다면:
  1. `backend/app/core/config.py`의 `Settings` 클래스에 필드를 추가하되, **기존 서비스 기동이 막히지 않도록 합리적인 기본값(또는 `Optional`)을 부여**합니다.
  2. `backend/.env` 뿐 아니라 **`backend/.env-example`에도 반드시 주석과 예시값을 함께 추가**합니다.

---

## 4. Frontend (`React` + `Tailwind CSS`) 추가 시 고려사항 및 참고 규격

### 4.1 개별 앱 컴포넌트 작성 규약
`AppWorkspacePage.jsx`가 이미 아래 기능들을 상위에서 처리하고 있습니다.
- 로그인/토큰 검증 (`ProtectedRoute`)
- 상단 공통 헤더 (`<Header />`)
- `전체 서비스로 돌아가기` 버튼 및 이탈 시 `POST /api/usage/end` 전송
- 실시간 `연결 시간: MM:SS` 타이머 및 주기적 Heartbeat (`useUsageTracker`)
- 렌더링 크래시 격리 (`<ServiceErrorBoundary key={slug}>`)

따라서 신규 앱 컴포넌트(`frontend/src/ai_apps/{AppName}/index.jsx`)는 **오직 해당 AI 서비스의 고유 입출력 UI만 작성**하며, 반드시 **`default export`**로 내보내야 `React.lazy()`에서 오류 없이 로드됩니다.

```jsx
// 파일 위치 예시: frontend/src/ai_apps/DocSummaryApp/index.jsx
import { useState } from 'react';
import apiClient from '../../api/client';

// 반드시 export default 사용 (service prop이 자동 전달됨)
export default function DocSummaryApp({ service }) {
  const [text, setText] = useState('');
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleRun = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiClient.post(`/api/ai-apps/${service.slug}/run`, { text });
      setSummary(res.data.result.summary);
    } catch (err) {
      // 4xx 입력 오류는 컴포넌트 내 인라인 메시지로 처리 (5xx 치명적 장애와 구분)
      setErrorMsg(err.response?.data?.detail || '요약 요청 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6">
      <h1 className="text-xl font-bold text-slate-900 mb-1">{service.name}</h1>
      <p className="text-sm text-slate-500 mb-6">{service.description}</p>
      {/* 서비스 고유 폼 및 결과 영역 */}
      ...
    </div>
  );
}
```

### 4.2 프론트엔드 레지스트리 등록 (`frontend/src/ai_apps/registry.js`)
번들 크기가 다른 서비스 로딩에 영향을 주지 않도록 반드시 `lazy()` 동적 import로 매핑합니다.
```javascript
import { lazy } from 'react';
import PlaceholderApp from './PlaceholderApp';

export const APP_REGISTRY = {
  'doc-summary': lazy(() => import('./DocSummaryApp')),
};

export function resolveAppComponent(slug) {
  return APP_REGISTRY[slug] || PlaceholderApp;
}
```

### 4.3 프론트엔드에서 자동 전달되는 `service` Prop 구조 참고
`<AppComponent service={service} />`로 전달되는 `service` 객체의 필드는 다음과 같습니다.
```json
{
  "id": 9,
  "slug": "doc-summary",
  "name": "AI 문서 요약",
  "description": "긴 문서를 핵심 3줄로 요약합니다.",
  "icon_key": "FileText",
  "badge_color": "violet",
  "route_path": "/apps/doc-summary",
  "is_active": true,
  "default_order": 9
}
```

### 4.4 사용 가능한 아이콘(`icon_key`) 및 배지 색상(`badge_color`) 레퍼런스
`frontend/src/components/ServiceIconCard.jsx`에 사전 등록된 값 목록입니다.

| 항목 | 현재 바로 사용 가능한 설정값 | 미등록 값 입력 시 동작 / 확장 방법 |
| :--- | :--- | :--- |
| **`icon_key`** | `Layers`, `Bot`, `FileText`, `Code`, `Sparkles`, `Languages`, `Image`, `BarChart`, `Mic` | 기본 아이콘(`Sparkles`)으로 자동 폴백됨. 다른 아이콘이 필요하면 `ServiceIconCard.jsx`의 `lucide-react` import 및 `ICON_MAP`에 키 1개만 추가 |
| **`badge_color`** | `blue`, `indigo`, `violet`, `cyan`, `emerald`, `amber`, `rose`, `teal` | 기본 회색(`bg-slate-100 text-slate-700`)으로 자동 폴백됨. Tailwind 동적 클래스 퍼지(Purge) 방지를 위해 `COLOR_MAP`에 정의된 키 사용 권장 |

---

## 5. 테스트 및 Web 검증(Playwright) 시 제약사항

### 5.1 기존 라우팅 순회 검증(`TC-06`) 호환성 유지
- `e2e/tests/ai-apps-routing.spec.ts`(`TC-06`)는 대시보드의 `all-services-section`에 노출된 **모든 서비스 아이콘을 하나씩 클릭**하여 `/apps/{slug}` 진입 시 `service-error-fallback`이 발생하지 않는지 자동 검사합니다.
- 따라서 신규 추가된 서비스는 **아이콘을 클릭해 화면에 진입한 직후(아무 입력도 하지 않은 초기 상태) 에러 화면이 뜨지 않고 정상 마운트**되어야 합니다.

### 5.2 모킹(Mocking) 및 테스트 DB 격리 규칙
- **네트워크 모킹 범위 격리**: `e2e/tests/apps/{slug}.spec.ts` 작성 시 `page.route()`로 응답을 모킹할 때는 반드시 해당 서비스의 `slug` 경로만 지정해야 합니다.
  - **올바른 예**: `await page.route('**/api/ai-apps/doc-summary/**', ...)`
  - **금지 예**: `await page.route('**/api/ai-apps/**', ...)` *(타 서비스 검증 간섭 위험)*
- **서비스 전용 DB 테스트 격리**: E2E/단위 테스트 실행 시 운영용 `backend/service_dbs/{slug}.db` 파일이 오염되지 않도록 테스트 실행 환경에서는 `SERVICE_DB_DIR`(예: `backend/test_service_dbs`) 또는 임시 SQLite 경로를 사용하도록 구성합니다.

### 5.3 배포 전 필수 2단계 검증 명령어
서비스 추가 후에는 반드시 가상환경 활성화 상태에서 아래 순서대로 검증합니다.

```powershell
# 1단계: 추가한 서비스 단독 E2E 스펙 검증 (e2e/ 디렉토리)
cd e2e
npx playwright test tests/apps/{slug}.spec.ts

# 2단계: 전체 포털 및 타 서비스 무영향 회귀 검증 (TC-01 ~ TC-07 전 항목 통과 필수)
npx playwright test
```

---

## 6. 신규 AI 서비스 추가 최종 체크리스트

- [ ] **가상환경 확인**: 추가 패키지가 있는 경우 `.venv` 내에서 설치하고 `backend/requirements.txt`에 반영했는가?
- [ ] **DB 물리적 분리 확인 (`Database-per-Service`)**:
  - 포털 User 관리 DB(`app.db` / `app.db.database.Base`)에 서비스 테이블을 추가하지 않았는가?
  - 다른 AI 서비스의 DB 파일을 공유하지 않고 `backend/service_dbs/{slug}.db` 전용 DB와 독립 `DeclarativeBase`를 사용했는가?
  - `user_id` 저장 시 `ForeignKey("users.id")` 없이 정수 인덱스로 분리 저장했는가?
- [ ] **카탈로그 메타데이터**: `seed.py` 등록 시 `slug`가 고유하며 `route_path`가 `/apps/{slug}`와 일치하는가?
- [ ] **Backend 격리**: 타 `ai_modules`를 import 하지 않고 `get_openai_client()`를 사용했는가? 입력 검증 실패 시 `500`이 아닌 `400/422 HTTPException`을 반환하는가?
- [ ] **환경변수 문서화**: 신규 환경변수 추가 시 `backend/.env-example`에도 누락 없이 반영했는가? (프론트엔드에 비밀키가 노출되지 않았는가?)
- [ ] **Frontend 격리**: `export default` 컴포넌트로 작성하고 `registry.js`에 `lazy()`로 매핑했는가? 내부에서 `<Header />`나 `useUsageTracker`를 중복 호출하지 않았는가?
- [ ] **무영향 검증**: 신규 서비스 단독 테스트 통과 후 전체 Playwright 테스트(`npx playwright test`)가 기존 서비스 수정 없이 100% 통과하는가?
