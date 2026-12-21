# BuddyTrip 반려동물 동반 여행 (next-buddytrip) — 포털 등록 방법

이 폴더의 파일을 저장소 맨 바깥(backend, frontend, e2e 가 있는 곳)에 그대로 복사하면
각자 정해진 자리에 들어가요. 그다음 포털에 BuddyTrip 을 알려 주는 줄을 아래 4개 파일에 추가하면
대시보드 '일상생활' 칸에 "BuddyTrip 반려동물 동반 여행"이 나와요.

## 1. backend/app/ai_modules/registry.py
import 줄들 사이에:
    from app.ai_modules.next_buddytrip.handler import run_next_buddytrip
SERVICE_HANDLERS 맨 아래에:
    "next-buddytrip": run_next_buddytrip,

## 2. backend/app/db/seed.py
SERVICE_CATEGORY_MAP 맨 아래에:
    "next-buddytrip": ["일상생활"],
DEFAULT_SERVICES 맨 아래에:
    {
        "slug": "next-buddytrip",
        "name": "BuddyTrip 반려동물 동반 여행",
        "description": "반려동물과 함께 갈 수 있는 관광지·식당·숙소를 지도·날씨로 찾고, 여행 코스와 준비물, 다녀온 곳 사진·메모를 내 기록에 남겨요",
        "icon_key": "Sparkles",
        "badge_color": "amber",
        "route_path": "/apps/next-buddytrip",
        "is_active": True,
        "default_order": 23,
    },
(default_order 는 마지막 앱 다음 숫자로)

## 3. frontend/src/ai_apps/registry.js
APP_REGISTRY 맨 아래에:
  'next-buddytrip': lazy(() => import('./BuddyTripApp')),

## 4. frontend/src/components/ServiceIconCard.jsx
SERVICE_IMAGE_MAP 맨 아래에:
  'next-buddytrip': '/service-icons/next-buddytrip.svg',

## 5. (선택) backend/.env
공공데이터포털 인증키가 있으면 추가해요. 없으면 예시 장소 8곳으로 작동해요.
    BUDDYTRIP_PET_KEY=반려동물_동반여행_인증키
    BUDDYTRIP_WEATHER_KEY=기상청_단기예보_인증키
WEATHER 키가 비면 PET 키를 같이 써요. 키 하나로 쓰려면 BUDDYTRIP_DATA_KEY 만 넣어도 되고,
그것도 없으면 GREENWAYS_DATA_KEY 를 같이 써요.
공공데이터포털에서 활용 신청할 API:
- 한국관광공사_반려동물 동반여행 서비스 (KorPetTourService2)
- 기상청_단기예보 조회서비스

## 들어 있는 파일
- backend/app/ai_modules/next_buddytrip/   백엔드 (장소 · 날씨 · 내 기록, 전용 DB service_dbs/next_buddytrip.db)
- backend/tests/test_next_buddytrip.py      백엔드 테스트
- frontend/src/ai_apps/BuddyTripApp/        화면 (React)
- frontend/public/service-icons/next-buddytrip.svg   대시보드 아이콘
- e2e/tests/apps/next-buddytrip.spec.ts     화면 자동 테스트

새로 설치할 패키지는 없어요. AI 호출이 없어 API 비용이 들지 않아요.
로그인 · 헤더 · 뒤로가기 · 이용 시간은 포털이 맡아요.
지도는 Leaflet(cdnjs) + OpenStreetMap 을 써요 (키 필요 없음).