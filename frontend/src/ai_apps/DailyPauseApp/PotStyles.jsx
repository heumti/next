import { useId } from 'react';

// 화분 꾸미기 (설계서 §13-13): 화분 몸통·테두리·무늬·흙만 디자인마다 바꾼다.
// 좌표는 PotArt와 같다(viewBox 0 0 120 150, 흙 높이 104) → 식물 그림·물 주기 장면 위치는 디자인과 상관없이 그대로다.
// 어떤 화분이 열렸는지는 서버가 뱃지로 판정하고, 여기서는 그림만 그린다.

// 그림 파일로 바꾸고 싶으면 pots/<id>.webp(꽃 화분은 flower-<꽃 id>.webp)를 넣으면 그 화분만 파일을 쓴다.
const POT_FILES = Object.fromEntries(
  Object.entries(import.meta.glob('./pots/*.webp', { eager: true, import: 'default' })).map(([path, url]) => [
    path.slice('./pots/'.length, -'.webp'.length).replace(/^flower-/, 'flower:'),
    url,
  ]),
);

// 몸통 모양. rim: [x, 너비, 높이] (null이면 테두리 없음), soil: 흙 타원 가로 반지름
const SHAPES = {
  taper: { body: 'M28 106 h64 l-7 38 h-50Z', rim: [25, 70, 10], soil: 31 },
  cylinder: { body: 'M30 106 h60 v36 a4 4 0 0 1 -4 4 h-52 a4 4 0 0 1 -4 -4Z', rim: [27, 66, 8], soil: 30 },
  belly: { body: 'M33 105 h54 c14 10 12 32 -4 40 h-46 c-16 -8 -18 -30 -4 -40Z', rim: [30, 60, 7], soil: 27 },
  bell: { body: 'M36 106 h48 c0 16 12 26 12 39 h-72 c0 -13 12 -23 12 -39Z', rim: [33, 54, 7], soil: 24 },
  box: { body: 'M22 104 h76 v41 h-76Z', rim: null, soil: 34 },
  bowl: { body: 'M22 106 h76 c0 22 -16 36 -38 36 c-22 0 -38 -14 -38 -36Z', rim: [20, 80, 6], soil: 36 },
  bucket: { body: 'M27 106 h66 l-5 38 h-56Z', rim: [25, 70, 6], soil: 31 },
};

// 디자인 25종: 단계 화분 5 + 꽃 전용 화분 20 (이름·여는 조건은 서버 garden.py의 POT_STYLES)
export const POT_DESIGNS = {
  basic: { shape: 'taper', body: '#ea8a5b', rim: '#f59e6b' },
  glaze: { shape: 'taper', grad: ['#bae6fd', '#38bdf8'], rim: '#0ea5e9', glossy: true },
  stripe: { shape: 'cylinder', body: '#ffffff', rim: '#a5b4fc', pattern: 'stripes_v', pc: '#a5b4fc' },
  crate: { shape: 'box', grad: ['#ca8a04', '#854d0e'], pattern: 'planks', pc: '#713f12' },
  gold: { shape: 'belly', grad: ['#fde68a', '#d97706'], rim: '#b45309', glossy: true, motif: 'sparkle', mc: '#ffffff' },
  'flower:phalaenopsis': { shape: 'cylinder', body: '#f8fafc', rim: '#e9d5ff', glossy: true, motif: 'butterfly', mc: '#c084fc' },
  'flower:lily_of_the_valley': { shape: 'belly', grad: ['#d9f99d', '#84cc16'], rim: '#65a30d', glossy: true, motif: 'bells', mc: '#ffffff' },
  'flower:kalanchoe': { shape: 'taper', body: '#fb7185', rim: '#f43f5e', pattern: 'zigzag', pc: '#fdba74' },
  'flower:cornflower': { shape: 'taper', body: '#1d4ed8', rim: '#1e40af', glossy: true, motif: 'star_flowers', mc: '#e0f2fe' },
  'flower:babys_breath': { shape: 'cylinder', grad: ['#e0f2fe', '#7dd3fc'], rim: '#e0f2fe', glossy: true, pattern: 'tiny_dots', pc: '#ffffff' },
  'flower:campanula': { shape: 'bell', grad: ['#c4b5fd', '#7c3aed'], rim: '#8b5cf6', glossy: true },
  'flower:daffodil': { shape: 'taper', body: '#facc15', rim: '#eab308', pattern: 'waves', pc: '#ffffff' },
  'flower:statice': { shape: 'bucket', body: '#c4b5fd', rim: '#8b5cf6', pattern: 'weave', pc: '#a78bfa' },
  'flower:rosemary': { shape: 'taper', body: '#c2410c', rim: '#9a3412', pattern: 'band', pc: '#65a30d', motif: 'label' },
  'flower:iris': { shape: 'cylinder', grad: ['#7c3aed', '#312e81'], rim: '#f59e0b', glossy: true, motif: 'sparkle', mc: '#fbbf24' },
  'flower:marigold': { shape: 'taper', body: '#f97316', rim: '#ea580c', motif: 'sun', mc: '#fde047' },
  'flower:petunia': { shape: 'bucket', body: '#f472b6', rim: '#e5e7eb', pattern: 'dots', pc: '#ffffff', glossy: true },
  'flower:freesia': { shape: 'cylinder', body: '#fef9c3', rim: '#facc15', pattern: 'stripes_h', pc: '#fde047' },
  'flower:daisy': { shape: 'taper', body: '#ffffff', rim: '#86efac', pattern: 'check', pc: '#22c55e' },
  'flower:gerbera': { shape: 'cylinder', body: '#ef4444', rim: '#b91c1c', pattern: 'band', pc: '#ffffff', glossy: true },
  'flower:geranium': { shape: 'box', body: '#38bdf8', pattern: 'planks', pc: '#0284c7', motif: 'heart', mc: '#ef4444' },
  'flower:sunflower': { shape: 'box', grad: ['#d97706', '#92400e'], pattern: 'planks', pc: '#78350f' },
  'flower:tulip': { shape: 'belly', body: '#f8fafc', rim: '#1d4ed8', glossy: true, motif: 'delft', mc: '#1d4ed8' },
  'flower:carnation': { shape: 'taper', body: '#fdf2f8', rim: '#f9a8d4', motif: 'ribbon', mc: '#ec4899' },
  'flower:lavender': { shape: 'bowl', body: '#ddd6fe', rim: '#c4b5fd', pattern: 'grooves', pc: '#8b5cf6' },
};

