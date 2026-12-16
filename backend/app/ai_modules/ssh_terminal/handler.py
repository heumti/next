"""FastAPI service handler for SSH Terminal (app-19)."""
import json
import re
from typing import Any

from fastapi import HTTPException, status

from app.ai_modules.ssh_terminal.db import SshProfile, get_ssh_session
from app.ai_modules.ssh_terminal.session_mgr import (
    clear_terminal_output,
    get_terminal_snapshot,
    is_paramiko_available,
    list_user_log_files,
    read_user_log_file,
    send_terminal_input,
    start_terminal,
    stop_terminal,
    update_logging_config,
)
from app.core.config import get_settings
from app.core.openai_client import get_openai_client


def _serialize_profile(p: SshProfile) -> dict[str, Any]:
    return {
        "id": p.id,
        "name": p.name,
        "host": p.host,
        "port": p.port,
        "username": p.username,
        "logging_enabled": bool(p.logging_enabled),
        "log_mode": p.log_mode or "all",
        "filter_pattern": p.filter_pattern or "",
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


def _strip_code_fences(text: str) -> str:
    s = (text or "").strip()
    if s.startswith("```"):
        lines = s.splitlines()
        if len(lines) >= 2 and lines[-1].strip().startswith("```"):
            return "\n".join(lines[1:-1]).strip()
    return s


def _mock_generate_filter(description: str) -> dict[str, str]:
    desc = (description or "").strip()
    # Handle common example: "#으로 시작하고, VISUAL 글자가 있는 Line만 출력"
    starts_m = re.search(r"([#@\[\]A-Za-z0-9_/-]+)\s*(?:으?로|로)\s*시작", desc)
    tokens = re.findall(r"([A-Z][A-Z0-9_]{1,})|'([^']+)'|\"([^\"]+)\"", desc)
    keywords: list[str] = []
    for t in tokens:
        val = next((x for x in t if x), "")
        if val and val.upper() not in ("LINE", "SSH", "LOG") and val not in keywords:
            keywords.append(val)

    def _safe_prefix(p: str) -> str:
        return p if p in ("#", "@", "/") else re.escape(p)

    if starts_m and keywords:
        prefix = _safe_prefix(starts_m.group(1))
        kw = re.escape(keywords[0])
        regex = f"^{prefix}.*{kw}"
        explanation = f"'{starts_m.group(1)}'로 시작하고 '{keywords[0]}'이(가) 포함된 줄만 화면에 출력합니다."
    elif starts_m:
        prefix = _safe_prefix(starts_m.group(1))
        regex = f"^{prefix}"
        explanation = f"'{starts_m.group(1)}'로 시작하는 줄만 화면에 출력합니다."
    elif len(keywords) >= 2 and any(w in desc for w in ("또는", "하거나", "OR", "or", "이거나")):
        regex = "|".join(re.escape(k) for k in keywords)
        explanation = f"{', '.join(keywords)} 중 하나라도 포함된 줄만 화면에 출력합니다."
    elif len(keywords) >= 2:
        regex = ".*".join(re.escape(k) for k in keywords)
        explanation = f"{', '.join(keywords)}가 순서대로 포함된 줄만 화면에 출력합니다."
    elif len(keywords) == 1:
        regex = re.escape(keywords[0])
        explanation = f"'{keywords[0]}'이(가) 포함된 줄만 화면에 출력합니다."
    else:
        regex = "ERROR|WARN|FAIL"
        explanation = "ERROR, WARN, FAIL 키워드가 포함된 줄만 화면에 출력합니다."

    return {
        "regex": regex,
        "command": f"grep -E '{regex}'",
        "explanation": explanation,
    }


async def run_ssh_terminal(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for SSH Terminal (app-19)."""
    action = str(payload.get("action") or "init").strip()
    ai_client = get_openai_client()
    db = get_ssh_session()
    try:
        if action == "init":
            rows = (
                db.query(SshProfile)
                .filter(SshProfile.user_id == user_id)
                .order_by(SshProfile.updated_at.desc(), SshProfile.id.desc())
                .all()
            )
            return {
                "profiles": [_serialize_profile(r) for r in rows],
                "terminal": get_terminal_snapshot(user_id),
                "log_files": list_user_log_files(user_id),
                "paramiko_available": is_paramiko_available(),
                "provider": ai_client.provider,
                "model": ai_client.default_model,
            }

        if action == "save_profile":
            name = str(payload.get("name") or "").strip()
            host = str(payload.get("host") or "").strip()
            username = str(payload.get("username") or "").strip()
            port = int(payload.get("port") or 22)
            if not name or not host or not username:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="프로필 이름, IP(Host), ID(Username)를 모두 입력해 주세요.",
                )
            if not (1 <= port <= 65535):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="포트 번호는 1~65535 범위여야 합니다.",
                )
            logging_enabled = bool(payload.get("logging_enabled", False))
            log_mode = "filter" if payload.get("log_mode") == "filter" else "all"
            filter_pattern = str(payload.get("filter_pattern") or "").strip()

            existing = (
                db.query(SshProfile)
                .filter(SshProfile.user_id == user_id, SshProfile.name == name)
                .first()
            )
            if existing is None:
                existing = SshProfile(
                    user_id=user_id,
                    name=name,
                    host=host,
                    port=port,
                    username=username,
                    logging_enabled=logging_enabled,
                    log_mode=log_mode,
                    filter_pattern=filter_pattern,
                )
                db.add(existing)
            else:
                existing.host = host
                existing.port = port
                existing.username = username
                existing.logging_enabled = logging_enabled
                existing.log_mode = log_mode
                existing.filter_pattern = filter_pattern
            db.commit()
            db.refresh(existing)
            rows = (
                db.query(SshProfile)
                .filter(SshProfile.user_id == user_id)
                .order_by(SshProfile.updated_at.desc(), SshProfile.id.desc())
                .all()
            )
            return {"saved": _serialize_profile(existing), "profiles": [_serialize_profile(r) for r in rows]}

        if action == "delete_profile":
            profile_id = int(payload.get("profile_id") or 0)
            row = (
                db.query(SshProfile)
                .filter(SshProfile.user_id == user_id, SshProfile.id == profile_id)
                .first()
            )
            if row is not None:
                db.delete(row)
                db.commit()
            rows = (
                db.query(SshProfile)
                .filter(SshProfile.user_id == user_id)
                .order_by(SshProfile.updated_at.desc(), SshProfile.id.desc())
                .all()
            )
            return {"profiles": [_serialize_profile(r) for r in rows]}

        if action == "term_connect":
            host = str(payload.get("host") or "").strip()
            port = int(payload.get("port") or 22)
            username = str(payload.get("username") or "").strip()
            password = str(payload.get("password") or "")
            trust_new_host_key = bool(payload.get("trust_new_host_key", False))
            logging_enabled = bool(payload.get("logging_enabled", False))
            raw_mode = str(payload.get("log_mode") or "all")
            log_mode = raw_mode if raw_mode in ("all", "filter", "trigger") else "all"
            filter_pattern = str(payload.get("filter_pattern") or "").strip()
            trigger_buffer_lines = int(payload.get("trigger_buffer_lines") or 200)
            trigger_output_screen = bool(payload.get("trigger_output_screen", True))
            trigger_save_disk = bool(payload.get("trigger_save_disk", True))

            if not host or not username or not password:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="IP(Host), ID(Username), 비밀번호를 모두 입력해 주세요.",
                )
            try:
                snap = start_terminal(
                    user_id,
                    host=host,
                    port=port,
                    username=username,
                    password=password,
                    trust_new_host_key=trust_new_host_key,
                    logging_enabled=logging_enabled,
                    log_mode=log_mode,
                    filter_pattern=filter_pattern,
                    trigger_buffer_lines=trigger_buffer_lines,
                    trigger_output_screen=trigger_output_screen,
                    trigger_save_disk=trigger_save_disk,
                )
            except ValueError as exc:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"SSH 접속 실패: {exc}",
                ) from exc
            return {"terminal": snap, "log_files": list_user_log_files(user_id)}

        if action == "term_send":
            command = str(payload.get("command") or "")
            raw_ctrl_c = bool(payload.get("raw_ctrl_c", False))
            raw_data = payload.get("raw_data")
            try:
                snap = send_terminal_input(
                    user_id,
                    command,
                    raw_ctrl_c=raw_ctrl_c,
                    raw_data=str(raw_data) if raw_data is not None else None,
                )
            except Exception as exc:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
            return {"terminal": snap}

        if action == "term_disconnect":
            raw_cursor = payload.get("log_cursor")
            cursor = int(raw_cursor) if raw_cursor is not None else None
            stop_terminal(user_id)
            return {
                "terminal": get_terminal_snapshot(user_id, log_cursor=cursor),
                "log_files": list_user_log_files(user_id),
            }

        if action == "term_poll":
            raw_cursor = payload.get("log_cursor")
            cursor = int(raw_cursor) if raw_cursor is not None else None
            return {
                "terminal": get_terminal_snapshot(user_id, log_cursor=cursor),
                "log_files": list_user_log_files(user_id),
            }

        if action == "term_clear":
            return {"terminal": clear_terminal_output(user_id)}

        if action == "update_logging":
            logging_enabled = bool(payload.get("logging_enabled", False))
            raw_mode = str(payload.get("log_mode") or "all")
            log_mode = raw_mode if raw_mode in ("all", "filter", "trigger") else "all"
            filter_pattern = str(payload.get("filter_pattern") or "").strip()
            trigger_buffer_lines = payload.get("trigger_buffer_lines")
            trigger_output_screen = payload.get("trigger_output_screen")
            trigger_save_disk = payload.get("trigger_save_disk")
            try:
                snap = update_logging_config(
                    user_id,
                    logging_enabled=logging_enabled,
                    log_mode=log_mode,
                    filter_pattern=filter_pattern,
                    trigger_buffer_lines=int(trigger_buffer_lines) if trigger_buffer_lines is not None else None,
                    trigger_output_screen=bool(trigger_output_screen) if trigger_output_screen is not None else None,
                    trigger_save_disk=bool(trigger_save_disk) if trigger_save_disk is not None else None,
                )
            except ValueError as exc:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
            return {"terminal": snap, "log_files": list_user_log_files(user_id)}

        if action == "download_log":
            filename = payload.get("filename")
            try:
                log_data = read_user_log_file(user_id, str(filename) if filename else None)
            except FileNotFoundError as exc:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
            return log_data

        if action == "generate_filter":
            description = str(payload.get("description") or "").strip()
            if not description:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="필터 조건 또는 예시를 입력해 주세요. (예: #으로 시작하고, VISUAL 글자가 있는 Line만 출력)",
                )

            if getattr(ai_client, "_mock_mode", False) or get_settings().OPENAI_MOCK_MODE:
                result = _mock_generate_filter(description)
            else:
                system_prompt = (
                    "당신은 Linux grep / 정규표현식(Python re 호환) 로그 필터 전문가입니다. "
                    "사용자가 자연어로 설명한 SSH 터미널 출력 필터 조건을 Python re 및 POSIX ERE(grep -E) 호환 정규식과 "
                    "필터 명령어로 변환하세요. "
                    '반드시 마크다운 코드펜스 없이 순수 JSON 객체만 반환하세요: '
                    '{"regex": "...", "command": "grep -E \'...\'", "explanation": "한 줄 한국어 설명"}'
                )
                user_prompt = f"필터 조건: {description}"
                try:
                    raw = await ai_client.chat_completion(
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        temperature=0.1,
                    )
                    cleaned = _strip_code_fences(raw)
                    parsed = json.loads(cleaned)
                    regex = str(parsed.get("regex") or "").strip()
                    command = str(parsed.get("command") or "").strip() or f"grep -E '{regex}'"
                    explanation = str(parsed.get("explanation") or "").strip()
                    if not regex:
                        raise ValueError("AI가 유효한 정규식을 생성하지 못했습니다.")
                    re.compile(regex)
                    result = {"regex": regex, "command": command, "explanation": explanation}
                except Exception as exc:
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail=f"AI 필터 생성 실패: {exc}",
                    ) from exc

            return {
                **result,
                "description": description,
                "provider": ai_client.provider,
                "model": ai_client.default_model,
            }

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"지원하지 않는 action입니다: {action}",
        )
    finally:
        db.close()
