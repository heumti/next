import { useEffect, useRef, useState } from 'react';

// SVG는 viewBox 기준으로 그린 뒤 화면 폭에 맞춰 통째로 줄어듭니다. 휴대폰처럼 좁은 화면에서는 글자까지 줄어
// 6px 안팎이 되므로, 실제 그려지는 폭을 재서 "화면에서 보이는 글자 크기"가 일정하게 글자 크기를 거꾸로 계산합니다.
function useWidth(fallback) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width || fallback));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, width];
}

// 차트 두 개(역량 레이더, 성장 꺾은선). 새 패키지를 넣지 않으려고 SVG로 직접 그립니다(설계서 §11-3).
// 색은 이번 기록 = 남색, 직전 기록 = 주황(색맹 구분 검사 통과). 색만으로 구분하지 않도록
// 직전 기록은 점선으로도 그리고, 같은 숫자를 표로도 보여 줍니다.
export const CURRENT_COLOR = '#4f46e5';
export const PREVIOUS_COLOR = '#f47230';

// ---------- 역량 레이더(육각형) ----------
// 꼭짓점 i의 위치: 12시 방향에서 시계 방향으로 60°씩. r은 0~1(점수/100).
function polar(i, count, r, radius) {
  const angle = -Math.PI / 2 + (2 * Math.PI * i) / count;
  return [Math.cos(angle) * r * radius, Math.sin(angle) * r * radius];
}

function polygon(values, radius) {
  return values.map((v, i) => polar(i, values.length, Math.max(0, Math.min(100, v)) / 100, radius).join(',')).join(' ');
}

