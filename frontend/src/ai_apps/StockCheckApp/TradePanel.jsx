import { useEffect, useMemo, useState } from 'react';
import apiClient from '../../api/client';
import CandleChart from './CandleChart';
import FigureTable from './FigureTable';
import TradeFinalView from './TradeFinalView';
import TradeOrderForm from './TradeOrderForm';

// 실전 매매 화면 (§21): 가린 과거 사례를 하루씩 넘기며 거래합니다.
// 체결·잔고·지표는 모두 서버가 계산하고, 진행 중에는 오늘까지의 가상 가격만 받습니다.
const GROUPS = [
  ['ma', '이동평균'],
  ['bb', '볼린저밴드'],
  ['rsi', 'RSI'],
  ['macd', 'MACD'],
];
// 이번 판에서 한 번이라도 켠 지표를 이 브라우저에 적어 둡니다. 끝난 뒤 결과 차트에 그대로 켜서 복기하기 위해서이고,
// 도중에 새로고침해도 남아야 해서 화면 상태(useState)만으로는 부족합니다. 저장이 막힌 브라우저에서는 지금 켠 것만 씁니다.
const USED_KEY = 'stock-check-trade-indicators';
function readUsed(tradeId) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(USED_KEY));
    return saved?.id === tradeId && Array.isArray(saved.keys) ? saved.keys : [];
  } catch {
    return [];
  }
}
function addUsed(tradeId, keys) {
  try {
    const merged = [...new Set([...readUsed(tradeId), ...keys])];
    window.localStorage.setItem(USED_KEY, JSON.stringify({ id: tradeId, keys: merged }));
  } catch {
    // 저장 공간이 막혀 있어도 매매는 계속할 수 있어야 합니다
  }
}
const STATUS = { open: '대기', filled: '체결', cancelled: '취소', expired: '만료' };
const CHART_NOTE =
  '공시 전날 종가를 10,000원으로 바꾼 가상 가격입니다. 녹색 5일선, 주황 20일선, 보라 60일선, 회색 볼린저밴드.';
const won = (v) => `${Math.round(v).toLocaleString('ko-KR')}원`;
const pct = (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
const color = (v) => (v > 0 ? 'text-rose-600' : v < 0 ? 'text-blue-600' : 'text-slate-900');

function Stat({ name, value, tone = 'text-slate-900', testId }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{name}</p>
      <p data-testid={testId} className={`text-sm font-medium ${tone}`}>
        {value}
      </p>
    </div>
  );
}

function Account({ account: a }) {
  return (
    <div data-testid="stock-check-trade-account" className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4">
      <Stat name="총자산" value={`${won(a.total)} (${pct(a.pnl_pct)})`} tone={color(a.pnl)} />
      <Stat name="주문 가능 현금" value={won(a.available_cash)} testId="stock-check-trade-cash" />
      <Stat name="보유 수량" value={`${a.qty.toLocaleString('ko-KR')}주 (비중 ${a.weight_pct.toFixed(0)}%)`} testId="stock-check-trade-holding" />
      <Stat name="평균 단가" value={a.avg_price ? won(a.avg_price) : '없음'} />
      <Stat name="평가 손익" value={a.qty ? `${won(a.unrealized)} (${pct(a.unrealized_pct)})` : '없음'} tone={color(a.unrealized)} />
      <Stat name="실현 손익" value={won(a.realized)} tone={color(a.realized)} />
      <Stat name="거래 비용" value={won(a.fees)} />
      <Stat name="현금" value={won(a.cash)} />
    </div>
  );
}

