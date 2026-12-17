"""Unit and integration tests for EDA Tool (app-20) in OPENAI_MOCK_MODE."""
import base64
import io
import os

os.environ["OPENAI_MOCK_MODE"] = "true"

import openpyxl
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app


def _admin_headers(client: TestClient) -> dict[str, str]:
    settings = get_settings()
    resp = client.post(
        "/api/auth/login",
        json={"username": settings.ADMIN_USERNAME, "password": settings.ADMIN_PASSWORD},
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _make_xlsx_b64(headers: list[str], rows: list[list[object]]) -> str:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(headers)
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    wb.close()
    return base64.b64encode(buf.getvalue()).decode("ascii")


def test_eda_tool_csv_excel_preview_analysis_and_ai_split():
    with TestClient(app) as client:
        headers = _admin_headers(client)

        # 1. Load a 120-row CSV and verify 100-line preview cap
        csv_lines = ["region,amount,status"]
        for i in range(1, 121):
            region = "Seoul" if i % 3 != 0 else "Busan"
            amount = 100 * (1 if i % 2 else 2)
            csv_lines.append(f"{region},{amount},OK")
        csv_b64 = base64.b64encode("\n".join(csv_lines).encode("utf-8")).decode("ascii")

        xlsx_b64 = _make_xlsx_b64(
            ["category", "price"],
            [["A", 10], ["A", 30], ["B", 20], ["B", 40]],
        )

        load_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "load_files",
                "replace": True,
                "files": [
                    {"filename": "sales.csv", "content_b64": csv_b64},
                    {"filename": "items.xlsx", "content_b64": xlsx_b64},
                ],
            },
            headers=headers,
        )
        assert load_res.status_code == 200, load_res.text
        load_data = load_res.json()["result"]
        assert len(load_data["loaded"]) == 2
        assert load_data["preview"]["row_count"] == 120
        assert len(load_data["preview"]["preview_rows"]) == 100

        csv_id = load_data["loaded"][0]["id"]
        xlsx_id = load_data["loaded"][1]["id"]

        # 1-b. Fetch distinct elements in chunks & verify in-memory cache hit on repeat call
        vals_res = client.post(
            "/api/ai-apps/app-20/run",
            json={"action": "get_column_values", "dataset_id": xlsx_id, "column": "category", "chunk_size": 2},
            headers=headers,
        )
        assert vals_res.status_code == 200, vals_res.text
        vals_body = vals_res.json()["result"]
        assert vals_body["cached"] is False
        assert vals_body["chunks_processed"] == 1 or vals_body["chunks_processed"] == 2
        assert {v["label"]: v["count"] for v in vals_body["values"]} == {"A": 2, "B": 2}

        vals_res2 = client.post(
            "/api/ai-apps/app-20/run",
            json={"action": "get_column_values", "dataset_id": xlsx_id, "column": "category", "chunk_size": 2},
            headers=headers,
        )
        assert vals_res2.status_code == 200
        assert vals_res2.json()["result"]["cached"] is True

        # 2. Analyze Excel dataset with main + sub column
        ana_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "analyze",
                "dataset_id": xlsx_id,
                "column": "category",
                "sub_column": "price",
                "bucket_size": 2,
            },
            headers=headers,
        )
        assert ana_res.status_code == 200, ana_res.text
        ana = ana_res.json()["result"]["analysis"]
        assert ana["main"]["distinct_count"] == 2
        assert ana["main"]["avg_count"] == 2.0
        assert ana["main"]["max_count"] == 2
        assert ana["main"]["min_count"] == 2
        assert len(ana["main"]["unit_buckets"]) == 2

        assert ana["sub"]["is_numeric"] is True
        assert ana["sub"]["count"] == 4
        assert ana["sub"]["sum"] == 100.0
        assert ana["sub"]["mean"] == 25.0
        assert ana["sub"]["cumulative_final"] == 100.0
        assert len(ana["sub"]["interval_stats"]) == 2
        assert ana["sub"]["interval_stats"][0]["sum"] == 40.0
        assert ana["sub"]["interval_stats"][1]["cumulative"] == 100.0
        assert len(ana["main"]["available_values"]) == 2

        # 2-b. Filter analysis to only category == 'A' -> both main & sub stats reflect only 'A'
        ana_a = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "analyze",
                "dataset_id": xlsx_id,
                "column": "category",
                "sub_column": "price",
                "bucket_size": 2,
                "selected_values": ["A"],
            },
            headers=headers,
        )
        assert ana_a.status_code == 200, ana_a.text
        ana_a_data = ana_a.json()["result"]["analysis"]
        assert ana_a_data["main"]["total_rows"] == 2
        assert ana_a_data["main"]["selected_values"] == ["A"]
        assert len(ana_a_data["main"]["available_values"]) == 2
        assert ana_a_data["sub"]["count"] == 2
        assert ana_a_data["sub"]["distinct_count"] == 2
        assert ana_a_data["sub"]["filter_column"] == "category"
        assert ana_a_data["sub"]["filter_label"] == "A"
        assert ana_a_data["sub"]["is_filtered"] is True
        assert ana_a_data["sub"]["filtered_row_count"] == 2
        assert len(ana_a_data["sub"]["item_counts"]) == 2
        assert ana_a_data["sub"]["interval_stats"][0]["count"] == 2
        assert ana_a_data["sub"]["sum"] == 40.0
        assert ana_a_data["sub"]["mean"] == 20.0
        assert ana_a_data["sub"]["cumulative_final"] == 40.0
        fp = ana_a_data["filtered_preview"]
        assert fp["total_rows"] == 2
        assert fp["shown_rows"] == 2
        assert fp["limit"] == 100
        assert all(r["category"] == "A" for r in fp["rows"])

        # 2-c. Verify filtered_preview caps at 100 lines on 120-row CSV
        ana_csv = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "analyze",
                "dataset_id": csv_id,
                "column": "region",
                "sub_column": "amount",
                "bucket_size": 10,
            },
            headers=headers,
        )
        assert ana_csv.status_code == 200, ana_csv.text
        fp_csv = ana_csv.json()["result"]["analysis"]["filtered_preview"]
        assert fp_csv["total_rows"] == 120
        assert fp_csv["shown_rows"] == 100
        assert len(fp_csv["rows"]) == 100

        # 3. AI Split CSV by region -> produces Seoul & Busan virtual CSV datasets
        split_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "ai_split",
                "dataset_id": csv_id,
                "criteria": "region 컬럼 기준으로 파일 분리",
            },
            headers=headers,
        )
        assert split_res.status_code == 200, split_res.text
        split_data = split_res.json()["result"]
        created = split_data["created_datasets"]
        assert len(created) == 2
        assert sum(d["row_count"] for d in created) == 120

        # 4. Immediately analyze one of the AI-split CSV files just like a loaded file
        split_first_id = created[0]["id"]
        split_ana = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "analyze",
                "dataset_id": split_first_id,
                "column": "region",
                "sub_column": "amount",
                "bucket_size": 10,
            },
            headers=headers,
        )
        assert split_ana.status_code == 200, split_ana.text
        assert split_ana.json()["result"]["analysis"]["main"]["distinct_count"] == 1

        # 5. Download split CSV
        dl_res = client.post(
            "/api/ai-apps/app-20/run",
            json={"action": "download_dataset", "dataset_id": split_first_id},
            headers=headers,
        )
        assert dl_res.status_code == 200, dl_res.text
        assert dl_res.json()["result"]["filename"].endswith(".csv")
        assert "region,amount,status" in dl_res.json()["result"]["content"]


