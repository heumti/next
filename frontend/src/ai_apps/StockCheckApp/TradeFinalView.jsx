import CandleChart from './CandleChart';
import FigureTable from './FigureTable';

// 실전 매매 결과 화면 (§21). 값은 모두 서버가 계산한 그대로이고, 여기서 처음으로 회사명·실제 가격이 나옵니다.
const won = (v) => `${Math.round(v).toLocaleString('ko-KR')}원`;
const pct = (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
const color = (v) => (v > 0 ? 'text-rose-600' : v < 0 ? 'text-blue-600' : 'text-slate-700');

// 자산 곡선: 내 자산(진한 선)과 '첫날 전액 매수 뒤 보유'(흐린 선)
function EquityCurve({ points }) {
  const values = points.flatMap((p) => [p.total, p.keep]);
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const path = (key) =>
    points.map((p, i) => `${(i / (points.length - 1)) * 300},${95 - ((p[key] - min) / (max - min || 1)) * 90}`).join(' ');
  return (
    <figure data-testid="stock-check-trade-equity">
      <figcaption className="flex flex-wrap gap-x-4 text-xs text-slate-500">
        <span className="font-semibold">자산 곡선 (D0 ~ D+20)</span>
        <span>
          <b className="text-slate-900">━</b> 내 자산
        </span>
        <span>
          <b className="text-amber-500">┅</b> 첫날 전액 매수 뒤 보유
        </span>
      </figcaption>
      <svg
        viewBox="0 0 300 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={`내 자산 ${won(points.at(-1).total)}, 보유했다면 ${won(points.at(-1).keep)}`}
        className="mt-1 h-32 w-full"
      >
        <polyline points={path('keep')} fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
        <polyline points={path('total')} fill="none" stroke="#0f172a" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="flex justify-between text-xs text-slate-400">
        <span>최저 {won(min)}</span>
        <span>최고 {won(max)}</span>
      </p>
    </figure>
  );
}

// 엑셀에서 '=', '+', '-', '@'로 시작하는 칸은 수식으로 실행될 수 있어, 메모 앞에 작은따옴표를 붙여 글자로 만듭니다
const cell = (v) => {
  const text = String(v ?? '');
  const safe = typeof v === 'string' && /^[=+\-@\t]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

function downloadCsv(fills) {
  const rows = [
    ['날', '구분', '주문', '수량', '체결가(가상)', '금액', '비용', '실현 손익', '안내', '주문 이유'],
    ...fills.map((f) => [f.day, f.side === 'buy' ? '매수' : '매도', f.label, f.qty, f.price, f.gross, f.fee, f.realized, f.note, f.memo]),
  ];
  // 맨 앞 \uFEFF(BOM)가 없으면 엑셀에서 한글이 깨집니다
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = '실전매매_거래내역.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function TradeFinalView({ play, onNext, loading, lines, indicatorButtons, children }) {
  const { final } = play;
  const m = final.metrics;
  const stats = [
    ['최대 낙폭', `${m.max_drawdown_pct.toFixed(1)}%`],
    ['승률', m.win_rate === null ? '매도 없음' : `${m.win_rate.toFixed(0)}% (${m.wins}/${m.sells})`],
    ['평균 이익', m.avg_win === null ? '없음' : won(m.avg_win)],
    ['평균 손실', m.avg_loss === null ? '없음' : won(m.avg_loss)],
    ['거래 비용', won(m.fees)],
    ['회전율', `${m.turnover_pct.toFixed(0)}%`],
  ];
  return (
    <section data-testid="stock-check-trade-final" className="space-y-5 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <p className="text-xs text-slate-500">최종 자산</p>
        <p className="text-xl font-semibold text-slate-900">
          {won(m.final_total)} <span className={`text-base ${color(m.return_pct)}`}>{pct(m.return_pct)}</span>
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {final.benchmarks.map((b) => (
            <span key={b.code} data-testid="stock-check-trade-benchmark" className="mr-4">
              {b.name} {pct(b.return_pct)}
            </span>
          ))}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        {stats.map(([name, value]) => (
          <div key={name}>
            <dt className="text-xs text-slate-500">{name}</dt>
            <dd className="font-medium text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <EquityCurve points={final.equity} />
      {final.review.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-500">매매 점검</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-800">
            {final.review.map((r) => (
              <li key={r.code} data-testid="stock-check-trade-review">
                {r.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p data-testid="stock-check-trade-reveal" className="text-sm text-slate-700">
        실제 회사: <b>{final.reveal.stock.name}</b> ({final.reveal.stock.code}) · 공시일 {final.reveal.event_date} · 가상 10,000원 = 실제{' '}
        {won(final.base_price)} ·{' '}
        <a href={final.reveal.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
          DART 원문
        </a>
      </p>
      {final.reveal.figures?.length > 0 && <FigureTable figures={final.reveal.figures} withAmount testId="stock-check-trade-figure" />}
      <div>
        <p className="mb-2 text-xs text-slate-500">매매 중에 켰던 지표를 모두 켜 두었습니다. 버튼으로 끄고 켤 수 있습니다 (일봉에서만 표시).</p>
        {indicatorButtons}
        <CandleChart
          chart={final.chart}
          note="실제 날짜·가격입니다 (D-60 ~ D+20). 녹색 5일선, 주황 20일선, 보라 60일선, 회색 볼린저밴드. 아래 칸은 RSI(점선 70·30)와 MACD(파랑, 시그널 주황)입니다. 과거 결과이며 현재 종목에 대한 매매 신호가 아닙니다."
          testId="stock-check-trade-reveal-chart"
          lines={lines}
        />
      </div>
      {children}
      <div className="flex flex-wrap justify-end gap-2">
        {play.fills.length > 0 && (
          <button
            type="button"
            data-testid="stock-check-trade-csv"
            onClick={() => downloadCsv(play.fills)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
          >
            거래 내역 CSV 받기
          </button>
        )}
        <button
          type="button"
          data-testid="stock-check-trade-next"
          onClick={onNext}
          disabled={loading}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          다음 사례
        </button>
      </div>
    </section>
  );
}
