// 게임에 쓰는 도형 그림. 이미지 파일이나 그림 라이브러리 없이 SVG 경로로만 그립니다
// (새 패키지를 넣지 않기로 한 설계서 §6 결정, 그리고 크기를 바꿔도 깨지지 않게).

// 모든 도형은 가운데가 (0,0)이고 반지름이 약 1인 좌표로 정의합니다. 그래서 크기·회전을 transform 하나로 처리할 수 있습니다.
const PATHS = {
  square: 'M-0.8,-0.8 H0.8 V0.8 H-0.8 Z',
  // 삼각형은 위쪽 꼭짓점이 뚜렷해야 회전 규칙이 눈에 보입니다.
  triangle: 'M0,-0.95 L0.85,0.75 L-0.85,0.75 Z',
  diamond: 'M0,-1 L0.75,0 L0,1 L-0.75,0 Z',
  star: 'M0,-1 L0.24,-0.31 L0.95,-0.31 L0.38,0.12 L0.59,0.81 L0,0.4 L-0.59,0.81 L-0.38,0.12 L-0.95,-0.31 L-0.24,-0.31 Z',
  hexagon: 'M0.9,0 L0.45,0.78 L-0.45,0.78 L-0.9,0 L-0.45,-0.78 L0.45,-0.78 Z',
  cross: 'M-0.3,-0.9 H0.3 V-0.3 H0.9 V0.3 H0.3 V0.9 H-0.3 V0.3 H-0.9 V-0.3 H-0.3 Z',
  heart: 'M0,0.85 C-1.1,0 -0.9,-0.95 0,-0.45 C0.9,-0.95 1.1,0 0,0.85 Z',
  // 회전 규칙 전용. 어느 각도로 돌려도 다른 각도와 겹쳐 보이지 않는 모양이라 방향을 읽기 쉽습니다.
  arrow: 'M0,-1 L0.75,-0.15 L0.28,-0.15 L0.28,0.95 L-0.28,0.95 L-0.28,-0.15 L-0.75,-0.15 Z',
};

export const SHAPE_LABELS = {
  circle: '동그라미',
  square: '네모',
  triangle: '세모',
  diamond: '마름모',
  star: '별',
  hexagon: '육각형',
  cross: '십자',
  heart: '하트',
  arrow: '화살표',
};

export const COLORS = {
  indigo: '#6366f1',
  amber: '#f59e0b',
  emerald: '#10b981',
  rose: '#f43f5e',
  slate: '#334155',
};

export function ShapeMark({ shape, color = 'slate', x = 0, y = 0, r = 1, rotation = 0 }) {
  const fill = COLORS[color] ?? color;
  const transform = `translate(${x} ${y}) rotate(${rotation}) scale(${r})`;
  if (shape === 'circle') {
    return <circle cx={x} cy={y} r={r * 0.85} fill={fill} />;
  }
  return <path d={PATHS[shape]} fill={fill} transform={transform} />;
}

// 같은 도형 count개를 한 칸 안에 고르게 배치합니다. 개수 규칙을 세기 쉽도록 격자 자리를 고정합니다.
const LAYOUTS = {
  1: [[0, 0]],
  2: [[-0.45, 0], [0.45, 0]],
  3: [[-0.5, 0.35], [0.5, 0.35], [0, -0.45]],
  4: [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]],
  5: [[-0.5, -0.5], [0.5, -0.5], [0, 0], [-0.5, 0.5], [0.5, 0.5]],
  6: [[-0.55, -0.4], [0, -0.4], [0.55, -0.4], [-0.55, 0.4], [0, 0.4], [0.55, 0.4]],
  7: [[-0.55, -0.55], [0, -0.55], [0.55, -0.55], [-0.27, 0], [0.27, 0], [-0.27, 0.55], [0.27, 0.55]],
};

export function Tile({ tile, size = 72, label }) {
  const spots = LAYOUTS[tile.count] ?? LAYOUTS[1];
  // 도형이 많을수록 작게 그려 칸 밖으로 넘치지 않게 합니다.
  const r = tile.count === 1 ? 0.7 : tile.count <= 4 ? 0.32 : 0.24;
  return (
    <svg
      viewBox="-1 -1 2 2"
      width={size}
      height={size}
      role="img"
      aria-label={label ?? `${SHAPE_LABELS[tile.shape]} ${tile.count}개`}
    >
      {spots.map(([x, y], i) => (
        <ShapeMark key={i} shape={tile.shape} color={tile.color} x={x} y={y} r={r} rotation={tile.rotation} />
      ))}
    </svg>
  );
}
