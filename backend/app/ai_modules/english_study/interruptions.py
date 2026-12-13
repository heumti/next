"""Mid-conversation interruptions: a second person cuts in, turning the roleplay into a 3-way conversation.

Shared by English / French / Japanese / Spanish study. Each preset defines who cuts in (role, gender)
and a mock opening line (used in mock mode; real mode lets the LLM write the line in the target language).
"""

from __future__ import annotations

from typing import Any, Optional

_GENERIC: list[dict[str, str]] = [
    {
        "label_ko": "급한 사람이 양해를 구하며 먼저 해도 되는지 끼어듦",
        "role_en": "Hurried Customer",
        "role_ko": "급한 손님",
        "gender": "male",
        "line_en": "Excuse me, I'm so sorry to interrupt — I'm in a real hurry. Would you mind if I went first?",
        "line_ko": "실례합니다, 끼어들어 정말 죄송한데요 — 제가 너무 급해서요. 제가 먼저 해도 될까요?",
    },
    {
        "label_ko": "옆 사람이 같은 것을 물어보며 대화에 합류함",
        "role_en": "Curious Bystander",
        "role_ko": "옆 사람",
        "gender": "female",
        "line_en": "Sorry, I couldn't help overhearing — I have the same question. Do you mind if I join in?",
        "line_ko": "죄송해요, 우연히 들었는데 저도 같은 게 궁금해서요. 같이 여쭤봐도 될까요?",
    },
]

INTERRUPTION_PRESETS: dict[str, list[dict[str, str]]] = {
    "airport": [
        {
            "label_ko": "비행기 시간이 급한 승객이 먼저 체크인해도 되는지 끼어듦",
            "role_en": "Hurried Passenger",
            "role_ko": "급한 승객",
            "gender": "male",
            "line_en": "I'm so sorry to interrupt, but my flight leaves very soon. Would it be okay if I checked in first?",
            "line_ko": "끼어들어 정말 죄송하지만 제 비행기가 곧 출발해서요. 제가 먼저 체크인해도 괜찮을까요?",
        },
        {
            "label_ko": "같은 항공편 승객이 좌석을 바꿔 줄 수 있는지 물어봄",
            "role_en": "Fellow Passenger",
            "role_ko": "같은 항공편 승객",
            "gender": "female",
            "line_en": "Excuse me, are you on the flight to London too? I was wondering if we could sit together — or swap seats?",
            "line_ko": "실례지만 런던행 비행기 타시나요? 혹시 자리를 바꾸거나 같이 앉을 수 있을까 해서요.",
        },
    ],
    "restaurant": [
        {
            "label_ko": "옆 테이블 손님이 메뉴를 추천해 달라며 끼어듦",
            "role_en": "Diner at the Next Table",
            "role_ko": "옆 테이블 손님",
            "gender": "female",
            "line_en": "Sorry to butt in! I heard you asking about the menu — the seafood pasta here is amazing.",
            "line_ko": "끼어들어서 죄송해요! 메뉴 물어보시는 걸 들었는데, 여기 해산물 파스타가 정말 맛있어요.",
        },
        {
            "label_ko": "급한 손님이 포장 주문을 먼저 해도 되는지 물어봄",
            "role_en": "Hurried Takeout Customer",
            "role_ko": "포장 손님",
            "gender": "male",
            "line_en": "Excuse me, sorry — I just need to pick up a takeout order. Could I quickly go ahead of you?",
            "line_ko": "실례합니다, 죄송한데요 — 포장 주문만 찾아가면 되는데 잠깐 먼저 해도 될까요?",
        },
    ],
    "hotel": [
        {
            "label_ko": "체크아웃하려는 투숙객이 급하게 끼어듦",
            "role_en": "Guest Checking Out",
            "role_ko": "체크아웃 투숙객",
            "gender": "male",
            "line_en": "Sorry to interrupt — my taxi is already waiting outside. Could I just drop off my key card?",
            "line_ko": "끼어들어 죄송해요 — 택시가 밖에서 기다리고 있어서요. 키카드만 반납해도 될까요?",
        },
    ],
    "movie_theater": [
        {
            "label_ko": "뒤에 선 관객이 상영 시작이 임박했다며 먼저 해도 되는지 물어봄",
            "role_en": "Moviegoer in a Rush",
            "role_ko": "급한 관객",
            "gender": "female",
            "line_en": "Sorry, my movie starts in two minutes! Would you mind if I just grabbed my ticket first?",
            "line_ko": "죄송해요, 제 영화가 2분 뒤에 시작해서요! 제가 표만 먼저 받아도 될까요?",
        },
    ],
    "supermarket": [
        {
            "label_ko": "물건 하나만 든 손님이 먼저 계산해도 되는지 물어봄",
            "role_en": "Shopper with One Item",
            "role_ko": "물건 하나 든 손님",
            "gender": "male",
            "line_en": "Excuse me, I only have this one item. Would you mind if I paid first?",
            "line_ko": "실례합니다, 저는 이것 하나뿐인데 먼저 계산해도 될까요?",
        },
    ],
    "pharmacy": [
        {
            "label_ko": "아이가 아픈 보호자가 급히 약을 먼저 받아도 되는지 물어봄",
            "role_en": "Worried Parent",
            "role_ko": "아이 보호자",
            "gender": "female",
            "line_en": "I'm so sorry — my child has a high fever. Could I quickly ask about fever medicine first?",
            "line_ko": "정말 죄송해요 — 아이가 열이 많이 나서요. 해열제만 먼저 여쭤봐도 될까요?",
        },
    ],
    "bus_stop": [
        {
            "label_ko": "다른 승객이 같은 버스를 기다리며 노선을 물어봄",
            "role_en": "Another Passenger",
            "role_ko": "다른 승객",
            "gender": "female",
            "line_en": "Sorry, are you also going downtown? Do you know if this bus stops near the museum?",
            "line_ko": "죄송한데 시내 가세요? 이 버스가 박물관 근처에 서는지 아세요?",
        },
    ],
    "taxi_stand": [
        {
            "label_ko": "급한 사람이 택시를 같이 타도 되는지 물어봄",
            "role_en": "Hurried Traveler",
            "role_ko": "급한 여행자",
            "gender": "male",
            "line_en": "Excuse me, sorry — are you heading to the airport? Would you mind sharing the taxi? I'm running late.",
            "line_ko": "실례합니다, 혹시 공항 가세요? 제가 늦어서 그런데 택시 같이 타도 될까요?",
        },
    ],
    "tourist_spot": [
        {
            "label_ko": "다른 관광객이 사진을 찍어 달라며 끼어듦",
            "role_en": "Fellow Tourist",
            "role_ko": "다른 관광객",
            "gender": "female",
            "line_en": "Sorry to interrupt! Could one of you take a quick photo of me in front of the statue?",
            "line_ko": "끼어들어서 죄송해요! 동상 앞에서 사진 한 장만 찍어 주실 수 있나요?",
        },
    ],
}


