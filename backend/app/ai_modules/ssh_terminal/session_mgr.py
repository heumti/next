"""In-memory SSH terminal session manager with remote-stream filtering and file logging."""
import codecs
import re
import threading
import time
from collections import deque
from datetime import datetime
from typing import Any

try:
    import paramiko
except ImportError:  # pragma: no cover - optional runtime dependency
    paramiko = None  # type: ignore[assignment]

MAX_BUFFER_LINES = 3000
MAX_LOG_FILE_BYTES = 1024 * 1024  # 1 MB per rotated log file (split on line boundary)
_ANSI_ESCAPE_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)")
_SHELL_PROMPT_RE = re.compile(
    r"^\s*(?:"
    r"(?:\([^)]+\)\s*)?"  # optional virtualenv prefix e.g. (venv)
    r"(?:\[)?[A-Za-z0-9._-]+@[A-Za-z0-9._-]+(?::[^\r\n$#%]*|\s+[^\r\n$#%]*)\s*(?:\])?[$#%]\s*$"
    r"|(?:bash|sh|zsh|dash|ksh|ash)(?:-[0-9.]+)?[$#%]\s*$"
    r"|PS\s+[A-Za-z]:\\[^>]*>\s*$"
    r"|[A-Za-z0-9._:/~-]+\s*[$#%>]\s*$"
    r")"
)


def _is_login_shell_prompt(clean_line: str, username: str = "") -> bool:
    """Detect remote login shell prompts (e.g. user@host:~$, [root@srv /]#) so they are always displayed."""
    stripped = clean_line.strip("\r\n")
    if not stripped.strip():
        return False
    if _SHELL_PROMPT_RE.match(stripped):
        return True
    uname = (username or "").strip()
    if uname and f"{uname}@" in stripped and stripped.rstrip().endswith(("$", "#", "%", ">")):
        return True
    return False


def _is_user_command_echo(clean_line: str, recent_inputs: deque[str], username: str = "") -> bool:
    """Detect remote echo of a command the user just typed (standalone or after a shell prompt)."""
    stripped = clean_line.strip("\r\n").strip()
    if not stripped or not recent_inputs:
        return False
    for idx, cmd in enumerate(list(recent_inputs)):
        if not cmd:
            continue
        if stripped == cmd:
            del recent_inputs[idx]
            return True
        # Prompt + echoed command, e.g. "ops@prod:~$ ls -la" or "[root@srv /]# cat app.log"
        if stripped.endswith(cmd):
            prefix = stripped[: len(stripped) - len(cmd)]
            if _is_login_shell_prompt(prefix, username) or prefix.rstrip().endswith(("$", "#", "%", ">")):
                del recent_inputs[idx]
                return True
    return False


def is_paramiko_available() -> bool:
    return paramiko is not None


def _compile_filter(pattern: str) -> re.Pattern[str] | None:
    cleaned = (pattern or "").strip()
    if not cleaned:
        return None
    try:
        return re.compile(cleaned)
    except re.error as exc:
        raise ValueError(f"필터 정규식 오류: {exc}") from exc


def _connect_paramiko(
    host: str,
    port: int,
    username: str,
    password: str,
    *,
    trust_new_host_key: bool = False,
):
    if paramiko is None:
        raise RuntimeError(
            "paramiko 패키지가 설치되어 있지 않습니다. `pip install paramiko`를 설치한 뒤 백엔드를 재시작해 주세요."
        )
    client = paramiko.SSHClient()
    client.load_system_host_keys()
    if trust_new_host_key:
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    else:
        client.set_missing_host_key_policy(paramiko.RejectPolicy())
    try:
        client.connect(
            hostname=host.strip(),
            port=int(port),
            username=username.strip(),
            password=password,
            timeout=10,
            banner_timeout=10,
            auth_timeout=10,
            look_for_keys=False,
            allow_agent=False,
        )
        transport = client.get_transport()
        if transport:
            transport.set_keepalive(15)
        return client
    except Exception as exc:
        client.close()
        msg = str(exc)
        if "not found in known_hosts" in msg:
            raise RuntimeError(
                f"호스트 키가 known_hosts에 등록되지 않았습니다 ({host}). "
                "최초 접속 서버라면 [최초 접속 호스트 키 허용] 체크박스를 선택하거나 "
                "`ssh-keyscan`으로 known_hosts에 먼저 등록해 주세요."
            ) from exc
        raise


