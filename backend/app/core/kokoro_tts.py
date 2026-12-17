"""Local text-to-speech with kokoro-onnx (no API key, runs on the backend's CPU).

Model files (download once, see backend/.env-example):
  - kokoro-v1.0.onnx   https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
  - voices-v1.0.bin    https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
"""

from __future__ import annotations

import asyncio
import io
import threading
import wave
from pathlib import Path
from typing import Any, Optional

from app.core.config import get_settings

BACKEND_DIR = Path(__file__).resolve().parents[2]
KOKORO_MODEL_NAME = "kokoro-v1.0"

# Study language -> (kokoro lang code, settings field for female voice, settings field for male voice)
KOKORO_LANGS: dict[str, tuple[str, str, str]] = {
    "en": ("en-us", "KOKORO_VOICE_EN_FEMALE", "KOKORO_VOICE_EN_MALE"),
    "fr": ("fr-fr", "KOKORO_VOICE_FR_FEMALE", "KOKORO_VOICE_FR_MALE"),
    "ja": ("ja", "KOKORO_VOICE_JA_FEMALE", "KOKORO_VOICE_JA_MALE"),
    "es": ("es", "KOKORO_VOICE_ES_FEMALE", "KOKORO_VOICE_ES_MALE"),
}

_engine: Any = None
_engine_key: Optional[tuple[str, str]] = None
_engine_lock = threading.Lock()
_synth_lock = threading.Lock()  # one synthesis at a time keeps CPU/memory use predictable


def _resolve_path(raw: str) -> Path:
    p = Path((raw or "").strip())
    return p if p.is_absolute() else (BACKEND_DIR / p)


def kokoro_model_paths() -> tuple[Path, Path]:
    settings = get_settings()
    return _resolve_path(settings.KOKORO_MODEL_PATH), _resolve_path(settings.KOKORO_VOICES_PATH)


def kokoro_available() -> bool:
    """True when kokoro-onnx is installed and both model files exist."""
    model_path, voices_path = kokoro_model_paths()
    if not (model_path.is_file() and voices_path.is_file()):
        return False
    if model_path.stat().st_size < _MIN_MODEL_BYTES or voices_path.stat().st_size < _MIN_VOICES_BYTES:
        return False  # interrupted / broken download
    try:
        import kokoro_onnx  # noqa: F401
    except ImportError:
        return False
    return True


# Smallest plausible sizes: guards against interrupted downloads or HTML error pages saved as model files
_MIN_MODEL_BYTES = 50 * 1024 * 1024  # fp32 ~310MB, int8 ~88MB
_MIN_VOICES_BYTES = 1 * 1024 * 1024  # ~27MB


def kokoro_readiness() -> list[str]:
    """Problems that keep Kokoro TTS from working (empty list = ready). Cheap: does not load the model."""
    problems: list[str] = []
    model_path, voices_path = kokoro_model_paths()
    for path, min_bytes in ((model_path, _MIN_MODEL_BYTES), (voices_path, _MIN_VOICES_BYTES)):
        if not path.is_file():
            problems.append(f"모델 파일 없음: {path}")
            continue
        size = path.stat().st_size
        with path.open("rb") as fh:
            head = fh.read(64).lstrip().lower()
        if size < min_bytes or head.startswith((b"<", b"not found")):
            problems.append(f"모델 파일이 손상되었거나 다운로드가 덜 됨 ({size:,} bytes): {path}")
    try:
        import kokoro_onnx  # noqa: F401
    except ImportError:
        problems.append("kokoro-onnx 패키지가 설치되지 않음 (pip install -r requirements.txt)")
    try:
        import fugashi  # noqa: F401
        import misaki  # noqa: F401
        import unidic_lite  # noqa: F401
    except ImportError:
        problems.append("일본어 발음 변환 도구(misaki, fugashi, unidic-lite)가 없어 일본어 음성만 실패합니다")
    return problems


def _load_engine() -> Any:
    global _engine, _engine_key
    model_path, voices_path = kokoro_model_paths()
    key = (str(model_path), str(voices_path))
    with _engine_lock:
        if _engine is None or _engine_key != key:
            from kokoro_onnx import Kokoro

            _engine = Kokoro(str(model_path), str(voices_path))
            _engine_key = key
        return _engine


def reset_kokoro_engine() -> None:
    global _engine, _engine_key
    with _engine_lock:
        _engine = None
        _engine_key = None


def resolve_kokoro_voice(language: str, gender: str, voice: Optional[str] = None) -> Optional[tuple[str, str]]:
    """(kokoro lang, voice id) for a study language, or None when Kokoro has no voice for it (e.g. Korean)."""
    lang_key = (language or "en").strip().lower()
    if lang_key not in KOKORO_LANGS:
        return None
    settings = get_settings()
    kokoro_lang, female_field, male_field = KOKORO_LANGS[lang_key]
    if voice and str(voice).strip():
        return kokoro_lang, str(voice).strip()
    field = male_field if gender == "male" else female_field
    return kokoro_lang, str(getattr(settings, field, "") or "").strip()


def _float_to_wav_bytes(samples: Any, sample_rate: int) -> bytes:
    import numpy as np

    pcm = (np.clip(np.asarray(samples, dtype=np.float32), -1.0, 1.0) * 32767.0).astype("<i2").tobytes()
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm)
    return buf.getvalue()


_ja_g2p: Any = None


def _japanese_to_phonemes(text: str) -> str:
    """Japanese G2P with misaki (espeak alone reads kanji/katakana as 'Chinese letter' / 'Japanese letter')."""
    global _ja_g2p
    with _engine_lock:
        if _ja_g2p is None:
            import sys

            try:
                import mojimoji  # noqa: F401
            except ImportError:
                # mojimoji has no prebuilt wheel for every Python/Windows combo; misaki only uses it for
                # full/half-width conversion, which jaconv provides as well.
                import types

                import jaconv

                shim = types.ModuleType("mojimoji")
                shim.zen_to_han = lambda t, kana=True, digit=True, ascii=True: jaconv.z2h(
                    t, kana=kana, digit=digit, ascii=ascii
                )
                shim.han_to_zen = lambda t, kana=True, digit=True, ascii=True: jaconv.h2z(
                    t, kana=kana, digit=digit, ascii=ascii
                )
                sys.modules["mojimoji"] = shim
            from misaki import ja

            _ja_g2p = ja.JAG2P()
        result = _ja_g2p(text)
    # misaki의 JAG2P는 (발음 문자열, 낱말 정보) 쌍을 돌려준다. 음성 합성에는 발음 문자열만 넘겨야 한다.
    return result[0] if isinstance(result, tuple) else result


def _synthesize_sync(text: str, voice: str, lang: str, speed: float) -> bytes:
    engine = _load_engine()
    is_phonemes = False
    if lang == "ja":
        text = _japanese_to_phonemes(text)
        is_phonemes = True
    with _synth_lock:
        samples, sample_rate = engine.create(text, voice=voice, speed=speed, lang=lang, is_phonemes=is_phonemes)
    return _float_to_wav_bytes(samples, sample_rate)


async def synthesize_kokoro_wav(text: str, voice: str, lang: str, speed: float) -> bytes:
    """Run Kokoro in a worker thread so the event loop is not blocked."""
    return await asyncio.to_thread(_synthesize_sync, text, voice, lang, speed)
