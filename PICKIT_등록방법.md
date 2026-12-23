# Pickit 취향 월드컵 (next-pickit) — 포털 등록 방법

이 폴더의 파일을 저장소 맨 바깥(backend, frontend, e2e 가 있는 곳)에 그대로 복사하면
각자 정해진 자리에 들어가요. 그다음 포털에 Pickit 을 알려 주는 줄 6개를 아래 4개 파일에 추가하면
대시보드 '게임' 칸에 "Pickit 취향 월드컵"이 나와요.
마지막으로 백엔드를 한 번 다시 켜 주세요.

## 1. backend/app/ai_modules/registry.py
import 줄들 사이에:
    from app.ai_modules.next_pickit.handler import run_next_pickit
SERVICE_HANDLERS 맨 아래에:
    "next-pickit": run_next_pickit,

## 2. backend/app/db/seed.py
SERVICE_CATEGORY_MAP 맨 아래에:
    "next-pickit": ["게임"],
DEFAULT_SERVICES 맨 아래에:
    {
        "slug": "next-pickit",
        "name": "Pickit 취향 월드컵",
        "description": "음식·영화·책·여행 32강 월드컵에서 둘 중 하나만 고르면 내 취향 유형과 추천을 알려주고, 결과를 내 기록에 저장해요",
        "icon_key": "Sparkles",
        "badge_color": "rose",
        "route_path": "/apps/next-pickit",
        "is_active": True,
        "default_order": 17,
    },
(default_order 는 마지막 앱 다음 숫자로)

## 3. frontend/src/ai_apps/registry.js
APP_REGISTRY 맨 아래에:
  'next-pickit': lazy(() => import('./PickitApp')),

## 4. frontend/src/components/ServiceIconCard.jsx
SERVICE_IMAGE_MAP 맨 아래에:
  'next-pickit': '/service-icons/next-pickit.svg',

## 들어 있는 파일
- backend/app/ai_modules/next_pickit/   백엔드 (결과 기록 저장 · 전용 DB service_dbs/next_pickit.db)
- backend/tests/test_next_pickit.py      백엔드 테스트
- frontend/src/ai_apps/PickitApp/        화면 (React)
- frontend/public/pickit/                그림 160장
- frontend/public/service-icons/next-pickit.svg   대시보드 아이콘
- e2e/tests/apps/next-pickit.spec.ts     화면 테스트

로그인 · 헤더 · 뒤로가기 · 이용 시간은 포털이 맡아요. AI 호출이 없어 API 비용이 들지 않아요.