"""FastAPI service handler for EDA Tool (app-20)."""
import base64
import threading
import uuid
from pathlib import Path
from typing import Any

from fastapi import HTTPException, status

from app.core.config import BACKEND_DIR

from app.ai_modules.eda_tool.analyzer import analyze_columns
from app.ai_modules.eda_tool.parser import (
    MAX_PREVIEW_LINES,
    parse_tabular_file,
    rows_to_csv_text,
)
from app.ai_modules.eda_tool.python_search import (
    execute_python_search,
    generate_python_search_with_ai,
)
from app.ai_modules.eda_tool.splitter import generate_and_apply_split
from app.ai_modules.eda_tool.time_detector import (
    DERIVED_TIME_SEC_COL,
    TIME_UNIT_OPTIONS,
    apply_time_seconds,
    detect_time_column_with_ai,
)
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
        "time_config": ds.get("time_config"),
    }


def _list_summaries(user_id: int) -> list[dict[str, Any]]:
    store = _get_user_store(user_id)
    with _STORE_LOCK:
        return [_summarize_dataset(ds) for ds in store.values()]


def _resolve_sample_dir() -> Path:
    return BACKEND_DIR.parent


def _list_sample_csv_files() -> list[dict[str, Any]]:
    """Return allow-listed eda*.csv sample files in the project root."""
    sample_dir = _resolve_sample_dir()
    if not sample_dir.exists():
        return []
    found: list[dict[str, Any]] = []
    for p in sorted(sample_dir.iterdir(), key=lambda x: x.name.lower()):
        if p.is_file() and p.name.lower().startswith("eda") and p.suffix.lower() == ".csv":
            found.append(
                {
                    "filename": p.name,
                    "size_bytes": p.stat().st_size,
                }
            )
    return found


