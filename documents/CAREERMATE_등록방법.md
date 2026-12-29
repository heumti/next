# CareerMate 직업 흥미 검사 (next-careermate) — 포털 등록 방법

이 폴더의 파일을 저장소 맨 바깥(backend, frontend, e2e 가 있는 곳)에 그대로 복사하면
각자 정해진 자리에 들어가요. 그다음 포털에 CareerMate 를 알려 주는 줄을 아래 4개 파일에 추가하면
대시보드 '역량강화' 칸에 "CareerMate 직업 흥미 검사"가 나와요.

## 1. backend/app/ai_modules/registry.py
import 줄들 사이에:
    from app.ai_modules.next_careermate.handler import run_next_careermate
SERVICE_HANDLERS 맨 아래에:
    "next-careermate": run_next_careermate,

## 2. backend/app/db/seed.py
SERVICE_CATEGORY_MAP 맨 아래에:
    "next-careermate": ["역량강화"],
DEFAULT_SERVICES 맨 아래에:
    {
        "slug": "next-careermate",
        "name": "CareerMate 직업 흥미 검사",
        "description": "36개 질문에 답하면 홀랜드 6가지 유형 중 나의 흥미 유형과 잘 맞는 직업 120개 중 추천 직업을 캐릭터로 알려주고, 결과를 내 기록에 저장해요",
        "icon_key": "Brain",
        "badge_color": "violet",
        "route_path": "/apps/next-careermate",
        "is_active": True,
        "default_order": 19,
    },
(default_order 는 마지막 앱 다음 숫자로)

## 3. frontend/src/ai_apps/registry.js
APP_REGISTRY 맨 아래에:
  'next-careermate': lazy(() => import('./CareerMateApp')),

## 4. frontend/src/components/ServiceIconCard.jsx
SERVICE_IMAGE_MAP 맨 아래에:
  'next-careermate': '/service-icons/next-careermate.svg',

## 들어 있는 파일
- backend/app/ai_modules/next_careermate/   백엔드 (검사 결과 기록 저장 · 전용 DB service_dbs/next_careermate.db)
- backend/tests/test_next_careermate.py      백엔드 테스트
- frontend/src/ai_apps/CareerMateApp/        화면 (React)
- frontend/public/careermate/                유형 캐릭터 6개 + 직업 캐릭터 120개
- frontend/public/service-icons/next-careermate.svg   대시보드 아이콘
- e2e/tests/apps/next-careermate.spec.ts     화면 자동 테스트

새로 설치할 패키지는 없어요. .env 에 넣을 키도 없어요.
로그인 · 헤더 · 뒤로가기 · 이용 시간은 포털이 맡아요. AI 호출이 없어 API 비용이 들지 않아요.