function Orders({ orders, onCancel, loading }) {
  const [showAll, setShowAll] = useState(false);
  const open = orders.filter((o) => o.status === 'open');
  const rows = showAll ? orders : open;
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-500">걸어 둔 주문 {open.length}건</p>
        {orders.length > open.length && (
          <button type="button" onClick={() => setShowAll(!showAll)} className="text-xs text-slate-500 underline">
            {showAll ? '대기 중만 보기' : '지난 주문도 보기'}
          </button>
        )}
      </div>
      {rows.length === 0 && <p className="mt-2 text-sm text-slate-500">대기 중인 주문이 없습니다.</p>}
      <ul className="mt-1 divide-y divide-slate-100">
        {rows.map((o) => (
          <li key={o.id} data-testid="stock-check-trade-order" className="flex items-center justify-between gap-2 py-2 text-sm text-slate-700">
            <span>
              <b className={o.side === 'buy' ? 'text-rose-600' : 'text-blue-600'}>{o.label}</b> {(o.status === 'open' ? o.remaining : o.qty).toLocaleString('ko-KR')}주
              {o.price && ` · ${won(o.price)}`}
              {o.trail_pct && ` (고점 대비 -${o.trail_pct}%)`}
              <span className="ml-1 text-xs text-slate-400">
                {o.day} 주문{o.status !== 'open' && ` · ${o.status === 'expired' && o.remaining < o.qty ? '일부 체결' : STATUS[o.status]}`}
              </span>
              {o.note && <span className="block text-xs text-amber-700">{o.note}</span>}
            </span>
            {o.status === 'open' && (
              <button
                type="button"
                data-testid="stock-check-trade-cancel"
                onClick={() => onCancel(o.id)}
                disabled={loading}
                className="shrink-0 rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-700"
              >
                취소
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Fills({ fills }) {
  if (!fills.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <p className="text-xs font-semibold text-slate-500">체결 내역</p>
      <ul className="mt-1 divide-y divide-slate-100 text-sm text-slate-700">
        {[...fills].reverse().map((f, i) => (
          <li key={fills.length - i} data-testid="stock-check-trade-fill" className="py-2">
            {f.day} <b className={f.side === 'buy' ? 'text-rose-600' : 'text-blue-600'}>{f.label}</b> {f.qty.toLocaleString('ko-KR')}주 × {won(f.price)}
            {f.realized !== null && <span className={`ml-2 ${color(f.realized)}`}>실현 {won(f.realized)}</span>}
            {f.note && <span className="block text-xs text-amber-700">{f.note}</span>}
            {f.memo && <span className="block text-xs text-slate-500">이유: {f.memo}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PastPlays({ rows }) {
  if (!rows.length) return null;
  return (
    <div className="overflow-x-auto">
      <p className="text-xs font-semibold text-slate-500">지난 기록</p>
      <table className="mt-1 w-full text-left text-sm text-slate-700">
        <thead className="text-xs text-slate-500">
          <tr>
            <th className="py-1 pr-3 font-medium">사례</th>
            <th className="py-1 pr-3 font-medium">내 수익률</th>
            <th className="py-1 pr-3 font-medium">보유했다면</th>
            <th className="py-1 font-medium">최대 낙폭</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} data-testid="stock-check-trade-past" className="border-t border-slate-100">
              <td className="py-1 pr-3">
                {r.company} <span className="text-xs text-slate-400">{r.kind_label}</span>
              </td>
              <td className={`py-1 pr-3 ${color(r.return_pct)}`}>{pct(r.return_pct)}</td>
              <td className="py-1 pr-3">{pct(r.keep_pct)}</td>
              <td className="py-1">{r.max_drawdown_pct.toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TradePanel({ slug, onFatal, active }) {
  const [play, setPlay] = useState(null);
  const [past, setPast] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [groups, setGroups] = useState(['ma']);

  const call = async (body) => {
    setLoading(true);
    setMessage('');
    setConfirmEnd(false);
    try {
      const res = await apiClient.post(`/api/ai-apps/${slug}/run`, body);
      return res.data?.result ?? null;
    } catch (err) {
      const status = err.response?.status;
      if (!status || status >= 500) {
        onFatal(new Error(err.response?.data?.detail || '서비스 오류')); // 이 앱 안에서만 격리되는 오류 화면으로
      } else {
        const detail = err.response?.data?.detail;
        setMessage(typeof detail === 'string' ? detail : '입력값을 확인해 주세요. 가격은 10원 단위, 비율은 1~30%(익절은 100%까지)입니다.');
      }
      return null;
    } finally {
      setLoading(false);
    }
  };

  // 시작 화면이 보일 때만 지난 기록을 받아 옵니다. 부가 정보라 실패해도 시작은 할 수 있게 오류를 넘기지 않습니다.
  useEffect(() => {
    if (!active || play) return;
    apiClient
      .post(`/api/ai-apps/${slug}/run`, { action: 'trade_history' })
      .then((res) => setPast(res.data?.result?.rows ?? []))
      .catch(() => setPast([]));
  }, [active, play, slug]);

  const update = (data) => {
    if (!data) return false;
    setPlay(data.trade_id ? data : null);
    if (data.final || data.resumed) {
      const used = readUsed(data.trade_id);
      if (used.length) setGroups(used);
    }
    if (data.message) setMessage(data.message);
    return true;
  };
  const start = async () => update(await call({ action: 'trade_start' }));
  const send = async (action, extra) => update(await call({ action, trade_id: play.trade_id, day: play.day, ...extra }));

  useEffect(() => {
    if (play && !play.final) addUsed(play.trade_id, groups);
  }, [play, groups]);

  // 배열을 매번 새로 만들면 차트가 다시 그려지므로, 내용이 바뀔 때만 새로 만듭니다
  const lines = useMemo(() => (play?.indicators ?? []).filter((l) => groups.includes(l.group)), [play, groups]);
  const priceLines = useMemo(() => {
    if (!play || play.final) return [];
    const marks = play.orders
      .filter((o) => o.status === 'open' && o.price)
      .map((o) => ({ price: o.price, title: o.label.replace('(함께 건 주문)', ''), color: o.side === 'buy' ? '#dc2626' : '#2563eb' }));
    return play.account.avg_price ? [...marks, { price: play.account.avg_price, title: '평균 단가', color: '#0f172a' }] : marks;
  }, [play]);

  if (!play) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          가상 자금 1,000만 원으로 가린 과거 사례를 하루씩 넘기며 거래합니다. 공시 당일 종가까지 보고 시작해 20거래일 뒤에 끝나고,
          회사 이름과 실제 가격은 끝난 뒤에 공개됩니다. 도중에 나가도 이어서 할 수 있습니다.
        </p>
        <button
          type="button"
          data-testid="stock-check-trade-start"
          onClick={start}
          disabled={loading}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? '불러오는 중...' : '실전 매매 시작'}
        </button>
        {message && <p data-testid="stock-check-trade-message" className="text-sm text-rose-600">{message}</p>}
        <PastPlays rows={past} />
      </div>
    );
  }

  const indicatorButtons = (
    <div className="mb-2 flex flex-wrap gap-1">
      {GROUPS.map(([key, name]) => (
        <button
          key={key}
          type="button"
          data-testid={`stock-check-trade-indicator-${key}`}
          aria-pressed={groups.includes(key)}
          onClick={() => setGroups((prev) => (prev.includes(key) ? prev.filter((g) => g !== key) : [...prev, key]))}
          className={`rounded-md px-2.5 py-1 text-xs font-medium ${groups.includes(key) ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
        >
          {name}
        </button>
      ))}
    </div>
  );

  const left = play.last_day - play.day;
  const step = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50';
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm font-semibold text-slate-900">A사 · 공시: {play.disclosure.title}</p>
        {!play.final && <FigureTable figures={play.disclosure.figures} testId="stock-check-trade-question-figure" />}
        <p className="mt-2 text-xs text-slate-500">
          [{play.disclosure.kind_label}] {play.disclosure.meaning}
        </p>
      </div>
      {play.final ? (
        <TradeFinalView play={play} onNext={start} loading={loading} lines={lines} indicatorButtons={indicatorButtons}>
          <Fills fills={play.fills} />
        </TradeFinalView>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-700">
              <b data-testid="stock-check-trade-day">{play.day_label}</b> 종가{' '}
              <b className={color(play.quote.change_pct)}>
                {won(play.quote.close)} ({pct(play.quote.change_pct)})
              </b>
              <span className="ml-2 text-xs text-slate-500">
                시가 {won(play.quote.open)} · 고가 {won(play.quote.high)} · 저가 {won(play.quote.low)} · 거래량 20일 평균의 {play.quote.volume_ratio}배
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="stock-check-trade-advance"
                onClick={() => send('trade_advance', {})}
                disabled={loading}
                className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                다음 날
              </button>
              <button type="button" data-testid="stock-check-trade-advance-5" onClick={() => send('trade_advance', { days: 5 })} disabled={loading} className={step}>
                5일 뒤
              </button>
              <button
                type="button"
                data-testid="stock-check-trade-advance-fill"
                onClick={() => send('trade_advance', { days: left, until_fill: true })}
                disabled={loading || !play.orders.some((o) => o.status === 'open')}
                title="체결이 없으면 마지막 날까지 진행합니다"
                className={step}
              >
                다음 체결까지
              </button>
              <button
                type="button"
                data-testid="stock-check-trade-advance-end"
                onClick={() => (confirmEnd ? send('trade_advance', { days: left }) : setConfirmEnd(true))}
                disabled={loading}
                className={step}
              >
                {confirmEnd ? `한 번 더 누르면 남은 ${left}일을 넘깁니다` : '끝까지'}
              </button>
            </div>
          </div>
          {message && <p data-testid="stock-check-trade-message" className="text-sm text-rose-600">{message}</p>}
          <Account account={play.account} />
          {/* min-w-0: 없으면 좁은 화면에서 칸이 차트 폭보다 줄어들지 못해 화면 밖으로 넘칩니다 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            <div className="min-w-0 space-y-4 lg:col-span-3">
              <div>
                {indicatorButtons}
                <CandleChart chart={play.chart} note={CHART_NOTE} testId="stock-check-trade-chart" lines={lines} priceLines={priceLines} />
              </div>
              <Orders orders={play.orders} loading={loading} onCancel={(id) => send('trade_cancel', { order_id: id })} />
              <Fills fills={play.fills} />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <TradeOrderForm key={play.trade_id} play={play} loading={loading} onSubmit={(order) => send('trade_order', order)} />
            </div>
          </div>
        </>
      )}
      <p className="text-xs text-slate-400">{play.disclaimer}</p>
    </div>
  );
}
