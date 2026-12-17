// 화분 장식 12종 그림 (설계서 §17). 화분·식물과 같은 좌표(viewBox 0 0 120 150)에 얹는다.
// 그림 파일 대신 코드로 그리는 이유: 크기·색을 화분 디자인에 맞추기 쉽고, 전시 카드처럼 작게 그려도 선명하다.
// 장식 하나하나는 '자기 기준점(0, 0)'에 그린다: 흙 위·화분 옆 장식은 바닥이 y=0, 하늘 장식은 가운데가 (0, 0).

// 자리마다 기준점. 흙 위는 줄기(60) 왼쪽, 화분 옆은 화분 오른쪽 바닥, 하늘은 왼쪽 위(만개 반짝이와 겹치지 않게).
const ANCHOR = {
  soil: [44, 104],
  ground: [108, 148],
  air: [17, 60],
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
};

// 놓은 장식을 화분 그림 위에 그린다. PotArt의 <svg> 안에서 식물보다 나중에 그려 가려지지 않게 한다.
export function DecorLayer({ layout }) {
  if (!layout) return null;
  return (
    <g data-decor-layer="on">
      {Object.entries(ANCHOR).map(([slot, [x, y]]) => {
        const id = layout[slot];
        const Art = id && DECOR_ART[id];
        if (!Art) return null;
        return (
          <g key={slot} transform={`translate(${x} ${y})`} data-decor={id}>
            <Art />
          </g>
        );
      })}
    </g>
  );
}

// 교환소 목록에 쓰는 장식 하나 그림. 자리마다 크기가 달라 보는 창(viewBox)을 자리에 맞춘다.
const ICON_BOX = {
  soil: '-10 -19 20 21',
  ground: '-13 -26 27 28',
  air: '-13 -12 27 22',
};

export function DecorIcon({ id, slot, size = 40, muted = false }) {
  const Art = DECOR_ART[id];
  if (!Art) return null;
  return (
    <svg viewBox={ICON_BOX[slot]} width={size} height={size} aria-hidden="true" style={muted ? { opacity: 0.45 } : undefined}>
      <Art />
    </svg>
  );
}