const range = (from, to, step) => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);

// 몸통 위 무늬 (몸통 모양으로 잘라 냄)
function Pattern({ kind, c }) {
  switch (kind) {
    case 'stripes_h':
      return range(114, 146, 9).map((y) => <rect key={y} x="10" y={y} width="100" height="4" fill={c} />);
    case 'stripes_v':
      return range(26, 100, 8).map((x) => <rect key={x} x={x} y="100" width="3" height="50" fill={c} />);
    case 'dots':
      return range(116, 146, 9).flatMap((y, row) =>
        range(30 + (row % 2) * 6, 96, 12).map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" fill={c} />),
      );
    case 'tiny_dots':
      return range(114, 146, 6).flatMap((y, row) =>
        range(28 + (row % 2) * 4, 96, 8).map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" fill={c} />),
      );
    case 'zigzag':
      return [118, 130].map((y) => (
        <polyline
          key={y}
          points={range(20, 104, 6).map((x) => `${x},${y + (Math.floor(x / 6) % 2 ? 4 : -4)}`).join(' ')}
          fill="none"
          stroke={c}
          strokeWidth="2.5"
        />
      ));
    case 'waves':
      return [120, 132].map((y) => (
        <path key={y} d={`M16 ${y} q6 -5 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0`} fill="none" stroke={c} strokeWidth="2.4" />
      ));
    case 'check':
      return [
        ...range(22, 100, 10).map((x) => <rect key={`v${x}`} x={x} y="100" width="5" height="50" fill={c} opacity=".45" />),
        ...range(108, 148, 10).map((y) => <rect key={`h${y}`} x="10" y={y} width="100" height="5" fill={c} opacity=".45" />),
      ];
    case 'weave':
      return range(110, 146, 6).flatMap((y) =>
        range(20 + (Math.floor(y / 6) % 2) * 5, 104, 10).map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="6" height="3" rx="1.2" fill={c} />),
      );
    case 'planks':
      return [
        ...[117, 131].map((y) => <rect key={y} x="10" y={y} width="100" height="1.5" fill={c} />),
        ...[[40, 110], [72, 123], [50, 138]].map(([x, y]) => (
          <ellipse key={`k${x}`} cx={x} cy={y} rx="3" ry="1.4" fill="none" stroke={c} strokeWidth=".8" />
        )),
      ];
    case 'grooves':
      return range(30, 94, 7).map((x) => <rect key={x} x={x} y="104" width="2" height="44" rx="1" fill={c} opacity=".55" />);
    case 'band':
      return <rect x="10" y="122" width="100" height="9" fill={c} />;
    default:
      return null;
  }
}

