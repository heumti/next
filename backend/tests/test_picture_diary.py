import json
from pathlib import Path

import pytest

from app.ai_modules.picture_diary.crypto import (
    DiaryDecryptionError,
    decrypt_diary_payload,
)
from app.ai_modules.picture_diary.db import reset_picture_diary_engine
from app.core.service_model_specs import resolve_default_slot_model


@pytest.fixture(autouse=True)
def isolated_diary_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_picture_diary.db"
    monkeypatch.setenv("PICTURE_DIARY_DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    reset_picture_diary_engine()
    yield
    reset_picture_diary_engine()


def _register_and_login(client, username: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": "일기유저",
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


def test_embedding_default_models_per_provider():
    assert resolve_default_slot_model("app-09", "embedding", "openai") == "text-embedding-3-small"
    assert (
        resolve_default_slot_model("app-09", "embedding", "nvidia")
        == "nvidia/nemotron-3.5-embed-8b"
    )
    assert resolve_default_slot_model("app-09", "embedding", "custom") == "qwen3-embedding-4b"
    # Image model defaults match Storybook Studio (app-01) across all providers
    for prov in ("openai", "nvidia", "custom"):
        assert resolve_default_slot_model("app-09", "image", prov) == resolve_default_slot_model(
            "app-01", "image", prov
        )


def test_picture_diary_has_same_image_defaults_but_independent_override_from_storybook(client):
    headers = _register_and_login(client, "diary_indep_user")

    # 1) Updating Storybook Studio (app-01) image slot does NOT overwrite Picture Diary (app-09)
    put_res = client.put(
        "/api/ai-settings/me",
        json={
            "provider": "openai",
            "model": "gpt-6-luna",
            "temperature": 0.7,
            "service_models": {
                "app-01": {
                    "image": {
                        "provider": "custom",
                        "model": "Qwen-Image",
                    }
                }
            },
        },
        headers=headers,
    )
    assert put_res.status_code == 200
    specs = {s["service_key"]: s for s in put_res.json()["service_specs"]}
    story_img = next(sl for sl in specs["app-01"]["slots"] if sl["slot_key"] == "image")
    diary_img = next(sl for sl in specs["app-09"]["slots"] if sl["slot_key"] == "image")
    assert story_img["effective_provider"] == "custom"
    assert story_img["effective_model"] == "Qwen-Image"
    assert diary_img["effective_provider"] == "openai"
    assert diary_img["effective_model"] == "gpt-image-2.5-flare"

    # 2) Picture Diary (app-09) can independently configure its own image provider/model
    put_res2 = client.put(
        "/api/ai-settings/me",
        json={
            "provider": "openai",
            "model": "gpt-6-luna",
            "temperature": 0.7,
            "service_models": {
                "app-01": {
                    "image": {
                        "provider": "custom",
                        "model": "Qwen-Image",
                    }
                },
                "app-09": {
                    "image": {
                        "provider": "nvidia",
                        "model": "Qwen-Image",
                    }
                },
            },
        },
        headers=headers,
    )
    assert put_res2.status_code == 200
    init_res = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "init"},
        headers=headers,
    )
    assert init_res.status_code == 200
    res = init_res.json()["result"]
    assert res["image_provider"] == "nvidia"
    assert res["image_model"] == "Qwen-Image"


