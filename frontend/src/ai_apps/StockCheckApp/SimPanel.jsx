import { useRef, useState } from 'react';
import apiClient from '../../api/client';
import CandleChart from './CandleChart';
import FigureTable from './FigureTable';

// 모의 투자 대응 훈련 화면. 체결·손익·비교 기준은 서버(코드)가 계산한 값을 그대로 보여 줍니다.
// 진행 중에는 서버가 실제 주식 수·체결가를 보내지 않습니다 (1주 가격으로 종목을 짐작하지 않게).
// 대신 서버가 계산한 '가상 수량'(공시 전날 종가 = 1주 10,000원으로 둔 지수 가격 기준)을 보여 줍니다.

const UNIT = 10_000; // 주문 금액 단위 (서버 schema의 multiple_of와 같은 값)
const CHART_NOTE =
  '가격은 공시 전날(D-1) 종가 = 100인 지수입니다. 주문은 다음 거래일 시가에 체결되고, 첫 주문은 공시 다음 거래일(D+1) 시가에 체결됩니다.';
const REVEAL_NOTE = '실제 날짜·가격입니다 (D-60 ~ D+20). 과거 결과이며 현재 종목에 대한 매매 신호가 아닙니다.';
const SIDES = [
  ['buy', '매수', 'border-rose-300 text-rose-700'],
  ['sell', '매도', 'border-blue-300 text-blue-700'],
  ['hold', '그대로 유지', 'border-slate-300 text-slate-700'],
];

const VIRTUAL_NOTE = '가상 수량: 공시 전날 종가를 1주 10,000원으로 둔 지수 가격 기준입니다. 실제 수량·체결가는 끝난 뒤 공개됩니다.';
const VIRTUAL_NOTE_DONE = '가상 수량: 공시 전날 종가를 1주 10,000원으로 둔 지수 가격 기준입니다. 실제 수량·체결가는 아래 체결 내역에 있습니다.';

const won = (v) => `${Math.round(v).toLocaleString('ko-KR')}원`;
const man = (v) => `${(v / 10_000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}만`;
const pct = (v, digits = 1) => `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`;
const shares = (v) => `${Math.round(v).toLocaleString('ko-KR')}주`;
const floorUnit = (v) => Math.floor(v / UNIT) * UNIT;
const pnlColor = (v) => (v > 0 ? 'text-rose-600' : v < 0 ? 'text-blue-600' : 'text-slate-700');

// 시점별 표의 '주문' 칸 글자
function orderText(h) {
  if (!h.side) return '—';
  if (h.side === 'hold') return '유지';
  const label = h.side === 'buy' ? '매수' : '매도';
  const asked = h.all ? (h.side === 'buy' ? '현금 전부' : '전량') : man(h.requested);
  return `${label} ${asked} → 체결 ${man(h.filled_amount)}`;
}

