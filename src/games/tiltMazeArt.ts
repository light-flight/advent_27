// Арт и карты для игры «Лабиринт со снежком»: сугробы, домик-финиш, фонарь, звёздочка.
import { Painter } from '../painter';
import type { Palette } from '../pixel';
import { PAL } from '../sprites';

/** Размер клетки лабиринта в арт-пикселях. */
export const TILE = 16;

/**
 * Карты лабиринтов. Каждая строка — ряд клеток, все строки одной длины.
 *   #  сугроб (стенка)
 *   T  сугроб с ёлочкой
 *   L  сугроб с фонарём
 *   h  сугроб, на котором стоит домик (домик рисуется над дверью H, шириной в три клетки)
 *   .  тропинка
 *   S  старт снежка
 *   *  звёздочка
 *   H  дверь домика — финиш
 * Проходимость каждой карты проверена: от S есть путь до H и до каждой звёздочки.
 */
export const MAZES = {
  /** 11×21, путь до домика ~50 клеток, 7 звёздочек по тупикам. */
  first: [
    'T#T#hhh#T#T',
    '#*#..H....#',
    '#.#.#.#L#.#',
    '#...#.#...#',
    '#.T##.#.###',
    '#*#...#..*#',
    '###.##L####',
    '#...#.....#',
    '#.###.T##.#',
    '#......*#.#',
    '#.###L###.#',
    '#.#.......#',
    '#.#.##T##.#',
    '#.#...#*..#',
    '#.###.##T##',
    '#...#.....#',
    '###.L####.#',
    '#.....#...#',
    '#.##T##.#.#',
    '#..*#.S.#*#',
    'T#########T',
  ],
} as const satisfies Record<string, readonly string[]>;

export type MazeLevel = keyof typeof MAZES;

export const isSolid = (c: string | undefined) => c === undefined || c === '#' || c === 'T' || c === 'L' || c === 'h';

/** Палитра спрайтов игры: общая плюс тёплые огни. */
export const MAZE_PAL: Palette = {
  ...PAL,
  O: '#ffb347', // тёплый свет
  Q: '#fff3b0', // самый яркий огонёк
  E: '#e8a33a', // тень золота
  i: '#d6eeff', // сосулька
  I: '#a8d4f5',
  v: '#7f93cc', // тень на снегу
  q: '#c9d6f6',
  z: '#d9e1f6', // снег на теневом скате крыши
};

/** Звёздочка 9×9: золотая, с бликом. */
export const STAR = [
  '....G....',
  '...GQG...',
  '...GQG...',
  'GGGGQGGGG',
  '.GGQGGGE.',
  '..GGGGE..',
  '..GGEGE..',
  '.GGE.EGE.',
  '.GE...EE.',
];

/** Пустая звёздочка для HUD. */
export const STAR_EMPTY = STAR.map((r) => r.replace(/[^.]/g, 'g'));

/** Фонарь на столбике: снежная шапка, тёплое стекло. 7×21 */
export const LANTERN = [
  '..www..',
  '.wwwww.',
  '.kdddk.',
  '.kGQGk.',
  '.kQQQk.',
  '.kGOGk.',
  '.kdddk.',
  '...k...',
  '...d...',
  '...k...',
  '...d...',
  '...k...',
  '...d...',
  '...k...',
  '...d...',
  '...k...',
  '..wdw..',
  '.wkdkw.',
  'wwkkkww',
  'vvvvvvv',
  '.vvvvv.',
];

/** Ёлочка на сугробе. 15×19 */
export const MAZE_FIR = [
  '.......n.......',
  '......nnn......',
  '.....nnNnn.....',
  '....wwnnnww....',
  '....nNnnnnn....',
  '...nnnnnNnnn...',
  '..wwwnnnnnwww..',
  '...nnNnnnnnn...',
  '..nnnnnnnNnnn..',
  '.nnNnnnnnnnnnn.',
  'wwwwnnnnnnnwwww',
  '..nnnnnnNnnnn..',
  '.nnnNnnnnnnNnn.',
  'nnnnnnnnnnnnnnn',
  '.NNNNNNTtTNNNN.',
  '......TtT......',
  '....wwTtTww....',
  '..wwwwwwwwwww..',
  '..vvvvvvvvvvv..',
];

/** Домик-финиш: размеры спрайта, где дверь, окна, труба и лампочки гирлянды. */
export const HOUSE = { w: 56, h: 50, doorX: 28, doorY: 44, chimney: { x: 41, y: 4 } };
export const HOUSE_WINDOWS = [
  { x: 16, y: 35 },
  { x: 40, y: 35 },
];