// 몸통 가운데 작은 그림
function Motif({ kind, c }) {
  switch (kind) {
    case 'butterfly':
      return (
        <g transform="translate(60 126)" fill={c}>
          <ellipse cx="-5" cy="-3" rx="5" ry="4" />
          <ellipse cx="5" cy="-3" rx="5" ry="4" />
          <ellipse cx="-4" cy="3" rx="3.5" ry="3" />
          <ellipse cx="4" cy="3" rx="3.5" ry="3" />
          <rect x="-.7" y="-6" width="1.4" height="11" fill="#6b21a8" />
        </g>
      );
    case 'bells':
      return [46, 60, 74].map((x) => (
        <g key={x} transform={`translate(${x} 128)`} fill={c}>
          <path d="M-3 -3 q3 -5 6 0 v3 h-6Z" />
          <circle cy="1" r="1" />
        </g>
      ));
    case 'star_flowers':
      return [[44, 122], [62, 132], [78, 120]].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`} fill={c}>
          {range(0, 360, 45).map((a) => (
            <ellipse key={a} rx="1.4" ry="4" transform={`rotate(${a}) translate(0 -3.5)`} />
          ))}
          <circle r="1.6" fill="#fde047" />
        </g>
      ));
    case 'sun':
      return (
        <g transform="translate(60 126)" fill={c}>
          <circle r="6" />
          {range(0, 360, 45).map((a) => (
            <rect key={a} x="-1" y="-11" width="2" height="4" transform={`rotate(${a})`} />
          ))}
        </g>
      );
    case 'heart':
      return <path transform="translate(60 128)" d="M0 5 C-9 -1 -6 -8 0 -4 C6 -8 9 -1 0 5Z" fill={c} />;
    case 'ribbon':
      return (
        <>
          <rect x="10" y="118" width="100" height="6" fill={c} />
          <g transform="translate(60 121)" fill={c}>
            <path d="M0 0 l-10 -6 v12Z" />
            <path d="M0 0 l10 -6 v12Z" />
            <path d="M-2 2 l-5 12 h4 l3 -8Z" />
            <path d="M2 2 l5 12 h-4 l-3 -8Z" />
            <circle r="2.6" fill="#be185d" />
          </g>
        </>
      );
    case 'delft':
      return (
        <g transform="translate(60 127)" fill="none" stroke={c} strokeWidth="1.6">
          <circle r="8" />
          <path d="M0 -8 v16 M-8 0 h16" />
          <path d="M0 -4 q4 0 4 4 q0 4 -4 4 q-4 0 -4 -4 q0 -4 4 -4Z" fill={c} />
        </g>
      );
    case 'label':
      return (
        <>
          <rect x="44" y="119" width="32" height="13" rx="2" fill="#fefce8" stroke="#a16207" strokeWidth=".8" />
          <text x="60" y="128.5" fontSize="6.5" textAnchor="middle" fill="#4d7c0f" fontFamily="sans-serif">
            HERB
          </text>
        </>
      );
    case 'sparkle':
      return [[40, 120], [78, 132], [60, 138]].map(([x, y]) => (
        <path key={x} transform={`translate(${x} ${y}) scale(.8)`} d="M0 -6 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6Z" fill={c} />
      ));
    default:
      return null;
  }
}

// 화분 몸통 + 테두리 + 흙. PotArt의 <svg> 안에서, 식물보다 먼저 그린다.
export function PotBody({ style = 'basic' }) {
  // 한 화면에 화분이 여러 개(큰 화분·머리말·꾸미기 목록) 있어 clipPath·그라데이션 id가 겹치지 않게 한다.
  const uid = useId().replace(/:/g, '');
  const file = POT_FILES[style];
  if (file) {
    // 그림 파일 화분: 흙 높이(104)가 그림의 테두리 위쪽에 오도록 아래쪽 절반에 맞춘다.
    return (
      <>
        <image href={file} x="10" y="95" width="100" height="55" preserveAspectRatio="xMidYMax meet" data-pot-art={style} />
        <ellipse cx="60" cy="104" rx="31" ry="4.5" fill="#78350f" />
      </>
    );
  }
  const d = POT_DESIGNS[style] || POT_DESIGNS.basic;
  const s = SHAPES[d.shape];
  const fill = d.grad ? `url(#g-${uid})` : d.body;
  return (
    <g data-pot-style={style}>
      <defs>
        <clipPath id={`c-${uid}`}>
          <path d={s.body} />
        </clipPath>
        {d.grad && (
          <linearGradient id={`g-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={d.grad[0]} />
            <stop offset="1" stopColor={d.grad[1]} />
          </linearGradient>
        )}
      </defs>
      {/* 옅은 테두리선: 흰 도자기 화분도 흰 배경에서 윤곽이 보이게 */}
      <path d={s.body} fill={fill} stroke="#0f172a" strokeOpacity=".12" strokeWidth="1" />
      <g clipPath={`url(#c-${uid})`}>
        <Pattern kind={d.pattern} c={d.pc} />
        <Motif kind={d.motif} c={d.mc} />
        {d.glossy && <path d="M36 112 q-3 14 2 26" stroke="#fff" strokeOpacity=".35" strokeWidth="3" fill="none" strokeLinecap="round" />}
      </g>
      {s.rim && <rect x={s.rim[0]} y={s.rim[2] >= 8 ? 101 : 102} width={s.rim[1]} height={s.rim[2]} rx="3" fill={d.rim} />}
      <ellipse cx="60" cy="104" rx={s.soil} ry="4.5" fill="#78350f" />
    </g>
  );
}