def test_picture_diary_encryption_local_yyyy_mm_storage_paragraph_embeddings_and_similarity(
    client, tmp_path: Path
):
    headers_a = _register_and_login(client, "diary_user_a")
    headers_b = _register_and_login(client, "diary_user_b")

    # 1) Init auto-fills today's date & weather; local storage is NOT configured yet
    init_res = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "init"},
        headers=headers_a,
    )
    assert init_res.status_code == 200
    init_data = init_res.json()["result"]
    assert len(init_data["today_date"]) == 10
    assert init_data["weather_text"]
    assert init_data["storage_configured"] is False
    assert init_data["embedding_model"] == "text-embedding-3-small"

    # 2) Saving WITHOUT configuring a local directory MUST fail (400) and NOT save
    no_dir_res = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "save_diary",
            "entry_date": "2026-08-14",
            "weather": "맑음 26°C",
            "title": "저장 불가 테스트",
            "content": "로컬 경로 없이 저장 시도",
            "password": "my-secret-password",
        },
        headers=headers_a,
    )
    assert no_dir_res.status_code == 400
    assert "로컬 저장 위치" in no_dir_res.json()["detail"]

    # 3) Configure local storage directory
    vault_dir = tmp_path / "user_a_vault"
    set_dir_res = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "set_storage_dir", "storage_dir": str(vault_dir)},
        headers=headers_a,
    )
    assert set_dir_res.status_code == 200
    assert set_dir_res.json()["result"]["storage_configured"] is True

    # 4) Save Diary #1 with 3 paragraphs -> encrypted under YYYY/MM + unencrypted 3 paragraph vectors + AI illustration
    diary1_content = (
        "오늘 제주도 협재 해변을 따라 오래 산책했다.\n\n"
        "바다가 보이는 창가 카페에서 시원한 감귤 라떼를 마셨다.\n\n"
        "해 질 녘 붉은 노을이 수평선 위로 번지는 모습이 정말 아름다웠다."
    )
    save1 = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "save_diary",
            "entry_date": "2026-08-14",
            "weather": "제주 · 맑음 27°C",
            "title": "제주도 협재 해변의 하루",
            "content": diary1_content,
            "password": "my-secret-password",
        },
        headers=headers_a,
    )
    assert save1.status_code == 200
    d1 = save1.json()["result"]["diary"]
    assert d1["relative_dir"] == "2026/08"
    assert d1["paragraph_count"] == 3
    assert d1["image_url"].startswith("data:image/")

    enc_path = Path(d1["encrypted_file_path"])
    emb_path = Path(d1["embedding_file_path"])
    assert enc_path.exists()
    assert emb_path.exists()
    assert enc_path.parent == vault_dir / "2026" / "08"
    assert emb_path.parent == vault_dir / "2026" / "08"

    # Verify .diary.enc is genuinely encrypted (no plaintext leak, wrong password fails, right password decrypts)
    raw_enc = enc_path.read_bytes()
    assert "협재 해변".encode("utf-8") not in raw_enc
    with pytest.raises(DiaryDecryptionError):
        decrypt_diary_payload(raw_enc, "wrong-password")
    decrypted_d1 = decrypt_diary_payload(raw_enc, "my-secret-password")
    assert decrypted_d1["content"] == diary1_content
    assert decrypted_d1["image_url"] == d1["image_url"]

    # Verify .embeddings.json is UNENCRYPTED plain JSON with 3 separate paragraph vectors
    emb_json = json.loads(emb_path.read_text(encoding="utf-8"))
    assert emb_json["paragraph_count"] == 3
    assert len(emb_json["paragraphs"]) == 3
    assert all(len(p["vector"]) >= 64 for p in emb_json["paragraphs"])
    assert "협재 해변" not in emb_path.read_text(encoding="utf-8")

    # 5) Save Diary #2 (different month 2026/09, unrelated topic)
    save2 = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "save_diary",
            "entry_date": "2026-09-03",
            "weather": "수원 · 흐림 21°C",
            "title": "백엔드 배포와 코드 리뷰",
            "content": "오전에 파이썬 백엔드 서버 장애 로그를 분석하고 패치를 배포했다.\n오후에는 팀원들과 데이터베이스 인덱스 최적화 코드 리뷰를 진행했다.",
            "password": "my-secret-password",
        },
        headers=headers_a,
    )
    assert save2.status_code == 200
    d2 = save2.json()["result"]["diary"]
    assert d2["relative_dir"] == "2026/09"
    assert d2["paragraph_count"] == 2
    assert Path(d2["encrypted_file_path"]).parent == vault_dir / "2026" / "09"

    # 6) Search similar diaries while typing about 제주도 해변 & 감귤 라떼 -> Diary #1 ranks #1!
    sim_res = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "search_similar",
            "content": "주말 여행 계획을 세우다 문득 생각이 났다.\n제주도 협재 해변에서 마신 감귤 라떼와 바다가 다시 떠오른다.",
            "active_paragraph_index": 1,
            "password": "my-secret-password",
        },
        headers=headers_a,
    )
    assert sim_res.status_code == 200
    sim_data = sim_res.json()["result"]
    assert sim_data["query_paragraph_count"] == 2
    similar_list = sim_data["similar_diaries"]
    assert len(similar_list) >= 1
    assert similar_list[0]["entry_id"] == d1["entry_id"]
    assert similar_list[0]["locked"] is False
    assert "제주도 협재 해변" in similar_list[0]["title"]
    if len(similar_list) >= 2:
        assert similar_list[0]["similarity"] > similar_list[1]["similarity"]

    # 7) User B cannot see User A's diaries in similarity search
    sim_b = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "search_similar",
            "content": "제주도 협재 해변 감귤 라떼 바다 산책",
            "password": "my-secret-password",
        },
        headers=headers_b,
    )
    assert sim_b.status_code == 200
    assert sim_b.json()["result"]["similar_diaries"] == []

    # 8) Reading with wrong password returns 400; right password decrypts cleanly
    bad_read = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "read_diary", "entry_id": d1["entry_id"], "password": "nope"},
        headers=headers_a,
    )
    assert bad_read.status_code == 400

    good_read = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "read_diary",
            "entry_id": d1["entry_id"],
            "password": "my-secret-password",
        },
        headers=headers_a,
    )
    assert good_read.status_code == 200
    assert good_read.json()["result"]["diary"]["content"] == diary1_content

    # 9) Saving again for an already-written date WITHOUT entry_id updates that date's diary instead of duplicating
    update_same_date = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "save_diary",
            "entry_date": "2026-08-14",
            "weather": "제주 · 노을 25°C",
            "title": "제주도 협재 해변의 하루 (수정)",
            "content": "수정된 제주도 협재 해변 일기 본문입니다.\n\n두 번째 문단도 새롭게 업데이트했습니다.",
            "password": "my-secret-password",
        },
        headers=headers_a,
    )
    assert update_same_date.status_code == 200
    upd_res = update_same_date.json()["result"]
    assert upd_res["is_update"] is True
    assert upd_res["diary"]["entry_id"] == d1["entry_id"]
    assert upd_res["diary"]["paragraph_count"] == 2
    assert len(upd_res["entries"]) == 2  # Still 2 entries total (updated in place, not duplicated!)


