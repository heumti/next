import json
import math
import re
from pathlib import Path
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.ai_modules.picture_diary.crypto import (
    DiaryDecryptionError,
    decrypt_diary_payload,
    encrypt_diary_payload,
)
from app.ai_modules.picture_diary.db import DiaryEntryIndex

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def split_diary_paragraphs(content: str) -> list[str]:
    """Split diary text into paragraph units so each paragraph receives its own embedding vector.

    - Prefers blank-line separated paragraphs (`\\n\\s*\\n+`).
    - If there are no blank lines but multiple lines (2+ lines), splits by non-empty lines so
      every newly written line/paragraph is embedded individually.
    """
    raw = (content or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not raw:
        return []

    blank_parts = [p.strip() for p in re.split(r"\n\s*\n+", raw) if p.strip()]
    if len(blank_parts) >= 2:
        return blank_parts

    line_parts = [ln.strip() for ln in raw.split("\n") if ln.strip()]
    return line_parts if line_parts else [raw]


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Compute cosine similarity between two embedding vectors (0.0 on dim mismatch or zero norm)."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = 0.0
    na = 0.0
    nb = 0.0
    for a, b in zip(vec_a, vec_b):
        fa = float(a)
        fb = float(b)
        dot += fa * fb
        na += fa * fa
        nb += fb * fb
    if na <= 1e-12 or nb <= 1e-12:
        return 0.0
    return dot / (math.sqrt(na) * math.sqrt(nb))


def normalize_entry_date(raw_date: Optional[str], fallback_date: str) -> str:
    val = (raw_date or "").strip()
    if _DATE_RE.match(val):
        return val
    return fallback_date


def validate_and_prepare_storage_dir(raw_dir: str) -> Path:
    """Validate local directory path and create it if it does not yet exist."""
    cleaned = (raw_dir or "").strip()
    if not cleaned:
        raise ValueError("로컬 저장 위치(디렉터리 경로)를 입력해 주세요.")
    path = Path(cleaned).expanduser()
    if not path.is_absolute():
        # Resolve relative paths cleanly under current workspace root
        workspace_root = Path(__file__).resolve().parents[4]
        path = (workspace_root / path).resolve()
    else:
        path = path.resolve()

    if path.exists() and not path.is_dir():
        raise ValueError("지정한 경로는 디렉터리가 아닙니다. 폴더 경로를 입력해 주세요.")
    try:
        path.mkdir(parents=True, exist_ok=True)
    except Exception as exc:
        raise ValueError(f"로컬 저장 디렉터리를 생성할 수 없습니다: {exc}") from exc
    return path


def save_diary_to_local_dir(
    *,
    storage_dir: Path,
    entry_id: str,
    entry_date: str,
    diary_payload: dict[str, Any],
    password: str,
    embeddings_payload: dict[str, Any],
) -> tuple[Path, Path]:
    """Save encrypted diary (`.diary.enc`) and unencrypted paragraph embeddings (`.embeddings.json`) under YYYY/MM."""
    year = entry_date[:4]
    month = entry_date[5:7]
    month_dir = storage_dir / year / month
    month_dir.mkdir(parents=True, exist_ok=True)

    enc_path = month_dir / f"{entry_id}.diary.enc"
    emb_path = month_dir / f"{entry_id}.embeddings.json"

    encrypted_bytes = encrypt_diary_payload(diary_payload, password)
    enc_path.write_bytes(encrypted_bytes)

    # Embedding vectors are intentionally stored UNENCRYPTED as plain JSON
    emb_path.write_text(
        json.dumps(embeddings_payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return enc_path, emb_path


def load_user_embedding_records(
    db: Session,
    user_id: int,
    storage_dir: Optional[str] = None,
) -> list[dict[str, Any]]:
    """Collect all unencrypted embedding records belonging to user_id (DB index + local YYYY/MM scan)."""
    by_id: dict[str, dict[str, Any]] = {}

    rows = (
        db.query(DiaryEntryIndex)
        .filter(DiaryEntryIndex.user_id == user_id)
        .order_by(DiaryEntryIndex.entry_date.desc(), DiaryEntryIndex.updated_at.desc())
        .all()
    )
    for row in rows:
        emb_path = Path(row.embedding_file_path)
        enc_path = Path(row.encrypted_file_path)
        if not emb_path.exists():
            continue
        try:
            emb_data = json.loads(emb_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        by_id[row.id] = {
            "entry_id": row.id,
            "entry_date": row.entry_date,
            "year": row.year,
            "month": row.month,
            "weather": row.weather,
            "encrypted_file_path": str(enc_path),
            "embedding_file_path": str(emb_path),
            "embedding_provider": emb_data.get("embedding_provider") or row.embedding_provider,
            "embedding_model": emb_data.get("embedding_model") or row.embedding_model,
            "paragraphs": emb_data.get("paragraphs") or [],
        }

    # Also scan configured local storage directory in case files exist across DB resets
    if storage_dir:
        root = Path(storage_dir).expanduser()
        if root.exists() and root.is_dir():
            for emb_path in root.glob("*/*/*.embeddings.json"):
                try:
                    emb_data = json.loads(emb_path.read_text(encoding="utf-8"))
                except Exception:
                    continue
                if int(emb_data.get("user_id") or -1) != int(user_id):
                    continue
                eid = str(emb_data.get("entry_id") or emb_path.name.replace(".embeddings.json", ""))
                if eid in by_id:
                    continue
                enc_path = emb_path.with_name(f"{eid}.diary.enc")
                edate = str(emb_data.get("entry_date") or "")
                by_id[eid] = {
                    "entry_id": eid,
                    "entry_date": edate,
                    "year": edate[:4] if len(edate) >= 4 else emb_path.parent.parent.name,
                    "month": edate[5:7] if len(edate) >= 7 else emb_path.parent.name,
                    "weather": str(emb_data.get("weather") or ""),
                    "encrypted_file_path": str(enc_path),
                    "embedding_file_path": str(emb_path),
                    "embedding_provider": emb_data.get("embedding_provider") or "openai",
                    "embedding_model": emb_data.get("embedding_model") or "",
                    "paragraphs": emb_data.get("paragraphs") or [],
                }

    return list(by_id.values())


def try_decrypt_entry_file(enc_path_str: str, password: Optional[str]) -> tuple[Optional[dict[str, Any]], bool]:
    """Attempt to decrypt a local `.diary.enc` file; returns (payload_or_none, is_locked)."""
    if not (password or "").strip():
        return None, True
    p = Path(enc_path_str)
    if not p.exists():
        return None, True
    try:
        data = decrypt_diary_payload(p.read_bytes(), password)
        return data, False
    except DiaryDecryptionError:
        return None, True
    except Exception:
        return None, True


def filter_records_by_password(
    records: list[dict[str, Any]],
    password: Optional[str],
) -> tuple[list[tuple[dict[str, Any], dict[str, Any]]], int]:
    """Return ONLY records whose `.diary.enc` decrypts with `password`, plus hidden count."""
    if not records:
        return [], 0
    if not (password or "").strip():
        return [], len(records)

    unlocked: list[tuple[dict[str, Any], dict[str, Any]]] = []
    hidden_count = 0
    for rec in records:
        decrypted, locked = try_decrypt_entry_file(rec["encrypted_file_path"], password)
        if not locked and decrypted is not None:
            unlocked.append((rec, decrypted))
        else:
            hidden_count += 1
    return unlocked, hidden_count


def rank_similar_diaries(
    *,
    query_vectors: list[list[float]],
    query_paragraphs: list[str],
    stored_records: list[dict[str, Any]],
    password: Optional[str] = None,
    exclude_entry_id: Optional[str] = None,
    active_paragraph_index: Optional[int] = None,
    top_k: int = 6,
    min_score: float = 0.08,
) -> list[dict[str, Any]]:
    """Compare query paragraph vectors ONLY against stored diaries decryptable with `password`."""
    if not query_vectors or not stored_records or not (password or "").strip():
        return []

    active_idx = (
        active_paragraph_index
        if isinstance(active_paragraph_index, int) and 0 <= active_paragraph_index < len(query_vectors)
        else len(query_vectors) - 1
    )

    scored: list[dict[str, Any]] = []
    for rec in stored_records:
        if exclude_entry_id and rec["entry_id"] == exclude_entry_id:
            continue
        stored_paras = rec.get("paragraphs") or []
        if not stored_paras:
            continue

        # Enforce strict password isolation: skip diaries encrypted with a different password
        decrypted, locked = try_decrypt_entry_file(rec["encrypted_file_path"], password)
        if locked or decrypted is None:
            continue

        best_score = -1.0
        best_q_idx = 0
        best_s_idx = 0
        active_para_best = -1.0

        for qi, qv in enumerate(query_vectors):
            for sp in stored_paras:
                sv = sp.get("vector") or []
                sim = cosine_similarity(qv, sv)
                if qi == active_idx and sim > active_para_best:
                    active_para_best = sim
                if sim > best_score:
                    best_score = sim
                    best_q_idx = qi
                    best_s_idx = int(sp.get("index", 0))

        if best_score < min_score:
            continue

        # Sort primarily by highest similarity, with gentle priority for what matches the currently-edited paragraph
        rank_score = best_score * 0.8 + max(0.0, active_para_best) * 0.2
        scored.append(
            {
                "record": rec,
                "decrypted": decrypted,
                "similarity": round(best_score, 4),
                "active_similarity": round(max(0.0, active_para_best), 4),
                "rank_score": rank_score,
                "matched_query_index": best_q_idx,
                "matched_stored_index": best_s_idx,
                "matched_query_preview": (
                    query_paragraphs[best_q_idx][:60] if best_q_idx < len(query_paragraphs) else ""
                ),
            }
        )

    scored.sort(key=lambda item: (item["rank_score"], item["similarity"]), reverse=True)

    results: list[dict[str, Any]] = []
    for item in scored[:top_k]:
        rec = item["record"]
        decrypted = item["decrypted"]
        title = str(decrypted.get("title") or "").strip()
        stored_text_paras = split_diary_paragraphs(str(decrypted.get("content") or ""))
        s_idx = item["matched_stored_index"]
        if 0 <= s_idx < len(stored_text_paras):
            matched_excerpt = stored_text_paras[s_idx][:140]
        elif stored_text_paras:
            matched_excerpt = stored_text_paras[0][:140]
        else:
            matched_excerpt = ""
        image_url = decrypted.get("image_url")

        results.append(
            {
                "entry_id": rec["entry_id"],
                "entry_date": rec["entry_date"],
                "year": rec["year"],
                "month": rec["month"],
                "weather": rec["weather"],
                "title": title or f"{rec['entry_date']} 그림일기",
                "matched_excerpt": matched_excerpt,
                "matched_paragraph_index": item["matched_stored_index"],
                "matched_query_index": item["matched_query_index"],
                "matched_query_preview": item["matched_query_preview"],
                "paragraph_count": len(rec.get("paragraphs") or []),
                "similarity": item["similarity"],
                "similarity_percent": round(item["similarity"] * 100, 1),
                "image_url": image_url,
                "locked": False,
            }
        )

    return results
