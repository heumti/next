import { useEffect, useRef, useState } from 'react';

// 화분 장식 16종 그림 (설계서 §17, 크리스마스 4종은 §19). 화분·식물과 같은 좌표(viewBox 0 0 120 150)에 얹는다.
// 그림 파일 대신 코드로 그리는 이유: 크기·색을 화분 디자인에 맞추기 쉽고, 전시 카드처럼 작게 그려도 선명하다.
// 장식 하나하나는 '자기 기준점(0, 0)'에 그린다: 흙 위·화분 옆 장식은 바닥이 y=0, 하늘 장식은 가운데가 (0, 0).

// 장식 id → 모양 종류 (서버 decor.py의 kind와 같다). 그림 상자·회전 중심을 고르는 데 쓴다.
// §17-11부터 자리 제한은 없고, 처음 놓일 곳은 서버가 정해 위치를 늘 함께 보내 준다.
export const DECOR_KIND = {
  pebbles: 'soil', mushroom: 'soil', ladybug: 'soil', sign: 'soil',
  snail: 'ground', can: 'ground', lantern: 'ground', cat: 'ground',
  bee: 'air', butterfly: 'air', star: 'air', rainbow: 'air',
  gift: 'soil', snowman: 'ground', xmas_tree: 'ground', bell: 'air',
};