/** Бревенчатый домик с заснеженной крышей. open — дверь распахнута, внутри тёплый свет. */
export function houseArt(open: boolean): string[] {
  const { w, h } = HOUSE;
  const p = new Painter(w, h);
  // стены из брёвен
  p.rect(8, 27, 40, 22, 'y');
  for (let y = 27; y < 49; y++) if ((y - 27) % 4 === 3) p.rect(8, y, 40, 1, 'Y');
  for (let y = 27; y < 49; y += 4) {
    p.set(7, y + 1, 't').set(7, y + 2, 'T');
    p.set(48, y + 1, 't').set(48, y + 2, 'T');
  }
  // труба
  p.rect(38, 6, 7, 14, 's');
  for (let y = 8; y < 20; y += 3) p.rect(38, y, 7, 1, 'S');
  p.set(40, 10, 'S').set(42, 13, 'S').set(39, 16, 'S');
  p.rect(37, 4, 9, 2, 'w').rect(38, 3, 7, 1, 'w');
  // крыша под снегом, свес — красная черепица
  // левый скат на свету, правый в тени; по снегу — пара бугорков
  p.tri([28, 2], [-1, 27], [56.5, 27], (x) => (x >= 28 ? 'z' : 'w'));
  p.set(28, 2, 'e').set(27, 3, 'e').set(28, 3, 'e');
  p.rect(12, 18, 3, 1, 'e').rect(19, 12, 2, 1, 'e').rect(33, 15, 3, 1, 'W').rect(44, 21, 3, 1, 'W');
  p.rect(1, 25, 54, 2, 'r').rect(1, 27, 54, 1, 'R');
  p.rect(2, 24, 52, 1, 'w');
  // сосульки по свесу
  for (const [x, len] of [
    [4, 3],
    [9, 2],
    [13, 4],
    [20, 2],
    [33, 3],
    [37, 2],
    [44, 4],
    [50, 2],
  ] as const)
    for (let k = 0; k < len; k++) p.set(x, 28 + k, k === len - 1 ? 'I' : 'i');
  // окна: рама, тёплое стекло, перекладины, снег на подоконнике
  for (const win of HOUSE_WINDOWS) {
    const x = win.x - 5;
    const y = win.y - 5;
    p.rect(x, y, 11, 10, 'T');
    p.rect(x + 1, y + 1, 9, 8, 'G');
    p.rect(x + 1, y + 5, 9, 4, 'O');
    p.rect(x + 1, y + 1, 3, 2, 'Q');
    p.rect(x + 5, y + 1, 1, 8, 'T').rect(x + 1, y + 4, 9, 1, 'T');
    p.rect(x - 1, y + 10, 13, 1, 'w').rect(x, y + 11, 11, 1, 'W');
  }
  // дверь
  const dx = HOUSE.doorX - 4;
  p.rect(dx - 1, 34, 10, 15, 'T');
  if (open) {
    p.rect(dx, 35, 8, 14, 'O');
    p.rect(dx + 1, 35, 6, 10, 'G');
    p.rect(dx + 2, 36, 3, 6, 'Q');
    p.rect(dx, 35, 2, 14, 't');
  } else {
    p.rect(dx, 35, 8, 14, 't');
    for (let x = dx + 2; x < dx + 8; x += 3) p.rect(x, 35, 1, 14, 'T');
    p.set(dx + 6, 42, 'G');
    // венок на двери
    p.ellipse(HOUSE.doorX, 38.5, 2.6, 2.6, 'n').ellipse(HOUSE.doorX, 38.5, 1.1, 1.1, 't');
    p.set(HOUSE.doorX - 1, 40, 'r').set(HOUSE.doorX, 40, 'r');
  }
  // сугробы у стен
  p.ellipse(9, 49, 6, 2.5, 'w').ellipse(47, 49, 6, 2.5, 'w').ellipse(18, 49.5, 4, 1.5, 'w');
  return p.rows();
}

/** Лампочки гирлянды под свесом крыши: n штук. Координаты в спрайте домика. */
export function garlandPoints(n: number): { x: number; y: number }[] {
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(6 + ((i + 0.5) / n) * 44), y: 29 + (i % 2) }));
}

// ---------- Лабиринт целиком: снег, тропинки, сугробы ----------

/** Скругление открытых углов сугробов — и в картинке, и в столкновениях. */
export const CORNER = 5;

/** Какие углы клетки скруглены: угол «открыт», если по обе стороны от него тропинка. */
export function cornerFlags(map: readonly string[], cx: number, cy: number): { tl: boolean; tr: boolean; bl: boolean; br: boolean } {
  const s = (x: number, y: number) => y < 0 || y >= map.length || x < 0 || x >= map[0].length || isSolid(map[y][x]);
  return {
    tl: !s(cx - 1, cy) && !s(cx, cy - 1),
    tr: !s(cx + 1, cy) && !s(cx, cy - 1),
    bl: !s(cx - 1, cy) && !s(cx, cy + 1),
    br: !s(cx + 1, cy) && !s(cx, cy + 1),
  };
}

