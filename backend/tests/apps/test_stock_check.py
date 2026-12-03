"""stock-check 단독 테스트: pytest tests/apps/test_stock_check.py

OpenAI와 DART는 모두 Mock 모드(conftest가 켬)라서 가상의 회사(한빛전자, 푸른바이오) 고정 데이터로 판정합니다.
- 한빛전자 2025 사업보고서(연결): 매출액 5,000억, 영업이익 400억, 순이익 300억
  2026 3분기보고서: 3개월 매출 1,500억(전년 동기 1,000억), 누적 4,100억, 3개월 영업이익 120억(전년 동기 -30억)
  공시(오늘=2026-11-30): 공급계약(10일 전), [거래소]투자주의종목지정(2026-11-10), 전환사채 발행(11-03, 정정 1건 별도),
  유상증자(10-15), 회사합병결정(200일 전), 타법인주식취득(1년 넘음)
  시세 60거래일: 보합 10,000 → 5일 급등(+35%) → 하락, 마지막 5거래일 등락률 -4.0%, 마지막 종가 12,000원
- 푸른바이오: 재무 자료 없음, 최근 공시 없음, 시세 보합 5,000
"""

import pytest

from app.ai_modules.stock_check import rules
from app.ai_modules.stock_check.models import StockCheckCorp, StockCheckPrice, StockCheckResult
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


def test_price_change_and_grade():
    closes = [100.0, 100.0, 110.0, 120.0]
    assert rules.price_change_pct(closes, 2) == pytest.approx(20.0)  # 실수 계산 오차 허용
    assert rules.price_change_pct(closes, 10) is None  # 자료 부족
    assert rules.grade_price(22.0, 20.0, period_stated=True) == "일치"  # 2%p 차이
    assert rules.grade_price(25.0, 20.0, period_stated=True) == "불일치"  # 5%p 차이
    assert rules.grade_price(20.0, 20.0, period_stated=False) == "맥락 누락"


def test_surge_detects_start_day_only_in_recent_window():
    flat_then_surge = [100.0] * 30 + [110.0, 120.0, 125.0, 130.0, 135.0] + [135.0] * 5
    assert rules.find_surge_start(flat_then_surge) == 30  # 오르기 시작한 날
    old_surge = [100.0] * 5 + [140.0] + [140.0] * 40  # 40거래일 전 급등은 최근 20일 밖
    assert rules.find_surge_start(old_surge) is None


def test_market_warning_titles():
    titles = ["[거래소]투자주의종목지정", "유상증자결정", "투자경고종목지정예고"]
    assert rules.market_warning_titles(titles) == ["[거래소]투자주의종목지정", "투자경고종목지정예고"]


def test_report_year_follows_filing_deadlines():
    from datetime import date

    assert rules.latest_report_year("연간", date(2026, 3, 31)) == 2024  # 사업보고서 기한(3/31) 전
    assert rules.latest_report_year("연간", date(2026, 4, 1)) == 2025
    assert rules.latest_report_year("3분기", date(2026, 11, 14)) == 2025
    assert rules.latest_report_year("3분기", date(2026, 11, 15)) == 2026
    assert rules.latest_quarter(date(2026, 11, 30)) == (2026, "3분기")
    assert rules.latest_quarter(date(2026, 9, 1)) == (2026, "2분기")
    assert rules.latest_quarter(date(2026, 2, 1)) == (2025, "3분기")  # 4분기 단독 공시는 없음


def test_turnaround_and_growth_rules():
    assert rules.grade_turnaround("흑자전환", -30, 120, stated=True) == "일치"
    assert rules.grade_turnaround("흑자전환", 10, 120, stated=True) == "불일치"  # 전년에도 흑자
    assert rules.grade_turnaround("적자전환", 10, -5, stated=False) == "맥락 누락"
    assert rules.growth_pct(1000, 1500) == pytest.approx(50.0)
    assert rules.growth_pct(-30, 120) is None  # 적자 → 흑자는 비율이 의미 없음
    assert rules.grade_growth(52.0, 50.0, stated=True) == "일치"
    assert rules.grade_growth(100.0, 50.0, stated=True) == "불일치"
    assert rules.format_krw(-30 * 10**8) == "-30억 원"