// 시점별 평가금액·수익률·가상 보유 수량과 그때 낸 주문. 값은 모두 서버가 계산한 그대로입니다.
function HistoryTable({ history, done = false }) {
  if (!history?.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <p className="text-xs font-semibold text-slate-500">시점별 평가 (각 날짜 종가 기준)</p>
      <div className="mt-1 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-1 pr-2 font-medium">시점</th>
              <th className="py-1 pr-2 font-medium">평가금액</th>
              <th className="py-1 pr-2 font-medium">수익률</th>
              <th className="py-1 pr-2 font-medium">보유분</th>
              <th className="whitespace-nowrap py-1 pr-2 font-medium">수량(가상)</th>
              <th className="py-1 font-medium">주문</th>
            </tr>
          </thead>
          <tbody className="text-slate-700">
            {history.map((h) => (
              <tr key={h.day} data-testid="stock-check-sim-history-row" className="border-t border-slate-100">
                <td className="py-1 pr-2">{h.day}</td>
                <td className="whitespace-nowrap py-1 pr-2">{man(h.total)}</td>
                <td className={`whitespace-nowrap py-1 pr-2 ${pnlColor(h.pnl_pct)}`}>{pct(h.pnl_pct, 2)}</td>
                <td className={`whitespace-nowrap py-1 pr-2 ${pnlColor(h.position_pnl_pct ?? 0)}`}>
                  {h.position_pnl_pct === null || h.position_pnl_pct === undefined ? '—' : pct(h.position_pnl_pct)}
                </td>
                <td className="whitespace-nowrap py-1 pr-2">약 {shares(h.virtual_qty)}</td>
                <td className="py-1 text-xs">{orderText(h)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-slate-400">{done ? VIRTUAL_NOTE_DONE : VIRTUAL_NOTE}</p>
    </div>
  );
}

// 입력하는 동안 '체결 후 예상 비중'을 보여 줍니다. 지금 종가 기준 어림값이라 실제 체결(다음 시가)과 다를 수 있습니다.
function expectedWeight(portfolio, side, amount, all) {
  const { stock_value: stock, total } = portfolio;
  if (!total) return 0;
  if (side === 'buy') return (Math.min(stock + (all ? portfolio.cash : amount), total) / total) * 100;
  if (side === 'sell') return (Math.max(all ? 0 : stock - amount, 0) / total) * 100;
  return (stock / total) * 100;
}

// 입력 금액이 가상 수량으로 몇 주쯤인지 (지금 종가 기준 어림값)
function expectedQty(portfolio, side, amount, all) {
  if (!portfolio.virtual_price) return 0;
  if (side === 'sell') return all ? portfolio.virtual_qty : Math.min(amount / portfolio.virtual_price, portfolio.virtual_qty);
  return (all ? portfolio.cash : amount) / portfolio.virtual_price;
}

function PortfolioCard({ portfolio, dayLabel }) {
  return (
    <div data-testid="stock-check-sim-portfolio" className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-xs font-semibold text-slate-500">{dayLabel} 종가 기준 자금 현황</p>
      <div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div>
          <p className="text-xs text-slate-500">현금</p>
          <p className="font-medium text-slate-900">{won(portfolio.cash)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">주식 평가액</p>
          <p className="font-medium text-slate-900">{won(portfolio.stock_value)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">총자산</p>
          <p className="font-medium text-slate-900">{won(portfolio.total)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">손익</p>
          <p className={`font-medium ${portfolio.pnl >= 0 ? 'text-rose-600' : 'text-blue-600'}`}>
            {won(portfolio.pnl)} ({pct(portfolio.pnl_pct, 2)})
          </p>
        </div>
      </div>
      <div className="mt-3">
        <div className="flex justify-between text-xs text-slate-500">
          <span>주식 비중</span>
          <span data-testid="stock-check-sim-weight">{portfolio.weight_pct.toFixed(1)}%</span>
        </div>
        <div className="mt-1 h-2 rounded-full bg-slate-200">
          <div className="h-2 rounded-full bg-slate-900" style={{ width: `${Math.min(portfolio.weight_pct, 100)}%` }} />
        </div>
        <p data-testid="stock-check-sim-holding" className="mt-1 text-xs text-slate-500">
          보유 수량(가상) 약 {shares(portfolio.virtual_qty)} · 가상 1주 {won(portfolio.virtual_price)}
          {portfolio.position_pnl_pct !== null && portfolio.position_pnl_pct !== undefined && (
            <> · 보유분 평가손익 {pct(portfolio.position_pnl_pct)}</>
          )}
        </p>
      </div>
    </div>
  );
}

function FillList({ fills }) {
  if (!fills.length) return null;
  return (
    <ul className="space-y-1 text-sm text-slate-700">
      {fills.map((f) => (
        <li key={f.stage} data-testid="stock-check-sim-fill">
          {f.day} {f.side === 'buy' ? '매수' : '매도'}: {f.all ? (f.side === 'buy' ? '현금 전부' : '전량') : `입력 ${won(f.requested)}`} → 체결{' '}
          {won(f.filled_amount)}
          {f.note && <span className="ml-1 text-xs text-amber-700">({f.note})</span>}
        </li>
      ))}
    </ul>
  );
}

function OrderForm({ play, loading, onSubmit }) {
  const [side, setSide] = useState('');
  const [amount, setAmount] = useState(0);
  const [all, setAll] = useState(false);
  const { portfolio } = play;
  const firstStep = play.stage === 0;

  const pick = (value) => {
    setSide(value);
    setAmount(0);
    setAll(false);
  };
  // 빠른 버튼: 매수는 현금, 매도는 보유 평가액의 비율. '전부'는 서버에 all로 보내 금액과 상관없이 처리합니다.
  const quick = (ratio) => {
    const base = side === 'buy' ? portfolio.cash : portfolio.stock_value;
    setAll(ratio === 1);
    setAmount(floorUnit(base * ratio));
  };
  const typed = (text) => {
    setAll(false);
    setAmount(Number(text.replace(/[^0-9]/g, '')) || 0); // 숫자만 받고, 표시할 때 쉼표를 넣습니다
  };

  const needsAmount = side === 'buy' || side === 'sell';
  const valid = side === 'hold' || (needsAmount && (all || (amount > 0 && amount % UNIT === 0)));
  const submit = () => onSubmit({ side, amount: needsAmount && !all ? amount : undefined, all: needsAmount && all });

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <p className="text-sm font-medium text-slate-900">
        {firstStep ? '공시 다음 거래일(D+1) 시가에 어떻게 할까요?' : `${play.day_label}까지 봤습니다. 다음 거래일 시가에 어떻게 할까요?`}
      </p>
      <div className="flex flex-wrap gap-2">
        {SIDES.map(([value, label, style]) => (
          <button
            key={value}
            type="button"
            data-testid={`stock-check-sim-side-${value}`}
            onClick={() => pick(value)}
            disabled={loading || (value === 'sell' && !play.can_sell)}
            className={`rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-40 ${style} ${
              side === value ? 'ring-2 ring-slate-900' : ''
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {needsAmount && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              data-testid="stock-check-sim-amount"
              inputMode="numeric"
              value={amount ? amount.toLocaleString('ko-KR') : ''}
              onChange={(e) => typed(e.target.value)}
              placeholder={side === 'buy' ? '매수할 금액' : '매도할 금액'}
              className="w-44 rounded-lg border border-slate-300 px-3 py-2 text-right text-sm"
            />
            <span className="text-sm text-slate-500">원</span>
            {[0.25, 0.5, 1].map((r) => (
              <button
                key={r}
                type="button"
                data-testid={`stock-check-sim-quick-${r * 100}`}
                onClick={() => quick(r)}
                className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
              >
                {r === 1 ? (side === 'buy' ? '현금 전부' : '전량') : `${r * 100}%`}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            {side === 'buy' ? `가능 금액: 현금 ${won(portfolio.cash)}` : `보유 평가액: ${won(portfolio.stock_value)}`} · 1만 원 단위
          </p>
          <p data-testid="stock-check-sim-preview" className="text-sm text-slate-700">
            체결 후 예상 비중 약 <b>{expectedWeight(portfolio, side, amount, all).toFixed(0)}%</b> · 가상 수량 약{' '}
            <b>{shares(expectedQty(portfolio, side, amount, all))}</b> {side === 'buy' ? '추가' : '매도'}
            <span className="ml-1 text-xs text-slate-400">(다음 거래일 시가에 따라 달라질 수 있습니다)</span>
          </p>
        </div>
      )}
      <button
        type="button"
        data-testid="stock-check-sim-submit"
        onClick={submit}
        disabled={loading || !valid}
        className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {loading ? '처리하는 중...' : side === 'hold' ? '그대로 두고 다음으로' : '주문하기'}
      </button>
    </div>
  );
}

function FinalView({ final, history, onNext, loading }) {
  return (
    <section data-testid="stock-check-sim-final" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-700">
        최종 <b>{won(final.result.final_total)}</b> ({pct(final.result.return_pct, 2)}) · 최대 낙폭 {final.result.max_drawdown_pct.toFixed(1)}% ·
        회전율 {final.result.turnover_pct.toFixed(0)}% · 종목 자체 D+1 시가 → D+20 종가 {pct(final.stock_return_pct)}
      </p>
      <CandleChart chart={final.chart} note={REVEAL_NOTE} testId="stock-check-sim-reveal-chart" />
      <p data-testid="stock-check-sim-reveal" className="text-sm text-slate-700">
        실제 회사: <b>{final.reveal.stock.name}</b> ({final.reveal.stock.code}) · 공시일 {final.reveal.event_date} ·{' '}
        <a href={final.reveal.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
          DART 원문
        </a>
      </p>
      {final.reveal.figures?.length > 0 && <FigureTable figures={final.reveal.figures} withAmount testId="stock-check-sim-figure" />}
      <HistoryTable history={history} done />
      {final.fills.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-500">체결 내역 (이제 수량·체결가를 공개합니다)</p>
          <table className="mt-1 w-full text-left text-sm">
            <tbody className="text-slate-700">
              {final.fills.map((f) => (
                <tr key={f.stage} data-testid="stock-check-sim-fill-detail" className="border-t border-slate-100">
                  <td className="py-1">{f.day}</td>
                  <td className="py-1">{f.side === 'buy' ? '매수' : '매도'}</td>
                  <td className="py-1">
                    {f.qty.toLocaleString('ko-KR')}주 × {won(f.price)}
                  </td>
                  <td className="py-1">{won(f.filled_amount)}</td>
                  <td className="py-1 text-xs text-slate-500">비용 {won(f.fee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div>
        <p className="text-xs font-semibold text-slate-500">같은 사례의 비교 기준</p>
        <table className="mt-1 w-full text-left text-sm">
          <tbody className="text-slate-700">
            <tr className="border-t border-slate-200 font-medium">
              <td className="py-1">내 결과</td>
              <td className="py-1">{won(final.result.final_total)}</td>
              <td className="py-1">{pct(final.result.return_pct, 2)}</td>
            </tr>
            {final.benchmarks.map((b) => (
              <tr key={b.code} data-testid="stock-check-sim-benchmark" className="border-t border-slate-100">
                <td className="py-1">{b.name}</td>
                <td className="py-1">{won(b.final_total)}</td>
                <td className="py-1">{pct(b.return_pct, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {final.habits.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-amber-800">
          {final.habits.map((h) => (
            <li key={h.code} data-testid="stock-check-sim-habit">
              {h.label}
            </li>
          ))}
        </ul>
      )}
      <div className="rounded-lg bg-slate-50 p-3">
        <p className="text-xs font-semibold text-slate-500">해설</p>
        <p data-testid="stock-check-sim-explanation" className="mt-1 text-sm text-slate-800">
          {final.explanation}
        </p>
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          data-testid="stock-check-sim-next"
          onClick={onNext}
          disabled={loading}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? '불러오는 중...' : '다음 문제'}
        </button>
      </div>
    </section>
  );
}

export default function SimPanel({ slug, onFatal }) {
  const [play, setPlay] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const topRef = useRef(null);

  const call = async (body) => {
    setLoading(true);
    setMessage('');
    try {
      const res = await apiClient.post(`/api/ai-apps/${slug}/run`, body);
      return res.data?.result ?? null;
    } catch (err) {
      const status = err.response?.status;
      if (!status || status >= 500) {
        onFatal(new Error(err.response?.data?.detail || '서비스 오류')); // 오류 화면으로 넘김 (이 앱 안에서만 격리)
      } else {
        // 서버가 상태를 보고 거절한 주문(현금 초과 등)은 그 이유를 그대로 보여 줍니다
        const detail = err.response?.data?.detail;
        setMessage(typeof detail === 'string' ? detail : '주문을 확인해 주세요. (1만 원 단위)');
      }
      return null;
    } finally {
      setLoading(false);
    }
  };

  const start = async () => {
    const data = await call({ action: 'sim_start' });
    if (!data) return;
    setPlay(data.sim_id ? data : null);
    if (data.message) setMessage(data.message);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const decide = async (order) => {
    const data = await call({ action: 'sim_decide', sim_id: play.sim_id, stage: play.stage, ...order });
    if (data) setPlay(data);
  };

  return (
    <div ref={topRef} className="space-y-4">
      <p data-testid="stock-check-sim-disclaimer" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
        과거 사례로 대응을 연습하는 기능입니다. 가상 자금이며, 현재 종목에 대한 매수·매도 추천이 아닙니다.
      </p>
      {!play && (
        <>
          <p className="text-sm text-slate-600">
            가상 자금 1,000만 원으로 가린 과거 사례에 주문을 넣어 봅니다. 공시 전날, D+5, D+10에 한 번씩 매수·매도·유지를 고르고,
            D+20 종가로 결과를 봅니다. 진행 중에는 가상 수량으로 보유량을 보여 주고, 회사 이름과 실제 주식 수·가격은 끝난 뒤에
            공개됩니다.
          </p>
          <button
            type="button"
            data-testid="stock-check-sim-start"
            onClick={start}
            disabled={loading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {loading ? '불러오는 중...' : '모의 투자 대응 시작'}
          </button>
        </>
      )}
      {message && (
        <p data-testid="stock-check-sim-message" className="text-sm text-rose-600">
          {message}
        </p>
      )}

      {play && (
        <>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-900">
              {play.company} · 공시: {play.disclosure.title}
            </p>
            <FigureTable figures={play.disclosure.figures} testId="stock-check-sim-question-figure" />
            <p className="mt-2 text-xs text-slate-500">
              [{play.disclosure.kind_label}] {play.disclosure.meaning}
            </p>
          </div>
          {play.final ? (
            <FinalView final={play.final} history={play.history} onNext={start} loading={loading} />
          ) : (
            <>
              <PortfolioCard portfolio={play.portfolio} dayLabel={play.day_label} />
              <CandleChart chart={play.chart} note={CHART_NOTE} testId="stock-check-sim-chart" />
              <FillList fills={play.fills} />
              {/* 주문하면서 지난 흐름을 같이 보도록 넓은 화면에서는 주문 칸 옆에 시점별 표를 둡니다 */}
              <div className="grid gap-4 lg:grid-cols-5">
                {/* 단계가 바뀌면 입력칸을 비우려고 key로 새로 만듭니다 */}
                <div className="lg:col-span-2">
                  <OrderForm key={play.stage} play={play} loading={loading} onSubmit={decide} />
                </div>
                <div className="lg:col-span-3">
                  <HistoryTable history={play.history} />
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