class _UserTerminalState:
    def __init__(self, user_id: int) -> None:
        self.user_id = user_id
        self.lock = threading.Lock()
        self.client = None
        self.channel = None
        self.gen = 0
        self.status = "준비"
        self.username = ""
        self.login_banner_active = False
        self.recent_inputs: deque[str] = deque(maxlen=20)
        self.recent_single_keys: deque[str] = deque(maxlen=32)
        self.output: deque[str] = deque(maxlen=MAX_BUFFER_LINES)

        # Remote-stream logging & filtering configuration
        self.logging_enabled = False
        self.log_mode = "all"  # "all" | "filter" | "trigger"
        self.filter_pattern = ""
        self.filter_regex: re.Pattern[str] | None = None

        # Memory-only ring-buffer triggered logging
        self.trigger_buffer_lines: int = 200
        self.trigger_output_screen: bool = True
        self.trigger_save_disk: bool = True
        self.trigger_hit_count: int = 0
        self.memory_ring: deque[str] = deque(maxlen=200)

        # In-memory log stream tracking (ZERO server disk writes; saved only to user's local sshlog/ folder)
        self.log_filename: str | None = None
        self.log_base_ts: str = ""
        self.log_part_index: int = 1
        self.log_current_bytes: int = 0
        self.log_chunks: list[tuple[str, str]] = []
        self.log_files_mem: dict[str, list[str]] = {}
        self.matched_lines = 0
        self.filtered_out_lines = 0
        self.total_logged_lines = 0
        self.pending_line_buf = ""

    def ensure_log_file_locked(self) -> str:
        if self.log_filename is None:
            self.log_base_ts = datetime.now().strftime("%Y%m%d_%H%M%S")
            self.log_part_index = 1
            self.log_current_bytes = 0
            prefix = "trigger_log" if self.log_mode == "trigger" else "session_log"
            self.log_filename = f"{prefix}_{self.log_base_ts}_part{self.log_part_index:03d}.log"
            self.log_chunks.clear()
            self.log_files_mem[self.log_filename] = []
        return self.log_filename

    def _rotate_log_file_locked(self) -> str:
        self.log_part_index += 1
        self.log_current_bytes = 0
        prefix = "trigger_log" if self.log_mode == "trigger" else "session_log"
        self.log_filename = f"{prefix}_{self.log_base_ts}_part{self.log_part_index:03d}.log"
        self.log_files_mem.setdefault(self.log_filename, [])
        return self.log_filename

    def write_log_line_locked(self, data: str) -> None:
        if not data:
            return
        lines = data.splitlines(keepends=True)
        for line in lines:
            fname = self.ensure_log_file_locked()
            line_bytes = len(line.encode("utf-8", errors="replace"))
            # Rotate BEFORE writing this line so a line is never split across two files
            if self.log_current_bytes > 0 and (self.log_current_bytes + line_bytes) > MAX_LOG_FILE_BYTES:
                fname = self._rotate_log_file_locked()
            self.log_files_mem.setdefault(fname, []).append(line)
            self.log_current_bytes += line_bytes
            self.log_chunks.append((fname, line))
            self.total_logged_lines += 1


_USER_STATES: dict[int, _UserTerminalState] = {}
_STATES_LOCK = threading.Lock()


def _get_state(user_id: int) -> _UserTerminalState:
    with _STATES_LOCK:
        st = _USER_STATES.get(user_id)
        if st is None:
            st = _UserTerminalState(user_id)
            _USER_STATES[user_id] = st
        return st


