import { useState } from 'react';

// 실전 매매 주문 칸 (§21). 여기 계산은 입력을 돕는 어림값이고, 주문 가능 여부와 체결은 서버가 정합니다.
const TICK = 10; // 호가 단위 (서버 trade_engine.TICK과 같은 값)
const BUY_FEE = 0.00015; // 매수 수수료 (서버 rules.SIM_BUY_COST와 같은 값)
const KINDS = {
  buy: [
    ['market', '시장가', '다음 거래일 시가에 삽니다.'],
    ['limit', '지정가', '정한 가격까지 내려오면 삽니다.'],
    ['stop', '돌파 매수', '정한 가격 위로 올라서면 삽니다.'],
  ],
  sell: [
    ['market', '시장가', '다음 거래일 시가에 팝니다.'],
    ['limit', '지정가', '정한 가격까지 올라오면 팝니다. 목표가에 팔 때 씁니다.'],
    ['stop', '손절', '정한 가격 아래로 내려가면 팝니다.'],
    ['trailing', '추적 손절', '보유 중 고점에서 정한 비율만큼 내려오면 팝니다.'],
  ],
};
const field = 'rounded-lg border border-slate-300 px-3 py-2 text-right text-sm';
const num = (text) => Number(text.replace(/[^0-9.]/g, '')) || 0;
const tick = (v) => Math.round(v / TICK) * TICK;

function NumberField({ label, unit, value, onChange, testId }) {
  return (
    <label className="block text-xs text-slate-500">
      {label}
      <span className="mt-1 flex items-center gap-1">
        <input
          data-testid={testId}
          inputMode="decimal"
          value={value ? value.toLocaleString('ko-KR') : ''}
          onChange={(e) => onChange(num(e.target.value))}
          className={`w-28 ${field}`}
        />
        <span>{unit}</span>
      </span>
    </label>
  );
}

