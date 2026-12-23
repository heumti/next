// 8 handcrafted, monotonically balanced vertical ice cavern levels
// Difficulty curve:
//   STG 1-2 (Easy)   : digging, safe drops, springs (=), gentle fragile ice (~)
//   STG 3-4 (Normal) : patrol polar bear (U), first boulder (B), fragile ice timing
//   STG 5-6 (Hard)   : flying ice bird (V) in lower/mid zones, boulder+enemy combos
//   STG 7-8 (Expert) : deep crystal/glacier labyrinths with all hazards combined
//
// Legend:
//   .  Empty cavern air        #  Diggable ice block      X  Solid rock wall
//   ~  Fragile ice (crumbles)  =  Spring / soft cushion   B  Falling boulder
//   G  Ice Gem (+100 pts)      F  Arctic Fish (+200, +10s)
//   P  Penguin spawn           E  Egg spawn
//   U  Polar Bear patrol       V  Ice Bird flyer          O  Goal nest floor
export const LEVELS = [
  // Stage 1 (Easy): Tutorial — dig 1-tile steps and guide egg safely to goal
  {
    number: 1,
    name: 'FROST ENTRY',
    timeLimit: 120,
    bgTheme: 0,
    rows: [
      '..........',
      '..P.E..G..',
      'X########X',
      'X..G.#...X',
      'X###.#.#.X',
      'X....=..FX',
      'X#.#.#.##X',
      'X..==#..GX',
      'X..#.#=..X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 2 (Easy): Introduce springs (=) and first fragile ice (~)
  {
    number: 2,
    name: 'SOFT DROP',
    timeLimit: 125,
    bgTheme: 0,
    rows: [
      '..........',
      '..P.E..G..',
      'X###~####X',
      'X...G...FX',
      'X.##.#.#.X',
      'X..=..=..X',
      'X#.#.##.#X',
      'X..G..~..X',
      'X.###.#.#X',
      'X..=..=..X',
      'X..G.....X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 3 (Normal): First patrolling Polar Bear (U) on lower shelf
  {
    number: 3,
    name: 'BEAR TRAIL',
    timeLimit: 135,
    bgTheme: 1,
    rows: [
      '..........',
      '..P.E..G..',
      'X####X###X',
      'X..G..#..X',
      'X##~#.##.X',
      'X....#..FX',
      'X.##=.##.X',
      'X..U.....X',
      'X###~##.#X',
      'X..G..=..X',
      'X.#.##.#.X',
      'X...=..G.X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 4 (Normal): First falling Boulder (B) + fragile ice timing
  {
    number: 4,
    name: 'THIN ICE',
    timeLimit: 140,
    bgTheme: 2,
    rows: [
      '..........',
      '.P.E...G..',
      'X##~###~#X',
      'X...G..B.X',
      'X.#~#~##.X',
      'X..=..#.FX',
      'X###.#.#.X',
      'X..U...G.X',
      'X##.##.#.X',
      'X..=.#.#.X',
      'X.#..#.#.X',
      'X..G..=..X',
      'X.#.##.#.X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 5 (Hard): First Ice Bird (V) safely placed in mid cavern + 2 Boulders
  {
    number: 5,
    name: 'ROCK FALL',
    timeLimit: 145,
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
      'X#.#~#.#.X',
      'X..B..=..X',
      'X.##.##.#X',
      'X...U..G.X',
      'X.#~#=#..X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 6 (Hard): Twin Polar Bears + Ice Bird + tighter spring safety
  {
    number: 6,
    name: 'HAWK PEAK',
    timeLimit: 150,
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
      'X##~#.##.X',
      'X..=.B.G.X',
      'X.#.##.#.X',
      'X...U....X',
      'X##~#.##.X',
      'X..G..=..X',
      'XXOOOOOOXX',
    ],
  },
  // Stage 7 (Expert): Deep crystal cavern with dual Bears, dual Birds & dual Boulders
  {
    number: 7,
    name: 'CRYSTAL',
    timeLimit: 160,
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
  // Stage 8 (Expert): Grand Finale — tallest glacier with all hazards balanced
  {
    number: 8,
    name: 'GLACIER',
    timeLimit: 175,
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
      'X.#~#.##.X',
      'X..V..U..X',
      'X###X####X',
      'X..B..G..X',
      'X.#~#=#.#X',
      'X..G..~..X',
      'XXOOOOOOXX',
    ],
  },
];