def process_remote_data(st: _UserTerminalState, text: str, *, flush_partial: bool = False) -> None:
    """Process incoming remote SSH stream BEFORE displaying to the terminal.

    - When logging_enabled=False: display all incoming text directly.
    - When logging_enabled=True and log_mode=='all': display all incoming text AND log to file.
    - When logging_enabled=True and log_mode=='filter':
      evaluate incoming remote lines against filter_regex;
      * matching lines -> append to terminal display (`st.output`)
      * non-matching lines -> do NOT display, save directly to separate log file
    """
    with st.lock:
        if not st.logging_enabled:
            if text:
                st.output.append(text)
            return

        if st.log_mode not in ("filter", "trigger") or st.filter_regex is None:
            if text:
                st.output.append(text)
                st.write_log_line_locked(text)
            return

        # Filter / Trigger mode: inspect incoming remote data line-by-line before display
        combined = st.pending_line_buf + (text or "")
        lines: list[str] = []
        while "\n" in combined:
            line, combined = combined.split("\n", 1)
            lines.append(line + "\n")
        if flush_partial and combined:
            lines.append(combined)
            combined = ""
        st.pending_line_buf = combined

        if st.log_mode == "trigger":
            # Memory-only ring buffer: zero disk I/O until trigger pattern matches
            for raw_line in lines:
                st.memory_ring.append(raw_line)
                clean_for_match = _ANSI_ESCAPE_RE.sub("", raw_line)
                is_prompt = _is_login_shell_prompt(clean_for_match, st.username)
                is_user_echo = _is_user_command_echo(clean_for_match, st.recent_inputs, st.username)
                is_single_key_echo = False
                if st.recent_single_keys and not raw_line.endswith("\n") and len(clean_for_match) <= 4:
                    expected = st.recent_single_keys[0]
                    if clean_for_match == expected or (expected == "\r" and clean_for_match in ("\r", "\n", "\r\n")):
                        st.recent_single_keys.popleft()
                        is_single_key_echo = True

                if st.filter_regex.search(clean_for_match):
                    st.trigger_hit_count += 1
                    st.matched_lines += 1
                    dumped = list(st.memory_ring)
                    st.memory_ring.clear()
                    header = f"\n=== [TRIGGER #{st.trigger_hit_count}] 메모리 로그 {len(dumped)}줄 출력 ===\n"
                    footer = f"=== [TRIGGER #{st.trigger_hit_count} 끝] ===\n"
                    if st.trigger_output_screen:
                        st.output.append(header + "".join(dumped) + footer)
                    if st.trigger_save_disk:
                        st.write_log_line_locked(header)
                        for dl in dumped:
                            st.write_log_line_locked(dl)
                        st.write_log_line_locked(footer)
                elif st.login_banner_active or is_prompt or is_user_echo or is_single_key_echo:
                    st.output.append(raw_line)
                    if st.login_banner_active and is_prompt:
                        st.login_banner_active = False
                else:
                    st.filtered_out_lines += 1
            return

        for raw_line in lines:
            # Always record ALL incoming remote data to the log file regardless of screen filtering
            st.write_log_line_locked(raw_line)
            clean_for_match = _ANSI_ESCAPE_RE.sub("", raw_line)
            is_prompt = _is_login_shell_prompt(clean_for_match, st.username)
            is_user_echo = _is_user_command_echo(clean_for_match, st.recent_inputs, st.username)
            is_single_key_echo = False
            if st.recent_single_keys and not raw_line.endswith("\n") and len(clean_for_match) <= 4:
                expected = st.recent_single_keys[0]
                if clean_for_match == expected or (expected == "\r" and clean_for_match in ("\r", "\n", "\r\n")):
                    st.recent_single_keys.popleft()
                    is_single_key_echo = True
            if st.login_banner_active or is_prompt or is_user_echo or is_single_key_echo:
                # Login shell greeting, shell prompts, and user-typed input are ALWAYS displayed
                st.output.append(raw_line)
                if st.login_banner_active and is_prompt:
                    st.login_banner_active = False
            elif st.filter_regex.search(clean_for_match):
                st.output.append(raw_line)
                st.matched_lines += 1
            else:
                st.filtered_out_lines += 1