const DECOR_ART = {
  // ---- 흙 위 ----
  pebbles: () => (
    <g>
      <ellipse cx="-5" cy="-2" rx="4.2" ry="2.8" fill="#94a3b8" />
      <ellipse cx="3" cy="-1.8" rx="3.4" ry="2.4" fill="#cbd5e1" />
      <ellipse cx="-0.5" cy="-4.2" rx="2.6" ry="2" fill="#e2e8f0" />
      <path d="M-7 -3 q1.5 -1 3 -0.6" stroke="#fff" strokeOpacity=".7" strokeWidth=".7" fill="none" strokeLinecap="round" />
    </g>
  ),
  mushroom: () => (
    <g>
      <path d="M-2.4 0 v-7 q2.4 -1 4.8 0 v7Z" fill="#fef3c7" stroke="#d6a76a" strokeWidth=".6" />
      <path d="M-8 -7 q8 -12 16 0Z" fill="#ef4444" stroke="#b91c1c" strokeWidth=".6" />
      <circle cx="-3.5" cy="-9.5" r="1.3" fill="#fff" />
      <circle cx="2" cy="-11" r="1.1" fill="#fff" />
      <circle cx="4.8" cy="-8.2" r=".9" fill="#fff" />
    </g>
  ),
  ladybug: () => (
    <g>
      <circle cx="6" cy="-3.2" r="2.2" fill="#1f2937" />
      <path d="M-6 0 a6 6 0 0 1 12 0Z" fill="#ef4444" stroke="#991b1b" strokeWidth=".6" />
      <line x1="0" y1="-6" x2="0" y2="0" stroke="#111827" strokeWidth=".7" />
      <circle cx="-3" cy="-3" r="1.1" fill="#111827" />
      <circle cx="3" cy="-3.4" r="1" fill="#111827" />
      <circle cx="-1.6" cy="-1" r=".7" fill="#111827" />
    </g>
  ),
  sign: () => (
    <g>
      <rect x="-1" y="-15" width="2" height="15" fill="#a16207" />
      <rect x="-7.5" y="-17" width="15" height="8" rx="1.5" fill="#fde68a" stroke="#a16207" strokeWidth=".8" />
      <path d="M0 -10.5 c-2.6 -1.8 -3.4 -3.6 -1.8 -4.5 c.8 -.4 1.5 0 1.8 .6 c.3 -.6 1 -1 1.8 -.6 c1.6 .9 .8 2.7 -1.8 4.5Z" fill="#f472b6" />
    </g>
  ),
  // ---- 화분 옆 ----
  snail: () => (
    <g>
      <path d="M-9 0 h14 q3 0 3.5 -2 l1.4 -3.5" stroke="#a3a380" strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="-2" cy="-6" r="5.6" fill="#d97706" stroke="#92400e" strokeWidth=".7" />
      <path d="M-2 -6 m-3 0 a3 3 0 1 1 3 3 a1.6 1.6 0 1 1 -1.4 -2" stroke="#fde68a" strokeWidth=".9" fill="none" />
      <line x1="9.6" y1="-5.4" x2="9" y2="-9" stroke="#a3a380" strokeWidth=".8" />
      <line x1="10.4" y1="-5.2" x2="11.6" y2="-8.6" stroke="#a3a380" strokeWidth=".8" />
    </g>
  ),
  can: () => (
    <g>
      <path d="M-7 0 h11 l1.5 -12 h-14Z" fill="#38bdf8" stroke="#0369a1" strokeWidth=".7" />
      <path d="M4.6 -9 l6.5 -6" stroke="#0369a1" strokeWidth="1.8" strokeLinecap="round" />
      <ellipse cx="11.6" cy="-15.4" rx="1.8" ry="1.1" fill="#0369a1" transform="rotate(-40 11.6 -15.4)" />
      <path d="M-5 -12 q3.5 -6 7 0" stroke="#0369a1" strokeWidth="1.3" fill="none" />
      <path d="M-5 -6 h7" stroke="#e0f2fe" strokeWidth="1" strokeLinecap="round" />
    </g>
  ),
  lantern: () => (
    <g>
      <circle cx="0" cy="-10" r="9" fill="#fde047" opacity=".25" />
      <path d="M-4 -19 q4 -4 8 0" stroke="#334155" strokeWidth="1" fill="none" />
      <rect x="-5" y="-18" width="10" height="2.2" rx="1" fill="#334155" />
      <rect x="-4.2" y="-16" width="8.4" height="13" rx="1.5" fill="#fef9c3" stroke="#334155" strokeWidth="1" />
      <path d="M0 -6 q-2.2 -3 0 -6.5 q2.2 3.5 0 6.5Z" fill="#f59e0b" />
      <rect x="-5" y="-3" width="10" height="3" rx="1" fill="#334155" />
    </g>
  ),
  cat: () => (
    <g>
      <path d="M8 -3 q6 -1 4 -8" stroke="#ea580c" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <ellipse cx="0" cy="-6" rx="7" ry="6" fill="#fb923c" />
      <circle cx="0" cy="-15" r="5.6" fill="#fb923c" />
      <path d="M-5 -18 l.6 -5 3.4 3.2Z M5 -18 l-.6 -5 -3.4 3.2Z" fill="#fb923c" />
      <path d="M-4 -19.4 l.4 -2.2 1.5 1.4Z M4 -19.4 l-.4 -2.2 -1.5 1.4Z" fill="#fda4af" />
      <circle cx="-2" cy="-15.5" r=".8" fill="#1f2937" />
      <circle cx="2" cy="-15.5" r=".8" fill="#1f2937" />
      <path d="M-1 -13.6 q1 .8 2 0" stroke="#1f2937" strokeWidth=".6" fill="none" />
      <path d="M-3 -4 v4 M3 -4 v4" stroke="#ea580c" strokeWidth=".7" />
    </g>
  ),
  // ---- 위쪽 하늘 ----
  bee: () => (
    <g>
      <ellipse cx="-1" cy="-4.5" rx="3.2" ry="4.2" fill="#e0f2fe" stroke="#93c5fd" strokeWidth=".5" transform="rotate(-20 -1 -4.5)" />
      <ellipse cx="3" cy="-4.2" rx="2.8" ry="3.6" fill="#e0f2fe" stroke="#93c5fd" strokeWidth=".5" transform="rotate(20 3 -4.2)" />
      <ellipse cx="0" cy="0" rx="6" ry="4" fill="#facc15" stroke="#a16207" strokeWidth=".6" />
      <path d="M-1.8 -3.8 v7.6 M1.8 -3.8 v7.6" stroke="#1f2937" strokeWidth="1.4" />
      <circle cx="-6" cy="-.3" r="1.9" fill="#1f2937" />
    </g>
  ),
  butterfly: () => (
    <g>
      <path d="M0 0 c-3 -8 -10 -9 -9 -3 c.6 3 5 4 9 3Z" fill="#c084fc" stroke="#7e22ce" strokeWidth=".6" />
      <path d="M0 0 c3 -8 10 -9 9 -3 c-.6 3 -5 4 -9 3Z" fill="#c084fc" stroke="#7e22ce" strokeWidth=".6" />
      <path d="M0 0 c-2 5 -7 7 -7 3 c0 -2 3 -3 7 -3Z" fill="#f9a8d4" stroke="#be185d" strokeWidth=".6" />
      <path d="M0 0 c2 5 7 7 7 3 c0 -2 -3 -3 -7 -3Z" fill="#f9a8d4" stroke="#be185d" strokeWidth=".6" />
      <ellipse cx="0" cy="0" rx=".9" ry="4" fill="#3b0764" />
      <path d="M-.4 -3.6 l-1.6 -3 M.4 -3.6 l1.6 -3" stroke="#3b0764" strokeWidth=".5" />
    </g>
  ),
  star: () => (
    <g>
      <path d="M0 -8.5 l2.4 5.2 5.6 .6 -4.2 3.8 1.2 5.6 -5 -2.9 -5 2.9 1.2 -5.6 -4.2 -3.8 5.6 -.6Z" fill="#fde047" stroke="#ca8a04" strokeWidth=".7" strokeLinejoin="round" />
      <path d="M8 -9 l.7 1.8 1.8 .7 -1.8 .7 -.7 1.8 -.7 -1.8 -1.8 -.7 1.8 -.7Z" fill="#fef08a" />
      <circle cx="-1.6" cy="-1" r=".6" fill="#1f2937" />
      <circle cx="1.6" cy="-1" r=".6" fill="#1f2937" />
      <path d="M-1 1 q1 .8 2 0" stroke="#1f2937" strokeWidth=".5" fill="none" />
    </g>
  ),
  rainbow: () => (
    <g fill="none" strokeWidth="1.8" strokeLinecap="round">
      <path d="M-11 3 a11 11 0 0 1 22 0" stroke="#f87171" />
      <path d="M-9 3 a9 9 0 0 1 18 0" stroke="#fbbf24" />
      <path d="M-7 3 a7 7 0 0 1 14 0" stroke="#4ade80" />
      <path d="M-5 3 a5 5 0 0 1 10 0" stroke="#60a5fa" />
      <g fill="#fff" stroke="#cbd5e1" strokeWidth=".6">
        <path d="M-15 5 a2.6 2.6 0 0 1 2 -4 a3 3 0 0 1 5 .6 a2.4 2.4 0 0 1 .4 3.4Z" />
        <path d="M7.6 5 a2.4 2.4 0 0 1 .4 -3.4 a3 3 0 0 1 5 -.6 a2.6 2.6 0 0 1 2 4Z" />
      </g>
    </g>
  ),
  // ---- 크리스마스 (§19) ----
  gift: () => (
    <g>
      <rect x="-7" y="-10" width="14" height="10" rx="1" fill="#dc2626" stroke="#991b1b" strokeWidth=".6" />
      <rect x="-8" y="-12.6" width="16" height="3.6" rx="1" fill="#ef4444" stroke="#991b1b" strokeWidth=".6" />
      <rect x="-1.4" y="-12.6" width="2.8" height="12.6" fill="#fde047" />
      <path d="M0 -12.6 c-2 -5 -7.4 -5 -6 -1.8 c.7 1.5 3.6 1.8 6 1.8Z M0 -12.6 c2 -5 7.4 -5 6 -1.8 c-.7 1.5 -3.6 1.8 -6 1.8Z" fill="#fde047" stroke="#ca8a04" strokeWidth=".6" strokeLinejoin="round" />
      <circle cx="0" cy="-12.8" r="1.3" fill="#facc15" stroke="#ca8a04" strokeWidth=".5" />
    </g>
  ),
  snowman: () => (
    <g>
      <path d="M-5.6 -8 l-5 -3.6 M-8.8 -10.4 l-.6 -2.4 M5.6 -8 l5 -3.6 M8.8 -10.4 l.6 -2.4" stroke="#92400e" strokeWidth=".9" fill="none" strokeLinecap="round" />
      {/* 눈은 흰색이라 밝은 배경에 묻히지 않게 푸른 테두리와 그늘을 넣는다 */}
      <circle cx="0" cy="-6.4" r="6.4" fill="#f8fafc" stroke="#7dabd0" strokeWidth=".8" />
      <path d="M5.2 -8.6 a5.6 5.6 0 0 1 -6 7.6 a7 7 0 0 0 6 -7.6Z" fill="#dbeafe" />
      <circle cx="0" cy="-15.6" r="4.7" fill="#f8fafc" stroke="#7dabd0" strokeWidth=".8" />
      <path d="M-4 -12.6 q4 2.4 8 0 l.3 1.8 q-4.3 2.5 -8.6 0Z" fill="#dc2626" />
      <path d="M1.8 -11 l2.6 -.4 .8 4.6 -2.5 .4Z" fill="#b91c1c" />
      <rect x="-5" y="-20.4" width="10" height="1.6" rx=".8" fill="#1f2937" />
      <rect x="-3.3" y="-25.2" width="6.6" height="5.2" rx=".7" fill="#1f2937" />
      <rect x="-3.3" y="-21.9" width="6.6" height="1.4" fill="#16a34a" />
      <circle cx="-1.7" cy="-16.5" r=".7" fill="#1f2937" />
      <circle cx="1.9" cy="-16.5" r=".7" fill="#1f2937" />
      <path d="M0 -15.6 l4 .9 -4 .7Z" fill="#f97316" />
      <circle cx="-.4" cy="-7.6" r=".7" fill="#1f2937" />
      <circle cx="-.4" cy="-4.6" r=".7" fill="#1f2937" />
    </g>
  ),
  xmas_tree: () => (
    <g>
      <rect x="-1.6" y="-4" width="3.2" height="4" fill="#92400e" />
      <g fill="#16a34a" stroke="#166534" strokeWidth=".6" strokeLinejoin="round">
        <path d="M0 -14 L9.5 -3.4 Q0 -1.4 -9.5 -3.4Z" />
        <path d="M0 -18.6 L7.6 -9 Q0 -7 -7.6 -9Z" />
        <path d="M0 -22.6 L5.4 -14.6 Q0 -13 -5.4 -14.6Z" />
      </g>
      <path d="M-4 -15.2 q4.4 2.4 7.6 -1 M-6 -9.6 q6.6 3 11.6 -1.4 M-7.6 -4.6 q9 2.6 14.6 -1.6" stroke="#fde68a" strokeWidth=".8" fill="none" strokeLinecap="round" />
      <circle cx="-1.4" cy="-16.8" r="1" fill="#ef4444" />
      <circle cx="3" cy="-12" r="1.1" fill="#60a5fa" />
      <circle cx="-3.4" cy="-11.2" r="1.1" fill="#f472b6" />
      <circle cx="5" cy="-6.4" r="1.2" fill="#ef4444" />
      <circle cx="-.4" cy="-6.6" r="1.2" fill="#facc15" />
      <circle cx="-5.4" cy="-5.8" r="1.1" fill="#60a5fa" />
      <path d="M0 -26 l.95 2 2.15 .25 -1.6 1.45 .45 2.1 -1.95 -1.05 -1.95 1.05 .45 -2.1 -1.6 -1.45 2.15 -.25Z" fill="#fde047" stroke="#ca8a04" strokeWidth=".5" strokeLinejoin="round" />
    </g>
  ),
  bell: () => (
    <g>
      <circle cx="0" cy="7.4" r="1.7" fill="#64748b" />
      <path d="M-7.6 5.8 q2.4 -2 2.6 -6.2 q.4 -5.6 5 -5.6 q4.6 0 5 5.6 q.2 4.2 2.6 6.2 q-7.6 2 -15.2 0Z" fill="#cbd5e1" stroke="#475569" strokeWidth=".7" strokeLinejoin="round" />
      <path d="M-2.6 -2.8 q-1.2 2 -1.2 4.8" stroke="#fff" strokeWidth="1.1" fill="none" strokeLinecap="round" />
      <path d="M-5.4 3.8 q5.4 1.3 10.8 0" stroke="#64748b" strokeWidth=".7" fill="none" />
      <path d="M0 -6 c-2.4 -4.6 -8.4 -4.8 -7.4 -1.4 c.6 2 4.4 1.8 7.4 1.4Z M0 -6 c2.4 -4.6 8.4 -4.8 7.4 -1.4 c-.6 2 -4.4 1.8 -7.4 1.4Z" fill="#dc2626" stroke="#991b1b" strokeWidth=".5" strokeLinejoin="round" />
      <circle cx="0" cy="-6.4" r="1.4" fill="#ef4444" stroke="#991b1b" strokeWidth=".5" />
    </g>
  ),
};