async def run_eda_tool(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for EDA Tool (app-20)."""
    action = str(payload.get("action") or "init").strip()
    ai_client = get_openai_client()
    store = _get_user_store(user_id)

    if action == "init":
        return {
            "datasets": _list_summaries(user_id),
            "sample_files": _list_sample_csv_files(),
            "provider": ai_client.provider,
            "model": ai_client.default_model,
            "time_unit_options": TIME_UNIT_OPTIONS,
        }

    if action == "load_sample":
        available = {item["filename"]: item for item in _list_sample_csv_files()}
        if not available:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="프로젝트 루트에 eda*.csv 예시 파일이 없습니다.",
            )
        req_name = str(payload.get("filename") or "").strip()
        if req_name:
            if req_name not in available:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"허용되지 않거나 찾을 수 없는 예시 파일입니다: {req_name}",
                )
            targets = [req_name]
        else:
            targets = list(available.keys())

        sample_dir = _resolve_sample_dir()
        loaded_items: list[dict[str, Any]] = []
        errors: list[str] = []
        for fname in targets:
            fpath = sample_dir / fname
            try:
                raw_bytes = fpath.read_bytes()
                content_b64 = base64.b64encode(raw_bytes).decode("ascii")
                columns, rows = parse_tabular_file(fname, content_b64)
            except Exception as exc:
                errors.append(f"{fname}: {exc}")
                continue
            if not columns:
                errors.append(f"{fname}: 유효한 헤더/데이터가 없습니다.")
                continue

            detected = await detect_time_column_with_ai(
                filename=fname,
                columns=columns,
                rows=rows,
                ai_client=ai_client,
            )
            time_config = apply_time_seconds(
                columns,
                rows,
                time_column=detected.get("column") if detected.get("has_time") else None,
                time_unit=str(detected.get("unit") or "s"),
                detected_by=str(detected.get("detected_by") or "none"),
                reason=str(detected.get("reason") or ""),
            )
            ds_id = uuid.uuid4().hex[:12]
            ds = {
                "id": ds_id,
                "filename": fname,
                "columns": columns,
                "rows": rows,
                "source": "sample",
                "parent_filename": None,
                "column_value_cache": {},
                "time_config": time_config,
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
                detail="예시 파일을 불러오지 못했습니다: " + " / ".join(errors[:3]),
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
            "sample_files": _list_sample_csv_files(),
            "preview": first_preview,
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

            # Analyze top 100 lines with AI Model API to detect Time column & convert to seconds
            detected = await detect_time_column_with_ai(
                filename=fname,
                columns=columns,
                rows=rows,
                ai_client=ai_client,
            )
            time_config = apply_time_seconds(
                columns,
                rows,
                time_column=detected.get("column") if detected.get("has_time") else None,
                time_unit=str(detected.get("unit") or "s"),
                detected_by=str(detected.get("detected_by") or "none"),
                reason=str(detected.get("reason") or ""),
            )

            ds_id = uuid.uuid4().hex[:12]
            ds = {
                "id": ds_id,
                "filename": fname,
                "columns": columns,
                "rows": rows,
                "source": "uploaded",
                "parent_filename": None,
                "column_value_cache": {},
                "time_config": time_config,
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

    if action == "get_column_values":
        from collections import Counter

        ds_id = str(payload.get("dataset_id") or "").strip()
        column = str(payload.get("column") or "").strip()
        chunk_size = max(100, min(int(payload.get("chunk_size") or 5000), 50000))
        with _STORE_LOCK:
            ds = store.get(ds_id)
        if ds is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="선택한 파일을 찾을 수 없습니다.")
        if column not in ds["columns"]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="유효한 기준 Column을 선택해 주세요.")

        cache: dict[str, dict[str, Any]] = ds.setdefault("column_value_cache", {})
        if column in cache:
            return {**cache[column], "cached": True}

        # Read rows in chunks and aggregate element counts into memory cache
        counts: Counter[str] = Counter()
        rows = ds["rows"]
        total_rows = len(rows)
        chunks_processed = 0
        for start in range(0, total_rows, chunk_size):
            chunk = rows[start : start + chunk_size]
            counts.update(((r.get(column) or "").strip() or "(빈값)") for r in chunk)
            chunks_processed += 1

        values = [{"label": k, "count": int(v)} for k, v in counts.most_common(200)]
        entry = {
            "column": column,
            "total_rows": total_rows,
            "total_distinct": len(counts),
            "chunks_processed": chunks_processed,
            "values": values,
        }
        cache[column] = entry
        return {**entry, "cached": False}

    if action == "update_time_config":
        ds_id = str(payload.get("dataset_id") or "").strip()
        time_column = str(payload.get("time_column") or "").strip() or None
        time_unit = str(payload.get("time_unit") or "s").strip().lower()
        with _STORE_LOCK:
            ds = store.get(ds_id)
        if ds is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="대상 파일을 찾을 수 없습니다.")
        if time_column and time_column not in ds["columns"]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="유효한 Time Column을 선택해 주세요.")

        time_config = apply_time_seconds(
            ds["columns"],
            ds["rows"],
            time_column=time_column,
            time_unit=time_unit,
            detected_by="manual",
            reason=(
                f"사용자 설정: '{time_column}' ({time_unit}) 기준으로 초 정보({DERIVED_TIME_SEC_COL})를 업데이트했습니다."
                if time_column
                else "사용자가 시간 컬럼 설정을 해제했습니다."
            ),
        )
        ds["time_config"] = time_config
        ds.setdefault("column_value_cache", {}).pop(DERIVED_TIME_SEC_COL, None)

        return {
            "dataset": _summarize_dataset(ds),
            "datasets": _list_summaries(user_id),
            "preview": {
                **_summarize_dataset(ds),
                "preview_rows": ds["rows"][:MAX_PREVIEW_LINES],
                "preview_limit": MAX_PREVIEW_LINES,
            },
        }

    if action == "analyze":
        ds_id = str(payload.get("dataset_id") or "").strip()
        column = str(payload.get("column") or "").strip()
        sub_column = str(payload.get("sub_column") or "").strip() or None
        value_column = str(payload.get("value_column") or "").strip() or None
        try:
            bucket_size = float(payload.get("bucket_size") or 10)
        except (TypeError, ValueError):
            bucket_size = 10.0
        raw_selected = payload.get("selected_values")
        selected_values = (
            [str(v) for v in raw_selected]
            if isinstance(raw_selected, list) and len(raw_selected) > 0
            else None
        )
        raw_sub_selected = payload.get("sub_selected_values")
        sub_selected_values = (
            [str(v) for v in raw_sub_selected]
            if isinstance(raw_sub_selected, list) and len(raw_sub_selected) > 0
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
        if value_column and value_column not in ds["columns"]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="유효한 집계 값 Column을 선택해 주세요.")

        tc = ds.get("time_config") or {}
        active_time_sec_col = (
            DERIVED_TIME_SEC_COL
            if tc.get("enabled") and DERIVED_TIME_SEC_COL in ds["columns"]
            else None
        )

        try:
            analysis = analyze_columns(
                ds["rows"],
                column,
                sub_column=sub_column,
                bucket_size=bucket_size,
                selected_values=selected_values,
                sub_selected_values=sub_selected_values,
                value_column=value_column,
                time_sec_column=active_time_sec_col,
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
        parent_tc = ds.get("time_config") or {}
        for item in split_result["split_files"]:
            new_id = uuid.uuid4().hex[:12]
            item_cols = list(item["columns"])
            item_rows = item["rows"]
            child_tc = apply_time_seconds(
                item_cols,
                item_rows,
                time_column=parent_tc.get("column") if parent_tc.get("enabled") else None,
                time_unit=str(parent_tc.get("unit") or "s"),
                detected_by=str(parent_tc.get("detected_by") or "none"),
                reason=str(parent_tc.get("reason") or ""),
            )
            new_ds = {
                "id": new_id,
                "filename": item["filename"],
                "columns": item_cols,
                "rows": item_rows,
                "source": "ai_split",
                "parent_filename": ds["filename"],
                "column_value_cache": {},
                "time_config": child_tc,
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

    if action == "ai_analyze_search":
        ds_id = str(payload.get("dataset_id") or "").strip()
        query = str(payload.get("query") or "").strip()
        max_rows = int(payload.get("max_rows") or 500)
        save_as_dataset = bool(payload.get("save_as_dataset", False))
        with _STORE_LOCK:
            ds = store.get(ds_id)
        if ds is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="분석할 파일을 찾을 수 없습니다.")
        if not query:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="AI 분석 및 검색 조건을 입력해 주세요.")

        try:
            gen = await generate_python_search_with_ai(
                filename=ds["filename"],
                columns=ds["columns"],
                rows=ds["rows"],
                query=query,
                ai_client=ai_client,
            )
            exec_res = execute_python_search(
                gen["code"],
                ds["rows"],
                ds["columns"],
                max_rows=max_rows,
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"AI 파일 분석 실행 실패: {exc}",
            ) from exc

        created_summary = None
        if save_as_dataset and exec_res["all_matched_rows"]:
            new_id = uuid.uuid4().hex[:12]
            stem = ds["filename"].rsplit(".", 1)[0]
            new_cols = list(exec_res["columns"])
            new_rows = exec_res["all_matched_rows"]
            parent_tc = ds.get("time_config") or {}
            child_tc = apply_time_seconds(
                new_cols,
                new_rows,
                time_column=parent_tc.get("column") if parent_tc.get("enabled") else None,
                time_unit=str(parent_tc.get("unit") or "s"),
                detected_by=str(parent_tc.get("detected_by") or "none"),
                reason=str(parent_tc.get("reason") or ""),
            )
            new_ds = {
                "id": new_id,
                "filename": f"{stem}_search_{new_id[:4]}.csv",
                "columns": new_cols,
                "rows": new_rows,
                "source": "python_search",
                "parent_filename": ds["filename"],
                "column_value_cache": {},
                "time_config": child_tc,
            }
            with _STORE_LOCK:
                if len(store) >= MAX_DATASETS_PER_USER:
                    oldest_key = next(iter(store))
                    del store[oldest_key]
                store[new_id] = new_ds
            created_summary = _summarize_dataset(new_ds)

        exec_res.pop("all_matched_rows", None)
        return {
            "explanation": gen["explanation"],
            "search": exec_res,
            "created_dataset": created_summary,
            "datasets": _list_summaries(user_id),
            "provider": ai_client.provider,
            "model": ai_client.default_model,
        }

    if action == "python_search":
        ds_id = str(payload.get("dataset_id") or "").strip()
        code = str(payload.get("code") or "").strip()
        max_rows = int(payload.get("max_rows") or 500)
        save_as_dataset = bool(payload.get("save_as_dataset", False))
        with _STORE_LOCK:
            ds = store.get(ds_id)
        if ds is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="검색할 파일을 찾을 수 없습니다.")
        if not code:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="실행할 Python 코드를 입력해 주세요.")

        try:
            exec_res = execute_python_search(
                code,
                ds["rows"],
                ds["columns"],
                max_rows=max_rows,
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

        created_summary = None
        if save_as_dataset and exec_res["all_matched_rows"]:
            new_id = uuid.uuid4().hex[:12]
            stem = ds["filename"].rsplit(".", 1)[0]
            new_cols = list(exec_res["columns"])
            new_rows = exec_res["all_matched_rows"]
            parent_tc = ds.get("time_config") or {}
            child_tc = apply_time_seconds(
                new_cols,
                new_rows,
                time_column=parent_tc.get("column") if parent_tc.get("enabled") else None,
                time_unit=str(parent_tc.get("unit") or "s"),
                detected_by=str(parent_tc.get("detected_by") or "none"),
                reason=str(parent_tc.get("reason") or ""),
            )
            new_ds = {
                "id": new_id,
                "filename": f"{stem}_pysearch_{new_id[:4]}.csv",
                "columns": new_cols,
                "rows": new_rows,
                "source": "python_search",
                "parent_filename": ds["filename"],
                "column_value_cache": {},
                "time_config": child_tc,
            }
            with _STORE_LOCK:
                if len(store) >= MAX_DATASETS_PER_USER:
                    oldest_key = next(iter(store))
                    del store[oldest_key]
                store[new_id] = new_ds
            created_summary = _summarize_dataset(new_ds)

        exec_res.pop("all_matched_rows", None)
        return {
            "search": exec_res,
            "created_dataset": created_summary,
            "datasets": _list_summaries(user_id),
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