def start_terminal(
    user_id: int,
    *,
    host: str,
    port: int,
    username: str,
    password: str,
    trust_new_host_key: bool = False,
    logging_enabled: bool = False,
    log_mode: str = "all",
    filter_pattern: str = "",
    trigger_buffer_lines: int = 200,
    trigger_output_screen: bool = True,
    trigger_save_disk: bool = True,
) -> dict[str, Any]:
    mode = log_mode if log_mode in ("all", "filter", "trigger") else "all"
    buf_lines = max(1, min(int(trigger_buffer_lines or 200), 50000))
    compiled = _compile_filter(filter_pattern) if (logging_enabled and mode in ("filter", "trigger")) else None
    if logging_enabled and mode in ("filter", "trigger") and compiled is None:
        raise ValueError("Filter/트리거 모드에서는 먼저 [필터 설정]으로 조건을 지정해 주세요.")

    st = _get_state(user_id)
    stop_terminal(user_id)

    client = _connect_paramiko(
        host,
        port,
        username,
        password,
        trust_new_host_key=trust_new_host_key,
    )
    channel = client.invoke_shell(term="xterm-256color", width=120, height=60)
    channel.settimeout(0.4)

    with st.lock:
        st.gen += 1
        gen = st.gen
        st.client = client
        st.channel = channel
        st.username = username.strip()
        st.login_banner_active = True
        st.recent_inputs.clear()
        st.recent_single_keys.clear()
        st.status = f"터미널 접속됨 ({username}@{host}:{port})"
        st.output.clear()
        st.logging_enabled = bool(logging_enabled)
        st.log_mode = mode
        st.filter_pattern = (filter_pattern or "").strip()
        st.filter_regex = compiled
        st.trigger_buffer_lines = buf_lines
        st.trigger_output_screen = bool(trigger_output_screen)
        st.trigger_save_disk = bool(trigger_save_disk)
        st.trigger_hit_count = 0
        st.memory_ring = deque(maxlen=buf_lines)
        st.log_filename = None
        st.log_files_mem.clear()
        st.matched_lines = 0
        st.filtered_out_lines = 0
        st.total_logged_lines = 0
        st.pending_line_buf = ""
        # In trigger mode, do NOT create a disk file until a trigger actually fires
        if st.logging_enabled and st.log_mode != "trigger":
            st.ensure_log_file_locked()

    def _reader() -> None:
        decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        last_data_ts = time.monotonic()
        try:
            while True:
                with st.lock:
                    if gen != st.gen or channel.closed:
                        break
                try:
                    data = channel.recv(8192)
                    if not data:
                        break
                    chunk = decoder.decode(data)
                    if chunk:
                        process_remote_data(st, chunk, flush_partial=False)
                        last_data_ts = time.monotonic()
                except TimeoutError:
                    # Flush partial line (e.g. shell prompt) if idle > 0.4s
                    if time.monotonic() - last_data_ts > 0.4:
                        process_remote_data(st, "", flush_partial=True)
                    continue
            rest = decoder.decode(b"", final=True)
            process_remote_data(st, rest, flush_partial=True)
        except Exception as exc:
            with st.lock:
                st.output.append(f"\n[연결 오류] {exc}\n")
        finally:
            try:
                channel.close()
            except Exception:
                pass
            try:
                client.close()
            except Exception:
                pass
            with st.lock:
                if gen == st.gen:
                    st.channel = None
                    st.client = None
                    st.status = "터미널 연결 종료"

    threading.Thread(target=_reader, daemon=True).start()
    return get_terminal_snapshot(user_id)


def update_logging_config(
    user_id: int,
    *,
    logging_enabled: bool,
    log_mode: str = "all",
    filter_pattern: str = "",
    trigger_buffer_lines: int | None = None,
    trigger_output_screen: bool | None = None,
    trigger_save_disk: bool | None = None,
) -> dict[str, Any]:
    mode = log_mode if log_mode in ("all", "filter", "trigger") else "all"
    compiled = _compile_filter(filter_pattern) if (logging_enabled and mode in ("filter", "trigger")) else None
    if logging_enabled and mode in ("filter", "trigger") and compiled is None:
        raise ValueError("Filter/트리거 모드에서는 먼저 [필터 설정]으로 조건을 지정해 주세요.")

    st = _get_state(user_id)
    # Flush any pending line under previous mode first
    process_remote_data(st, "", flush_partial=True)
    with st.lock:
        mode_changed = st.log_mode != mode or (not st.logging_enabled and logging_enabled)
        st.logging_enabled = bool(logging_enabled)
        st.log_mode = mode
        st.filter_pattern = (filter_pattern or "").strip()
        st.filter_regex = compiled
        if trigger_buffer_lines is not None:
            new_max = max(1, min(int(trigger_buffer_lines), 50000))
            if new_max != st.trigger_buffer_lines:
                st.trigger_buffer_lines = new_max
                st.memory_ring = deque(st.memory_ring, maxlen=new_max)
        if trigger_output_screen is not None:
            st.trigger_output_screen = bool(trigger_output_screen)
        if trigger_save_disk is not None:
            st.trigger_save_disk = bool(trigger_save_disk)
        if st.logging_enabled:
            if st.log_mode == "trigger":
                if mode_changed:
                    # Reset log stream so zero output happens until trigger fires
                    st.log_filename = None
                    st.log_chunks.clear()
                    st.memory_ring.clear()
                    st.trigger_hit_count = 0
            elif mode_changed or st.log_filename is None:
                st.log_filename = None
                st.ensure_log_file_locked()
    return get_terminal_snapshot(user_id)


def stop_terminal(user_id: int) -> dict[str, Any]:
    st = _get_state(user_id)
    with st.lock:
        st.gen += 1
        ch = st.channel
        cl = st.client
        st.channel = None
        st.client = None
        st.status = "터미널 연결 종료"
    for obj in (ch, cl):
        if obj is not None:
            try:
                obj.close()
            except Exception:
                pass
    return get_terminal_snapshot(user_id)


