"""대화 중 다른 사람이 끼어들면 챗봇이 2명의 상대(원래 상대 + 끼어든 사람)를 함께 연기하는 3인 대화."""

import pytest

from app.ai_modules.english_study.db import reset_english_study_engine


def _login(client, username: str) -> dict[str, str]:
    client.post(
        "/api/auth/register",
        json={"username": username, "name": "삼자대화", "email": f"{username}@example.com", "password": "Password!123"},
    )
    token = client.post("/api/auth/login", json={"username": username, "password": "Password!123"}).json()[
        "access_token"
    ]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(autouse=True)
def _isolated_dbs(tmp_path, monkeypatch):
    for env in ("ENGLISH", "FRENCH", "JAPANESE", "SPANISH"):
        monkeypatch.setenv(f"{env}_STUDY_DATABASE_URL", f"sqlite:///{(tmp_path / (env + '.db')).as_posix()}")
    reset_english_study_engine()
    yield
    reset_english_study_engine()


CHECKIN = {"id": "airport_1", "title_ko": "체크인", "title_en": "Checking in", "partner_role": "Check-in Agent"}


@pytest.mark.parametrize("slug", ["app-11", "app-13", "app-14", "app-15"])
def test_interrupter_joins_and_both_partners_reply(client, slug):
    headers = _login(client, f"three_{slug.replace('-', '')}")
    started = client.post(
        f"/api/ai-apps/{slug}/run",
        json={"action": "start_conversation", "location_id": "airport", "situation": CHECKIN},
        headers=headers,
    ).json()["result"]
    presets = started["interruption_presets"]
    assert presets and "체크인" in presets[0]["label_ko"]

    joined = client.post(
        f"/api/ai-apps/{slug}/run",
        json={
            "action": "add_second_partner",
            "location": started["location"],
            "situation": started["situation"],
            "history": [started["opening_message"]],
            "interruption": presets[0]["label_ko"],
        },
        headers=headers,
    )
    assert joined.status_code == 200
    j = joined.json()["result"]
    second = j["second_partner"]
    assert second["role"] == "Hurried Passenger" and second["gender"] == "male"
    assert j["assistant_message"]["speaker"]["key"] == "second"
    assert j["assistant_message"]["text"]
    assert j["recommended_expressions"]

    sent = client.post(
        f"/api/ai-apps/{slug}/run",
        json={
            "action": "send_message",
            "location": started["location"],
            "situation": started["situation"],
            "history": [started["opening_message"], j["assistant_message"]],
            "message": "Sure, go ahead.",
            "second_partner": second,
        },
        headers=headers,
    ).json()["result"]
    speakers = [m["speaker"]["key"] for m in sent["assistant_messages"]]
    assert speakers == ["main", "second"]
    assert sent["assistant_message"] == sent["assistant_messages"][0]


def test_without_interrupter_only_main_partner_replies(client):
    headers = _login(client, "three_solo")
    started = client.post(
        "/api/ai-apps/app-11/run",
        json={"action": "start_conversation", "location_id": "airport", "situation": CHECKIN},
        headers=headers,
    ).json()["result"]
    sent = client.post(
        "/api/ai-apps/app-11/run",
        json={
            "action": "send_message",
            "location": started["location"],
            "situation": started["situation"],
            "history": [started["opening_message"]],
            "message": "I'd like to check in, please.",
        },
        headers=headers,
    ).json()["result"]
    assert [m["speaker"]["key"] for m in sent["assistant_messages"]] == ["main"]


def test_custom_interruption_text_is_accepted_and_empty_is_rejected(client):
    headers = _login(client, "three_custom")
    base = {"location": {"id": "airport", "name_ko": "공항", "name_en": "Airport"}, "situation": CHECKIN}
    res = client.post(
        "/api/ai-apps/app-11/run",
        json={"action": "add_second_partner", **base, "interruption": "아이를 안은 엄마가 유모차 맡기는 곳을 물어봄",
              "second_gender": "female", "second_role": "Mother with a Baby", "second_role_ko": "아기 엄마"},
        headers=headers,
    )
    assert res.status_code == 200
    sp = res.json()["result"]["second_partner"]
    assert sp["gender"] == "female" and sp["role"] == "Mother with a Baby"

    empty = client.post(
        "/api/ai-apps/app-11/run", json={"action": "add_second_partner", **base, "interruption": " "}, headers=headers
    )
    assert empty.status_code == 400


def test_history_labels_each_speaker_for_the_llm():
    from app.ai_modules.english_study.handler import _history_to_llm_messages

    second = {"key": "second", "role": "Hurried Passenger", "gender": "male"}
    msgs = _history_to_llm_messages(
        [
            {"role": "assistant", "text": "Hello!", "speaker": {"key": "main"}},
            {"role": "assistant", "text": "Can I go first?", "speaker": {"key": "second"}},
            {"role": "user", "text": "Sure."},
        ],
        10,
        500,
        second,
    )
    assert msgs[0]["content"] == "[MAIN PARTNER]: Hello!"
    assert msgs[1]["content"] == "[Hurried Passenger]: Can I go first?"
    assert msgs[2]["content"] == "Sure."


def test_llm_three_way_replies_are_parsed_per_speaker():
    from app.ai_modules.english_study.handler import _parse_three_way_replies

    main = {"key": "main", "role": "Check-in Agent", "gender": "female"}
    second = {"key": "second", "role": "Hurried Passenger", "gender": "male"}
    parsed = {
        "replies": [
            {"speaker": "main", "text": "Of course, sir, step right up.", "korean_translation": "물론이죠."},
            {"speaker": "second", "text": "Thank you so much!", "korean_translation": "감사합니다!"},
            {"speaker": "main", "text": "ignored third line"},
        ]
    }
    out = _parse_three_way_replies(parsed, main, second)
    assert [r["speaker"]["key"] for r in out] == ["main", "second"]
    # old single-reply format still works
    out = _parse_three_way_replies({"reply": "Hello", "korean_translation": "안녕"}, main, second)
    assert out[0]["speaker"] is main and out[0]["text"] == "Hello"