export function RadarChart({ scores, previous }) {
  // scores: [{ game, competency, score }], previous: { game: score } 또는 null
  const radius = 110;
  const count = scores.length;
  const values = scores.map((s) => s.score);
  const prevValues = previous ? scores.map((s) => previous[s.game] ?? 0) : null;
  const [hover, setHover] = useState(null);
  const [boxRef, width] = useWidth(380);
  // 화면에서 이름 13px·점수 13px로 보이도록 viewBox 단위 글자 크기를 정합니다(좁을수록 커짐, 너무 커지지 않게 제한).
  const scale = 380 / Math.max(260, width);
  const fs = Math.min(18, 13 * scale);
  const fsSmall = Math.min(14, 10 * scale);

  return (
    <figure ref={boxRef} data-testid="brain-check-radar" className="mx-auto w-full max-w-md">
      <svg viewBox="-190 -150 380 300" className="w-full" role="img" aria-label="역량별 점수 육각형 차트">
        {/* 바탕 눈금: 25·50·75·100점 육각형. 데이터보다 옅게 */}
        {[25, 50, 75, 100].map((t) => (
          <polygon
            key={t}
            points={polygon(Array(count).fill(t), radius)}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth={t === 100 ? 1.5 : 1}
          />
        ))}
        {scores.map((_, i) => {
          const [x, y] = polar(i, count, 1, radius);
          return <line key={i} x1={0} y1={0} x2={x} y2={y} stroke="#e2e8f0" />;
        })}
        <text x={4} y={-radius * 0.5 - 2} className="fill-slate-400" fontSize={fsSmall}>50</text>
        <text x={4} y={-radius - 2} className="fill-slate-400" fontSize={fsSmall}>100</text>

        {prevValues && (
          <polygon
            points={polygon(prevValues, radius)}
            fill="none"
            stroke={PREVIOUS_COLOR}
            strokeWidth="2"
            strokeDasharray="5 4"
            strokeLinejoin="round"
          />
        )}
        <polygon
          points={polygon(values, radius)}
          fill={CURRENT_COLOR}
          fillOpacity="0.12"
          stroke={CURRENT_COLOR}
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {scores.map((s, i) => {
          const [x, y] = polar(i, count, s.score / 100, radius);
          const [lx, ly] = polar(i, count, 1.2, radius);
          const anchor = Math.abs(lx) < 5 ? 'middle' : lx > 0 ? 'start' : 'end';
          return (
            <g
              key={s.game}
              tabIndex={0}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className="outline-none"
            >
              {/* 점보다 넓은 투명 원: 마우스로 맞히기 쉽게 */}
              <circle cx={x} cy={y} r={12} fill="transparent" />
              <circle cx={x} cy={y} r={hover === i ? 5.5 : 4} fill={CURRENT_COLOR} stroke="#fff" strokeWidth="2" />
              {/* 꼭짓점 이름과 점수는 항상 보여 줍니다(마우스를 올리지 않아도 읽히게) */}
              <text x={lx} y={ly - fs * 0.35} textAnchor={anchor} fontSize={fs} className="fill-slate-700" fontWeight="600">
                {s.competency}
              </text>
              <text x={lx} y={ly + fs * 0.9} textAnchor={anchor} fontSize={fs} className="fill-slate-900" fontWeight="700">
                {s.score}점
                {prevValues && (
                  <tspan className="fill-slate-400" fontWeight="400" fontSize={fsSmall}>
                    {' '}(직전 {prevValues[i]})
                  </tspan>
                )}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex justify-center gap-5 text-xs text-slate-600">
        <LegendKey color={CURRENT_COLOR} label="이번 세트" />
        {prevValues && <LegendKey color={PREVIOUS_COLOR} label="직전 세트" dashed />}
      </figcaption>
    </figure>
  );
}

function LegendKey({ color, label, dashed }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="18" height="6" aria-hidden="true">
        <line x1="1" y1="3" x2="17" y2="3" stroke={color} strokeWidth="2" strokeDasharray={dashed ? '4 3' : undefined} />
      </svg>
      {label}
    </span>
  );
}

// ---------- 성장 꺾은선 ----------
const fmtDate = (iso) => new Date(iso).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' });
const fmtDateTime = (iso) =>
  new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function GrowthChart({ points, detail }) {
  // points: 오래된 순 [{ created_at, score, set_id, ... }], detail(p): 툴팁에 덧붙일 문장(선택)
  const [hover, setHover] = useState(null);
  // 그려지는 실제 폭을 그대로 viewBox 폭으로 씁니다. 그러면 글자 크기(px)가 화면 폭과 상관없이 그대로 보입니다.
  const [boxRef, width] = useWidth(560);
  const W = Math.max(280, Math.round(width));
  const H = W < 420 ? 200 : 220;
  const pad = { l: 36, r: 16, t: 14, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  // 판 순서대로 같은 간격(날짜 간격으로 벌리면 하루에 여러 판 한 기록이 겹쳐 보이지 않음)
  const x = (i) => pad.l + (points.length === 1 ? iw / 2 : (iw * i) / (points.length - 1));
  const y = (v) => pad.t + ih - (ih * v) / 100;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.score)}`).join(' ');

  // 십자선: 마우스의 가로 위치에서 가장 가까운 판을 찾습니다(2px 선을 정확히 겨누지 않아도 되게).
  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    points.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    });
    setHover(best);
  };
  const hp = hover != null ? points[hover] : null;
  // 날짜 눈금은 많아야 6개만(겹치지 않게)
  const step = Math.max(1, Math.ceil(points.length / (W < 420 ? 4 : 6)));

  return (
    <div ref={boxRef} className="relative">
      <svg
        data-testid="brain-check-growth-chart"
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`점수 변화 꺾은선, ${points.length}판`}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 50, 100].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e2e8f0" />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize="10" className="fill-slate-400">
              {t}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % step === 0 || i === points.length - 1 ? (
            <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" className="fill-slate-400">
              {fmtDate(p.created_at)}
            </text>
          ) : null
        )}
        {hp && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="#94a3b8" strokeDasharray="3 3" />}
        <path d={path} fill="none" stroke={CURRENT_COLOR} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) =>
          // 세트 기록은 속이 빈 점(모양으로도 구분)
          p.set_id ? (
            <circle key={i} cx={x(i)} cy={y(p.score)} r={hover === i ? 5.5 : 4.5} fill="#fff" stroke={CURRENT_COLOR} strokeWidth="2" />
          ) : (
            <circle key={i} cx={x(i)} cy={y(p.score)} r={hover === i ? 5.5 : 4} fill={CURRENT_COLOR} stroke="#fff" strokeWidth="2" />
          )
        )}
        {/* 마지막 점만 숫자를 붙입니다(점마다 숫자를 달면 복잡해짐) */}
        {points.length > 0 && (
          <text
            x={x(points.length - 1)}
            y={y(points[points.length - 1].score) - 9}
            textAnchor={points.length === 1 ? 'middle' : 'end'}
            fontSize="11"
            fontWeight="700"
            className="fill-slate-900"
          >
            {points[points.length - 1].score}점
          </text>
        )}
      </svg>
      {hp && (
        <div
          data-testid="brain-check-growth-tooltip"
          className="pointer-events-none absolute top-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md"
          style={{
            left: `${(x(hover) / W) * 100}%`,
            transform: x(hover) > W / 2 ? 'translateX(calc(-100% - 8px))' : 'translateX(8px)',
          }}
        >
          <p className="text-base font-bold text-slate-900">{hp.score}점</p>
          <p className="text-slate-500">
            {fmtDateTime(hp.created_at)}
            {hp.set_id ? ' · 세트' : ''}
          </p>
          {detail && detail(hp) && <p className="text-slate-500">{detail(hp)}</p>}
        </div>
      )}
      <p className="mt-1 flex gap-4 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1">
          <svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill={CURRENT_COLOR} /></svg>
          개별 게임
        </span>
        <span className="inline-flex items-center gap-1">
          <svg width="10" height="10" aria-hidden="true">
            <circle cx="5" cy="5" r="3.5" fill="#fff" stroke={CURRENT_COLOR} strokeWidth="1.5" />
          </svg>
          종합 세트
        </span>
      </p>
    </div>
  );
}

export { fmtDateTime };
