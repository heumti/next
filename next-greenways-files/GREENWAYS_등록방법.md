# GreenWays 둘레길·자전거길 (next-greenways) — 포털 등록 방법

이 폴더의 파일을 저장소 맨 바깥(backend, frontend, e2e 가 있는 곳)에 그대로 복사하면
각자 정해진 자리에 들어가요. 그다음 포털에 GreenWays 를 알려 주는 줄을 아래 4개 파일에 추가하면
대시보드 '일상생활' 칸에 "GreenWays 둘레길·자전거길"이 나와요.

## 1. backend/app/ai_modules/registry.py
import 줄들 사이에:
    from app.ai_modules.next_greenways.handler import run_next_greenways
SERVICE_HANDLERS 맨 아래에:
    "next-greenways": run_next_greenways,

## 2. backend/app/db/seed.py
SERVICE_CATEGORY_MAP 맨 아래에:
    "next-greenways": ["일상생활"],
DEFAULT_SERVICES 맨 아래에:
    {
        "slug": "next-greenways",
        "name": "GreenWays 둘레길·자전거길",
        "description": "전국 코리아둘레길과 자전거길을 지도·사진·날씨로 보고, 내 주변 길을 찾고, 국토종주 목표와 완주 기록을 남겨요",
        "icon_key": "GitBranch",
        "badge_color": "emerald",
        "route_path": "/apps/next-greenways",
        "is_active": True,
        "default_order": 18,
    },
(default_order 는 마지막 앱 다음 숫자로)

## 3. frontend/src/ai_apps/registry.js
APP_REGISTRY 맨 아래에:
  'next-greenways': lazy(() => import('./GreenWaysApp')),

## 4. frontend/src/components/ServiceIconCard.jsx
SERVICE_IMAGE_MAP 맨 아래에:
  'next-greenways': '/service-icons/next-greenways.svg',

## 5. (선택) backend/.env
진짜 둘레길 · 사진 · 날씨를 보려면 한 줄 추가 (없으면 예시 둘레길 + 자전거길만 나와요):
    GREENWAYS_DATA_KEY=공공데이터포털_인증키
data.go.kr 에서 활용신청이 필요한 API (모두 무료): 두루누비, 국문 관광정보, 관광사진 정보, 기상청 단기예보

## 들어 있는 파일
- backend/app/ai_modules/next_greenways/   백엔드 (길 목록 · 사진 · 날씨 · 내 기록, 전용 DB service_dbs/next_greenways.db)
- backend/app/ai_modules/next_greenways/data/bike_roads.csv   전국자전거도로표준데이터
- backend/tests/test_next_greenways.py      백엔드 테스트 (외부 API 부르지 않음)
- frontend/src/ai_apps/GreenWaysApp/        화면 (React)
- frontend/public/greenways/                대표 그림 6장
- frontend/public/service-icons/next-greenways.svg   대시보드 아이콘
- e2e/tests/apps/next-greenways.spec.ts     화면 자동 테스트

새로 설치할 패키지는 없어요 (지도 Leaflet 은 인터넷에서 불러와요).
로그인 · 헤더 · 뒤로가기 · 이용 시간은 포털이 맡아요. AI 호출이 없어 API 비용이 들지 않아요.