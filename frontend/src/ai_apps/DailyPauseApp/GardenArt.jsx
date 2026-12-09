// 쉼 화분 그림 (설계서 §13-3). 외부 그림 없이 SVG로 직접 그린다 → 라이선스 걱정이 없다.
// 꽃 20종을 따로 그리지 않고 "꽃잎 모양 × 개수 × 색" 조합으로 만든다. 꽃 이름표는 서버(catalog)가 주고,
// 여기서는 id → 모양만 정한다.

export const FLOWER_STYLES = {
  // 무작위 꽃 10종 (꽃말이 위로가 되는 색으로 그린다, 설계서 §13-3)
  phalaenopsis: { shape: 'round', count: 5, color: '#fdf2f8', center: '#ec4899', stroke: '#f9a8d4' },
  lily_of_the_valley: { shape: 'bell', color: '#ffffff', stroke: '#d1d5db' },
  kalanchoe: { shape: 'cluster', color: '#fb923c', center: '#fdba74', stroke: '#ea580c' },
  cornflower: { shape: 'pointed', count: 10, color: '#3b82f6', center: '#1e3a8a' },
  babys_breath: { shape: 'cluster', color: '#ffffff', center: '#f1f5f9', stroke: '#cbd5e1' },
  campanula: { shape: 'bell', color: '#a78bfa', stroke: '#7c3aed' },
  daffodil: { shape: 'pointed', count: 6, color: '#fde047', center: '#fb923c' },
  statice: { shape: 'spike', color: '#c4b5fd' },
  rosemary: { shape: 'spike', color: '#93c5fd' },
  iris: { shape: 'pointed', count: 6, color: '#8b5cf6', center: '#facc15' },
  // 선택 꽃 10종
  marigold: { shape: 'layered', color: '#f97316', inner: '#fbbf24' },
  petunia: { shape: 'round', count: 5, color: '#e879f9', center: '#86198f' },
  freesia: { shape: 'cup', color: '#fcd34d' },
  daisy: { shape: 'round', count: 12, thin: true, color: '#ffffff', center: '#facc15', stroke: '#e5e7eb' },
  gerbera: { shape: 'round', count: 16, thin: true, color: '#fb923c', center: '#78350f' },
  geranium: { shape: 'cluster', color: '#ef4444', center: '#fca5a5', stroke: '#b91c1c' },
  sunflower: { shape: 'pointed', count: 14, color: '#facc15', center: '#78350f', centerSize: 0.42 },
  tulip: { shape: 'cup', color: '#f472b6' },
  carnation: { shape: 'layered', color: '#f9a8d4', inner: '#fbcfe8' },
  lavender: { shape: 'spike', color: '#a78bfa' },
};

// 무작위 씨앗은 만개 전까지 정체를 숨긴다: 흰 꽃에 '?' (§13-2)
const HIDDEN_STYLE = { shape: 'round', count: 6, color: '#ffffff', center: '#e9d5ff', stroke: '#d8b4fe', hidden: true };
const LEAF = '#4ade80';
const STEM = '#16a34a';

function RadialPetals({ count, r, color, stroke, pointed, thin }) {
  const w = r * (thin ? 0.14 : pointed ? 0.32 : 0.3);
  return Array.from({ length: count }, (_, i) => (
    <g key={i} transform={`rotate(${(360 / count) * i})`}>
      {pointed ? (
        <path d={`M0 0 Q ${w} ${-r / 2} 0 ${-r} Q ${-w} ${-r / 2} 0 0Z`} fill={color} stroke={stroke} strokeWidth="0.8" />
      ) : (
        <ellipse cx="0" cy={-r * 0.55} rx={w} ry={r * 0.5} fill={color} stroke={stroke} strokeWidth="0.8" />
      )}
    </g>
  ));
}

