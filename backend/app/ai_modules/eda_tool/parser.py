"""CSV and Excel (.xlsx) parser with Korean encoding detection and CSV export."""
import base64
import csv
import io
from pathlib import Path
from typing import Any

try:
    import openpyxl
except ImportError:  # pragma: no cover
    openpyxl = None  # type: ignore[assignment]

MAX_ROWS_PER_FILE = 100_000
MAX_PREVIEW_LINES = 100


def _decode_csv_bytes(raw: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp949", "euc-kr", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def _clean_headers(raw_headers: list[Any]) -> list[str]:
    headers: list[str] = []
    seen: dict[str, int] = {}
    for idx, cell in enumerate(raw_headers):
        base = str(cell).strip() if cell is not None and str(cell).strip() else f"col_{idx + 1}"
        count = seen.get(base, 0)
        seen[base] = count + 1
        headers.append(base if count == 0 else f"{base}_{count + 1}")
    return headers


def parse_tabular_file(filename: str, content_b64: str) -> tuple[list[str], list[dict[str, str]]]:
    """Decode base64 CSV or Excel file into (columns, rows)."""
    raw = base64.b64decode(content_b64)
    ext = Path(filename or "").suffix.lower()

    if ext in (".xlsx", ".xlsm"):
        if openpyxl is None:
            raise RuntimeError("Excel(.xlsx) 파일을 읽으려면 `openpyxl` 패키지가 필요합니다.")
        wb = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        try:
            ws = wb.active
            row_iter = ws.iter_rows(values_only=True)
            header_tuple = next(row_iter, None)
            if not header_tuple:
                return [], []
            columns = _clean_headers(list(header_tuple))
            rows: list[dict[str, str]] = []
            for r in row_iter:
                if len(rows) >= MAX_ROWS_PER_FILE:
                    break
                if r is None or all(v is None or str(v).strip() == "" for v in r):
                    continue
                row_dict: dict[str, str] = {}
                for idx, col in enumerate(columns):
                    val = r[idx] if idx < len(r) else ""
                    row_dict[col] = "" if val is None else str(val).strip()
                rows.append(row_dict)
            return columns, rows
        finally:
            wb.close()

    if ext == ".xls":
        raise ValueError("구형 .xls 형식은 지원하지 않습니다. .xlsx 또는 .csv로 저장해 불러와 주세요.")

    # Default: CSV / TSV
    text = _decode_csv_bytes(raw)
    if not text.strip():
        return [], []

    # Detect delimiter (comma vs tab vs semicolon)
    sample = text[:4096]
    delimiter = ","
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",\t;|")
        delimiter = dialect.delimiter
    except csv.Error:
        delimiter = "\t" if "\t" in sample.splitlines()[0] else ","

    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    raw_header = next(reader, None)
    if not raw_header:
        return [], []
    columns = _clean_headers(raw_header)
    rows = []
    for r in reader:
        if len(rows) >= MAX_ROWS_PER_FILE:
            break
        if not r or all(not (c or "").strip() for c in r):
            continue
        row_dict = {}
        for idx, col in enumerate(columns):
            row_dict[col] = (r[idx] if idx < len(r) else "").strip()
        rows.append(row_dict)
    return columns, rows


def rows_to_csv_text(columns: list[str], rows: list[dict[str, str]]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(columns)
    for row in rows:
        writer.writerow([row.get(col, "") for col in columns])
    return buf.getvalue()