// 자유 배치(§17-9)에서 장식 기준점이 갈 수 있는 범위 (모양 종류마다) [x 최소, x 최대, y 최소, y 최대].
// 서버(decor.py POS_BOUNDS)와 같은 값이다. 화면은 끄는 동안 그림 밖으로 나가 보이지 않게 막는 용도이고,
// 저장할 때는 서버가 다시 범위 안으로 맞춘다(판정은 서버).
const POS_BOUNDS = {
  soil: [10, 110, 19, 148],
  ground: [13, 106, 26, 148],
  air: [15, 105, 12, 140],
};
// 좌우 반전·회전(§17-10)의 중심 = 장식 상자 가운데, 회전 원의 반지름. 서버(decor.py PIVOT·TURN_RADIUS)와 같은 값.
const PIVOT = { soil: [0, -8.5], ground: [0.5, -12], air: [0.5, -1] };
const TURN_RADIUS = { soil: 15, ground: 20, air: 18 };
const CANVAS = [120, 150];

// 각도가 있으면 '어느 각도로 돌려도 장식이 들어가는 원'이 그림 안에 있도록 범위를 바꾼다 (서버 bounds_for와 같은 규칙).
function boundsFor(kind, angle = 0) {
  if (angle % 360 === 0) return POS_BOUNDS[kind];
  const [cx, cy] = PIVOT[kind];
  const r = TURN_RADIUS[kind];
  return [Math.ceil(r - cx), Math.floor(CANVAS[0] - r - cx), Math.ceil(r - cy), Math.floor(CANVAS[1] - r - cy)];
}
const clampPos = (kind, x, y, angle = 0) => {
  const [x0, x1, y0, y1] = boundsFor(kind, angle);
  return [Math.round(Math.min(Math.max(x, x0), x1)), Math.round(Math.min(Math.max(y, y0), y1))];
};
export const normAngle = (a) => ((Math.round(a) % 360) + 360) % 360;
// 손잡이로 돌릴 때 반듯한 각도(0·90·180·270) 근처면 딱 맞춰 준다 → 다시 똑바로 세우기 쉽다.
const SNAP = 4;
const snapAngle = (a) => {
  const n = normAngle(a);
  for (const t of [0, 90, 180, 270, 360]) if (Math.abs(n - t) <= SNAP) return t % 360;
  return n;
};
const KEY_STEP = 2; // 화살표 한 번에 옮기는 칸 수
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// 장식 모양 변환: 좌우 반전은 상자 가운데 세로줄 기준, 회전은 상자 가운데 기준 (SVG transform은 오른쪽부터 적용).
function poseTransform(kind, pose) {
  const [cx, cy] = PIVOT[kind];
  const parts = [];
  if (pose.angle) parts.push(`rotate(${pose.angle} ${cx} ${cy})`);
  if (pose.flip) parts.push(`translate(${2 * cx} 0) scale(-1 1)`);
  return parts.length ? parts.join(' ') : undefined;
}

