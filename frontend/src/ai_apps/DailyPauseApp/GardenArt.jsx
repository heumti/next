// 쉼 화분 그림 (설계서 §13-3). 화분·흙·씨앗은 SVG로 직접 그린다.
// 꽃 20종을 따로 그리지 않고 "꽃잎 모양 × 개수 × 색" 조합으로 만든다. 꽃 이름표는 서버(catalog)가 주고,
// 여기서는 id → 모양만 정한다.
// 새싹(2)~만개(6)는 GPT 이미지 생성으로 만든 식물 그림(garden/<꽃 id>-<단계>.webp)이 있으면 그 그림을 흙 위에 얹는다.
// 그림이 아직 없는 꽃·단계는 아래 SVG로 그린다 → 그림을 한 장씩 늘려 가도 화면이 깨지지 않는다.
import { DecorLayer } from './DecorArt';
import { PotBody } from './PotStyles';

// Vite가 빌드할 때 garden 폴더의 그림 목록을 만들어 준다(파일을 추가하기만 하면 코드 수정 없이 연결됨).
const PLANT_ART = Object.fromEntries(
  Object.entries(import.meta.glob('./garden/*.webp', { eager: true, import: 'default' })).map(([path, url]) => [
    path.slice('./garden/'.length, -'.webp'.length),
    url,
  ])
);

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

// 씨앗 고르기의 「무작위 씨앗」 칸에만 쓰는 비밀 꽃: 흰 꽃에 '?'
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

// 꽃마다 자라는 모습 (§13-3). 무작위 씨앗도 이 표대로 그린다 → 이름은 숨겨도 잎·몽우리 색을 보고
// "어떤 꽃일까?" 추측하는 재미가 생긴다(20종이 만개 전까지 똑같아 보이면 키우는 재미가 줄어서 바꿨다).
// habit: upright 줄기 하나 / basal 밑동에서 잎이 나고 꽃대가 따로 / bushy 여러 줄기 덤불
// seed: 0단계에 흙 위에 보이는 것(bulb 알뿌리, bark 난초 바크), leaf: 잎 모양, height: 다 자란 키(1 = 보통)
// heads: 꽃송이 수(bushy는 줄기 수), arch: 꽃대가 휘어 꽃이 줄지어 달림, fan: 밑동 잎 각도
export const GROWTH = {
  phalaenopsis: { habit: 'basal', seed: 'bark', leaf: 'broad', leafColor: '#15803d', height: 0.95, heads: 3, arch: true, fan: [-78, 74, -58] },
  lily_of_the_valley: { habit: 'basal', seed: 'bulb', leaf: 'broad', height: 0.75, fan: [-26, 24] },
  kalanchoe: { habit: 'bushy', seed: 'tiny', leaf: 'round', leafColor: '#15803d', height: 0.6 },
  cornflower: { habit: 'upright', seed: 'long', leaf: 'narrow', leafColor: '#7fa889', height: 1.05 },
  babys_breath: { habit: 'bushy', seed: 'tiny', leaf: 'narrow', leafColor: '#86a789', height: 0.95 },
  campanula: { habit: 'bushy', seed: 'tiny', leaf: 'heart', height: 0.6 },
  daffodil: { habit: 'basal', seed: 'bulb', leaf: 'sword', leafColor: '#4d7c0f', height: 0.95 },
  statice: { habit: 'basal', seed: 'long', leaf: 'spoon', height: 0.9, heads: 3 },
  rosemary: { habit: 'bushy', seed: 'tiny', leaf: 'needle', leafColor: '#5f7f63', height: 0.8 },
  iris: { habit: 'basal', seed: 'bulb', leaf: 'sword', leafColor: '#4d7c0f', height: 1.1 },
  marigold: { habit: 'bushy', seed: 'long', leaf: 'feather', leafColor: '#166534', height: 0.65 },
  petunia: { habit: 'bushy', seed: 'tiny', leaf: 'oval', height: 0.5, spread: 1.5 },
  freesia: { habit: 'basal', seed: 'bulb', leaf: 'sword', height: 0.9, heads: 3, arch: true },
  daisy: { habit: 'basal', seed: 'tiny', leaf: 'spoon', height: 0.7 },
  gerbera: { habit: 'basal', seed: 'long', leaf: 'feather', height: 0.85 },
  geranium: { habit: 'bushy', seed: 'round', leaf: 'round', height: 0.65 },
  sunflower: { habit: 'upright', seed: 'striped', leaf: 'heart', height: 1.2, thick: true },
  tulip: { habit: 'basal', seed: 'bulb', leaf: 'broad', leafColor: '#65a30d', height: 0.85, fan: [-30, 28] },
  carnation: { habit: 'upright', seed: 'round', leaf: 'narrow', leafColor: '#7c9a92', height: 0.9, paired: true },
  lavender: { habit: 'bushy', seed: 'tiny', leaf: 'needle', leafColor: '#7c9a7f', height: 0.9 },
};
const DEFAULT_GROWTH = { habit: 'upright', seed: 'round', leaf: 'oval', height: 1 };
// 흙 높이: 화분 테두리(y 101~111)보다 위여야 씨앗·새싹이 테두리에 가려지지 않는다.
const SOIL_Y = 103;
const ART_SIZE = 100; // 식물 그림 한 변(SVG 단위). 화분 폭 70보다 조금 넓게: 잎이 화분 밖으로 살짝 퍼져도 자연스럽다
const STAGE_GROWTH = [0, 0, 0.32, 0.6, 0.85, 1, 1]; // 단계별로 다 자란 키의 몇 배인지
const LEAF_LEN = { oval: 13, narrow: 14, heart: 15, round: 10, feather: 16, needle: 7, spoon: 18 };
const FAN = { sword: [-22, -8, 9, 23], broad: [-40, 40], spoon: [-72, -38, 36, 70], feather: [-70, -35, 34, 68] };

