"""채점 일관성 측정 도구 (설계서 §25). 같은 답을 여러 번 채점해 AI 판정이 얼마나 흔들리는지 잽니다.

실행 (폴더 backend):
    .\\.venv\\Scripts\\python.exe -m app.ai_modules.interview_coach.consistency --runs 5
    시험 실행: --tracks ai --limit 3 --runs 2

왜 핸들러를 거치지 않나: 하루 답변 한도와 DB 기록을 건드리지 않고, 재고 싶은 '판정 경로'만 똑같이 쓰려는 것입니다.
    prompt.evaluate_messages → chat_json(Evaluation) → scoring.verify → scoring.score·grade (서비스 _answer와 같은 순서)
왜 개발 환경 전용인가(§25-7 5번): 공통 AI 래퍼(app.core.openai_client)와 그 설정 모델을 씁니다.
    팀 포털의 래퍼는 이용자별 모델 설정을 거치므로 이 도구는 팀 PR에 올리지 않습니다.

지표 계산(summarize_*)은 순수 함수라 AI 없이 pytest로 확인합니다.
"""

import argparse
import asyncio
import json
import statistics
import time
from collections import Counter
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable, Optional

from . import bank, mock, prompt, scoring
from .consistency_samples import SAMPLE_SETS, SAMPLES, Sample
from .schema import Evaluation

RATE_LIMIT_WAIT_SEC = 30  # 한도에 걸리면 쉬는 시간
RATE_LIMIT_RETRIES = 2  # 그래도 안 되면 그 회차는 '실패'로 세고 다음으로 (측정 전체를 멈추지 않음)
OUT_DIR = Path(__file__).resolve().parents[4] / "docs" / "services"


@dataclass
class RunResult:
    sample_id: str
    ok: bool
    seconds: float
    score: Optional[int] = None
    grade: Optional[str] = None
    statuses: dict[str, str] = field(default_factory=dict)  # 코드 검증을 거친 최종 판정
    downgraded: list[str] = field(default_factory=list)  # AI는 다뤘다지만 근거를 못 찾아 내린 포인트
    error: Optional[str] = None  # 예외 종류만 (내용에 키·주소가 섞일 수 있어 남기지 않음, CLAUDE.md §4)
    rate_limited: int = 0  # 이 회차에서 한도에 걸린 횟수


# ---------- 지표 계산 (순수 함수) ----------
def _mode_share(values: list[Any]) -> tuple[Any, float]:
    """가장 많이 나온 값과 그 비율. 같은 횟수면 먼저 나온 값."""
    value, n = Counter(values).most_common(1)[0]
    return value, n / len(values)


def summarize_sample(sample: Sample, runs: list[RunResult]) -> dict:
    ok = [r for r in runs if r.ok]
    out: dict[str, Any] = {"sample_id": sample.id, "runs": len(runs), "ok": len(ok)}
    if not ok:
        return out
    scores = [r.score for r in ok]
    mode_grade, grade_agree = _mode_share([r.grade for r in ok])
    points: dict[str, dict] = {}
    for pid, expected in sample.expected.items():
        mode_status, agree = _mode_share([r.statuses.get(pid, "missing") for r in ok])
        points[pid] = {
            "mode": mode_status,
            "agree": agree,
            "expected": expected,
            "borderline": pid in sample.borderline,
            # 애매한 포인트는 정확도에서 뺍니다(None). 일관성(agree)은 그대로 셉니다.
            "correct": None if pid in sample.borderline else mode_status == expected,
        }
    judged = [p["correct"] for p in points.values() if p["correct"] is not None]
    n_points = len(sample.expected)
    out.update(
        grade=mode_grade,
        grade_agree=grade_agree,
        score_min=min(scores),
        score_max=max(scores),
        score_range=max(scores) - min(scores),
        score_stdev=round(statistics.pstdev(scores), 1),
        point_agree=sum(p["agree"] for p in points.values()) / n_points,
        accuracy=(sum(judged) / len(judged)) if judged else None,
        downgraded_rate=sum(len(r.downgraded) for r in ok) / (len(ok) * n_points),
        points=points,
    )
    return out


def _mean(values: Iterable[Optional[float]]) -> Optional[float]:
    vals = [v for v in values if v is not None]
    return round(sum(vals) / len(vals), 3) if vals else None


def summarize_group(rows: list[dict]) -> dict:
    done = [r for r in rows if r.get("ok")]
    return {
        "samples": len(rows),
        "grade_agree": _mean(r["grade_agree"] for r in done),
        "all_runs_same_grade": sum(1 for r in done if r["grade_agree"] == 1.0),
        "point_agree": _mean(r["point_agree"] for r in done),
        "accuracy": _mean(r["accuracy"] for r in done),
        "score_range_max": max((r["score_range"] for r in done), default=None),
        "score_stdev_mean": _mean(r["score_stdev"] for r in done),
        "downgraded_rate": _mean(r["downgraded_rate"] for r in done),
    }


