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
        assert ana_a_data["sub"]["sum"] == 40.0
        assert ana_a_data["sub"]["mean"] == 20.0
        assert ana_a_data["sub"]["cumulative_final"] == 40.0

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