// 2차 베지어 곡선 위의 점: 줄기를 곡선으로 그리고, 잎·꽃을 그 위 알맞은 자리에 붙이려고 쓴다.
function qpt(st, t) {
  const u = 1 - t;
  return {
    x: u * u * st.base.x + 2 * u * t * st.ctrl.x + t * t * st.tip.x,
    y: u * u * st.base.y + 2 * u * t * st.ctrl.y + t * t * st.tip.y,
  };
}
function stem(base, tip, ctrl) {
  return { base, tip, ctrl: ctrl || { x: base.x + (tip.x - base.x) * 0.15, y: base.y - (base.y - tip.y) * 0.55 } };
}

// 잎 한 장: (0,0)이 붙는 곳, 위쪽(-y)으로 길이 L만큼 뻗는다.
function LeafShape({ kind, L, color }) {
  switch (kind) {
    case 'narrow': {
      const w = L * 0.2;
      return <path d={`M0 0 Q ${w} ${-L / 2} 0 ${-L} Q ${-w} ${-L / 2} 0 0Z`} fill={color} />;
    }
    case 'sword': {
      const w = L * 0.12;
      return <path d={`M${-w} 0 Q ${w} ${-L * 0.5} ${w * 2.5} ${-L} Q ${-w * 0.2} ${-L * 0.5} ${w} 0Z`} fill={color} />;
    }
    case 'broad':
      return <ellipse cx="0" cy={-L / 2} rx={L * 0.3} ry={L / 2} fill={color} />;
    case 'round': // 칼랑코에·제라늄: 도톰하고 둥근 잎
      return <ellipse cx="0" cy={-L * 0.45} rx={L * 0.45} ry={L * 0.45} fill={color} stroke="rgba(0,0,0,0.18)" strokeWidth="0.8" />;
    case 'needle': // 로즈마리·라벤더: 바늘처럼 가는 잎
      return <path d={`M0 0 L0 ${-L}`} stroke={color} strokeWidth="1.6" strokeLinecap="round" />;
    case 'feather': // 메리골드·거베라: 갈라진 잎
      return (
        <g>
          <path d={`M0 0 L0 ${-L}`} stroke={color} strokeWidth="1.2" />
          {[0.3, 0.55, 0.8].flatMap((t) =>
            [-1, 1].map((sd) => (
              <ellipse key={`${t}${sd}`} cx={sd * L * 0.13} cy={-L * t} rx={L * 0.14} ry={L * 0.08} transform={`rotate(${sd * -30} ${sd * L * 0.13} ${-L * t})`} fill={color} />
            )),
          )}
          <ellipse cx="0" cy={-L * 0.95} rx={L * 0.09} ry={L * 0.1} fill={color} />
        </g>
      );
    case 'heart': {
      const w = L * 0.6;
      return <path d={`M0 0 C ${w} ${-L * 0.1} ${w} ${-L * 0.7} 0 ${-L} C ${-w} ${-L * 0.7} ${-w} ${-L * 0.1} 0 0Z`} fill={color} />;
    }
    case 'spoon': { // 데이지·스타티스: 밑동에 둥글게 퍼지는 주걱 모양 잎
      const w = L * 0.28;
      return <path d={`M0 0 Q ${w * 0.3} ${-L * 0.5} ${w} ${-L * 0.78} Q 0 ${-L * 1.08} ${-w} ${-L * 0.78} Q ${-w * 0.3} ${-L * 0.5} 0 0Z`} fill={color} />;
    }
    default: {
      const w = L * 0.42;
      return <path d={`M0 0 Q ${w} ${-L / 2} 0 ${-L} Q ${-w} ${-L / 2} 0 0Z`} fill={color} />;
    }
  }
}