// 꽃 한 송이. (0,0)이 꽃 가운데, r은 꽃 반지름.
export function Bloom({ style, r = 18 }) {
  const s = style || HIDDEN_STYLE;
  switch (s.shape) {
    case 'cluster': // 칼랑코에·안개꽃·제라늄: 작은 꽃이 둥글게 모임
      return (
        <g>
          {Array.from({ length: 13 }, (_, i) => {
            const a = (i / 13) * Math.PI * 2 * 2;
            const d = i === 0 ? 0 : r * (i < 6 ? 0.4 : 0.72);
            return <circle key={i} cx={Math.cos(a) * d} cy={Math.sin(a) * d} r={r * 0.3} fill={i % 2 ? s.color : s.center} stroke={s.stroke || 'rgba(0,0,0,0.1)'} strokeWidth="0.5" />;
          })}
        </g>
      );
    case 'spike': // 라벤더·스타티스·로즈마리: 위로 길게 달린 작은 꽃
      return (
        <g>
          {Array.from({ length: 7 }, (_, i) => (
            <ellipse key={i} cx={i % 2 ? r * 0.18 : -r * 0.18} cy={r * 0.6 - i * r * 0.28} rx={r * 0.2} ry={r * 0.15} fill={s.color} />
          ))}
        </g>
      );
    case 'bell': // 은방울꽃·캄파눌라: 휘어진 줄기에 종 모양 꽃
      return (
        <g>
          <path d={`M${-r} ${-r * 0.2} Q 0 ${-r * 0.9} ${r} ${-r * 0.2}`} stroke={STEM} strokeWidth="1.5" fill="none" />
          {[-0.7, 0, 0.7].map((x, i) => (
            <path
              key={i}
              d={`M${x * r - r * 0.22} ${-r * 0.25 + Math.abs(x) * r * 0.1} q ${r * 0.22} ${-r * 0.4} ${r * 0.44} 0 l ${r * 0.06} ${r * 0.3} h ${-r * 0.56}Z`}
              transform={`translate(0 ${r * 0.25})`}
              fill={s.color}
              stroke={s.stroke}
              strokeWidth="0.8"
            />
          ))}
        </g>
      );
    case 'cup': // 분홍 튤립·프리지아: 컵 모양 (다른 모양보다 작아 보여 1.5배로 그린다)
      return (
        <g transform="scale(1.5)">
          <path d={`M${-r * 0.6} ${-r * 0.5} Q ${-r * 0.7} ${r * 0.55} 0 ${r * 0.55} Q ${r * 0.7} ${r * 0.55} ${r * 0.6} ${-r * 0.5} L ${r * 0.3} ${-r * 0.15} L 0 ${-r * 0.6} L ${-r * 0.3} ${-r * 0.15}Z`} fill={s.color} />
          <path d={`M0 ${-r * 0.6} L ${-r * 0.3} ${-r * 0.15} M0 ${-r * 0.6} L ${r * 0.3} ${-r * 0.15}`} stroke="rgba(0,0,0,0.15)" strokeWidth="1" />
        </g>
      );
    case 'layered': // 메리골드·카네이션: 꽃잎이 겹겹이
      return (
        <g>
          <RadialPetals count={8} r={r} color={s.color} />
          <g transform="rotate(22)">
            <RadialPetals count={8} r={r * 0.7} color={s.inner} />
          </g>
          <circle r={r * 0.28} fill={s.color} />
        </g>
      );
    default: // round · pointed: 둥글게 펼쳐진 꽃잎
      return (
        <g>
          <RadialPetals count={s.count || 6} r={r} color={s.color} stroke={s.stroke} pointed={s.shape === 'pointed'} thin={s.thin} />
          <circle r={r * (s.centerSize || 0.25)} fill={s.center} />
          {s.hidden && (
            <text y={r * 0.12} textAnchor="middle" dominantBaseline="middle" fontSize={r * 0.45} fontWeight="700" fill="#7c3aed">
              ?
            </text>
          )}
        </g>
      );
  }
}

function Leaf({ x, y, flip, size = 12 }) {
  return (
    <path
      d={`M${x} ${y} q ${flip ? -size : size} ${-size * 0.2} ${flip ? -size * 1.3 : size * 1.3} ${-size * 0.9} q ${flip ? size * 0.2 : -size * 0.2} ${size * 0.9} ${flip ? size * 1.3 : -size * 1.3} ${size * 0.9}Z`}
      fill={LEAF}
    />
  );
}