def test_seed_5_test_diaries_for_cosine_similarity_verification(client, tmp_path: Path):
    headers = _register_and_login(client, "diary_seed_user")
    vault_dir = tmp_path / "seed_vault"

    # Configure local storage dir
    res_dir = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "set_storage_dir", "storage_dir": str(vault_dir)},
        headers=headers,
    )
    assert res_dir.status_code == 200

    # Seed 5 cosine-similarity test diaries
    seed_res = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "seed_test_diaries",
            "password": "seed-password",
        },
        headers=headers,
    )
    assert seed_res.status_code == 200
    seed_data = seed_res.json()["result"]
    assert seed_data["created_count"] == 5
    assert seed_data["seeded_titles"] == [
        "부산여행",
        "제주도 여행",
        "제주도에서 자동차 사고",
        "여행 중 병원 방문",
        "감기로 병원 방문",
    ]
    assert len(seed_data["entries"]) == 5

    # Verify YYYY/MM folders exist for 2026/04, 2026/05, 2026/06, 2026/07
    for ym in ("2026/04", "2026/05", "2026/06", "2026/07"):
        assert (vault_dir / ym).is_dir()

    # Cosine similarity check 1: 자동차 사고 -> '제주도에서 자동차 사고' ranks #1
    q_accident = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "search_similar",
            "content": "제주도 빗길 교차로에서 렌터카 자동차 접촉 사고가 나서 보험사 출동을 요청했다.",
            "password": "seed-password",
        },
        headers=headers,
    )
    assert q_accident.status_code == 200
    top_acc = q_accident.json()["result"]["similar_diaries"]
    assert top_acc[0]["title"] == "제주도에서 자동차 사고"

    # Cosine similarity check 2: 감기 기침 내과 병원 -> '감기로 병원 방문' ranks #1
    q_cold = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "search_similar",
            "content": "아침부터 기침과 콧물 오한이 심해 동네 내과 병원에 방문해 감기약 처방을 받았다.",
            "password": "seed-password",
        },
        headers=headers,
    )
    assert q_cold.status_code == 200
    top_cold = q_cold.json()["result"]["similar_diaries"]
    assert top_cold[0]["title"] == "감기로 병원 방문"

    # Cosine similarity check 3: 부산 해운대 광안리 돼지국밥 -> '부산여행' ranks #1
    q_busan = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "search_similar",
            "content": "KTX 타고 부산 해운대 해수욕장과 광안리 야경을 보고 돼지국밥을 먹었다.",
            "password": "seed-password",
        },
        headers=headers,
    )
    assert q_busan.status_code == 200
    top_busan = q_busan.json()["result"]["similar_diaries"]
    assert top_busan[0]["title"] == "부산여행"


