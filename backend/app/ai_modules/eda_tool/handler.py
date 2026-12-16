"""FastAPI service handler for EDA Tool (app-20)."""
import threading
import uuid
from typing import Any

from fastapi import HTTPException, status

from app.ai_modules.eda_tool.analyzer import analyze_columns
from app.ai_modules.eda_tool.parser import (
    MAX_PREVIEW_LINES,
    parse_tabular_file,
    rows_to_csv_text,
)
from app.ai_modules.eda_tool.splitter import generate_and_apply_split
from app.core.openai_client import get_openai_client

MAX_DATASETS_PER_USER = 60

# Per-user in-memory dataset store (isolated per user_id)
_USER_DATASETS: dict[int, dict[str, dict[str, Any]]] = {}
_STORE_LOCK = threading.Lock()


def _get_user_store(user_id: int) -> dict[str, dict[str, Any]]:
    with _STORE_LOCK:
        return _USER_DATASETS.setdefault(user_id, {})


def _summarize_dataset(ds: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": ds["id"],
        "filename": ds["filename"],
        "columns": ds["columns"],
        "row_count": len(ds["rows"]),
        "source": ds.get("source", "uploaded"),  # "uploaded" | "ai_split"
        "parent_filename": ds.get("parent_filename"),
    }


def _list_summaries(user_id: int) -> list[dict[str, Any]]:
    store = _get_user_store(user_id)
    with _STORE_LOCK:
        return [_summarize_dataset(ds) for ds in store.values()]


