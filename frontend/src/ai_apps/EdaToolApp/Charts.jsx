function formatNumber(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '0';
  const num = Number(n);
  if (Math.abs(num) >= 1000) return num.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

export function BarChartCard({
  title,
  subtitle,
  data,
  labelKey = 'label',
  valueKey = 'count',
  color = '#4f46e5',
  height = 240,
}) {
  const items = Array.isArray(data) ? data.slice(0, 24) : [];
  const maxVal = Math.max(...items.map((d) => Math.abs(Number(d[valueKey]) || 0)), 1);

  const width = 680;
  const padLeft = 56;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 52;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const slotW = items.length ? plotW / items.length : plotW;
  const barW = Math.max(8, Math.min(36, slotW * 0.65));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
      <div>
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
        {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
      </div>
      {items.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">표시할 데이터가 없습니다.</div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[460px]">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padTop + plotH * (1 - t);
              return (
                <g key={t}>
                  <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                  <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                    {formatNumber(maxVal * t)}
                  </text>
                </g>
              );
            })}

            {items.map((item, idx) => {
              const rawVal = Number(item[valueKey]) || 0;
              const barH = Math.max(2, (Math.max(0, rawVal) / maxVal) * plotH);
              const x = padLeft + idx * slotW + (slotW - barW) / 2;
              const y = padTop + plotH - barH;
              const rawLabel = String(item[labelKey] ?? '');
              const shortLabel = rawLabel.length > 9 ? `${rawLabel.slice(0, 8)}…` : rawLabel;
              return (
                <g key={`${rawLabel}-${idx}`}>
                  <rect x={x} y={y} width={barW} height={barH} rx={4} fill={color} opacity="0.9">
                    <title>{`${rawLabel}: ${formatNumber(rawVal)}`}</title>
                  </rect>
                  {items.length <= 16 && (
                    <text
                      x={x + barW / 2}
                      y={y - 5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="600"
                      fill="#334155"
                    >
                      {formatNumber(rawVal)}
                    </text>
                  )}
                  <text
                    x={x + barW / 2}
                    y={padTop + plotH + 14}
                    textAnchor="end"
                    fontSize="9.5"
                    fill="#475569"
                    transform={`rotate(-28 ${x + barW / 2} ${padTop + plotH + 14})`}
                  >
                    {shortLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

export function LineChartCard({
  title,
  subtitle,
  data,
  labelKey = 'bucket',
  valueKey = 'cumulative',
  color = '#059669',
  height = 240,
}) {
  const items = Array.isArray(data) ? data : [];
  const vals = items.map((d) => Number(d[valueKey]) || 0);
  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(...vals, 1);
  const span = maxVal - minVal || 1;

  const width = 680;
  const padLeft = 60;
  const padRight = 20;
  const padTop = 22;
  const padBottom = 46;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const points = items.map((item, idx) => {
    const x = items.length <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (items.length - 1)) * plotW;
    const v = Number(item[valueKey]) || 0;
    const y = padTop + plotH - ((v - minVal) / span) * plotH;
    return { x, y, v, label: String(item[labelKey] ?? '') };
  });

  const polylinePts = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPts =
    points.length > 0
      ? `${points[0].x},${padTop + plotH} ${polylinePts} ${points[points.length - 1].x},${padTop + plotH}`
      : '';

  const labelStep = Math.max(1, Math.ceil(points.length / 8));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
      <div>
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
        {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
      </div>
      {items.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">표시할 데이터가 없습니다.</div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[460px]">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padTop + plotH * (1 - t);
              const tickVal = minVal + span * t;
              return (
                <g key={t}>
                  <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                  <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                    {formatNumber(tickVal)}
                  </text>
                </g>
              );
            })}

            {areaPts && <polygon points={areaPts} fill={color} opacity="0.12" />}
            {polylinePts && (
              <polyline
                fill="none"
                stroke={color}
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={polylinePts}
              />
            )}

            {points.map((p, idx) => (
              <g key={`${p.label}-${idx}`}>
                {(points.length <= 40 || idx % labelStep === 0 || idx === points.length - 1) && (
                  <circle cx={p.x} cy={p.y} r="3.5" fill={color}>
                    <title>{`${p.label}: ${formatNumber(p.v)}`}</title>
                  </circle>
                )}
                {(idx % labelStep === 0 || idx === points.length - 1) && (
                  <text x={p.x} y={padTop + plotH + 18} textAnchor="middle" fontSize="9.5" fill="#475569">
                    {p.label.length > 10 ? `${p.label.slice(0, 9)}…` : p.label}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
}
