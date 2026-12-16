import base64
import os
from pathlib import Path
from typing import Any, Optional

PROJECT_ROOT = Path(__file__).resolve().parents[4]


def _resolve_artworks_dir() -> Path:
    env_dist = (os.getenv("FRONTEND_DIST_DIR") or "").strip()
    candidates = [
        (Path(env_dist) / "artworks") if env_dist else None,
        PROJECT_ROOT / "frontend" / "public" / "artworks",
        PROJECT_ROOT / "frontend" / "dist" / "artworks",
    ]
    for cand in candidates:
        if cand is not None and cand.is_dir():
            return cand
    return PROJECT_ROOT / "frontend" / "public" / "artworks"


ARTWORKS_DIR = _resolve_artworks_dir()

MASTERPIECES: list[dict[str, Any]] = [
    {
        "id": "mona-lisa",
        "filename": "01_mona_lisa.jpg",
        "image_url": "/artworks/01_mona_lisa.jpg",
        "title_ko": "모나리자",
        "title_en": "Mona Lisa",
        "artist_ko": "레오나르도 다 빈치",
        "artist_en": "Leonardo da Vinci",
        "year": "c. 1503–1519",
        "movement": "전성기 르네상스",
        "museum": "프랑스 파리 루브르 박물관",
        "summary_hint": (
            "스푸마토(sfumato) 기법으로 경계를 부드럽게 흐린 신비로운 미소와 "
            "삼각형 안정 구도, 대기원근법이 어우러진 르네상스 초상화의 정점입니다."
        ),
    },
    {
        "id": "starry-night",
        "filename": "02_starry_night.jpg",
        "image_url": "/artworks/02_starry_night.jpg",
        "title_ko": "별이 빛나는 밤",
        "title_en": "The Starry Night",
        "artist_ko": "빈센트 반 고흐",
        "artist_en": "Vincent van Gogh",
        "year": "1889",
        "movement": "후기 인상주의",
        "museum": "미국 뉴욕 현대미술관 (MoMA)",
        "summary_hint": (
            "생레미 요양원 창밖의 밤하늘을 역동적인 소용돌이 붓터치와 짙은 코발트블루·황금빛 노랑의 "
            "강렬한 색채 대비로 표현한 고흐의 대표작입니다."
        ),
    },
    {
        "id": "pearl-earring",
        "filename": "03_pearl_earring.jpg",
        "image_url": "/artworks/03_pearl_earring.jpg",
        "title_ko": "진주 귀걸이를 한 소녀",
        "title_en": "Girl with a Pearl Earring",
        "artist_ko": "요하네스 페르메이르",
        "artist_en": "Johannes Vermeer",
        "year": "c. 1665",
        "movement": "네덜란드 황금시대 바로크",
        "museum": "네덜란드 헤이그 마우리츠하위스 미술관",
        "summary_hint": (
            "어두운 배경 속에서 고개를 돌려 관람객을 바라보는 소녀의 눈빛과, "
            "울트라마린 푸른 터번 및 단 두 번의 붓터치로 빛을 머금은 진주 귀걸이가 인상적인 트로니(Tronie) 작품입니다."
        ),
    },
    {
        "id": "the-scream",
        "filename": "04_the_scream.jpg",
        "image_url": "/artworks/04_the_scream.jpg",
        "title_ko": "절규",
        "title_en": "The Scream",
        "artist_ko": "에드바르 뭉크",
        "artist_en": "Edvard Munch",
        "year": "1893",
        "movement": "표현주의",
        "museum": "노르웨이 오슬로 국립미술관",
        "summary_hint": (
            "핏빛처럼 일렁이는 붉은 노을 하늘과 굽이치는 피오르드 풍경 속에서 "
            "현대인의 근원적 불안과 고독을 강렬한 곡선으로 형상화한 표현주의의 상징입니다."
        ),
    },
    {
        "id": "birth-of-venus",
        "filename": "05_birth_of_venus.jpg",
        "image_url": "/artworks/05_birth_of_venus.jpg",
        "title_ko": "비너스의 탄생",
        "title_en": "The Birth of Venus",
        "artist_ko": "산드로 보티첼리",
        "artist_en": "Sandro Botticelli",
        "year": "c. 1484–1486",
        "movement": "초기 르네상스",
        "museum": "이탈리아 피렌체 우피치 미술관",
        "summary_hint": (
            "거대한 조개껍데기 위에 서서 서풍의 신 제피로스의 숨결에 실려 해변으로 도착하는 "
            "미의 여신 비너스를 우아한 선과 신화적 상징으로 그려낸 초기 르네상스 걸작입니다."
        ),
    },
    {
        "id": "impression-sunrise",
        "filename": "06_impression_sunrise.jpg",
        "image_url": "/artworks/06_impression_sunrise.jpg",
        "title_ko": "인상, 해돋이",
        "title_en": "Impression, Sunrise",
        "artist_ko": "클로드 모네",
        "artist_en": "Claude Monet",
        "year": "1872",
        "movement": "인상주의",
        "museum": "프랑스 파리 마르모탕 모네 미술관",
        "summary_hint": (
            "르아브르 항구의 아침 안개 사이로 떠오르는 주황빛 태양과 수면 위 반사를 "
            "빠르고 자유로운 붓질로 포착하여 '인상주의'라는 사조의 이름을 탄생시킨 작품입니다."
        ),
    },
    {
        "id": "sunflowers",
        "filename": "07_sunflowers.jpg",
        "image_url": "/artworks/07_sunflowers.jpg",
        "title_ko": "해바라기",
        "title_en": "Sunflowers",
        "artist_ko": "빈센트 반 고흐",
        "artist_en": "Vincent van Gogh",
        "year": "1888",
        "movement": "후기 인상주의",
        "museum": "영국 런던 내셔널 갤러리",
        "summary_hint": (
            "아를의 노란 집을 장식하기 위해 제작된 연작 중 하나로, 두터운 임파스토(impasto) 질감과 "
            "다양한 층위의 황금빛 노랑으로 생명력과 따스한 감사를 담아냈습니다."
        ),
    },
    {
        "id": "the-kiss",
        "filename": "08_the_kiss.jpg",
        "image_url": "/artworks/08_the_kiss.jpg",
        "title_ko": "키스",
        "title_en": "The Kiss",
        "artist_ko": "구스타프 클림트",
        "artist_en": "Gustav Klimt",
        "year": "1907–1908",
        "movement": "빈 분리파 · 아르누보",
        "museum": "오스트리아 빈 벨베데레 궁전 미술관",
        "summary_hint": (
            "실제 금박을 입힌 황금빛 기하학 문양의 의복 속에서 꽃밭 절벽 끝에 포옹한 연인을 "
            "장식적이고 황홀한 에로티시즘으로 승화시킨 클림트 '황금 시대'의 절정입니다."
        ),
    },
    {
        "id": "great-wave",
        "filename": "09_great_wave.jpg",
        "image_url": "/artworks/09_great_wave.jpg",
        "title_ko": "가나가와 해변의 높은 파도 아래",
        "title_en": "The Great Wave off Kanagawa",
        "artist_ko": "가쓰시카 호쿠사이",
        "artist_en": "Katsushika Hokusai",
        "year": "c. 1831",
        "movement": "우키요에 (에도 시대 목판화)",
        "museum": "메트로폴리탄 미술관·대영박물관 등 소장",
        "summary_hint": (
            "프러시안 블루 안료를 활용해 거대한 발톱처럼 솟구치는 파도와 그 너머 고요히 선 후지산, "
            "파도에 맞서는 작은 어선들을 극적인 대조 구도로 담아낸 세계적 판화 명작입니다."
        ),
    },
    {
        "id": "last-supper",
        "filename": "10_last_supper.jpg",
        "image_url": "/artworks/10_last_supper.jpg",
        "title_ko": "최후의 만찬",
        "title_en": "The Last Supper",
        "artist_ko": "레오나르도 다 빈치",
        "artist_en": "Leonardo da Vinci",
        "year": "c. 1495–1498",
        "movement": "전성기 르네상스",
        "museum": "이탈리아 밀라노 산타 마리아 델레 그라치에 성당",
        "summary_hint": (
            "예수의 이마를 정중앙 소실점으로 삼은 완벽한 1점 투시원근법과 "
            "열두 제자의 극적인 심리 반응을 3명씩 네 그룹으로 정교하게 배치한 르네상스 벽화의 걸작입니다."
        ),
    },
]

_ARTWORKS_BY_ID: dict[str, dict[str, Any]] = {item["id"]: item for item in MASTERPIECES}


def list_masterpieces() -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for item in MASTERPIECES:
        file_exists = (ARTWORKS_DIR / item["filename"]).exists()
        result.append({**item, "file_available": file_exists})
    return result


def get_masterpiece(artwork_id: str) -> Optional[dict[str, Any]]:
    return _ARTWORKS_BY_ID.get((artwork_id or "").strip())


def load_masterpiece_data_url(artwork_id: str) -> tuple[dict[str, Any], str]:
    artwork = get_masterpiece(artwork_id)
    if artwork is None:
        raise ValueError(f"요청한 명화({artwork_id})를 찾을 수 없습니다.")

    file_path = ARTWORKS_DIR / artwork["filename"]
    if not file_path.exists():
        raise FileNotFoundError(
            f"명화 이미지 파일({artwork['filename']})이 서버에 준비되어 있지 않습니다."
        )

    raw_bytes = file_path.read_bytes()
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    return artwork, f"data:image/jpeg;base64,{b64}"