// 화면 좌표(마우스·손가락)를 화분 그림 좌표(120 × 150)로 바꾼다. 화분을 몇 px로 그리든 같은 값이 나온다.
function toArtPoint(el, e) {
  const svg = el.ownerSVGElement;
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  return [p.x, p.y];
}

// 놓은 장식을 화분 그림 위에 그린다. PotArt의 <svg> 안에서 식물보다 나중에 그려 가려지지 않게 한다.
// pieces: 놓은 장식 하나하나 {id, decor_id, x, y, flip, angle} — 서버가 정한 그리는 순서(뒤가 위) 그대로 (§17-11).
// editable이면 장식을 끌거나 화살표 키로 옮기고(onMove), 고른 장식(selected = 장식 번호)의 회전 손잡이를 끌어 돌린다(onPose).
// 손을 떼거나 키를 놓을 때만 한 번 저장한다.
export function DecorLayer({
  pieces,
  editable = false,
  selected = null,
  onSelect = null,
  onMove = null,
  onPose = null,
  labels = {},
}) {
  // 끄는 중이거나 저장을 기다리는 동안 보여 줄 위치·각도(장식 번호별). 서버 답이 바뀌면 비운다 → 저장 전 원래대로 튀지 않는다.
  const [local, setLocal] = useState({});
  const [localAngle, setLocalAngle] = useState({});
  // { key, mode: 'move' | 'turn', dx, dy }: 옮길 때는 잡은 곳과 기준점의 차이(잡은 곳이 손가락 아래 그대로 있게)
  const drag = useRef(null);
  useEffect(() => {
    setLocal({});
    setLocalAngle({});
  }, [pieces]);
  if (!pieces?.length) return null;

  return (
    <g data-decor-layer="on">
      {pieces.map((piece, i) => {
        const Art = DECOR_ART[piece.decor_id];
        const kind = DECOR_KIND[piece.decor_id];
        if (!Art || !kind) return null;
        // 옛 기록(번호 0)은 전시 카드에만 나오므로 그리는 순서로 키를 만든다.
        const key = piece.id || `old-${i}`;
        const [x, y] = local[key] ?? [piece.x, piece.y];
        const p = { flip: !!piece.flip, angle: localAngle[key] ?? piece.angle ?? 0 };
        const art = (
          <g transform={poseTransform(kind, p)}>
            <Art />
          </g>
        );
        const facts = { 'data-decor': piece.decor_id, 'data-flip': p.flip ? 'on' : 'off', 'data-angle': p.angle };
        if (!editable) {
          return (
            <g key={key} transform={`translate(${x} ${y})`} {...facts}>
              {art}
            </g>
          );
        }
        // 옮기기 모드: 장식이 작아 손가락으로 잡기 어려워, 조금 넓은 투명 손잡이(점선 테두리)를 함께 그린다.
        const [bx, by, bw, bh] = ICON_BOX[kind].split(' ').map(Number);
        const [cx, cy] = PIVOT[kind];
        const isSel = selected === piece.id;
        // 회전 손잡이: 회전 원 바로 바깥, 지금 각도 방향(0도면 위쪽).
        const arm = TURN_RADIUS[kind] + 5;
        const rad = (p.angle * Math.PI) / 180;
        const [hx, hy] = [cx + arm * Math.sin(rad), cy - arm * Math.cos(rad)];
        return (
          <g
            key={key}
            transform={`translate(${x} ${y})`}
            {...facts}
            data-testid={`daily-pause-garden-decor-handle-${piece.id}`}
            data-x={x}
            data-y={y}
            data-selected={isSel ? 'on' : 'off'}
            role="button"
            tabIndex={0}
            aria-label={`${labels[piece.decor_id] ?? '장식'} 옮기기 (끌거나 화살표 키)`}
            aria-pressed={isSel}
            style={{ cursor: 'grab', outline: 'none' }}
            className="group"
            onFocus={() => onSelect?.(piece.id)}
            onPointerDown={(e) => {
              e.preventDefault();
              onSelect?.(piece.id);
              e.currentTarget.setPointerCapture(e.pointerId);
              const [px, py] = toArtPoint(e.currentTarget, e);
              drag.current = { key, mode: 'move', dx: x - px, dy: y - py };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d?.key !== key || d.mode !== 'move') return;
              const [px, py] = toArtPoint(e.currentTarget, e);
              setLocal((m) => ({ ...m, [key]: clampPos(kind, px + d.dx, py + d.dy, p.angle) }));
            }}
            onPointerUp={() => {
              if (drag.current?.key !== key || drag.current.mode !== 'move') return;
              drag.current = null;
              if (local[key]) onMove?.(piece.id, local[key][0], local[key][1]);
            }}
            onPointerCancel={() => {
              drag.current = null;
              setLocal((m) => ({ ...m, [key]: undefined }));
            }}
            onKeyDown={(e) => {
              const d = ARROWS[e.key];
              if (!d) return;
              e.preventDefault(); // 화살표로 화면이 스크롤되지 않게
              setLocal((m) => ({ ...m, [key]: clampPos(kind, x + d[0] * KEY_STEP, y + d[1] * KEY_STEP, p.angle) }));
            }}
            onKeyUp={(e) => {
              if (ARROWS[e.key] && local[key]) onMove?.(piece.id, local[key][0], local[key][1]);
            }}
          >
            {/* 점선 테두리는 장식과 함께 돌아, 지금 기울기가 한눈에 보인다 */}
            <g transform={p.angle ? `rotate(${p.angle} ${cx} ${cy})` : undefined}>
              <rect
                x={bx - 2}
                y={by - 2}
                width={bw + 4}
                height={bh + 4}
                rx="3"
                fill="#ffffff"
                fillOpacity=".35"
                stroke="#8b5cf6"
                strokeWidth={isSel ? 1.4 : 0.8}
                strokeDasharray={isSel ? undefined : '2 1.5'}
                className="group-focus-visible:[stroke-width:1.6]"
              />
            </g>
            {art}
            {isSel && (
              <g
                data-testid={`daily-pause-garden-decor-turn-${piece.id}`}
                style={{ cursor: 'grabbing' }}
                onPointerDown={(e) => {
                  // 장식 옮기기(부모)로 번지지 않게 막고, 손잡이만 따로 끈다.
                  e.preventDefault();
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { key, mode: 'turn' };
                }}
                onPointerMove={(e) => {
                  if (drag.current?.key !== key || drag.current.mode !== 'turn') return;
                  const [px, py] = toArtPoint(e.currentTarget, e);
                  // 회전 중심에서 손가락까지의 방향 → 각도 (위쪽이 0도, 시계 방향).
                  const deg = (Math.atan2(px - (x + cx), -(py - (y + cy))) * 180) / Math.PI;
                  setLocalAngle((m) => ({ ...m, [key]: snapAngle(deg) }));
                }}
                onPointerUp={() => {
                  if (drag.current?.key !== key || drag.current.mode !== 'turn') return;
                  drag.current = null;
                  if (localAngle[key] !== undefined) onPose?.(piece.id, p.flip, localAngle[key]);
                }}
                onPointerCancel={() => {
                  drag.current = null;
                  setLocalAngle((m) => ({ ...m, [key]: undefined }));
                }}
              >
                <line x1={cx} y1={cy} x2={hx} y2={hy} stroke="#8b5cf6" strokeWidth=".8" strokeDasharray="1.5 1" />
                {/* 눈에 보이는 손잡이는 작게, 손가락이 닿는 투명 원은 크게 */}
                <circle cx={hx} cy={hy} r="8" fill="transparent" />
                <circle cx={hx} cy={hy} r="3.4" fill="#ffffff" stroke="#7c3aed" strokeWidth="1.2" />
                <path d={`M${hx - 1.6} ${hy + 0.6} a1.7 1.7 0 1 1 1.6 1.1`} stroke="#7c3aed" strokeWidth=".7" fill="none" />
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

// 교환소 목록에 쓰는 장식 하나 그림. 모양마다 크기가 달라 보는 창(viewBox)을 모양에 맞춘다.
const ICON_BOX = {
  soil: '-10 -19 20 21',
  ground: '-13 -26 27 28',
  air: '-13 -12 27 22',
};

export function DecorIcon({ id, size = 40, muted = false }) {
  const Art = DECOR_ART[id];
  if (!Art) return null;
  return (
    <svg viewBox={ICON_BOX[DECOR_KIND[id]]} width={size} height={size} aria-hidden="true" style={muted ? { opacity: 0.45 } : undefined}>
      <Art />
    </svg>
  );
}