def summarize(samples: list[Sample], results: list[RunResult]) -> dict:
    by_sample = {s.id: [r for r in results if r.sample_id == s.id] for s in samples}
    rows = [summarize_sample(s, by_sample[s.id]) for s in samples]
    track_of = {s.id: bank.get(s.question_id).track for s in samples}
    level_of = {s.id: s.level for s in samples}
    unstable = sorted(
        (
            {"sample_id": r["sample_id"], "point_id": pid, "agree": p["agree"], "mode": p["mode"],
             "expected": p["expected"], "borderline": p["borderline"]}
            for r in rows if r.get("ok") for pid, p in r["points"].items() if p["agree"] < 1.0
        ),
        key=lambda u: (u["agree"], u["sample_id"], u["point_id"]),
    )
    wrong = [
        {"sample_id": r["sample_id"], "point_id": pid, "mode": p["mode"], "expected": p["expected"]}
        for r in rows if r.get("ok") for pid, p in r["points"].items() if p["correct"] is False
    ]
    ok_runs = [r for r in results if r.ok]
    return {
        "overall": summarize_group(rows),
        "by_track": {t: summarize_group([r for r in rows if track_of[r["sample_id"]] == t]) for t in bank.TRACK_LABELS
                     if any(track_of[r["sample_id"]] == t for r in rows)},
        "by_level": {lv: summarize_group([r for r in rows if level_of[r["sample_id"]] == lv]) for lv in ("good", "ok", "weak")
                     if any(level_of[r["sample_id"]] == lv for r in rows)},
        "unstable_points": unstable[:5],
        "wrong_points": wrong,
        "calls": len(results),
        "failed": len(results) - len(ok_runs),
        "rate_limited": sum(r.rate_limited for r in results),
        "avg_seconds": round(sum(r.seconds for r in ok_runs) / len(ok_runs), 1) if ok_runs else None,
        "samples": rows,
    }


# ---------- 실행 ----------
async def judge_once(chat: Any, sample: Sample, delay: float = 0.0) -> RunResult:
    """서비스 채점과 같은 경로로 한 번 판정합니다. 한도면 쉬었다 다시, 그 밖의 오류는 실패로 기록."""
    from .handler import is_rate_limited  # 핸들러 모듈은 DB 설정까지 불러와, 실제로 쓸 때만 가져옵니다

    q = bank.get(sample.question_id)
    limited = 0
    start = time.perf_counter()
    for attempt in range(RATE_LIMIT_RETRIES + 1):
        try:
            ev = await chat.chat_json(
                prompt.evaluate_messages(q, sample.text), Evaluation, mock=lambda _m: mock.evaluate(q, sample.text)
            )
            results = scoring.verify(q, ev.items, sample.text)
            value = scoring.score(results)
            return RunResult(
                sample_id=sample.id, ok=True, seconds=round(time.perf_counter() - start, 1),
                score=value, grade=scoring.grade(results, value),
                statuses={r["id"]: r["status"] for r in results},
                downgraded=[r["id"] for r in results if r.get("downgraded")],
                rate_limited=limited,
            )
        except Exception as exc:  # noqa: BLE001 - 측정은 한 회차 실패로 멈추지 않습니다
            if is_rate_limited(exc) and attempt < RATE_LIMIT_RETRIES:
                limited += 1
                await asyncio.sleep(RATE_LIMIT_WAIT_SEC if delay else 0)
                continue
            return RunResult(sample_id=sample.id, ok=False, seconds=round(time.perf_counter() - start, 1),
                             error=type(exc).__name__, rate_limited=limited + int(is_rate_limited(exc)))
    raise AssertionError("unreachable")


def pick_samples(tracks: Optional[list[str]] = None, limit: Optional[int] = None, set_name: str = "main") -> list[Sample]:
    """set_name: main = §25 일관성 표본 18개, new = §28 새 질문 시험 채점 표본 24개."""
    chosen = [s for s in SAMPLE_SETS[set_name] if not tracks or bank.get(s.question_id).track in tracks]
    return chosen[:limit] if limit else chosen


async def measure(chat: Any, samples: list[Sample], runs: int, delay: float, log=print) -> list[RunResult]:
    """답마다 runs번씩, 한 번에 하나씩 차례로 부릅니다(동시 호출은 제공자 한도에 바로 걸림, §12)."""
    results: list[RunResult] = []
    total = len(samples) * runs
    for i in range(runs):  # 같은 답을 연달아 보내지 않도록 회차를 바깥에 둡니다(직전 응답 캐시 영향 줄이기)
        for s in samples:
            r = await judge_once(chat, s, delay)
            results.append(r)
            log(f"[{len(results)}/{total}] {s.id} 회차{i + 1}: "
                + (f"{r.score}점 {r.grade} ({r.seconds}초)" if r.ok else f"실패 {r.error}"))
            if delay:
                await asyncio.sleep(delay)
    return results