// 0단계에 흙 위에 보이는 씨앗 (알뿌리 꽃은 알뿌리, 난초는 바크 조각)
function Seed({ kind }) {
  const y = SOIL_Y;
  switch (kind) {
    case 'bulb':
      return <path d={`M53 ${y + 1} Q 52 ${y - 7} 60 ${y - 12} Q 68 ${y - 7} 67 ${y + 1}Z`} fill="#e2b77a" stroke="#a16207" strokeWidth="0.8" />;
    case 'striped': // 해바라기 씨: 줄무늬
      return (
        <g transform={`translate(60 ${y - 2}) rotate(70)`}>
          <ellipse rx="3.2" ry="6" fill="#44403c" />
          <path d="M0 -5.5 V5.5 M-1.6 -4.5 V4.5 M1.6 -4.5 V4.5" stroke="#f5f5f4" strokeWidth="0.6" />
        </g>
      );
    case 'long':
      return <ellipse cx="60" cy={y - 2} rx="5.5" ry="1.7" transform={`rotate(-18 60 ${y - 2})`} fill="#57534e" />;
    case 'tiny':
      return (
        <g fill="#44403c">
          {[[54, -1.5], [59, -2.5], [64, -1.2], [61, 0]].map(([x, d]) => (
            <circle key={x} cx={x} cy={y + d} r="1.1" />
          ))}
        </g>
      );
    case 'bark':
      return (
        <g fill="#92400e" stroke="#78350f" strokeWidth="0.5">
          <rect x="47" y={y - 4} width="8" height="4" rx="1" transform={`rotate(-12 51 ${y - 2})`} />
          <rect x="57" y={y - 5} width="9" height="4.5" rx="1" transform={`rotate(8 61 ${y - 3})`} />
          <rect x="66" y={y - 3} width="7" height="3.5" rx="1" />
        </g>
      );
    default:
      return <ellipse cx="60" cy={y - 2} rx="4" ry="2.6" fill="#a16207" />;
  }
}