def test_funding_titles_skip_corrections_and_buybacks():
    titles = [
        "주요사항보고서(전환사채권발행결정)",
        "[기재정정]주요사항보고서(전환사채권발행결정)",  # 같은 결정의 정정 → 중복 제외
        "주요사항보고서(자기전환사채만기전취득결정)",  # 회사가 사들이는 것 → 주식 수가 늘지 않음
        "유상증자결정",
        "주요사항보고서(신주인수권부사채권발행결정)",
    ]
    assert rules.funding_titles(titles) == [titles[0], titles[3], titles[4]]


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
    assert mismatch["evidence"]["value"] == "연간 400억 원"
    assert all(c["explanation"] for c in result["claims"])  # AI(Mock) 설명이 붙음
    assert [s["code"] for s in result["risk_signals"]] == ["scam_phrase", "surge", "market_warning", "funding"]
    assert "매수·매도를 추천하지 않습니다" in result["disclaimer"]


def test_price_claims_are_compared_with_closes(client):
    result = _check(
        client,
        "한빛전자 최근 5일 4% 하락. 한빛전자 주가 4% 하락. 한빛전자 5일 만에 35% 급등",
    )
    grades = [(c["kind"], c["grade"]) for c in result["claims"]]
    assert grades == [("주가", "일치"), ("주가", "맥락 누락"), ("주가", "불일치")]
    # 주가 불일치는 DART 문서가 아니라 시세 출처와 실제 값을 근거로 보여 줌
    evidence = result["claims"][2]["evidence"]
    assert evidence["url"] is None
    assert evidence["value"] == "실제 -4.0% (2026-11-27 종가 12,000원)"


def test_chart_has_day_week_month_series_and_markers(client):
    series = _check(client, "한빛전자 대박")["chart"]["series"]
    day = series["day"]
    assert len(day["candles"]) == 60  # 가짜 시세 60거래일 전부 (일봉은 최근 60개까지)
    assert day["candles"][-1]["time"] == "2026-11-27" and day["candles"][-1]["close"] == 12000
    times = [m["time"] for m in day["markers"]]
    assert times == sorted(times)  # 차트 라이브러리 요구사항: 시간순
    assert {m["type"]: m["time"] for m in day["markers"]} == {
        "surge_start": day["candles"][40]["time"],  # 60일 중 41번째 날
        "market_warning": "2026-11-10",
        "funding": "2026-11-03",  # 전환사채 발행결정 (정정 공시 제외). 10-15 유상증자는 일봉 범위(60일) 안이라 함께 표시
        "received": "2026-11-27",
    } | {"funding": "2026-11-03"}  # 딕셔너리는 같은 종류의 마지막 값만 남으므로, 조달 두 건은 아래에서 따로 확인
    assert [m["time"] for m in day["markers"] if m["type"] == "funding"] == ["2026-10-15", "2026-11-03"]

    # 주봉: 같은 주의 일봉을 묶음 (첫날 시가, 최고·최저, 마지막 날 종가, 거래량 합)
    week = series["week"]["candles"]
    assert len(week) == 12 and week[-1]["close"] == 12000
    assert sum(c["volume"] for c in week) == sum(c["volume"] for c in day["candles"])
    # 월봉: 9~11월 세 개, 표시 지점은 그 날이 속한 달의 첫 거래일에 붙음
    month = series["month"]
    assert [c["time"][:7] for c in month["candles"]] == ["2026-09", "2026-10", "2026-11"]
    assert {m["type"] for m in month["markers"]} == {"surge_start", "market_warning", "funding", "received"}

    db = SessionLocal()
    try:
        assert db.query(StockCheckPrice).filter(StockCheckPrice.stock_code == "900001").count() == 60
    finally:
        db.close()


