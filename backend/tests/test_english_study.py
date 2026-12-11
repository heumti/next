from app.core.service_model_specs import resolve_default_slot_model


def _register_and_login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": "영어학습자",
            "email": f"{username}@example.com",
            "password": "Password!123",
        },
    )
    assert res.status_code == 201
    login = client.post(
        "/api/auth/login",
        json={"username": username, "password": "Password!123"},
    )
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def test_english_study_default_models_match_reading_club_and_picture_diary_across_providers():
    for provider in ("openai", "nvidia", "custom"):
        # Chat text model defaults match 독서 토론 (app-10)
        assert resolve_default_slot_model("app-11", "text", provider) == resolve_default_slot_model(
            "app-10", "text", provider
        )
        # Scene image model defaults match 그림일기 (app-09)
        assert resolve_default_slot_model("app-11", "image", provider) == resolve_default_slot_model(
            "app-09", "image", provider
        )


def test_english_study_init_has_13_locations_and_5_situations_each(client):
    headers = _register_and_login(client, "eng_init_user")
    res = client.post("/api/ai-apps/app-11/run", json={"action": "init"}, headers=headers)
    assert res.status_code == 200
    data = res.json()["result"]

    expected_locations = [
        "공항",
        "버스정류장",
        "택시정류장",
        "길 물어보기",
        "관광지",
        "식당",
        "술집",
        "호텔",
        "버스",
        "택시",
        "비행기",
        "놀이동산",
        "사용자 지정",
    ]
    locations = data["locations"]
    assert [loc["name_ko"] for loc in locations] == expected_locations
    assert all(len(loc["situations"]) == 5 for loc in locations)
    assert data["learner_name"] == "영어학습자"

    # Active default text model matches app-10 (독서 토론) and default image model matches app-09 (그림일기)
    rc_init = client.post("/api/ai-apps/app-10/run", json={"action": "init"}, headers=headers).json()["result"]
    assert data["provider"] == rc_init["provider"]
    assert data["model"] == rc_init["model"]
    assert data["image_model"] == resolve_default_slot_model("app-09", "image", data["image_provider"])