export default function TradeOrderForm({ play, loading, onSubmit }) {
  const { account, quote } = play;
  const [side, setSide] = useState('buy');
  const [kind, setKind] = useState('market');
  const [qty, setQty] = useState(0);
  const [price, setPrice] = useState(0);
  const [trail, setTrail] = useState(5);
  const [splits, setSplits] = useState(1);
  const [gtc, setGtc] = useState(true);
  const [bracket, setBracket] = useState(false);
  const [stopPct, setStopPct] = useState(5);
  const [takePct, setTakePct] = useState(10);
  const [cancelSells, setCancelSells] = useState(false);
  const [riskPct, setRiskPct] = useState(1);
  const [memo, setMemo] = useState('');

  const needsPrice = kind === 'limit' || kind === 'stop';
  const buyPrice = needsPrice && price ? price : quote.close + TICK;
  const buyable = Math.floor(account.available_cash / (buyPrice * (1 + BUY_FEE)));
  const max = side === 'buy' ? buyable : cancelSells ? account.qty : account.sellable_qty;
  const reserved = account.qty - account.sellable_qty;

  // 손실 한도로 수량 정하기: 손절에 걸렸을 때 잃는 돈이 총자산의 riskPct%를 넘지 않는 수량
  const riskQty = stopPct ? Math.min(buyable, Math.floor((account.total * riskPct) / 100 / ((buyPrice * stopPct) / 100))) : 0;

  const pickSide = (value) => {
    setSide(value);
    setKind('market');
    setQty(0);
    setSplits(1);
  };
  const pickKind = (value) => {
    setKind(value);
    setSplits(1);
    // 가격 칸은 바로 쓸 수 있는 값으로 채워 둡니다: 아래에서 기다리는 주문은 -3%, 위에서 기다리는 주문은 +3%
    const below = (side === 'buy') === (value === 'limit');
    if (value === 'limit' || value === 'stop') setPrice(tick(quote.close * (below ? 0.97 : 1.03)));
  };

  const valid = qty > 0 && (!needsPrice || price > 0) && (kind !== 'trailing' || trail >= 1) && qty >= splits;
  const submit = async () => {
    const ok = await onSubmit({
      side,
      kind,
      qty,
      price: needsPrice ? price : undefined,
      trail_pct: kind === 'trailing' ? trail : undefined,
      splits,
      gtc: kind !== 'market' && gtc,
      stop_pct: side === 'buy' && bracket && stopPct ? stopPct : undefined,
      take_pct: side === 'buy' && bracket && takePct ? takePct : undefined,
      cancel_sells: side === 'sell' && cancelSells,
      memo,
    });
    if (ok) {
      setQty(0);
      setMemo('');
      setCancelSells(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="grid grid-cols-2 gap-2">
        {[
          ['buy', '매수', 'bg-rose-600 text-white'],
          ['sell', '매도', 'bg-blue-600 text-white'],
        ].map(([value, label, on]) => (
          <button
            key={value}
            type="button"
            data-testid={`stock-check-trade-side-${value}`}
            onClick={() => pickSide(value)}
            disabled={value === 'sell' && !account.qty}
            className={`rounded-lg py-2 text-sm font-medium disabled:opacity-40 ${side === value ? on : 'bg-slate-100 text-slate-600'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        {KINDS[side].map(([value, label]) => (
          <button
            key={value}
            type="button"
            data-testid={`stock-check-trade-kind-${value}`}
            onClick={() => pickKind(value)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${kind === value ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500">{KINDS[side].find(([value]) => value === kind)[2]}</p>

      <div className="flex flex-wrap gap-3">
        {needsPrice && <NumberField label="가격 (10원 단위)" unit="원" value={price} onChange={setPrice} testId="stock-check-trade-price" />}
        {kind === 'trailing' && <NumberField label="고점 대비 하락" unit="%" value={trail} onChange={setTrail} testId="stock-check-trade-trail" />}
        <NumberField label={`수량 (최대 ${max.toLocaleString('ko-KR')}주)`} unit="주" value={qty} onChange={(v) => setQty(Math.floor(v))} testId="stock-check-trade-qty" />
      </div>
      <div className="flex flex-wrap gap-1">
        {[10, 25, 50, 100].map((p) => (
          <button
            key={p}
            type="button"
            data-testid={`stock-check-trade-quick-${p}`}
            onClick={() => setQty(Math.floor((max * p) / 100))}
            className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
          >
            {p === 100 ? '최대' : `${p}%`}
          </button>
        ))}
      </div>
      {qty > 0 && (
        <p data-testid="stock-check-trade-preview" className="text-sm text-slate-700">
          예상 금액 약 <b>{Math.round(qty * (side === 'buy' ? buyPrice : needsPrice ? price : quote.close)).toLocaleString('ko-KR')}원</b>
        </p>
      )}

      {kind === 'market' && (
        <label className="flex items-center gap-2 text-xs text-slate-600">
          나눠서 체결
          <select
            data-testid="stock-check-trade-splits"
            value={splits}
            onChange={(e) => setSplits(Number(e.target.value))}
            className="rounded-md border border-slate-300 px-2 py-1 text-xs"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? '한 번에' : `${n}일에 나눠서`}
              </option>
            ))}
          </select>
        </label>
      )}
      {needsPrice && (
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" data-testid="stock-check-trade-gtc" checked={gtc} onChange={(e) => setGtc(e.target.checked)} />
          체결되거나 취소할 때까지 유지 (끄면 다음 거래일 하루만)
        </label>
      )}
      {side === 'sell' && reserved > 0 && (
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input
            type="checkbox"
            data-testid="stock-check-trade-cancel-sells"
            checked={cancelSells}
            onChange={(e) => setCancelSells(e.target.checked)}
          />
          걸어 둔 매도 주문({reserved.toLocaleString('ko-KR')}주)을 모두 취소하고 주문
        </label>
      )}
      {side === 'buy' && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" data-testid="stock-check-trade-bracket" checked={bracket} onChange={(e) => setBracket(e.target.checked)} />
            손절·익절 함께 걸기
          </label>
          {bracket && (
            <>
              <div className="flex flex-wrap gap-3">
                <NumberField label="손절 (체결가보다)" unit="% 아래" value={stopPct} onChange={setStopPct} testId="stock-check-trade-stop-pct" />
                <NumberField label="익절 (체결가보다)" unit="% 위" value={takePct} onChange={setTakePct} testId="stock-check-trade-take-pct" />
              </div>
              <p className="text-xs text-slate-500">체결 다음 거래일부터 작동하고, 한쪽이 체결되면 다른 쪽은 취소됩니다.</p>
              <div className="flex flex-wrap items-end gap-2">
                <NumberField label="손실 한도 (총자산의)" unit="%" value={riskPct} onChange={setRiskPct} testId="stock-check-trade-risk-pct" />
                <button
                  type="button"
                  data-testid="stock-check-trade-risk-apply"
                  onClick={() => setQty(riskQty)}
                  className="rounded-md bg-white px-2.5 py-2 text-xs font-medium text-slate-700 ring-1 ring-slate-300"
                >
                  이 한도로 {riskQty.toLocaleString('ko-KR')}주 넣기
                </button>
              </div>
            </>
          )}
        </div>
      )}
      <input
        data-testid="stock-check-trade-memo"
        value={memo}
        maxLength={100}
        onChange={(e) => setMemo(e.target.value)}
        placeholder="주문 이유 (끝난 뒤 복기할 때 보여 줍니다)"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />
      <button
        type="button"
        data-testid="stock-check-trade-submit"
        onClick={submit}
        disabled={loading || !valid}
        className={`w-full rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${side === 'buy' ? 'bg-rose-600' : 'bg-blue-600'}`}
      >
        {side === 'buy' ? '매수 주문 걸기' : '매도 주문 걸기'}
      </button>
    </div>
  );
}