async def run_eda_tool(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for EDA Tool (app-20)."""
    action = str(payload.get("action") or "init").strip()
    ai_client = get_openai_client()
    store = _get_user_store(user_id)

    if action == "init":
        return {
            "datasets": _list_summaries(user_id),
            "provider": ai_client.provider,
            "model": ai_client.default_model,
        }

    if action == "load_files":
        files = payload.get("files") or []
        replace = bool(payload.get("replace", False))
        if not isinstance(files, list) or not files:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="불러올 CSV 또는 Excel(.xlsx) 파일을 선택해 주세요.",
            )

        loaded_items: list[dict[str, Any]] = []
        errors: list[str] = []

        if replace:
            with _STORE_LOCK:
                store.clear()

        for f in files:
            fname = str(f.get("filename") or "untitled.csv").strip()
            content_b64 = str(f.get("content_b64") or "").strip()
            if not content_b64:
                errors.append(f"{fname}: 파일 내용이 비어 있습니다.")
                continue
            try:
                columns, rows = parse_tabular_file(fname, content_b64)
            except Exception as exc:
                errors.append(f"{fname}: {exc}")
                continue
            if not columns:
                errors.append(f"{fname}: 유효한 헤더/데이터가 없습니다.")
                continue

            ds_id = uuid.uuid4().hex[:12]
            ds = {
                "id": ds_id,
                "filename": fname,
                "columns": columns,
                "rows": rows,
                "source": "uploaded",
                "parent_filename": None,
            }
            with _STORE_LOCK:
                if len(store) >= MAX_DATASETS_PER_USER:
                    oldest_key = next(iter(store))
                    del store[oldest_key]
                store[ds_id] = ds
            loaded_items.append(_summarize_dataset(ds))

        if not loaded_items and errors:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="파일을 불러오지 못했습니다: " + " / ".join(errors[:3]),
            )

        first_preview = None
        if loaded_items:
            first_ds = store.get(loaded_items[0]["id"])
            if first_ds:
                first_preview = {
                    **_summarize_dataset(first_ds),
                    "preview_rows": first_ds["rows"][:MAX_PREVIEW_LINES],
                    "preview_limit": MAX_PREVIEW_LINES,
                }

        return {
            "loaded": loaded_items,
            "errors": errors,
            "datasets": _list_summaries(user_id),
            "preview": first_preview,
        }

    if action == "get_preview":
        ds_id = str(payload.get("dataset_id") or "").strip()
        limit = max(1, min(int(payload.get("limit") or MAX_PREVIEW_LINES), MAX_PREVIEW_LINES))
        with _STORE_LOCK:
            ds = store.get(ds_id)
        if ds is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="선택한 파일을 찾을 수 없습니다.")
        return {
            "preview": {
                **_summarize_dataset(ds),
                "preview_rows": ds["rows"][:limit],
                "preview_limit": limit,
            }
        }

    if action == "analyze":
        ds_id = str(payload.get("dataset_id") or "").strip()
        column = str(payload.get("column") or "").strip()
        sub_column = str(payload.get("sub_column") or "").strip() or None
        bucket_size = int(payload.get("bucket_size") or 10)
        raw_selected = payload.get("selected_values")
        selected_values = (
            [str(v) for v in raw_selected]
            if isinstance(raw_selected, list) and len(raw_selected) > 0
            else None
        )

        with _STORE_LOCK:
            ds = store.get(ds_id)
        if ds is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="분석할 파일을 찾을 수 없습니다.")
        if column not in ds["columns"]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="유효한 기준 Column을 선택해 주세요.")
        if sub_column and sub_column not in ds["columns"]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="유효한 Sub Column을 선택해 주세요.")

        try:
            analysis = analyze_columns(
                ds["rows"],
                column,
                sub_column=sub_column,
                bucket_size=bucket_size,
                selected_values=selected_values,
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

        return {
            "dataset": _summarize_dataset(ds),
            "analysis": analysis,
        }

    if action == "ai_split":
        ds_id = str(payload.get("dataset_id") or "").strip()
        criteria = str(payload.get("criteria") or "").strip()
        with _STORE_LOCK:
            ds = store.get(ds_id)
        if ds is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="분리할 파일을 찾을 수 없습니다.")
        if not criteria:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="파일 분리 기준을 입력해 주세요.")

        try:
            split_result = await generate_and_apply_split(
                filename=ds["filename"],
                columns=ds["columns"],
                rows=ds["rows"],
                criteria=criteria,
                ai_client=ai_client,
            )
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"AI 파일 분리 실패: {exc}",
            ) from exc

        created_summaries: list[dict[str, Any]] = []
        for item in split_result["split_files"]:
            new_id = uuid.uuid4().hex[:12]
            new_ds = {
                "id": new_id,
                "filename": item["filename"],
                "columns": item["columns"],
                "rows": item["rows"],
                "source": "ai_split",
                "parent_filename": ds["filename"],
            }
            with _STORE_LOCK:
                if len(store) >= MAX_DATASETS_PER_USER:
                    oldest_key = next(iter(store))
                    del store[oldest_key]
                store[new_id] = new_ds
            created_summaries.append(_summarize_dataset(new_ds))

        return {
            "explanation": split_result["explanation"],
            "plan": split_result["plan"],
            "created_datasets": created_summaries,
            "datasets": _list_summaries(user_id),
            "provider": ai_client.provider,
            "model": ai_client.default_model,
        }

    if action == "download_dataset":
        ds_id = str(payload.get("dataset_id") or "").strip()
        with _STORE_LOCK:
            ds = store.get(ds_id)
        if ds is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="다운로드할 파일을 찾을 수 없습니다.")
        csv_text = rows_to_csv_text(ds["columns"], ds["rows"])
        out_name = ds["filename"] if ds["filename"].lower().endswith(".csv") else f"{ds['filename']}.csv"
        return {
            "filename": out_name,
            "content": csv_text,
        }

    if action == "remove_dataset":
        ds_id = str(payload.get("dataset_id") or "").strip()
        with _STORE_LOCK:
            store.pop(ds_id, None)
        return {"datasets": _list_summaries(user_id)}

    if action == "clear_datasets":
        with _STORE_LOCK:
            store.clear()
        return {"datasets": []}

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"지원하지 않는 action입니다: {action}",
    )