def get_interruption_presets(location_id: str) -> list[dict[str, str]]:
    return INTERRUPTION_PRESETS.get(location_id, []) + _GENERIC


def find_interruption_preset(location_id: str, label_ko: str) -> Optional[dict[str, str]]:
    label = (label_ko or "").strip()
    for preset in get_interruption_presets(location_id):
        if preset["label_ko"] == label:
            return preset
    return None


def normalize_second_partner(raw: Any) -> Optional[dict[str, str]]:
    """Validate the second speaker sent back by the client (None when no one has cut in)."""
    if not isinstance(raw, dict):
        return None
    role = str(raw.get("role") or "").strip()[:80]
    if not role:
        return None
    gender = "male" if str(raw.get("gender") or "").strip().lower() == "male" else "female"
    return {
        "key": "second",
        "role": role,
        "role_ko": str(raw.get("role_ko") or "").strip()[:40] or role,
        "gender": gender,
        "interruption": str(raw.get("interruption") or "").strip()[:240],
    }


MOCK_SECOND_PARTNER_FOLLOWUP = {
    "en": ("Thank you so much, that's really kind of you!", "정말 감사합니다, 친절하시네요!"),
    "fr": ("Merci beaucoup, c'est vraiment gentil de votre part !", "정말 감사합니다, 친절하시네요!"),
    "ja": ("本当にありがとうございます。ご親切に感謝します！", "정말 감사합니다, 친절하시네요!"),
    "es": ("¡Muchísimas gracias, es usted muy amable!", "정말 감사합니다, 친절하시네요!"),
}

MOCK_INTERRUPTION_LINE = {
    "fr": ("Excusez-moi de vous interrompre, je suis très pressé(e). Est-ce que je pourrais passer avant vous ?",),
    "ja": ("お話し中すみません、急いでいるのですが、先にお願いしてもよろしいでしょうか？",),
    "es": ("Perdón por interrumpir, tengo mucha prisa. ¿Le importaría si paso primero?",),
}