def test_folder_picker_and_directory_browser(client, tmp_path: Path, monkeypatch):
    headers = _register_and_login(client, "diary_picker_user")
    sub_a = tmp_path / "alpha_folder"
    sub_a.mkdir()

    # 1) Browse directories
    browse_res = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "browse_directories", "path": str(tmp_path)},
        headers=headers,
    )
    assert browse_res.status_code == 200
    bdata = browse_res.json()["result"]
    assert Path(bdata["current_path"]) == tmp_path.resolve()
    assert any(d["name"] == "alpha_folder" for d in bdata["directories"])
    assert len(bdata["drives"]) >= 1

    # 2) Create new subdirectory inside explorer
    create_res = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "create_directory",
            "parent_path": str(tmp_path),
            "folder_name": "new_diary_vault",
        },
        headers=headers,
    )
    assert create_res.status_code == 200
    created_dir = tmp_path / "new_diary_vault"
    assert created_dir.is_dir()
    assert Path(create_res.json()["result"]["current_path"]) == created_dir.resolve()

    # 3) Native OS file explorer dialog picks a folder -> automatically saved as storage_dir
    import app.ai_modules.picture_diary.handler as diary_handler

    monkeypatch.setattr(
        diary_handler,
        "open_native_folder_dialog",
        lambda initial_dir=None, title="": (str(created_dir), None),
    )
    pick_ok = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "pick_storage_dir"},
        headers=headers,
    )
    assert pick_ok.status_code == 200
    p_res = pick_ok.json()["result"]
    assert p_res["picked"] is True
    assert p_res["canceled"] is False
    assert p_res["storage_configured"] is True
    assert Path(p_res["storage_dir"]) == created_dir.resolve()

    # 4) Native OS file explorer dialog canceled -> keeps existing config cleanly
    monkeypatch.setattr(
        diary_handler,
        "open_native_folder_dialog",
        lambda initial_dir=None, title="": (None, None),
    )
    pick_cancel = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "pick_storage_dir"},
        headers=headers,
    )
    assert pick_cancel.status_code == 200
    c_res = pick_cancel.json()["result"]
    assert c_res["picked"] is False
    assert c_res["canceled"] is True
    assert c_res["native_supported"] is True

    # 5) Headless fallback when OS GUI dialog is unavailable
    monkeypatch.setattr(
        diary_handler,
        "open_native_folder_dialog",
        lambda initial_dir=None, title="": (None, "no display"),
    )
    pick_headless = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "pick_storage_dir"},
        headers=headers,
    )
    assert pick_headless.status_code == 200
    h_res = pick_headless.json()["result"]
    assert h_res["picked"] is False
    assert h_res["native_supported"] is False


