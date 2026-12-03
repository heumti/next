"""stock-check 단독 테스트: pytest tests/apps/test_stock_check.py

OpenAI와 DART는 모두 Mock 모드(conftest가 켬)라서 가상의 회사(한빛전자, 푸른바이오) 고정 데이터로 판정합니다.
- 한빛전자 2025 사업보고서(연결): 매출액 5,000억, 영업이익 400억, 최근 공시: 단일판매ㆍ공급계약체결
- 푸른바이오: 재무 자료 없음, 최근 공시 없음
"""

from app.ai_modules.stock_check import rules
from app.ai_modules.stock_check.models import StockCheckCorp, StockCheckResult
from app.db.database import SessionLocal

SLUG = "stock-check"
RUN_URL = f"/api/ai-apps/{SLUG}/run"


def _headers(client) -> dict[str, str]:
    user = {
        "username": "stock_check_user",
        "name": "주식 정보 30초 체크 테스터",
        "email": "stock_check_user@example.com",
        "password": "Password!123",
    }
    client.post("/api/auth/register", json=user)
    token = client.post(
        "/api/auth/login",
        json={"username": user["username"], "password": user["password"]},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _check(client, text: str) -> dict:
    r = client.post(RUN_URL, headers=_headers(client), json={"action": "check", "text": text})
    assert r.status_code == 200, r.text
    return r.json()["result"]


# ---------------- 규칙 단위 테스트 ----------------
def test_parse_amount_handles_korean_units():
    assert rules.parse_amount_krw("5,000억") == 5000 * 10**8
    assert rules.parse_amount_krw("1조 2,000억") == 1.2 * 10**12
    assert rules.parse_amount_krw("1.2조") == 1.2 * 10**12
    assert rules.parse_amount_krw("숫자 없음") is None


def test_grade_financial_tolerance_and_missing_year():
    actual = 5000 * 10**8
    assert rules.grade_financial(5200 * 10**8, actual, year_stated=True) == "일치"  # 4% 차이
    assert rules.grade_financial(5300 * 10**8, actual, year_stated=True) == "불일치"  # 6% 차이
    assert rules.grade_financial(5000 * 10**8, actual, year_stated=False) == "맥락 누락"


def test_recognize_stock_prefers_longer_name():
    corps = {"삼성전자": "005930", "삼성전자우": "005935"}
    assert rules.recognize_stock("삼성전자우 매수", [None], corps) == "삼성전자우"
    assert rules.recognize_stock("아무 글", ["삼성전자"], corps) == "삼성전자"
    assert rules.recognize_stock("아무 글", [None], corps) is None


def test_scam_phrases_ignore_spacing():
    assert rules.find_scam_phrases("지금 안 사면 늦어요, 원금 보장") == ["원금보장", "지금안사면"]


# ---------------- API 시나리오 ----------------
def test_stock_check_is_listed_on_dashboard(client):
    dash = client.get("/api/services/dashboard", headers=_headers(client)).json()
    assert SLUG in {s["slug"] for s in dash["all_services"]}


def test_full_check_grades_each_claim(client):
    result = _check(
        client,
        "한빛전자 2025년 매출 5,000억 달성. 한빛전자 영업이익 1000억 돌파. "
        "한빛전자 공급계약 공시 떴다. 목표가 10만원 간다. 지금 안 사면 늦습니다",
    )
    assert result["stock"] == {"code": "900001", "name": "한빛전자"}
    grades = [(c["kind"], c["grade"]) for c in result["claims"]]
    assert grades == [
        ("실적", "일치"),
        ("실적", "불일치"),
        ("공시", "일치"),
        ("전망", "판단 제외"),
        ("기타", "확인 불가"),
    ]
    mismatch = result["claims"][1]
    assert mismatch["evidence"]["url"].startswith("https://dart.fss.or.kr/")  # 불일치면 원문 링크 필수
    assert mismatch["evidence"]["value"] == "400억 원"
    assert all(c["explanation"] for c in result["claims"])  # AI(Mock) 설명이 붙음
    assert [s["code"] for s in result["risk_signals"]] == ["scam_phrase"]
    assert "매수·매도를 추천하지 않습니다" in result["disclaimer"]


def test_missing_year_is_context_missing(client):
    result = _check(client, "한빛전자 매출 5,000억")
    assert result["claims"][0]["grade"] == "맥락 누락"


def test_company_without_disclosure_raises_signal(client):
    result = _check(client, "푸른바이오 공급계약 공시 나옴")
    assert result["stock"]["name"] == "푸른바이오"
    assert result["claims"][0]["grade"] == "확인 불가"
    assert [s["code"] for s in result["risk_signals"]] == ["no_disclosure"]


def test_unknown_stock_cannot_be_verified(client):
    result = _check(client, "어떤회사 2025년 매출 1조")
    assert result["stock"] is None
    assert result["claims"][0]["grade"] == "확인 불가"
    assert result["risk_signals"] == []  # 종목을 모르면 공시 여부는 신호로 쓰지 않음


def test_same_input_reuses_saved_result(client):
    first = _check(client, "한빛전자 2025년 매출 5,000억")
    second = _check(client, "한빛전자   2025년 매출 5,000억")  # 공백만 다름
    assert first["cached"] is False and second["cached"] is True
    assert first["claims"] == second["claims"]

    db = SessionLocal()
    try:
        assert db.query(StockCheckResult).count() == 1
        assert db.query(StockCheckCorp).count() == 2  # 가짜 상장사 목록이 캐시됨
    finally:
        db.close()


def test_stock_check_rejects_invalid_payload(client):
    headers = _headers(client)
    assert client.post(RUN_URL, headers=headers, json={}).status_code == 422
    assert client.post(RUN_URL, headers=headers, json={"text": ""}).status_code == 422
    assert client.post(RUN_URL, headers=headers, json={"action": "buy", "text": "x"}).status_code == 422
