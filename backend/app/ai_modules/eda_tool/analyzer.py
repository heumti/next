"""Statistical analyzer for main column and optional sub-column with interval & cumulative metrics."""
from collections import Counter
from typing import Any


def _to_float(val: Any) -> float | None:
    if val is None:
        return None
    s = str(val).strip()
    if not s:
        return None
    # Strip common numeric formatting (commas, %, currency symbols)
    cleaned = s.replace(",", "").replace("%", "").replace("₩", "").replace("$", "").strip()
    try:
        return float(cleaned)
    except ValueError:
        return None


def _round(v: float, digits: int = 4) -> float:
    return round(float(v), digits)


def analyze_columns(
    rows: list[dict[str, str]],
    column: str,
    *,
    sub_column: str | None = None,
    bucket_size: int = 10,
    selected_values: list[str] | None = None,
) -> dict[str, Any]:
    """Compute main-column counts/unit-averages and optional sub-column sum/mean/cumulative/interval stats.

    If `selected_values` is given, all main and sub statistics/graphs are computed strictly
    on rows whose `column` value is in `selected_values`, while `available_values` still
    lists every distinct value from the full dataset for interactive UI filtering.
    """
    if not rows:
        raise ValueError("분석할 데이터가 비어 있습니다.")

    unit = max(1, min(int(bucket_size or 10), 10000))

    # Full-dataset distinct value list for interactive selection UI
    all_counts = Counter(
        ((r.get(column) or "").strip() or "(빈값)") for r in rows
    )
    available_values = [{"label": k, "count": int(v)} for k, v in all_counts.most_common()]

    active_selection: list[str] | None = None
    if selected_values is not None:
        cleaned_sel = [str(v) for v in selected_values if str(v) in all_counts]
        if cleaned_sel:
            sel_set = set(cleaned_sel)
            active_selection = [k for k, _ in all_counts.most_common() if k in sel_set]
            rows = [r for r in rows if ((r.get(column) or "").strip() or "(빈값)") in sel_set]
            if not rows:
                raise ValueError("선택한 항목값에 해당하는 데이터가 없습니다.")

    total_rows = len(rows)

    # 1. Main column item counts
    counts = Counter()
    for r in rows:
        raw_val = (r.get(column) or "").strip()
        label = raw_val if raw_val else "(빈값)"
        counts[label] += 1

    sorted_items = counts.most_common()
    item_counts = [{"label": k, "count": int(v)} for k, v in sorted_items]
    distinct_count = len(sorted_items)
    count_values = [v for _, v in sorted_items]
    avg_count = _round(sum(count_values) / distinct_count) if distinct_count else 0.0
    max_item = sorted_items[0] if sorted_items else ("", 0)
    min_item = sorted_items[-1] if sorted_items else ("", 0)

    # 일정 단위별(bucket_size 행 단위) 항목 수 및 평균 개수
    unit_buckets: list[dict[str, Any]] = []
    for start in range(0, total_rows, unit):
        chunk = rows[start : start + unit]
        chunk_counter = Counter(
            ((r.get(column) or "").strip() or "(빈값)") for r in chunk
        )
        non_empty_count = sum(1 for r in chunk if (r.get(column) or "").strip())
        chunk_distinct = len(chunk_counter)
        avg_per_item = _round(len(chunk) / chunk_distinct) if chunk_distinct else 0.0
        unit_buckets.append(
            {
                "bucket": f"{start + 1}~{start + len(chunk)}",
                "row_count": len(chunk),
                "non_empty_count": non_empty_count,
                "distinct_count": chunk_distinct,
                "avg_count": avg_per_item,
            }
        )

    main_stats: dict[str, Any] = {
        "column": column,
        "total_rows": total_rows,
        "distinct_count": distinct_count,
        "avg_count": avg_count,
        "max_count": int(max_item[1]),
        "max_label": max_item[0],
        "min_count": int(min_item[1]),
        "min_label": min_item[0],
        "item_counts": item_counts[:50],  # top 50 for chart readability
        "all_item_count_total": distinct_count,
        "available_values": available_values[:100],
        "selected_values": active_selection if active_selection is not None else [v["label"] for v in available_values[:100]],
        "unit_size": unit,
        "unit_buckets": unit_buckets[:80],
    }

    # 2. Optional Sub Column stats
    sub_stats: dict[str, Any] | None = None
    sub_col = (sub_column or "").strip()
    if sub_col:
        numeric_vals: list[float] = []
        cumulative_series: list[dict[str, Any]] = []
        running_sum = 0.0

        # Group sub_column values by main column label
        group_map: dict[str, list[float]] = {}
        group_non_empty: Counter[str] = Counter()

        for idx, r in enumerate(rows, start=1):
            main_label = (r.get(column) or "").strip() or "(빈값)"
            raw_sub = (r.get(sub_col) or "").strip()
            if raw_sub:
                group_non_empty[main_label] += 1
            num = _to_float(raw_sub)
            if num is not None:
                numeric_vals.append(num)
                running_sum += num
                group_map.setdefault(main_label, []).append(num)
                cumulative_series.append(
                    {
                        "index": idx,
                        "label": f"#{idx}",
                        "value": _round(num),
                        "cumulative": _round(running_sum),
                    }
                )

        # Downsample cumulative series to <= 120 points for crisp SVG chart rendering
        if len(cumulative_series) > 120:
            step = max(1, len(cumulative_series) // 120)
            sampled = cumulative_series[::step]
            if sampled[-1] != cumulative_series[-1]:
                sampled.append(cumulative_series[-1])
            cumulative_series = sampled

        is_numeric = len(numeric_vals) > 0
        total_sub_count = len(numeric_vals) if is_numeric else sum(group_non_empty.values())
        total_sub_sum = _round(sum(numeric_vals)) if is_numeric else 0.0
        total_sub_mean = _round(sum(numeric_vals) / len(numeric_vals)) if is_numeric else 0.0

        # Grouped stats by main column (with cumulative across groups)
        grouped_by_main: list[dict[str, Any]] = []
        group_cum_sum = 0.0
        for label, _ in sorted_items[:40]:
            vals = group_map.get(label, [])
            cnt = len(vals) if is_numeric else int(group_non_empty.get(label, 0))
            s_val = _round(sum(vals)) if vals else 0.0
            m_val = _round(sum(vals) / len(vals)) if vals else 0.0
            group_cum_sum += s_val if is_numeric else cnt
            grouped_by_main.append(
                {
                    "label": label,
                    "count": cnt,
                    "sum": s_val,
                    "mean": m_val,
                    "cumulative": _round(group_cum_sum),
                }
            )

        # 일정 구간별(bucket_size 행 단위) sub column 평균개수, 평균값, 누계값
        interval_stats: list[dict[str, Any]] = []
        interval_cum_sum = 0.0
        interval_cum_count = 0
        for start in range(0, total_rows, unit):
            chunk = rows[start : start + unit]
            chunk_nums = [_to_float(r.get(sub_col)) for r in chunk]
            valid_nums = [v for v in chunk_nums if v is not None]
            non_empty_cnt = sum(1 for r in chunk if (r.get(sub_col) or "").strip())
            cnt = len(valid_nums) if is_numeric else non_empty_cnt
            chunk_distinct_main = len({((r.get(column) or "").strip() or "(빈값)") for r in chunk})
            avg_cnt = _round(cnt / chunk_distinct_main) if chunk_distinct_main else 0.0
            chunk_sum = _round(sum(valid_nums)) if valid_nums else 0.0
            chunk_mean = _round(sum(valid_nums) / len(valid_nums)) if valid_nums else 0.0
            interval_cum_sum += chunk_sum
            interval_cum_count += cnt
            interval_stats.append(
                {
                    "bucket": f"{start + 1}~{start + len(chunk)}",
                    "count": cnt,
                    "avg_count": avg_cnt,
                    "sum": chunk_sum,
                    "mean": chunk_mean,
                    "cumulative": _round(interval_cum_sum if is_numeric else interval_cum_count),
                }
            )

        sub_stats = {
            "column": sub_col,
            "is_numeric": is_numeric,
            "count": total_sub_count,
            "sum": total_sub_sum,
            "mean": total_sub_mean,
            "cumulative_final": _round(running_sum if is_numeric else total_sub_count),
            "grouped_by_main": grouped_by_main,
            "cumulative_series": cumulative_series,
            "interval_stats": interval_stats[:80],
        }

    return {
        "main": main_stats,
        "sub": sub_stats,
    }