def test_english_study_generate_situations_and_roleplay_with_natural_examples(client):
    headers = _register_and_login(client, "eng_chat_user")

    # 1) Generate AI additional situations for a custom location
    gen = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "generate_situations",
            "location_id": "custom",
            "custom_location_name": "도서관",
            "existing_titles": [],
            "user_hint": "책 대출",
        },
        headers=headers,
    )
    assert gen.status_code == 200
    gen_res = gen.json()["result"]
    assert gen_res["location_name_ko"] == "도서관"
    assert len(gen_res["situations"]) >= 3
    assert all(s.get("is_ai_generated") is True for s in gen_res["situations"])

    # 2) Start conversation at Airport
    started = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "start_conversation",
            "location_id": "airport",
            "situation": {
                "title_ko": "체크인·수하물 위탁 및 좌석 변경 요청",
                "title_en": "Checking in and requesting a window seat",
                "partner_role": "Airline Check-in Agent",
            },
            "difficulty": "intermediate",
        },
        headers=headers,
    )
    assert started.status_code == 200
    s_data = started.json()["result"]
    assert s_data["opening_message"]["text"]
    assert "영어학습자" in s_data["opening_message"]["text"]
    assert s_data["preset_scene_url"] == "/english-scenes/airport_checkin.jpg"
    assert s_data["requires_ai_scene_image"] is False

    # Check situation-specific curated photo resolution (e.g. airport_2 immigration)
    imm = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "start_conversation",
            "location_id": "airport",
            "situation": {
                "id": "airport_2",
                "title_ko": "입국 심사 질문 답변하기",
                "title_en": "Answering immigration officer questions",
                "partner_role": "Immigration Officer",
            },
            "difficulty": "intermediate",
        },
        headers=headers,
    )
    assert imm.status_code == 200
    assert imm.json()["result"]["preset_scene_url"] == "/english-scenes/airport_immigration.jpg"

    # Check pub_bar curated scenes (smalltalk & payment)
    pub_talk = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "start_conversation",
            "location_id": "pub_bar",
            "situation": {
                "id": "pub_bar_4",
                "title_ko": "옆자리 현지인과 스몰토크 나누기",
                "title_en": "Making friendly small talk with a local",
                "partner_role": "Friendly Local at the Bar",
            },
            "difficulty": "intermediate",
        },
        headers=headers,
    )
    assert pub_talk.status_code == 200
    assert pub_talk.json()["result"]["preset_scene_url"] == "/english-scenes/pub_bar_smalltalk.jpg"

    pub_pay = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "start_conversation",
            "location_id": "pub_bar",
            "situation": {
                "id": "pub_bar_5",
                "title_ko": "탭 열어두기 및 계산 마무리",
                "title_en": "Opening a bar tab and closing out",
                "partner_role": "Bartender",
            },
            "difficulty": "intermediate",
        },
        headers=headers,
    )
    assert pub_pay.status_code == 200
    assert pub_pay.json()["result"]["preset_scene_url"] == "/english-scenes/pub_bar_payment.jpg"
    assert len(s_data["recommended_expressions"]) >= 3
    assert all(
        expr.get("en") and expr.get("ko") and expr.get("nuance")
        for expr in s_data["recommended_expressions"]
    )
    assert len(s_data["suggested_replies"]) >= 2

    # 3) Send an AWKWARD English sentence -> returns separate natural_examples & Korean explanation
    awk = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "send_message",
            "location": s_data["location"],
            "situation": s_data["situation"],
            "difficulty": "intermediate",
            "history": [s_data["opening_message"]],
            "message": "I want change seat to window please.",
        },
        headers=headers,
    )
    assert awk.status_code == 200
    awk_res = awk.json()["result"]
    assert awk_res["feedback"]["is_natural"] is False
    assert len(awk_res["feedback"]["natural_examples"]) >= 1
    assert awk_res["feedback"]["explanation_ko"]
    assert awk_res["assistant_message"]["text"]

    # 4) Send a NATURAL English sentence -> is_natural is True with praise
    nat = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "send_message",
            "location": s_data["location"],
            "situation": s_data["situation"],
            "difficulty": "intermediate",
            "history": [
                s_data["opening_message"],
                awk_res["user_message"],
                awk_res["assistant_message"],
            ],
            "message": "Could I switch to a window seat if one is available?",
        },
        headers=headers,
    )
    assert nat.status_code == 200
    nat_res = nat.json()["result"]
    assert nat_res["feedback"]["is_natural"] is True
    assert nat_res["feedback"]["natural_examples"] == []
    assert nat_res["feedback"]["praise_ko"]
    assert len(nat_res["feedback"].get("alternative_expressions") or []) >= 1
    assert len(nat_res.get("recommended_expressions") or []) >= 3

    # 5) Start conversation with custom location -> requires AI scene image & generate_scene_image succeeds
    custom_start = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "start_conversation",
            "location_id": "custom",
            "custom_location_name": "도서관",
            "situation": {
                "title_ko": "희귀 도서 대출 기간 연장 문의하기",
                "title_en": "Extending the loan period for a rare book",
                "partner_role": "Librarian",
            },
            "difficulty": "intermediate",
        },
        headers=headers,
    )
    assert custom_start.status_code == 200
    c_data = custom_start.json()["result"]
    assert c_data["requires_ai_scene_image"] is True
    assert c_data["preset_scene_url"] == ""
    assert len(c_data["recommended_expressions"]) >= 3

    img_res = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "generate_scene_image",
            "location": c_data["location"],
            "situation": c_data["situation"],
        },
        headers=headers,
    )
    assert img_res.status_code == 200
    img_data = img_res.json()["result"]
    assert img_data["image_url"]
    assert img_data["image_model"] == resolve_default_slot_model(
        "app-09", "image", img_data["image_provider"]
    )

    # 6) Translate English reply (including Korean learner name) to Korean
    tr = client.post(
        "/api/ai-apps/app-11/run",
        json={"action": "translate_message", "text": s_data["opening_message"]["text"]},
        headers=headers,
    )
    assert tr.status_code == 200
    assert tr.json()["result"]["korean_translation"] != s_data["opening_message"]["text"]