def test_aggregate_week_and_month():
    from datetime import date

    from app.ai_modules.stock_check.charting import aggregate
    from app.ai_modules.stock_check.providers import Price

    days = [date(2026, 3, 27), date(2026, 3, 30), date(2026, 3, 31), date(2026, 4, 1)]  # 금 / 월 화 수
    prices = [Price(d, 10 + i, 20 + i, 5 + i, 11 + i, 100) for i, d in enumerate(days)]
    weeks = aggregate(prices, "week")
    assert [(w.first_day, w.open, w.high, w.low, w.close, w.volume) for w in weeks] == [
        (days[0], 10, 20, 5, 11, 100),
        (days[1], 11, 23, 6, 14, 300),
    ]
    months = aggregate(prices, "month")
    assert [(m.first_day, m.last_day, m.close) for m in months] == [(days[0], days[2], 13), (days[3], days[3], 14)]


def _fail(*_args, **_kwargs):
    raise RuntimeError("외부 API 거부 (테스트)")


def test_price_fetch_failure_skips_only_price_parts(client, monkeypatch):
    from app.ai_modules.stock_check.providers import FakeDartProvider

    async def failing_prices(self, *args):
        _fail()

    monkeypatch.setattr(FakeDartProvider, "daily_prices", failing_prices)
    result = _check(client, "한빛전자 2025년 매출 5,000억 달성. 한빛전자 최근 5일 4% 하락")
    # 시세가 실패해도 DART 재무 대조는 그대로 동작
    assert [c["grade"] for c in result["claims"]] == ["일치", "확인 불가"]
    assert result["chart"] is None
    assert result["notices"] == ["주식시세 조회에 실패해 관련 판정을 건너뛰었습니다. 잠시 뒤 다시 시도해 주세요."]

    db = SessionLocal()
    try:
        assert db.query(StockCheckResult).count() == 0  # 일부 실패한 결과는 저장(재사용)하지 않음
    finally:
        db.close()


def test_disclosure_failure_does_not_raise_false_no_disclosure_signal(client, monkeypatch):
    from app.ai_modules.stock_check.providers import FakeDartProvider

    async def failing_disclosures(self, *args):
        _fail()

    monkeypatch.setattr(FakeDartProvider, "recent_disclosures", failing_disclosures)
    result = _check(client, "푸른바이오 공급계약 공시 나옴")
    assert result["claims"][0]["evidence"]["source"] == "DART 공시 조회에 실패했습니다"
    # 조회 실패를 '공시 없음'으로 오해해 위험 신호를 띄우면 안 됨
    assert "no_disclosure" not in {s["code"] for s in result["risk_signals"]}
    assert any("DART 공시 조회" in n for n in result["notices"])


def test_flat_stock_has_no_surge_and_unknown_stock_has_no_chart(client):
    assert "surge" not in {s["code"] for s in _check(client, "푸른바이오 좋아요")["risk_signals"]}
    assert _check(client, "어떤회사 좋아요")["chart"] is None


def test_quarterly_claims_use_quarter_report(client):
    result = _check(
        client,
        "한빛전자 2026년 3분기 매출 1,500억. "
        "한빛전자 2026년 3분기 매출 4,100억. "
        "한빛전자 2026년 3분기 영업이익 흑자전환. "
        "한빛전자 3분기 영업이익 흑자전환. "
        "한빛전자 2026년 3분기 매출 50% 증가. "
        "한빛전자 2026년 3분기 매출 2배. "
        "한빛전자 이번 분기 순이익 90억. "
        "한빛전자 4분기 매출 2,000억",
    )
    claims = result["claims"]
    assert [c["grade"] for c in claims] == [
        "일치",  # 3개월치와 같음
        "일치",  # 누적과 같음 (3개월치가 안 맞으면 누적과도 비교)
        "일치",  # 전년 동기 -30억 → 120억
        "맥락 누락",  # 연도를 안 밝힘
        "일치",  # 실제 +50%
        "불일치",  # "2배"(+100%) ≠ +50%
        "맥락 누락",  # '이번 분기' → 가장 최근 분기(2026 3분기)와 대조하지만 흐린 표현
        "확인 불가",  # 4분기 단독 실적은 공시 없음
    ]
    assert claims[0]["evidence"]["value"] == "3개월 1,500억 원"
    assert claims[0]["evidence"]["source"] == "DART 2026년 3분기보고서 (연결) 매출액"
    assert claims[1]["evidence"]["value"] == "누적 4,100억 원"
    assert claims[2]["evidence"]["value"] == "3개월 120억 원 (전년 같은 기간 -30억 원)"
    assert claims[5]["evidence"]["url"].startswith("https://dart.fss.or.kr/")  # 불일치면 원문 링크
    assert "4분기" in claims[7]["evidence"]["source"]