// 화분 한 개. stage 0 씨앗 ~ 6 만개, flower는 꽃 id(무작위 씨앗이 만개 전이면 null).
export function PotArt({ stage = 0, flower = null, size = 160, className = '' }) {
  const style = flower ? FLOWER_STYLES[flower] : null;
  const soilY = 108;
  const stemTop = { 3: 62, 4: 46, 5: 42, 6: 38 }[stage] ?? soilY;
  return (
    <svg viewBox="0 0 120 150" width={size} height={(size * 150) / 120} className={className} aria-hidden="true">
      {/* 줄기·잎·꽃 (화분보다 먼저 그려 흙 위로 올라오는 것처럼 보이게) */}
      {stage >= 3 && <path d={`M60 ${soilY} C 58 ${soilY - 20}, 62 ${stemTop + 20}, 60 ${stemTop}`} stroke={STEM} strokeWidth="3" fill="none" strokeLinecap="round" />}
      {stage === 1 && <path d={`M60 ${soilY} q -2 -6 3 -9`} stroke={STEM} strokeWidth="2.2" fill="none" strokeLinecap="round" />}
      {stage === 2 && (
        <g>
          <path d={`M60 ${soilY} v -14`} stroke={STEM} strokeWidth="2.5" strokeLinecap="round" />
          <Leaf x={60} y={soilY - 14} size={9} />
          <Leaf x={60} y={soilY - 14} size={9} flip />
        </g>
      )}
      {stage >= 3 && (
        <g>
          <Leaf x={60} y={soilY - 14} size={13} />
          <Leaf x={60} y={soilY - 26} size={12} flip />
          {stage >= 4 && <Leaf x={60} y={soilY - 40} size={10} />}
        </g>
      )}
      {stage === 4 && (
        // 꽃몽우리: 초록 꽃받침 사이로 꽃 색이 살짝 비친다 (무작위 씨앗은 흰색)
        <g transform={`translate(60 ${stemTop - 6})`}>
          <ellipse rx="7" ry="10" fill={style ? style.color : '#ffffff'} stroke={style?.stroke || '#d8b4fe'} strokeWidth="0.8" />
          <path d="M-7 2 Q 0 14 7 2 Q 3 8 0 3 Q -3 8 -7 2Z" fill={STEM} />
        </g>
      )}
      {stage >= 5 && (
        <g transform={`translate(60 ${stemTop - 6})`}>
          <Bloom style={style} r={stage === 6 ? 24 : 15} />
        </g>
      )}
      {stage === 6 && (
        <g fill="#facc15">
          <path d="M22 30 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z" />
          <path d="M98 24 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5Z" />
        </g>
      )}

      {/* 흙과 화분 */}
      <ellipse cx="60" cy={soilY} rx="30" ry="6" fill="#78350f" />
      {stage === 0 && <ellipse cx="60" cy={soilY - 2} rx="4" ry="2.6" fill="#a16207" />}
      {stage === 1 && <ellipse cx="58" cy={soilY - 1} rx="3.6" ry="2.4" fill="#a16207" />}
      <path d="M28 106 h64 l-7 38 h-50Z" fill="#ea8a5b" />
      <rect x="25" y="101" width="70" height="10" rx="3" fill="#f59e6b" />
    </svg>
  );
}

// 도감·씨앗 고르기에 쓰는 작은 꽃 그림
export function FlowerIcon({ flower, size = 40, muted = false }) {
  return (
    <svg viewBox="-30 -30 60 60" width={size} height={size} aria-hidden="true" style={muted ? { filter: 'grayscale(1)', opacity: 0.3 } : undefined}>
      <Bloom style={flower ? FLOWER_STYLES[flower] : null} r={22} />
    </svg>
  );
}

// 뱃지: 꽃 뱃지는 꽃이 든 동그라미, 큰 뱃지(무작위 정원사)는 리본 달린 금색 메달
export function BadgeArt({ badge, size = 56 }) {
  if (badge.kind === 'grand') {
    return (
      <svg viewBox="0 0 80 96" width={size} height={(size * 96) / 80} aria-hidden="true">
        <path d="M24 56 l-8 36 14 -8 8 12 6 -38Z" fill="#7c3aed" />
        <path d="M56 56 l8 36 -14 -8 -8 12 -6 -38Z" fill="#6d28d9" />
        <circle cx="40" cy="40" r="32" fill="#fbbf24" stroke="#d97706" strokeWidth="3" />
        <circle cx="40" cy="40" r="24" fill="#fde68a" />
        <g transform="translate(40 40)">
          {['phalaenopsis', 'kalanchoe', 'cornflower', 'daffodil', 'iris'].map((f, i) => (
            <g key={f} transform={`rotate(${i * 72}) translate(0 -12)`}>
              <Bloom style={FLOWER_STYLES[f]} r={7} />
            </g>
          ))}
        </g>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 60 60" width={size} height={size} aria-hidden="true">
      <circle cx="30" cy="30" r="27" fill="#f5f3ff" stroke="#c4b5fd" strokeWidth="3" />
      <g transform="translate(30 30)">
        <Bloom style={FLOWER_STYLES[badge.flower]} r={16} />
      </g>
    </svg>
  );
}

// 물조리개 (물 줄 때만 잠깐 보인다)
export function WateringCan({ size = 70 }) {
  return (
    <svg viewBox="0 0 80 60" width={size} height={(size * 60) / 80} aria-hidden="true">
      <path d="M50 22 L76 8 L78 12 L54 30Z" fill="#60a5fa" />
      <rect x="14" y="18" width="40" height="32" rx="6" fill="#3b82f6" />
      <path d="M14 26 q -14 4 -6 18" stroke="#2563eb" strokeWidth="4" fill="none" />
      <rect x="20" y="12" width="20" height="8" rx="3" fill="#2563eb" />
    </svg>
  );
}
