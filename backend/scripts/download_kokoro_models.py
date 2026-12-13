"""Download the Kokoro (kokoro-onnx) TTS model files into backend/models/kokoro/.

Usage (from the repo root):  download_kokoro.bat
        or:                  backend/.venv/Scripts/python backend/scripts/download_kokoro_models.py

Files that are already complete are skipped; broken or partial files are downloaded again.
This only downloads public model files from GitHub (no API key, no paid API call).
"""

from __future__ import annotations

import sys
import urllib.request
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
FILES = {
    "kokoro-v1.0.onnx": 50 * 1024 * 1024,  # minimum plausible size (actual ~310MB)
    "voices-v1.0.bin": 1 * 1024 * 1024,  # actual ~27MB
}


def _is_complete(path: Path, min_bytes: int) -> bool:
    if not path.is_file() or path.stat().st_size < min_bytes:
        return False
    with path.open("rb") as fh:
        return not fh.read(64).lstrip().lower().startswith((b"<", b"not found"))


def _download(url: str, dest: Path) -> None:
    part = dest.with_name(dest.name + ".part")
    with urllib.request.urlopen(url, timeout=60) as resp, part.open("wb") as out:
        total = int(resp.headers.get("Content-Length") or 0)
        done = 0
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            out.write(chunk)
            done += len(chunk)
            if total:
                print(f"\r  {dest.name}: {done / 1048576:6.1f} / {total / 1048576:.1f} MB", end="", flush=True)
    print()
    part.replace(dest)


def _target_paths() -> dict[str, Path]:
    """Honour KOKORO_MODEL_PATH / KOKORO_VOICES_PATH from backend/.env when set."""
    try:
        from app.core.kokoro_tts import kokoro_model_paths

        model_path, voices_path = kokoro_model_paths()
        return {"kokoro-v1.0.onnx": model_path, "voices-v1.0.bin": voices_path}
    except Exception:  # noqa: BLE001 - fall back to the default folder
        folder = BACKEND_DIR / "models" / "kokoro"
        return {name: folder / name for name in FILES}


def main() -> int:
    targets = _target_paths()
    failed = False
    for name, min_bytes in FILES.items():
        dest = targets[name]
        dest.parent.mkdir(parents=True, exist_ok=True)
        if _is_complete(dest, min_bytes):
            print(f"[OK] 이미 있음: {dest}")
            continue
        print(f"[다운로드] {RELEASE}/{name}")
        try:
            _download(f"{RELEASE}/{name}", dest)
        except Exception as exc:  # noqa: BLE001
            print(f"[실패] {name}: {exc}")
            failed = True
            continue
        if _is_complete(dest, min_bytes):
            print(f"[OK] 저장됨: {dest} ({dest.stat().st_size / 1048576:.1f} MB)")
        else:
            print(f"[실패] 파일이 불완전합니다: {dest}")
            failed = True

    try:
        from app.core.kokoro_tts import kokoro_readiness

        problems = kokoro_readiness()
    except Exception as exc:  # noqa: BLE001
        problems = [f"상태 확인 실패: {exc}"]
    if problems:
        print("\nKokoro TTS 준비가 아직 끝나지 않았습니다:")
        for p in problems:
            print(f"  - {p}")
        return 1
    print("\nKokoro TTS 준비 완료. 백엔드를 다시 시작하면 Kokoro 음성으로 읽습니다.")
    return 1 if failed else 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    raise SystemExit(main())
