"""Unit and integration tests for SSH Terminal (app-19) in OPENAI_MOCK_MODE."""
import os

os.environ["OPENAI_MOCK_MODE"] = "true"

from fastapi.testclient import TestClient

from app.ai_modules.ssh_terminal.session_mgr import (
    _get_state,
    get_terminal_snapshot,
    process_remote_data,
    read_user_log_file,
    update_logging_config,
)
from app.core.config import get_settings
from app.main import app


def _admin_headers(client: TestClient) -> dict[str, str]:
    settings = get_settings()
    resp = client.post(
        "/api/auth/login",
        json={"username": settings.ADMIN_USERNAME, "password": settings.ADMIN_PASSWORD},
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_remote_stream_filter_displays_only_matches_and_logs_rest_to_file():
    """Verify remote incoming data is filtered BEFORE display and unmatched lines are written to file."""
    user_id = 99919
    st = _get_state(user_id)
    with st.lock:
        st.output.clear()
        st.pending_line_buf = ""
        st.log_filename = None
        st.log_files_mem.clear()
        st.matched_lines = 0
        st.filtered_out_lines = 0
        st.total_logged_lines = 0

    update_logging_config(
        user_id,
        logging_enabled=True,
        log_mode="filter",
        filter_pattern="ERROR|CRITICAL",
    )

    # Simulate raw remote SSH stream arriving in chunks (including partial line split across chunks)
    process_remote_data(st, "INFO server booted\nDEBUG cache warmed\nERR")
    process_remote_data(st, "OR db connection timeout\nINFO healthcheck ok\nCRITICAL disk 99%\n")

    snap = get_terminal_snapshot(user_id)
    # Screen output must contain ONLY matching lines
    assert "ERROR db connection timeout\n" in snap["output"]
    assert "CRITICAL disk 99%\n" in snap["output"]
    assert "INFO server booted" not in snap["output"]
    assert "DEBUG cache warmed" not in snap["output"]
    assert "INFO healthcheck ok" not in snap["output"]
    assert snap["matched_lines"] == 2
    assert snap["filtered_out_lines"] == 3
    assert snap["total_logged_lines"] == 5
    assert snap["log_filename"] and snap["log_filename"].startswith("session_log_")

    # Saved log file must contain ALL incoming remote lines regardless of screen filtering
    saved = read_user_log_file(user_id)
    assert "INFO server booted\n" in saved["content"]
    assert "DEBUG cache warmed\n" in saved["content"]
    assert "INFO healthcheck ok\n" in saved["content"]
    assert "ERROR db connection timeout\n" in saved["content"]
    assert "CRITICAL disk 99%\n" in saved["content"]

    # Incremental log_cursor / log_delta for local sshlog/ sync
    snap0 = get_terminal_snapshot(user_id, log_cursor=0)
    assert snap0["next_log_cursor"] == 5
    assert "INFO server booted\n" in snap0["log_delta"]
    assert "CRITICAL disk 99%\n" in snap0["log_delta"]
    snap_end = get_terminal_snapshot(user_id, log_cursor=snap0["next_log_cursor"])
    assert snap_end["log_delta"] == ""


def test_login_shell_banner_and_prompts_always_displayed_in_filter_mode():
    """Even when Filter 보기 is active, login shell banner and shell prompts must always be shown."""
    user_id = 99920
    st = _get_state(user_id)
    with st.lock:
        st.output.clear()
        st.pending_line_buf = ""
        st.log_filename = None
        st.log_files_mem.clear()
        st.matched_lines = 0
        st.filtered_out_lines = 0
        st.total_logged_lines = 0
        st.username = "ops"
        st.login_banner_active = True

    update_logging_config(
        user_id,
        logging_enabled=True,
        log_mode="filter",
        filter_pattern="ERROR",
    )

    # 1. Login banner + initial shell prompt arrive right after login
    process_remote_data(st, "Welcome to Ubuntu 24.04 LTS\nLast login: Tue Dec 16\nops@prod:~$ ", flush_partial=True)
    # 2. User types a command; remote echoes it along with normal + matching output
    with st.lock:
        st.recent_inputs.append("cat app.log")
    process_remote_data(st, "cat app.log\nINFO normal line\nERROR disk full\nops@prod:~/logs$ ", flush_partial=True)

    snap = get_terminal_snapshot(user_id)
    assert "Welcome to Ubuntu 24.04 LTS\n" in snap["output"]
    assert "ops@prod:~$ " in snap["output"]
    assert "cat app.log\n" in snap["output"]
    assert "ERROR disk full\n" in snap["output"]
    assert "ops@prod:~/logs$ " in snap["output"]
    # Non-matching log line is still excluded from screen, while ALL lines are saved to the log file
    assert "INFO normal line" not in snap["output"]
    saved = read_user_log_file(user_id)
    assert "Welcome to Ubuntu 24.04 LTS\n" in saved["content"]
    assert "ops@prod:~$ " in saved["content"]
    assert "INFO normal line\n" in saved["content"]
    assert "ERROR disk full\n" in saved["content"]


def test_single_key_raw_data_sends_without_newline():
    """Verify single-key mode sends raw bytes directly without appending newline."""
    from app.ai_modules.ssh_terminal.session_mgr import send_terminal_input

    class _FakeChannel:
        closed = False

        def __init__(self) -> None:
            self.sent: list[bytes] = []

        def sendall(self, data: bytes) -> None:
            self.sent.append(data)

    user_id = 99921
    st = _get_state(user_id)
    fake_ch = _FakeChannel()
    with st.lock:
        st.channel = fake_ch

    try:
        send_terminal_input(user_id, raw_data="y")
        send_terminal_input(user_id, raw_data="\x1b[A")
        send_terminal_input(user_id, command="ls -la")
        assert fake_ch.sent == [b"y", b"\x1b[A", b"ls -la\n"]
    finally:
        with st.lock:
            st.channel = None


def test_log_file_auto_rotates_at_limit_on_line_boundary(monkeypatch):
    """Verify log files rotate when exceeding limit (1MB in prod) without splitting lines."""
    from app.ai_modules.ssh_terminal import session_mgr

    monkeypatch.setattr(session_mgr, "MAX_LOG_FILE_BYTES", 60)

    user_id = 99922
    st = _get_state(user_id)
    with st.lock:
        st.output.clear()
        st.pending_line_buf = ""
        st.log_filename = None
        st.log_files_mem.clear()
        st.log_chunks.clear()
        st.matched_lines = 0
        st.filtered_out_lines = 0
        st.total_logged_lines = 0

    update_logging_config(user_id, logging_enabled=True, log_mode="all", filter_pattern="")

    # Each line is 25 bytes -> 2 lines (50B) fit in part001, next 2 lines (50B) in part002, etc.
    sample_lines = [f"LINE-{i:02d} 0123456789abcdef\n" for i in range(1, 6)]
    process_remote_data(st, "".join(sample_lines))

    snap = get_terminal_snapshot(user_id, log_cursor=0)
    entries = snap["log_entries"]
    assert len(entries) == 3
    assert entries[0]["filename"].endswith("_part001.log")
    assert entries[1]["filename"].endswith("_part002.log")
    assert entries[2]["filename"].endswith("_part003.log")

    # Every rotated file must stay within limit and end on a complete line boundary
    combined = ""
    for entry in entries:
        disk = read_user_log_file(user_id, entry["filename"])
        assert disk["size_bytes"] <= 60
        assert disk["content"].endswith("\n")
        assert disk["content"] == entry["delta"]
        combined += disk["content"]

    assert combined == "".join(sample_lines)
    # Verify ZERO log files were written to backend server disk
    from pathlib import Path
    server_log_dir = Path(__file__).resolve().parents[1] / "service_dbs" / "ssh_terminal_logs"
    assert not server_log_dir.exists()


def test_trigger_memory_logging_zero_disk_until_hit_and_respects_line_limit():
    """Verify trigger mode keeps logs in memory with zero disk writes until trigger fires, dumping last N lines."""
    user_id = 99923
    st = _get_state(user_id)
    with st.lock:
        st.output.clear()
        st.pending_line_buf = ""
        st.log_filename = None
        st.log_files_mem.clear()
        st.log_chunks.clear()
        st.matched_lines = 0
        st.filtered_out_lines = 0
        st.total_logged_lines = 0
        st.trigger_hit_count = 0
        st.login_banner_active = False

    # Configure memory-only ring buffer of 3 lines, trigger on "CRASH"
    update_logging_config(
        user_id,
        logging_enabled=True,
        log_mode="trigger",
        filter_pattern="CRASH",
        trigger_buffer_lines=3,
        trigger_output_screen=True,
        trigger_save_disk=True,
    )

    # 1. Send 5 normal lines -> NO disk file created, NO screen output, ring holds last 3 lines
    process_remote_data(st, "L1\nL2\nL3\nL4\nL5\n")
    snap_before = get_terminal_snapshot(user_id, log_cursor=0)
    assert snap_before["log_filename"] is None
    assert snap_before["trigger_hit_count"] == 0
    assert snap_before["filter_hit_count"] == 0
    assert snap_before["memory_buffered_lines"] == 3
    assert snap_before["output"] == ""

    # 2. Send a trigger line -> dumps only the last 3 lines (L4, L5, CRASH!) to screen & disk
    process_remote_data(st, "FATAL CRASH detected\n")
    snap_after = get_terminal_snapshot(user_id, log_cursor=0)
    assert snap_after["trigger_hit_count"] == 1
    assert snap_after["filter_hit_count"] == 1
    assert snap_after["log_filename"] and snap_after["log_filename"].startswith("trigger_log_")
    assert "L3\n" not in snap_after["output"]
    assert "L4\n" in snap_after["output"]
    assert "L5\n" in snap_after["output"]
    assert "FATAL CRASH detected\n" in snap_after["output"]

    saved = read_user_log_file(user_id, snap_after["log_filename"])
    assert "L3\n" not in saved["content"]
    assert "L4\n" in saved["content"]
    assert "L5\n" in saved["content"]
    assert "FATAL CRASH detected\n" in saved["content"]


def test_ssh_terminal_api_profiles_logging_and_ai_auto_script():
    with TestClient(app) as client:
        headers = _admin_headers(client)

        # 1. Init
        init_res = client.post("/api/ai-apps/app-19/run", json={"action": "init"}, headers=headers)
        assert init_res.status_code == 200, init_res.text
        body = init_res.json()["result"]
        assert "profiles" in body
        assert "terminal" in body

        # 2. Save profile (password is never persisted)
        save_res = client.post(
            "/api/ai-apps/app-19/run",
            json={
                "action": "save_profile",
                "name": "테스트서버",
                "host": "10.0.0.5",
                "port": 2222,
                "username": "ops",
                "logging_enabled": True,
                "log_mode": "filter",
                "filter_pattern": "ERROR|WARN",
            },
            headers=headers,
        )
        assert save_res.status_code == 200, save_res.text
        saved_profile = save_res.json()["result"]["saved"]
        assert saved_profile["host"] == "10.0.0.5"
        assert saved_profile["port"] == 2222
        assert "password" not in saved_profile

        # 3. Dynamic logging config update (invalid regex rejected with 400)
        bad_regex = client.post(
            "/api/ai-apps/app-19/run",
            json={
                "action": "update_logging",
                "logging_enabled": True,
                "log_mode": "filter",
                "filter_pattern": "[invalid(",
            },
            headers=headers,
        )
        assert bad_regex.status_code == 400

        ok_log = client.post(
            "/api/ai-apps/app-19/run",
            json={
                "action": "update_logging",
                "logging_enabled": True,
                "log_mode": "filter",
                "filter_pattern": "ERROR|WARN",
            },
            headers=headers,
        )
        assert ok_log.status_code == 200, ok_log.text
        assert ok_log.json()["result"]["terminal"]["log_mode"] == "filter"

        # 4. AI filter command generation from natural-language example
        flt_res = client.post(
            "/api/ai-apps/app-19/run",
            json={
                "action": "generate_filter",
                "description": "#으로 시작하고, VISUAL 글자가 있는 Line만 출력",
            },
            headers=headers,
        )
        assert flt_res.status_code == 200, flt_res.text
        flt_data = flt_res.json()["result"]
        assert flt_data["regex"] == r"^\#.*VISUAL" or flt_data["regex"] == "^#.*VISUAL"
        assert "grep -E" in flt_data["command"]
        import re as _re

        compiled = _re.compile(flt_data["regex"])
        assert compiled.search("# 12:00 VISUAL frame ok")
        assert not compiled.search("# 12:00 AUDIO frame ok")
        assert not compiled.search("INFO VISUAL frame ok")

        # 5. Delete profile cleanup
        del_res = client.post(
            "/api/ai-apps/app-19/run",
            json={"action": "delete_profile", "profile_id": saved_profile["id"]},
            headers=headers,
        )
        assert del_res.status_code == 200
