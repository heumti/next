"""공공데이터 키가 없을 때 보여줄 예시 둘레길.

팀 서버의 backend/.env 에 PUBLIC_DATA_API_KEY 가 없으면 진짜 둘레길(두루누비) 대신 이 길들이 나와요.
(자전거길은 CSV 파일에서 읽어서 키가 없어도 진짜 길이 나와요)
"""

SAMPLE_WALKS = [
    {
        "id": "sample-w1", "type": "walk", "route": "예시 둘레길", "name": "제주 올레길 7코스",
        "region": "제주", "sigun": "제주 서귀포시", "km": 17.6, "time": "5~6시간", "level": "보통", "cycle": "비순환형",
        "themes": ["sea"], "desc": "바다를 옆에 두고 걷는 해안 길이에요.",
        "start": [33.2463, 126.5633], "end": [33.2311, 126.4810],
    },
    {
        "id": "sample-w2", "type": "walk", "route": "예시 둘레길", "name": "북한산 둘레길 1구간",
        "region": "서울", "sigun": "서울 강북구", "km": 3.1, "time": "1시간 30분", "level": "쉬움", "cycle": "비순환형",
        "themes": ["forest", "family"], "desc": "소나무 숲 사이로 걷는 편안한 길이에요.",
        "start": [37.6532, 127.0128], "end": [37.6629, 127.0064],
    },
    {
        "id": "sample-w3", "type": "walk", "route": "예시 둘레길", "name": "지리산 둘레길 1코스",
        "region": "전북", "sigun": "전북 남원시", "km": 14.7, "time": "6시간", "level": "보통", "cycle": "비순환형",
        "themes": ["forest", "ridge"], "desc": "산자락 마을과 숲을 잇는 길이에요.",
        "start": [35.4224, 127.5398], "end": [35.3897, 127.6201],
    },
    {
        "id": "sample-w4", "type": "walk", "route": "예시 둘레길", "name": "해파랑길 1코스",
        "region": "부산", "sigun": "부산 남구", "km": 17.8, "time": "6시간", "level": "보통", "cycle": "비순환형",
        "themes": ["sea"], "desc": "부산 바닷가 절벽을 따라 걷는 길이에요.",
        "start": [35.1003, 129.1236], "end": [35.1587, 129.1604],
    },
    {
        "id": "sample-w5", "type": "walk", "route": "예시 둘레길", "name": "서울 한강 둘레길",
        "region": "서울", "sigun": "서울 영등포구", "km": 6.0, "time": "2시간", "level": "쉬움", "cycle": "비순환형",
        "themes": ["river", "family"], "desc": "강바람을 맞으며 가볍게 걷는 길이에요.",
        "start": [37.5284, 126.9332], "end": [37.5170, 126.9890],
    },
]

for _w in SAMPLE_WALKS:
    _w.update({"sample": True, "summary": [], "contents": "", "tour_info": [], "traveler": [], "gpx": "", "approx": True})