/** Маска сугробов по арт-пикселям: true — сугроб. */
export function driftMask(map: readonly string[]): boolean[][] {
  const W = map[0].length * TILE;
  const H = map.length * TILE;
  const m = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
  for (let cy = 0; cy < map.length; cy++)
    for (let cx = 0; cx < map[0].length; cx++) {
      if (!isSolid(map[cy][cx])) continue;
      const f = cornerFlags(map, cx, cy);
      for (let y = 0; y < TILE; y++)
        for (let x = 0; x < TILE; x++) {
          const corner = (on: boolean, ccx: number, ccy: number) => on && (x + 0.5 - ccx) ** 2 + (y + 0.5 - ccy) ** 2 > CORNER * CORNER;
          if (x < CORNER && y < CORNER && corner(f.tl, CORNER, CORNER)) continue;
          if (x >= TILE - CORNER && y < CORNER && corner(f.tr, TILE - CORNER, CORNER)) continue;
          if (x < CORNER && y >= TILE - CORNER && corner(f.bl, CORNER, TILE - CORNER)) continue;
          if (x >= TILE - CORNER && y >= TILE - CORNER && corner(f.br, TILE - CORNER, TILE - CORNER)) continue;
          m[cy * TILE + y][cx * TILE + x] = true;
        }
    }
  return m;
}

/** Цвета снега на тропинке и следа от снежка. */
export const GROUND = { base: '#7a8dc8', dither: '#8395ce', track: '#5d70b0', trackEdge: '#6a7dbb' };

/**
 * Весь лабиринт одной картинкой: утоптанный снег на тропинках, пухлые сугробы
 * с ярким верхом, голубой «лицевой» стороной к зрителю и тенью на тропинке.
 */
export function mazeCanvas(map: readonly string[], seed: () => number): HTMLCanvasElement {
  const W = map[0].length * TILE;
  const H = map.length * TILE;
  const m = driftMask(map);
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || m[y][x];
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  };
  /** Сколько сугроба ниже пикселя (до 6): у нижнего края — «лицевая» сторона. */
  const below = (x: number, y: number) => {
    let k = 0;
    while (k < 6 && y + k + 1 < H && m[y + k + 1][x]) k++;
    return y + k + 1 >= H ? 6 : k;
  };
  const face = ['#46599a', '#586cab', '#7488c3', '#9cadde'];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (m[y][x]) {
        const b = below(x, y);
        let col: string;
        if (b < 4) col = face[b];
        else if (!at(x, y - 1)) col = '#f4f7ff';
        else if (!at(x - 1, y) || !at(x, y - 2)) col = '#dde5f8';
        else if (!at(x + 1, y)) col = '#aebde6';
        else col = (x * 7 + y * 13) % 17 === 0 ? '#bfcbec' : seed() < 0.03 ? '#eef3ff' : '#cad5f1';
        // бугорки на лицевой стороне — сугроб не по линейке
        if (b < 4 && b > 0 && (x * 5 + Math.floor(y / 3)) % 11 === 0) col = face[b - 1];
        px(x, y, col);
      } else {
        // тень от сугроба падает на тропинку вниз и вправо
        let col = (x + y) % 2 === 0 && (x * 3 + y * 5) % 7 < 3 ? GROUND.dither : GROUND.base;
        if (at(x, y - 1) || at(x - 1, y - 1)) col = '#5c6fae';
        else if (at(x, y - 2) || at(x - 2, y - 1)) col = '#6b7ebb';
        else if (at(x - 1, y)) col = '#7083c0';
        else if (seed() < 0.012) col = '#a9b8e4';
        px(x, y, col);
      }
    }
  return c;
}

/** Ночное снежное поле вокруг лабиринта: тёмный снег с бликами. */
export function fieldCanvas(w: number, h: number, seed: () => number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 && (x * 3 + y * 7) % 5 < 2 ? '#34437f' : '#2e3c76';
      ctx.fillRect(x, y, 1, 1);
    }
  // волны позёмки
  for (let i = 0; i < (w * h) / 220; i++) {
    const x = Math.floor(seed() * w);
    const y = Math.floor(seed() * h);
    ctx.fillStyle = '#3c4c8a';
    ctx.fillRect(x, y, 3 + Math.floor(seed() * 5), 1);
  }
  for (let i = 0; i < (w * h) / 400; i++) {
    ctx.fillStyle = seed() < 0.5 ? '#6c80bd' : '#4f62a0';
    ctx.fillRect(Math.floor(seed() * w), Math.floor(seed() * h), 1, 1);
  }
  return c;
}

/** Затемнение по краям экрана — ночь сгущается к углам. */
export function vignetteCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(c.width / 2, c.height * 0.55, Math.min(c.width, c.height) * 0.35, c.width / 2, c.height * 0.55, Math.max(c.width, c.height) * 0.75);
  g.addColorStop(0, 'rgba(5,8,32,0)');
  g.addColorStop(1, 'rgba(5,8,32,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}
