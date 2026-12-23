// 8 handcrafted vertical ice cavern levels tuned around ALL current mechanics:
//   - Q / E diagonal dig (↙ / ↘): clean staircase excavation
//   - Shift + ←/→ egg pull & non-overlap: rescuing egg from rock walls/dead ends
//   - Elastic spring (=): first bounce returns to full drop height (then 0.65x decay)
//
// Difficulty score formula (measured across STG 1 -> 8 for even pacing):
//   score = (rows - 9)*4 + fragile*3 + boulders*6 + bears*9 + birds*11
//           + ice*0.35 + innerRock*2 - springs*3 - (timeLimit - 120)/10
//
// Legend:
//   .  Empty cavern air        #  Diggable ice block      X  Solid rock wall
//   ~  Fragile ice (crumbles)  =  Elastic spring pad      B  Falling boulder
//   G  Ice Gem (+100 pts)      F  Arctic Fish (+200, +10s)
//   P  Penguin spawn           E  Egg spawn
//   U  Polar Bear patrol       V  Ice Bird flyer          O  Goal nest floor
export const LEVELS = [
  // Stage 1 (Easy): Diagonal dig (↙/↘) tutorial with safe 1-tile steps & elastic springs
  {
    number: 1,
    name: 'FROST STEP',
    timeLimit: 120,
    bgTheme: 0,
    rows: [
      '..........',
      '..P.E..G..',
      'X########X',
      'X..G.##..X',
      'X###.##.#X',
      'X..#.=..FX',
      'X#.#.#.##X',
      'X..==#..GX',
      'X.###.#=.X',
      'X..#..#..X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 2 (Easy): Introduce Shift-pull around inner rock + elastic spring catch
  {
    number: 2,
    name: 'PULL GUIDE',
    timeLimit: 120,
    bgTheme: 0,
    rows: [
      '..........',
      '..P.E..G..',
      'X###~####X',
      'X...G...FX',
      'X.##X#.#.X',
      'X..=..=..X',
      'X#.#.##.#X',
      'X..G..~..X',
      'X.###.#.#X',
      'X..=..~..X',
      'X..G..#..X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 3 (Normal): First Polar Bear (U) + Shift-pull around twin rock stops
  {
    number: 3,
    name: 'SPRING LEAP',
    timeLimit: 130,
    bgTheme: 1,
    rows: [
      '..........',
      '..P.E..G..',
      'X####X###X',
      'X..G..#..X',
      'X##~#.##.X',
      'X...X#..FX',
      'X.##=.##.X',
      'X..U.....X',
      'X###~##.#X',
      'X..G..=..X',
      'X.#.##.#.X',
      'X...~.=G.X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 4 (Normal): First falling Boulder (B) + elastic spring dodge & pull
  {
    number: 4,
    name: 'SHIFT LEDGE',
    timeLimit: 135,
    bgTheme: 2,
    rows: [
      '..........',
      '.P.E...G..',
      'X##~###~#X',
      'X...G..B.X',
      'X.#~#X##.X',
      'X..=..#.FX',
      'X###.#.#.X',
      'X..U...G.X',
      'X##.##.#.X',
      'X..=.#X#.X',
      'X.#..#.#.X',
      'X..G..=..X',
      'X.#.##.#.X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 5 (Hard): Twin Boulders + first Ice Bird (V) + diagonal dig corridors
  {
    number: 5,
    name: 'ROCK FALL',
    timeLimit: 140,
    bgTheme: 1,
    rows: [
      '..........',
      '.P.E...G..',
      'X###X####X',
      'X..G..B..X',
      'X##~#.##.X',
      'X.F...#..X',
      'X.##=#~#.X',
      'X...V..G.X',
      'X#.#~X.#.X',
      'X..B..=..X',
      'X.##.##.#X',
      'X...U..G.X',
      'X.#~#=#..X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 6 (Hard): Twin Bears + Ice Bird + tight spring recovery & rock pillars
  {
    number: 6,
    name: 'HAWK PEAK',
    timeLimit: 145,
    bgTheme: 3,
    rows: [
      '..........',
      '.P.E...G..',
      'X####X###X',
      'X..B..#..X',
      'X##~.#~##X',
      'X.F..#...X',
      'X.##.#~#.X',
      'X..U..V..X',
      'X##~#X##.X',
      'X..=.B.G.X',
      'X.#.##.#.X',
      'X...U....X',
      'X##~#.##.X',
      'X..G..=..X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 7 (Expert): Deep crystal maze with all hazards + Shift-pull precision
  {
    number: 7,
    name: 'CRYSTAL',
    timeLimit: 155,
    bgTheme: 2,
    rows: [
      '..........',
      '.P.E...G..',
      'X##X##X##X',
      'X..B..#..X',
      'X.#~##~#.X',
      'X..G..F..X',
      'X.##=##..X',
      'X..U..V..X',
      'X##~X~###X',
      'X..G..B..X',
      'X.#~##~#.X',
      'X..V..U..X',
      'X##.##.##X',
      'X..G..=..X',
      'X.#.##.#.X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 8 (Expert): Grand Finale — tallest glacier testing every mechanic
  {
    number: 8,
    name: 'GLACIER',
    timeLimit: 165,
    bgTheme: 3,
    rows: [
      '..........',
      '.P.E...G..',
      'X###X####X',
      'X..B..#..X',
      'X##~###~#X',
      'X..G..F..X',
      'X.#=#X##.X',
      'X..U..V..X',
      'X##~.#~#.X',
      'X..B..G..X',
      'X.#~#X##.X',
      'X..V..U..X',
      'X###X####X',
      'X..B..G..X',
      'X.#~#=#.#X',
      'X..G..~..X',
      'XXOOOOOOXX',
    ],
  },
];