def test_per_diary_distinct_passwords_only_matching_password_visible(client, tmp_path: Path):
    headers = _register_and_login(client, "diary_multipw_user")
    vault_dir = tmp_path / "multipw_vault"

    res_dir = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "set_storage_dir", "storage_dir": str(vault_dir)},
        headers=headers,
    )
    assert res_dir.status_code == 200

    # Save Diary A with password "pw-alpha" on 2026-10-01
    save_a = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "save_diary",
            "entry_date": "2026-10-01",
            "weather": "맑음 20°C",
            "title": "비밀 일기 알파",
            "content": "알파 암호로 잠근 비밀 여행 일기입니다.\n부산 바다에서 보낸 특별한 하루.",
            "password": "pw-alpha",
        },
        headers=headers,
    )
    assert save_a.status_code == 200
    entry_a = save_a.json()["result"]["diary"]["entry_id"]

    # Save Diary B with a DIFFERENT password "pw-beta" on the SAME date -> must NOT overwrite Diary A!
    save_b = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "save_diary",
            "entry_date": "2026-10-01",
            "weather": "비 18°C",
            "title": "비밀 일기 베타",
            "content": "베타 암호로 잠근 별도의 일기입니다.\n부산 바다에서 보낸 또 다른 비밀 기록.",
            "password": "pw-beta",
        },
        headers=headers,
    )
    assert save_b.status_code == 200
    b_res = save_b.json()["result"]
    entry_b = b_res["diary"]["entry_id"]
    assert entry_b != entry_a
    assert b_res["is_update"] is False
    assert [e["entry_id"] for e in b_res["entries"]] == [entry_b]
    assert b_res["hidden_locked_count"] == 1

    # Querying with NO password shows 0 entries and 2 hidden
    list_empty = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "list_diaries"},
        headers=headers,
    ).json()["result"]
    assert list_empty["entries"] == []
    assert list_empty["hidden_locked_count"] == 2

    # Querying with "pw-alpha" shows ONLY Diary A in list & similarity search
    list_a = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "list_diaries", "password": "pw-alpha"},
        headers=headers,
    ).json()["result"]
    assert [e["entry_id"] for e in list_a["entries"]] == [entry_a]
    assert list_a["hidden_locked_count"] == 1

    sim_a = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "search_similar",
            "content": "부산 바다에서 보낸 비밀 여행 기록",
            "password": "pw-alpha",
        },
        headers=headers,
    ).json()["result"]
    assert [s["entry_id"] for s in sim_a["similar_diaries"]] == [entry_a]

    # Querying with "pw-beta" shows ONLY Diary B in list & similarity search
    list_b = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "list_diaries", "password": "pw-beta"},
        headers=headers,
    ).json()["result"]
    assert [e["entry_id"] for e in list_b["entries"]] == [entry_b]
    assert list_b["hidden_locked_count"] == 1

    sim_b = client.post(
        "/api/ai-apps/app-09/run",
        json={
            "action": "search_similar",
            "content": "부산 바다에서 보낸 비밀 여행 기록",
            "password": "pw-beta",
        },
        headers=headers,
    ).json()["result"]
    assert [s["entry_id"] for s in sim_b["similar_diaries"]] == [entry_b]

    # Direct read of Diary B with "pw-alpha" MUST fail with 400
    cross_read = client.post(
        "/api/ai-apps/app-09/run",
        json={"action": "read_diary", "entry_id": entry_b, "password": "pw-alpha"},
        headers=headers,
    )
    assert cross_read.status_code == 400