def test_eda_tool_time_detection_and_manual_unit_update():
    """Verify automatic Time column detection on load, seconds derivation, manual override, and time-bucket analysis."""
    os.environ["OPENAI_MOCK_MODE"] = "true"
    with TestClient(app) as client:
        headers = _admin_headers(client)

        csv_lines = [
            "timestamp,elapsed_ms,cell_id,event_id",
            "2026-12-17 10:00:00.000,0,PCI_1,E1",
            "2026-12-17 10:00:04.500,4500,PCI_1,E2",
            "2026-12-17 10:00:12.000,12000,PCI_2,E1",
            "2026-12-17 10:00:25.000,25000,PCI_1,E3",
        ]
        csv_b64 = base64.b64encode("\n".join(csv_lines).encode("utf-8")).decode("ascii")

        load_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "load_files",
                "replace": True,
                "files": [{"filename": "nr_log.csv", "content_b64": csv_b64}],
            },
            headers=headers,
        )
        assert load_res.status_code == 200, load_res.text
        body = load_res.json()["result"]
        ds = body["loaded"][0]
        tc = ds["time_config"]
        assert tc["enabled"] is True
        assert tc["column"] == "timestamp"
        assert tc["unit"] == "datetime"
        assert tc["duration_sec"] == 25.0
        assert "time_sec" in ds["columns"]

        # Preview rows carry auto-derived time_sec
        pv_rows = body["preview"]["preview_rows"]
        assert [r["time_sec"] for r in pv_rows] == ["0", "4.5", "12", "25"]

        # Analyze uses 10s time buckets for PCI_1
        ana_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "analyze",
                "dataset_id": ds["id"],
                "column": "cell_id",
                "sub_column": "event_id",
                "bucket_size": 10,
                "selected_values": ["PCI_1"],
            },
            headers=headers,
        )
        assert ana_res.status_code == 200, ana_res.text
        sub = ana_res.json()["result"]["analysis"]["sub"]
        assert sub["interval_mode"] == "time_sec"
        assert sub["interval_unit_label"] == "10초"
        # 0~10s has 2 rows (0s, 4.5s), 10~20s has 0 rows, 20~30s has 1 row (25s)
        assert [b["count"] for b in sub["interval_stats"]] == [2, 0, 1]
        assert len(sub["available_values"]) == 3

        # Sub Column filter (event_id == 'E2') + specific Value Column (elapsed_ms) count/sum/mean
        sub_flt_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "analyze",
                "dataset_id": ds["id"],
                "column": "cell_id",
                "sub_column": "event_id",
                "value_column": "elapsed_ms",
                "bucket_size": 10,
                "selected_values": ["PCI_1"],
                "sub_selected_values": ["E2"],
            },
            headers=headers,
        )
        assert sub_flt_res.status_code == 200, sub_flt_res.text
        sub_flt = sub_flt_res.json()["result"]["analysis"]["sub"]
        assert sub_flt["is_sub_filtered"] is True
        assert sub_flt["sub_filter_label"] == "E2"
        assert sub_flt["metric_column"] == "elapsed_ms"
        assert sub_flt["count"] == 1
        assert sub_flt["sum"] == 4500.0
        assert sub_flt["mean"] == 4500.0
        assert sub_flt_res.json()["result"]["analysis"]["filtered_preview"]["total_rows"] == 1

        # Manual override: switch time column to elapsed_ms with unit 'ms'
        upd_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "update_time_config",
                "dataset_id": ds["id"],
                "time_column": "elapsed_ms",
                "time_unit": "ms",
            },
            headers=headers,
        )
        assert upd_res.status_code == 200, upd_res.text
        upd_body = upd_res.json()["result"]
        assert upd_body["dataset"]["time_config"]["column"] == "elapsed_ms"
        assert upd_body["dataset"]["time_config"]["unit"] == "ms"
        assert upd_body["dataset"]["time_config"]["detected_by"] == "manual"
        assert [r["time_sec"] for r in upd_body["preview"]["preview_rows"]] == ["0", "4.5", "12", "25"]

        # Disable time column -> falls back to row buckets
        off_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "update_time_config",
                "dataset_id": ds["id"],
                "time_column": "",
                "time_unit": "datetime",
            },
            headers=headers,
        )
        assert off_res.status_code == 200
        assert off_res.json()["result"]["dataset"]["time_config"]["enabled"] is False
        assert "time_sec" not in off_res.json()["result"]["dataset"]["columns"]


