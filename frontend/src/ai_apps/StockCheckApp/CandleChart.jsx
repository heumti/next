import { useEffect, useRef } from 'react';
import { CandlestickSeries, HistogramSeries, createChart, createSeriesMarkers } from 'lightweight-charts';

// 최근 30거래일 캔들 차트. 서버가 준 시세와 표시 지점을 그대로 그립니다 (화면에서 판정하지 않음).

// 한국식 색: 오름 빨강, 내림 파랑 (미국식과 반대)
const UP = '#ef4444';
const DOWN = '#3b82f6';

// 차트 위 글자는 가장자리에서 잘리지 않게 짧게, 전체 설명은 차트 아래 목록에 둡니다.
const MARKER_STYLE = {
  surge_start: { color: '#f97316', shape: 'arrowUp', position: 'belowBar', text: '급등' },
  market_warning: { color: '#dc2626', shape: 'circle', position: 'aboveBar', text: '경보' },
  // 전환사채·유상증자 결정: 새 주식이 풀릴 수 있는 날이라 위험 신호와 같은 계열(보라)로 구분
  funding: { color: '#7c3aed', shape: 'square', position: 'aboveBar', text: '조달' },
  received: { color: '#334155', shape: 'arrowDown', position: 'aboveBar', text: '체크' },
};

export default function CandleChart({ chart }) {
  const containerRef = useRef(null);

  useEffect(() => {
    // 차트 라이브러리는 React가 아니라 DOM에 직접 그리므로, useEffect에서 만들고 정리(remove)까지 직접 합니다.
    const el = containerRef.current;
    const instance = createChart(el, {
      width: el.clientWidth,
      height: 280,
      layout: {
        background: { color: '#ffffff' },
        textColor: '#475569',
        attributionLogo: true, // 라이선스(Apache-2.0) 고지 조건: TradingView 로고를 끄지 않습니다
      },
      grid: { vertLines: { color: '#f1f5f9' }, horzLines: { color: '#f1f5f9' } },
      timeScale: { borderColor: '#e2e8f0' },
      rightPriceScale: { borderColor: '#e2e8f0' },
    });

    const candles = instance.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderUpColor: UP,
      borderDownColor: DOWN,
      wickUpColor: UP,
      wickDownColor: DOWN,
    });
    candles.setData(chart.candles.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));

    // 거래량은 같은 차트 아래쪽 20%에 막대로 겹쳐 그립니다 (별도 가격 축)
    const volume = instance.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: '' });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    volume.setData(
      chart.candles.map((c) => ({ time: c.time, value: c.volume, color: c.close >= c.open ? '#fecaca' : '#bfdbfe' }))
    );

    createSeriesMarkers(
      candles,
      chart.markers.map((m) => ({ time: m.time, ...MARKER_STYLE[m.type] }))
    );
    instance.timeScale().fitContent();

    // 창 크기가 바뀌면 차트 폭도 맞춥니다
    const observer = new ResizeObserver(() => instance.applyOptions({ width: el.clientWidth }));
    observer.observe(el);
    return () => {
      observer.disconnect();
      instance.remove();
    };
  }, [chart]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div data-testid="stock-check-chart" ref={containerRef} className="w-full" />
      {/* 차트 위 표시를 글로도 보여 줍니다 (화면 읽기 프로그램·테스트용) */}
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        {chart.markers.map((m) => (
          <li key={`${m.type}-${m.time}-${m.label}`} data-testid="stock-check-marker">
            <span style={{ color: MARKER_STYLE[m.type].color }}>●</span> {m.time} {m.label}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-slate-400">
        시세: 금융위원회 주식시세정보(전일 종가 기준). 차트는 과거 사실 확인용이며 매매 신호가 아닙니다.
      </p>
    </div>
  );
}