def test_net_income_and_growth_against_annual_report(client):
    result = _check(client, "한빛전자 2025년 순이익 300억. 한빛전자 2025년 영업이익 흑자전환")
    assert [c["grade"] for c in result["claims"]] == ["일치", "불일치"]  # 2024년에도 흑자(300억)


def test_old_disclosure_is_context_missing(client):
    result = _check(client, "한빛전자 합병 공시 나왔다. 한빛전자 인수 공시 나왔다. 한빛전자 전환사채 공시 나왔다")
    old, missing, recent = result["claims"]
    assert old["grade"] == "맥락 누락" and "200일 전 공시" in old["evidence"]["source"]
    assert missing["grade"] == "확인 불가"  # 타법인주식취득은 1년이 넘었고 제목에 '인수'도 없음
    assert recent["grade"] == "일치"
    funding = next(s for s in result["risk_signals"] if s["code"] == "funding")
    assert "2건" in funding["label"]  # 전환사채 1 + 유상증자 1 (정정 공시 제외)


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


# ---------------- 판단 훈련 (4차) ----------------
# 가짜 사례(순서 고정): A 가온테크 공급계약 → +25%(매수), B 누리소재 급등 뒤 전환사채 → -20%(매도), C 다솜푸드 풍문 해명 → +2%(관망)
def _quiz(client, headers, **body) -> dict:
    r = client.post(RUN_URL, headers=headers, json=body)
    assert r.status_code == 200, r.text
    return r.json()["result"]


def test_quiz_question_hides_name_date_and_future(client):
    headers = _headers(client)
    raw = client.post(RUN_URL, headers=headers, json={"action": "quiz_next"}).text
    # 답하기 전 응답에는 회사명·종목코드·실제 날짜·정답이 없어야 함 (원칙 4)
    for secret in ("가온테크", "900101", "2023-03", "correct", "return_pct"):
        assert secret not in raw
    q = _quiz(client, headers, action="quiz_next")["question"]
    assert q["company"] == "A사" and q["disclosure"]["kind_label"] == "공급계약 체결"
    assert [c["value"] for c in q["choices"]] == ["buy", "hold", "sell"]
    day = q["chart"]["series"]["day"]["candles"]
    assert len(day) == 60 and day[-1]["label"] == "D-1" and day[0]["label"] == "D-60"
    assert day[-1]["close"] == 100.0  # D-1 종가 = 100 지수
    assert day[0]["time"].startswith("2000-")  # 가짜 날짜
    assert len(q["chart"]["series"]["week"]["candles"]) == 52