def test_eda_tool_ai_analyze_and_python_search_ra_sequence():
    """Verify AI sequence anomaly analysis, direct Python search, dataset saving, and AST sandbox."""
    os.environ["OPENAI_MOCK_MODE"] = "true"
    with TestClient(app) as client:
        headers = _admin_headers(client)

        csv_lines = [
            "timestamp,ue_context_id,event_id,result",
            # UE_OK: RA_001 -> RA_002 -> RA_003 -> RA_004 (SUCCESS) -> 정상 (제외되어야 함)
            "2026-12-17 12:00:00.000,UE_OK,RA_001,OK",
            "2026-12-17 12:00:01.000,UE_OK,RA_002,OK",
            "2026-12-17 12:00:02.000,UE_OK,RA_003,OK",
            "2026-12-17 12:00:03.000,UE_OK,RA_004,SUCCESS",
            # UE_MISS: RA_001 -> RA_002 -> RA_003 (RA_004 누락) -> 3행 모두 추출
            "2026-12-17 12:00:10.000,UE_MISS,RA_001,OK",
            "2026-12-17 12:00:11.000,UE_MISS,RA_002,OK",
            "2026-12-17 12:00:12.000,UE_MISS,RA_003,OK",
            # UE_FAIL: RA_001 -> RA_002 -> RA_003 -> RA_004 (FAIL) -> 4행 모두 추출
            "2026-12-17 12:00:20.000,UE_FAIL,RA_001,OK",
            "2026-12-17 12:00:21.000,UE_FAIL,RA_002,OK",
            "2026-12-17 12:00:22.000,UE_FAIL,RA_003,OK",
            "2026-12-17 12:00:23.000,UE_FAIL,RA_004,FAIL",
        ]
        csv_b64 = base64.b64encode("\n".join(csv_lines).encode("utf-8")).decode("ascii")

        load_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "load_files",
                "replace": True,
                "files": [{"filename": "ra_trace.csv", "content_b64": csv_b64}],
            },
            headers=headers,
        )
        assert load_res.status_code == 200, load_res.text
        ds_id = load_res.json()["result"]["loaded"][0]["id"]

        # 1. AI File Analysis & Python Search for RA_001..RA_003 -> missing RA_004 or RA_004 FAIL
        ai_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "ai_analyze_search",
                "dataset_id": ds_id,
                "query": "동일한 ue_context_id를 가지고, event_id가 RA_001, RA_002, RA_003 이후에 RA_004가 보이지 않거나 RA_004에 result가 FAIL인 경우 관련 로그를 모두 보여줘",
            },
            headers=headers,
        )
        assert ai_res.status_code == 200, ai_res.text
        search = ai_res.json()["result"]["search"]
        assert search["total_matched"] == 7  # 3 (UE_MISS) + 4 (UE_FAIL)
        matched_ues = {r["ue_context_id"] for r in search["matched_rows"]}
        assert matched_ues == {"UE_MISS", "UE_FAIL"}
        assert search["stats"]["missing_count"] == 1
        assert search["stats"]["fail_count"] == 1

        # 2. Direct Python search + save as dataset
        py_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "python_search",
                "dataset_id": ds_id,
                "code": "def search(rows):\n    m = [r for r in rows if r.get('result') == 'FAIL']\n    return {'matched_rows': m, 'summary': f'{len(m)}건'}\n",
                "save_as_dataset": True,
            },
            headers=headers,
        )
        assert py_res.status_code == 200, py_res.text
        py_body = py_res.json()["result"]
        assert py_body["search"]["total_matched"] == 1
        assert py_body["created_dataset"] is not None
        assert py_body["created_dataset"]["row_count"] == 1

        # 3. Sandbox blocks dangerous imports
        bad_res = client.post(
            "/api/ai-apps/app-20/run",
            json={
                "action": "python_search",
                "dataset_id": ds_id,
                "code": "import os\ndef search(rows): return rows",
            },
            headers=headers,
        )
        assert bad_res.status_code == 400