def format_report(summary: dict, model: str, runs: int) -> str:
    def pct(v: Optional[float]) -> str:
        return "-" if v is None else f"{round(v * 100)}%"

    lines = [f"모델 {model} · 답 {len(summary['samples'])}개 × {runs}회 = 호출 {summary['calls']}번 "
             f"(실패 {summary['failed']}, 한도 {summary['rate_limited']}, 평균 {summary['avg_seconds']}초)", ""]
    header = f"{'구분':14s} {'등급일치':>8s} {'전회같음':>8s} {'포인트일치':>9s} {'정확도':>7s} {'최대점수폭':>9s} {'근거내림':>8s}"
    lines.append(header)

    def row(name: str, g: dict) -> str:
        return (f"{name:14s} {pct(g['grade_agree']):>8s} {g['all_runs_same_grade']:>5d}/{g['samples']:<2d} "
                f"{pct(g['point_agree']):>9s} {pct(g['accuracy']):>7s} {str(g['score_range_max']):>9s} "
                f"{pct(g['downgraded_rate']):>8s}")

    lines.append(row("전체", summary["overall"]))
    for t, g in summary["by_track"].items():
        lines.append(row(bank.TRACK_LABELS[t], g))
    for lv, g in summary["by_level"].items():
        lines.append(row(f"수준 {lv}", g))
    if summary["unstable_points"]:
        lines += ["", "가장 흔들린 포인트"]
        for u in summary["unstable_points"]:
            mark = " (애매 표시)" if u["borderline"] else ""
            lines.append(f"  {u['sample_id']} · {u['point_id']}: 일치 {pct(u['agree'])}, 최다 {u['mode']} / 기대 {u['expected']}{mark}")
    if summary["wrong_points"]:
        lines += ["", "기대와 다른 판정 (애매 표시 제외)"]
        for w in summary["wrong_points"]:
            lines.append(f"  {w['sample_id']} · {w['point_id']}: 최다 {w['mode']} / 기대 {w['expected']}")
    return "\n".join(lines)


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="면접 코치 채점 일관성 측정 (설계서 §25)")
    parser.add_argument("--runs", type=int, default=5)
    parser.add_argument("--tracks", type=lambda v: [t.strip() for t in v.split(",") if t.strip()], default=None)
    parser.add_argument("--limit", type=int, default=None, help="앞에서부터 이 개수의 답만 (시험 실행용)")
    parser.add_argument("--delay", type=float, default=None, help="호출 사이 대기(초). 기본: 실제 3초, Mock 0초")
    parser.add_argument("--out", type=Path, default=None, help="결과 파일 경로 (기본: docs/services/…local.md)")
    parser.add_argument("--set", dest="set_name", choices=sorted(SAMPLE_SETS), default="main",
                        help="표본 묶음: main(§25 일관성 18개) / new(§28 새 질문 시험 채점 24개)")
    args = parser.parse_args(argv)

    from app.core.config import get_settings
    from app.core.openai_client import get_openai_client

    from ._compat import JsonChat

    settings = get_settings()
    chat = JsonChat(get_openai_client(), settings)
    mock_mode = bool(settings.OPENAI_MOCK_MODE)
    model = "mock" if mock_mode else settings.OPENAI_DEFAULT_MODEL
    delay = args.delay if args.delay is not None else (0.0 if mock_mode else 3.0)
    samples = pick_samples(args.tracks, args.limit, args.set_name)

    results = asyncio.run(measure(chat, samples, args.runs, delay))
    summary = summarize(samples, results)
    print()
    print(format_report(summary, model, args.runs))

    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    # *.local.md는 Git에서 제외됩니다(개인 메모와 같은 규칙). 사람이 읽는 표 + 원자료 JSON을 한 파일에 둡니다.
    out = args.out or OUT_DIR / f"interview-coach-consistency-{stamp}.local.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps({"model": model, "runs": args.runs, "delay": delay, "measured_at": stamp,
                      "summary": summary, "results": [asdict(r) for r in results]}, ensure_ascii=False, indent=2)
    out.write_text(
        f"# 채점 일관성 측정 {stamp}\n\n```text\n{format_report(summary, model, args.runs)}\n```\n\n"
        f"## 원자료\n\n```json\n{raw}\n```\n",
        encoding="utf-8",
    )
    print(f"\n결과 파일: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