def send_terminal_input(
    user_id: int,
    command: str = "",
    *,
    raw_ctrl_c: bool = False,
    raw_data: str | None = None,
) -> dict[str, Any]:
    st = _get_state(user_id)
    with st.lock:
        ch = st.channel
        st.login_banner_active = False
        if raw_data is not None:
            if len(raw_data) == 1 and (raw_data.isprintable() or raw_data == "\r"):
                st.recent_single_keys.append(raw_data)
        elif not raw_ctrl_c:
            stripped_cmd = (command or "").strip()
            if stripped_cmd:
                st.recent_inputs.append(stripped_cmd)
    if ch is None or ch.closed:
        raise RuntimeError("터미널에 먼저 접속해 주세요.")
    if raw_ctrl_c:
        ch.sendall(b"\x03")
        time.sleep(0.05)
    elif raw_data is not None:
        ch.sendall(raw_data.encode("utf-8"))
        time.sleep(0.03)
    else:
        ch.sendall((command + "\n").encode("utf-8"))
        time.sleep(0.12)
    return get_terminal_snapshot(user_id)


def clear_terminal_output(user_id: int) -> dict[str, Any]:
    st = _get_state(user_id)
    with st.lock:
        st.output.clear()
    return get_terminal_snapshot(user_id)


def list_user_log_files(user_id: int, limit: int = 15) -> list[dict[str, Any]]:
    """Return in-memory session log parts (nothing is stored on the backend server disk)."""
    st = _get_state(user_id)
    with st.lock:
        names = list(st.log_files_mem.keys())[-limit:][::-1]
        return [
            {
                "filename": fname,
                "size_bytes": sum(len(chunk.encode("utf-8", errors="replace")) for chunk in st.log_files_mem[fname]),
            }
            for fname in names
        ]


def read_user_log_file(user_id: int, filename: str | None = None) -> dict[str, Any]:
    """Return in-memory session log content so the browser can save it to the user's configured sshlog/ folder."""
    st = _get_state(user_id)
    with st.lock:
        target_name = filename or st.log_filename
        if not target_name or target_name not in st.log_files_mem:
            raise FileNotFoundError(f"세션 로그를 찾을 수 없습니다: {target_name or '(없음)'}")
        content = "".join(st.log_files_mem[target_name])
        return {
            "filename": target_name,
            "content": content,
            "size_bytes": len(content.encode("utf-8", errors="replace")),
        }


def get_terminal_snapshot(user_id: int, *, log_cursor: int | None = None) -> dict[str, Any]:
    st = _get_state(user_id)
    with st.lock:
        connected = st.channel is not None and not st.channel.closed
        total_chunks = len(st.log_chunks)
        log_entries: list[dict[str, str]] = []
        log_delta = ""
        if log_cursor is not None:
            start_idx = max(0, min(int(log_cursor), total_chunks))
            if start_idx < total_chunks:
                parts_delta: list[str] = []
                for fname, chunk in st.log_chunks[start_idx:total_chunks]:
                    parts_delta.append(chunk)
                    if log_entries and log_entries[-1]["filename"] == fname:
                        log_entries[-1]["delta"] += chunk
                    else:
                        log_entries.append({"filename": fname, "delta": chunk})
                log_delta = "".join(parts_delta)
        return {
            "connected": connected,
            "status": st.status,
            "output": "".join(st.output),
            "logging_enabled": st.logging_enabled,
            "log_mode": st.log_mode,
            "filter_pattern": st.filter_pattern,
            "matched_lines": st.matched_lines,
            "filtered_out_lines": st.filtered_out_lines,
            "total_logged_lines": st.total_logged_lines,
            "filter_hit_count": st.trigger_hit_count if st.log_mode == "trigger" else st.matched_lines,
            "trigger_hit_count": st.trigger_hit_count,
            "trigger_buffer_lines": st.trigger_buffer_lines,
            "trigger_output_screen": st.trigger_output_screen,
            "trigger_save_disk": st.trigger_save_disk,
            "memory_buffered_lines": len(st.memory_ring),
            "log_filename": st.log_filename,
            "log_part_index": st.log_part_index,
            "log_current_bytes": st.log_current_bytes,
            "log_delta": log_delta,
            "log_entries": log_entries,
            "next_log_cursor": total_chunks,
        }