// 1단계(발아): 알뿌리에서 촉이 나오거나, 떡잎 두 장이 올라온다.
function Sprout({ gr, color }) {
  const y = SOIL_Y;
  if (gr.seed === 'bulb') {
    return (
      <g>
        <Seed kind="bulb" />
        <path d={`M58 ${y - 10} Q 60 ${y - (gr.leaf === 'sword' ? 26 : 20)} 62 ${y - 10}Z`} fill={color} />
      </g>
    );
  }
  if (gr.seed === 'bark') {
    return (
      <g>
        <Seed kind="bark" />
        <ellipse cx="55" cy={y - 7} rx="6" ry="2.6" transform={`rotate(-15 55 ${y - 7})`} fill={color} />
        <ellipse cx="65" cy={y - 8} rx="6" ry="2.6" transform={`rotate(12 65 ${y - 8})`} fill={color} />
      </g>
    );
  }
  const xs = gr.seed === 'tiny' ? [54, 66] : [60];
  const small = xs.length > 1 ? 0.75 : 1;
  return (
    <g>
      {xs.map((x) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${small})`}>
          <path d="M0 0 q -1 -6 0 -10" stroke={STEM} strokeWidth="2" fill="none" strokeLinecap="round" />
          <ellipse cx="-4" cy="-11" rx="4" ry="2" transform="rotate(-25 -4 -11)" fill={color} />
          <ellipse cx="4" cy="-11" rx="4" ry="2" transform="rotate(25 4 -11)" fill={color} />
          {gr.seed === 'striped' && <ellipse cx="0" cy="-13" rx="2.2" ry="3.4" fill="#44403c" />}
        </g>
      ))}
    </g>
  );
}

// 2단계 이상: 줄기·잎·꽃이 달릴 자리를 꽃의 성장 표대로 계산한다.
function layout(gr, stage) {
  const g = STAGE_GROWTH[stage];
  const full = Math.min(72, 62 * gr.height);
  const H = full * g;
  const base = { x: 60, y: SOIL_Y };
  const stems = [];
  const leaves = [];
  let heads = [];
  const leafLen = LEAF_LEN[gr.leaf] || 13;

  if (gr.habit === 'upright') {
    const st = stem(base, { x: 61, y: base.y - H });
    stems.push({ ...st, width: gr.thick ? 4 : 3 });
    const ts = stage === 2 ? [0.92] : stage === 3 ? [0.25, 0.5, 0.75] : [0.2, 0.4, 0.6, 0.78];
    ts.forEach((t, i) => {
      const p = qpt(st, t);
      const L = leafLen * (stage === 2 ? 0.7 : 1) * (1.1 - t * 0.4) * (gr.thick ? 1.3 : 1);
      const sides = gr.paired || stage === 2 ? [-1, 1] : [i % 2 ? -1 : 1];
      sides.forEach((sd) => leaves.push({ ...p, angle: sd * 55, L }));
    });
    heads = [{ ...st.tip, single: true }];
  } else if (gr.habit === 'basal') {
    const fan = gr.fan || FAN[gr.leaf] || [-60, -25, 25, 60];
    const gl = Math.max(0.5, Math.min(1, g * 1.15)); // 밑동 잎은 새싹 때부터 어느 정도 보이게
    const L = gr.leaf === 'sword' ? full * 0.72 * gl : gr.leaf === 'broad' ? full * 0.6 * gl : (LEAF_LEN[gr.leaf] || 18) * 1.3 * gl;
    (stage === 2 ? fan.slice(0, 2) : fan).forEach((a) => leaves.push({ x: 60, y: SOIL_Y - 1, angle: a, L }));
    if (stage >= 3) {
      if (gr.arch) {
        // 호접란·프리지아: 꽃대가 휘어지며 꽃이 줄지어 달린다
        const st = stem(base, { x: 60 + 24 * g, y: base.y - H * 0.85 }, { x: 57, y: base.y - H * 1.2 });
        stems.push({ ...st, width: 2 });
        heads = [0.62, 0.81, 1].map((t) => qpt(st, t));
      } else {
        const n = gr.heads || 1;
        const offs = n === 1 ? [0] : [-1, 0, 1];
        offs.forEach((d) => {
          const st = stem({ x: 60 + d * 2, y: base.y }, { x: 60 + d * 15 * g, y: base.y - H * (d === 0 ? 1 : 0.85) });
          stems.push({ ...st, width: n === 1 ? 2.5 : 1.8 });
          heads.push({ ...st.tip, single: n === 1 });
        });
      }
    }
  } else {
    // bushy: 여러 줄기가 덤불처럼 퍼진다 (페튜니아는 옆으로 낮게)
    const sp = gr.spread || 1;
    const offs = stage === 2 ? [-1, 1] : [-1, 0, 1];
    offs.forEach((d) => {
      const st = stem({ x: 60 + d * 3, y: base.y }, { x: 60 + d * 20 * sp * g, y: base.y - H * (d === 0 ? 1 : 0.82) });
      stems.push({ ...st, width: 1.8 });
      const ts = gr.leaf === 'needle' ? [0.2, 0.34, 0.48, 0.62, 0.76, 0.9] : [0.35, 0.65];
      ts.forEach((t, i) => {
        const p = qpt(st, t);
        const sides = gr.leaf === 'needle' ? [-1, 1] : [(i + d) % 2 ? -1 : 1];
        sides.forEach((sd) => leaves.push({ ...p, angle: sd * (gr.leaf === 'needle' ? 40 : 60), L: leafLen * (gr.leaf === 'needle' ? 1 : 0.8) }));
      });
      heads.push(st.tip);
    });
  }
  return { stems, leaves, heads };
}

// 화분 한 개. stage 0 씨앗 ~ 6 만개. flower는 꽃 id (무작위 씨앗도 받는다: 이름만 화면에서 숨긴다).
// sway: 물을 받는 동안(밀리초) 식물이 밑동을 축으로 살랑 흔들린다(만화식 표현). 0이면 가만히.
// potStyle: 화분 디자인 id(§13-13). 몸통·무늬만 바뀌고 흙 높이·식물 자리는 그대로다.
// decor: 놓은 장식 {soil, ground, air} (§17). 장식은 흔들리지 않게 식물 묶음 밖에 그린다.
// decorPos: 옮겨 둔 장식 위치 (§17-9). decorEdit이면 장식을 끌어 옮길 수 있고 onDecorMove(slot, x, y)로 저장한다.
// decorPose: 장식 좌우 반전·각도 (§17-10). 고른 장식(decorSelected)의 손잡이로 돌리면 onDecorPose(slot, flip, angle).
export function PotArt({
  stage = 0,
  flower = null,
  size = 160,
  className = '',
  sway = 0,
  potStyle = 'basic',
  decor = null,
  decorPos = null,
  decorPose = null,
  decorEdit = false,
  decorSelected = null,
  onDecorSelect = null,
  onDecorMove = null,
  onDecorPose = null,
  decorLabels = {},
}) {
  const style = flower ? FLOWER_STYLES[flower] : null;
  const gr = { ...DEFAULT_GROWTH, ...(GROWTH[flower] || {}) };
  const leafColor = gr.leafColor || LEAF;
  const art = stage >= 2 && flower ? PLANT_ART[`${flower}-${stage}`] : null;
  const plant = stage >= 2 && !art ? layout(gr, stage) : null;
  const multi = plant && plant.heads.length > 1;
  return (
    <svg
      viewBox="0 0 120 150"
      width={size}
      height={(size * 150) / 120}
      className={className}
      // 평소엔 꾸밈 그림이라 화면 읽기에서 숨기고, 옮기기 모드에서만 장식 손잡이를 읽을 수 있게 연다.
      aria-hidden={decorEdit ? undefined : 'true'}
      role={decorEdit ? 'group' : undefined}
      aria-label={decorEdit ? '장식 옮기기' : undefined}
      // 옮기기 모드에서 손가락으로 끌 때 화면이 같이 스크롤되지 않게 한다.
      style={decorEdit ? { touchAction: 'none', overflow: 'visible' } : undefined}
    >
      {/* 화분 → 흙 → 씨앗·새싹 순서: 흙과 씨앗이 테두리 위에 보이게 */}
      <PotBody style={potStyle} />
      {/* 식물 묶음: 흔들림은 밑동(60, 흙 높이)을 축으로 돌린다. 화분·흙은 가만히 있다 */}
      <g
        data-plant-sway={sway ? 'on' : undefined}
        style={sway ? { transformBox: 'view-box', transformOrigin: `60px ${SOIL_Y}px`, animation: `dp-plant-sway ${sway}ms ease-in-out both` } : undefined}
      >
      {stage === 0 && <Seed kind={gr.seed} />}
      {stage === 1 && <Sprout gr={gr} color={leafColor} />}
      {/* 식물 그림: 정사각형 그림의 아래 가운데가 밑동이다. 모든 단계를 같은 크기로 얹어야 그림 속 키 차이가 그대로 자라는 모습이 된다. */}
      {art && <image href={art} x={60 - ART_SIZE / 2} y={SOIL_Y + 1 - ART_SIZE} width={ART_SIZE} height={ART_SIZE} data-plant-art={`${flower}-${stage}`} />}
      {/* 줄기·잎·꽃: 흙 위에서 자라 보이도록 화분·흙 다음에 그린다 */}
      {plant && (
        <g>
          {plant.stems.map((st, i) => (
            <path key={`s${i}`} d={`M${st.base.x} ${st.base.y} Q ${st.ctrl.x} ${st.ctrl.y} ${st.tip.x} ${st.tip.y}`} stroke={STEM} strokeWidth={st.width} fill="none" strokeLinecap="round" />
          ))}
          {plant.leaves.map((lf, i) => (
            <g key={`l${i}`} transform={`translate(${lf.x} ${lf.y}) rotate(${lf.angle})`}>
              <LeafShape kind={gr.leaf} L={lf.L} color={leafColor} />
            </g>
          ))}
          {stage === 4 &&
            plant.heads.map((h, i) => (
              // 꽃몽우리: 초록 꽃받침 사이로 그 꽃의 색이 살짝 비친다
              <g key={`b${i}`} transform={`translate(${h.x} ${h.y - (multi ? 3 : 6)}) scale(${multi ? 0.6 : 1})`}>
                <ellipse rx="7" ry="10" fill={style ? style.color : '#ffffff'} stroke={style?.stroke || 'rgba(0,0,0,0.12)'} strokeWidth="0.8" />
                <path d="M-7 2 Q 0 14 7 2 Q 3 8 0 3 Q -3 8 -7 2Z" fill={STEM} />
              </g>
            ))}
          {stage >= 5 &&
            plant.heads.map((h, i) => (
              <g key={`f${i}`} transform={`translate(${h.x} ${h.y - (multi ? 3 : 6)})`}>
                <Bloom style={style} r={multi ? (stage === 6 ? 13 : 9) : stage === 6 ? 24 : 15} />
              </g>
            ))}
        </g>
      )}
      </g>
      {stage === 6 && (
        <g fill="#facc15">
          <path d="M22 30 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z" />
          <path d="M98 24 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5Z" />
        </g>
      )}
      <DecorLayer
        layout={decor}
        pos={decorPos}
        pose={decorPose}
        editable={decorEdit}
        selected={decorSelected}
        onSelect={onDecorSelect}
        onMove={onDecorMove}
        onPose={onDecorPose}
        labels={decorLabels}
      />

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

// 물 주는 장면 (화분 오른쪽 위에 겹쳐 그림). 실제 물조리개처럼
//   ① 식물 쪽으로 숙이면 → ② 샤워 꼭지에서 여러 갈래 물줄기가 쏟아지고 → ③ 다시 들어 올리면 멈춘다.
// 물조리개만 기울이고(<g> 회전), 물줄기는 회전하지 않은 화면 좌표로 그려 중력 방향(아래)으로 떨어지게 했다.
// 물조리개는 식물과 붙어 보이지 않게, 몸통~꼭지 거리(약 49)만큼 1시 방향(오른쪽 위)으로 옮겨 둔다
// (이동은 keyframes의 translate(24px,-42px)). 물줄기 시작점은 '옮기고 숙인 상태'의 꼭지 자리 ≈ (45,-3)다.
// 애니메이션 이름(dp-can-pour 등)은 GardenTab의 GARDEN_CSS에 있다.
export function PouringCan({ duration = 1800 }) {
  const streams = [0, 1, 2, 3, 4];
  return (
    <svg viewBox="0 -50 140 162" width={140} height={162} aria-hidden="true" overflow="visible">
      {/* 물줄기: 꼭지에서 부채꼴로 퍼지며 흙으로. 점선 무늬를 흘려 보내 흐르는 느낌을 낸다 */}
      <g style={{ opacity: 0, animation: `dp-water-on ${duration}ms ease-in-out both` }}>
        {streams.map((k) => (
          <path
            key={k}
            d={`M${42 + k * 1.5} 0 Q${26 + k * 4} 56 ${4 + k * 8} 106`}
            stroke="#0ea5e9"
            strokeOpacity="0.85"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="7 5"
            fill="none"
            style={{ animation: 'dp-water-flow 0.35s linear infinite' }}
          />
        ))}
        {/* 흙에 닿는 자리의 작은 물보라 */}
        {streams.map((k) => (
          <circle key={`s${k}`} cx={4 + k * 8} cy={107} r="1.6" fill="#7dd3fc" />
        ))}
      </g>
      {/* 물조리개: 꼭지가 왼쪽(식물 쪽). 시계 반대 방향으로 숙이면 꼭지가 내려간다 */}
      <g style={{ transformBox: 'view-box', transformOrigin: '70px 34px', animation: `dp-can-pour ${duration}ms ease-in-out both` }}>
        <path d="M54 22 L28 8 L26 12 L50 30Z" fill="#60a5fa" />
        <ellipse cx="27" cy="10" rx="3" ry="6.5" transform="rotate(-32 27 10)" fill="#1d4ed8" />
        <rect x="50" y="18" width="40" height="32" rx="6" fill="#3b82f6" />
        <path d="M90 26 q 14 4 6 18" stroke="#2563eb" strokeWidth="4" fill="none" />
        <rect x="64" y="12" width="20" height="8" rx="3" fill="#2563eb" />
      </g>
    </svg>
  );
}
