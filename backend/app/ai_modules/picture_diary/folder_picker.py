import json
import os
import re
import string
import subprocess
import sys
from pathlib import Path
from typing import Any, Optional

_INVALID_FOLDER_CHARS_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f]')

_TK_PICKER_SCRIPT = r"""
import json
import os
import sys

def main():
    initial_dir = sys.argv[1] if len(sys.argv) > 1 else ""
    title = sys.argv[2] if len(sys.argv) > 2 else "폴더 선택"
    try:
        if os.name == "nt":
            try:
                import ctypes
                ctypes.windll.shcore.SetProcessDpiAwareness(1)
            except Exception:
                pass
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        try:
            root.wm_attributes("-topmost", True)
        except Exception:
            pass
        root.update_idletasks()
        root.update()

        kwargs = {"parent": root, "title": title, "mustexist": False}
        if initial_dir and os.path.isdir(initial_dir):
            kwargs["initialdir"] = initial_dir

        selected = filedialog.askdirectory(**kwargs)
        try:
            root.destroy()
        except Exception:
            pass

        payload = {"ok": True, "path": selected or ""}
    except Exception as exc:
        payload = {"ok": False, "error": str(exc), "path": ""}

    sys.stdout.buffer.write(json.dumps(payload, ensure_ascii=False).encode("utf-8"))
    sys.stdout.buffer.flush()

if __name__ == "__main__":
    main()
"""


def _default_browse_start_dir(preferred: Optional[str] = None) -> Path:
    if preferred:
        p = Path(preferred).expanduser()
        if p.exists() and p.is_dir():
            return p.resolve()
        if p.parent.exists() and p.parent.is_dir():
            return p.parent.resolve()
    docs = Path.home() / "Documents"
    if docs.exists() and docs.is_dir():
        return docs.resolve()
    home = Path.home()
    if home.exists() and home.is_dir():
        return home.resolve()
    return Path.cwd().resolve()


def open_native_folder_dialog(
    initial_dir: Optional[str] = None,
    title: str = "AI 그림일기 로컬 저장 위치 선택",
) -> tuple[Optional[str], Optional[str]]:
    """Open the OS native folder explorer dialog in an isolated Python subprocess.

    Returns:
      - (selected_path, None) when the user picks a folder
      - (None, None) when the user cancels the dialog
      - (None, error_message) when the native GUI dialog cannot be launched
    """
    mock_dir = os.getenv("PICTURE_DIARY_MOCK_PICKED_DIR", "").strip()
    if mock_dir:
        return (mock_dir, None)

    start_dir = str(_default_browse_start_dir(initial_dir))

    creationflags = 0
    if os.name == "nt":
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)

    try:
        proc = subprocess.run(
            [sys.executable, "-c", _TK_PICKER_SCRIPT, start_dir, title],
            capture_output=True,
            timeout=300,
            creationflags=creationflags,
        )
    except subprocess.TimeoutExpired:
        return (None, "파일 탐색창 응답 시간이 초과되었습니다.")
    except Exception as exc:
        return (None, f"파일 탐색창을 실행할 수 없습니다: {exc}")

    raw_out = (proc.stdout or b"").decode("utf-8", errors="replace").strip()
    if not raw_out:
        err_text = (proc.stderr or b"").decode("utf-8", errors="replace").strip()
        return (None, err_text or "파일 탐색창을 열 수 없는 환경입니다.")

    try:
        data = json.loads(raw_out)
    except Exception:
        return (None, "파일 탐색창 응답을 해석하지 못했습니다.")

    if not data.get("ok"):
        return (None, str(data.get("error") or "파일 탐색창을 열 수 없습니다."))

    picked = str(data.get("path") or "").strip()
    if not picked:
        return (None, None)

    return (str(Path(picked).resolve()), None)


def list_available_drives() -> list[str]:
    if os.name == "nt":
        drives: list[str] = []
        for letter in string.ascii_uppercase:
            root = Path(f"{letter}:\\")
            try:
                if root.exists():
                    drives.append(str(root))
            except Exception:
                continue
        return drives
    return ["/"]


def list_local_directories(target_path: Optional[str] = None) -> dict[str, Any]:
    """List subdirectories and drives for the in-app local folder explorer modal."""
    current = _default_browse_start_dir(target_path)

    parent_path: Optional[str] = None
    if current.parent != current:
        parent_path = str(current.parent)

    # Build clickable breadcrumb segments from root -> current
    breadcrumbs: list[dict[str, str]] = []
    parts = list(current.parts)
    if parts:
        acc = Path(parts[0])
        breadcrumbs.append({"name": parts[0], "path": str(acc)})
        for seg in parts[1:]:
            acc = acc / seg
            breadcrumbs.append({"name": seg, "path": str(acc)})

    directories: list[dict[str, Any]] = []
    try:
        with os.scandir(current) as it:
            for entry in it:
                name = entry.name
                if name.startswith(".") or name in {"$RECYCLE.BIN", "System Volume Information"}:
                    continue
                try:
                    if not entry.is_dir(follow_symlinks=False):
                        continue
                except OSError:
                    continue
                directories.append(
                    {
                        "name": name,
                        "path": str(Path(entry.path).resolve()),
                    }
                )
    except PermissionError:
        pass
    except OSError:
        pass

    directories.sort(key=lambda item: item["name"].lower())

    diary_count_hint = 0
    try:
        diary_count_hint = sum(1 for _ in current.glob("*/*/*.embeddings.json"))
    except Exception:
        diary_count_hint = 0

    return {
        "current_path": str(current),
        "parent_path": parent_path,
        "drives": list_available_drives(),
        "breadcrumbs": breadcrumbs,
        "directories": directories,
        "diary_count_hint": diary_count_hint,
    }


def create_local_subdirectory(parent_path: str, folder_name: str) -> Path:
    """Create a new child directory inside parent_path safely."""
    raw_parent = (parent_path or "").strip()
    raw_name = (folder_name or "").strip()
    if not raw_parent:
        raise ValueError("상위 폴더 경로가 지정되지 않았습니다.")
    if not raw_name:
        raise ValueError("생성할 새 폴더 이름을 입력해 주세요.")
    if raw_name in {".", ".."} or _INVALID_FOLDER_CHARS_RE.search(raw_name):
        raise ValueError("폴더 이름에 사용할 수 없는 문자가 포함되어 있습니다.")

    parent = Path(raw_parent).expanduser().resolve()
    if not parent.exists() or not parent.is_dir():
        raise ValueError("지정한 상위 폴더가 존재하지 않습니다.")

    target = (parent / raw_name).resolve()
    if target.parent != parent:
        raise ValueError("유효하지 않은 폴더 이름입니다.")

    try:
        target.mkdir(parents=True, exist_ok=True)
    except Exception as exc:
        raise ValueError(f"새 폴더를 생성할 수 없습니다: {exc}") from exc
    return target