def test_quiz_answer_reveals_result_and_keeps_first_answer(client):
    headers = _headers(client)
    quiz_id = _quiz(client, headers, action="quiz_next")["question"]["quiz_id"]
    first = _quiz(client, headers, action="quiz_answer", quiz_id=quiz_id, choice="buy")
    assert first["correct_choice"] == "buy" and first["is_correct"] is True
    assert first["return_pct"] == 25.0
    assert first["path"] == {"high_pct": 25.0, "high_day": 20, "low_pct": 1.2, "low_day": 1}
    assert first["reveal"]["stock"] == {"code": "900101", "name": "가온테크"}
    assert first["reveal"]["event_date"] == "2023-03-15"
    assert first["model_answer"].startswith("[Mock 모범답안]")
    day = first["chart"]["series"]["day"]
    assert len(day["candles"]) == 81  # D-60 ~ D+20, 실제 날짜
    assert {m["type"] for m in day["markers"]} == {"event", "entry", "high", "low", "exit"}

    # 답을 바꿔 다시 보내도 처음 답이 유지됨
    again = _quiz(client, headers, action="quiz_answer", quiz_id=quiz_id, choice="sell")
    assert again["choice"] == "buy" and again["is_correct"] is True


def test_quiz_cases_follow_code_rules_and_run_out(client):
    headers = _headers(client)
    expected = [("가온테크", "buy"), ("누리소재", "sell"), ("다솜푸드", "hold")]
    for name, correct in expected:
        q = _quiz(client, headers, action="quiz_next")["question"]
        result = _quiz(client, headers, action="quiz_answer", quiz_id=q["quiz_id"], choice="hold")
        assert result["reveal"]["stock"]["name"] == name
        assert result["correct_choice"] == correct
        if name == "누리소재":  # 공시 2~3주 전 급등과 직전 거래량 급증이 '당시 보이던 사실'로 잡혀야 함
            assert {"surge", "volume_spike", "ma20", "change_60"} <= {f["code"] for f in result["facts"]}
    # 가짜 후보 3개를 다 풀면 새 문제를 만들 수 없음
    done = _quiz(client, headers, action="quiz_next")
    assert done["question"] is None and "만들지 못했습니다" in done["message"]

    db = SessionLocal()
    try:
        from app.ai_modules.stock_check.models import StockCheckQuizCase

        assert db.query(StockCheckQuizCase).count() == 3  # 사례는 저장되어 다른 사람도 다시 씀
    finally:
        db.close()


def test_quiz_model_answer_falls_back_when_ai_fails(client, monkeypatch):
    from app.ai_modules.stock_check import quiz

    def broken(_messages):
        raise RuntimeError("AI 실패 (테스트)")

    monkeypatch.setattr(quiz, "fake_model_answer", broken)
    headers = _headers(client)
    quiz_id = _quiz(client, headers, action="quiz_next")["question"]["quiz_id"]
    result = _quiz(client, headers, action="quiz_answer", quiz_id=quiz_id, choice="buy")
    assert "결과 기준으로는 '매수'가 유리했습니다" in result["model_answer"]  # 코드로 만든 대체 설명


def test_quiz_rejects_unknown_id_and_bad_choice(client):
    headers = _headers(client)
    r = client.post(RUN_URL, headers=headers, json={"action": "quiz_answer", "quiz_id": "0" * 32, "choice": "buy"})
    assert r.status_code == 404
    r = client.post(RUN_URL, headers=headers, json={"action": "quiz_answer", "quiz_id": "0" * 32, "choice": "all-in"})
    assert r.status_code == 422


def test_quiz_rules():
    assert rules.correct_choice(10.0) == "buy" and rules.correct_choice(-10.0) == "sell"
    assert rules.correct_choice(9.9) == "hold"
    assert rules.quiz_path(100, [101, 99, 120, 90]) == (20.0, 3, -10.0, 4)
    assert rules.quiz_kind("[기재정정]주요사항보고서(전환사채권발행결정)") is None  # 정정 공시는 문제로 안 씀
    assert rules.quiz_kind("주요사항보고서(전환사채권발행결정)")[0] == "전환사채 발행"


def test_stock_check_rejects_invalid_payload(client):
    headers = _headers(client)
    assert client.post(RUN_URL, headers=headers, json={}).status_code == 422
    assert client.post(RUN_URL, headers=headers, json={"text": ""}).status_code == 422
    assert client.post(RUN_URL, headers=headers, json={"action": "buy", "text": "x"}).status_code == 422
