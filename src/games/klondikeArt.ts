// Арт для «Косынки»: пиксельные карты с новогодними мастями, рубашка, места под стопки.
// Масти: ёлочный шар и колокольчик — красные, ёлка и снежинка — тёмные.
// Достоинства по-русски: Т (туз), 2…10, В (валет), Д (дама), К (король).
import type { Texture } from 'pixi.js';
import { Painter } from '../painter';
import { canvasTexture, rng, type Palette } from '../pixel';
import { rankOf, suitOf } from './klondikeRules';

/** Карта в арт-пикселях. */
export const CW = 20;
export const CH = 28;
/** Просвет между столбцами. */
export const GAP = 2;

const INK = '#1a1626';

// ---------- шрифт достоинств 5×7 ----------

const GLYPHS: Record<string, string[]> = {
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  '10': ['.#..##.', '##.#..#', '.#.#..#', '.#.#..#', '.#.#..#', '.#.#..#', '.#..##.'],
  'Т': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  'В': ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  'Д': ['.###.', '.#.#.', '.#.#.', '.#.#.', '.#.#.', '#####', '#...#'],
  'К': ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
};

export const RANK_NAMES = ['', 'Т', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'В', 'Д', 'К'];

// ---------- масти ----------

type SuitArt = {
  name: string;
  /** Цвет достоинства в углу. */
  ink: string;
  /** Оттенок для свечения и искр. */
  tint: number;
  /** Значок 7×7 в углу. */
  small: string[];
  /** Крупная масть в середине карты. */
  big: () => string[];
  pal: Palette;
};

const RED_PAL: Palette = { k: INK, r: '#d8283c', h: '#ff8a8a', l: '#f04a58', d: '#9a1830', y: '#ffd257', Y: '#c98a2b', e: '#ffffff', w: '#c8d4f2' };
const TREE_PAL: Palette = { k: INK, g: '#24874a', h: '#7fdc8c', l: '#3fae5c', d: '#145a32', y: '#ffd257', Y: '#c98a2b', t: '#7a4a2a', e: '#ffffff', r: '#e8384f', b: '#6fb4ff' };
const FLAKE_PAL: Palette = { k: INK, b: '#2c4fa8', h: '#a9c4ff', l: '#5a80d8', d: '#1a3278', e: '#ffffff' };

/** Ёлочный шар: красная сфера с бликом, золотое крепление и пояском узор. */
function baubleBig(): string[] {
  const p = new Painter(13, 15);
  const cx = 6.5;
  const cy = 8.5;
  const R = 5.6;
  p.ellipse(cx, cy, R, R, (x, y) => {
    const nx = (x + 0.5 - cx) / R;
    const ny = (y + 0.5 - cy) / R;
    const b = -nx * 0.5 - ny * 0.65 + Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) * 0.55;
    return b > 0.62 ? 'h' : b > 0.38 ? 'l' : b > -0.05 ? 'r' : 'd';
  });
  // золотой поясок с точками
  for (let x = 1; x < 12; x++) if (p.get(x, 9) !== '.') p.set(x, 9, x % 2 ? 'y' : 'Y');
  p.set(4, 5, 'e').set(4, 6, 'h').set(5, 5, 'h');
  // крепление
  p.rect(5, 1, 3, 2, 'y').set(7, 2, 'Y').set(5, 1, 'e');
  p.set(6, 0, 'Y');
  return p.outline('k').rows();
}

/** Колокольчик: купол, раструб с золотой каймой, язычок и бантик. */
function bellBig(): string[] {
  const p = new Painter(13, 15);
  const shape = (x: number, y: number) => {
    const px = x + 0.5 - 6.5;
    if (y < 2 || y > 11) return false;
    // ширина растёт к раструбу
    const t = (y - 2) / 9;
    const half = 2.4 + t * t * 3.4 + (y <= 3 ? -0.6 : 0);
    return Math.abs(px) <= half;
  };
  for (let y = 0; y < 15; y++)
    for (let x = 0; x < 13; x++) {
      if (!shape(x, y)) continue;
      const px = x + 0.5 - 6.5;
      let c = px < -1.5 ? 'l' : px > 2 ? 'd' : 'r';
      if (px < -0.5 && px > -2.5 && y > 3 && y < 9) c = 'h';
      if (y === 11) c = x % 2 ? 'y' : 'Y';
      p.set(x, y, c);
    }
  p.set(5, 3, 'e');
  // язычок
  p.rect(6, 12, 1, 1, 'Y').rect(5, 13, 3, 1, 'y').set(7, 13, 'Y');
  // бантик сверху
  p.set(6, 1, 'y').set(5, 0, 'y').set(7, 0, 'y').set(4, 1, 'Y').set(8, 1, 'Y');
  return p.outline('k').rows();
}

/** Ёлка: три яруса, звезда, огоньки, ствол. */
function treeBig(): string[] {
  const p = new Painter(13, 15);
  const tiers: [number, number, number][] = [
    [2, 6, 2.6],
    [5, 9, 4.2],
    [8, 12, 6.1],
  ];
  for (const [y0, y1, w] of tiers)
    for (let y = y0; y <= y1; y++) {
      const half = 0.6 + ((y - y0) / (y1 - y0)) * w;
      for (let x = 0; x < 13; x++) {
        const px = x + 0.5 - 6.5;
        if (Math.abs(px) > half) continue;
        p.set(x, y, px < -half + 1.2 ? 'l' : px > half - 1.4 ? 'd' : y === y1 ? 'd' : 'g');
      }
    }
  p.rect(5, 13, 3, 2, 't');
  // огоньки
  p.set(5, 5, 'y').set(8, 7, 'r').set(4, 9, 'b').set(7, 10, 'y').set(3, 12, 'r').set(9, 11, 'b').set(6, 12, 'y');
  // звезда
  p.set(6, 0, 'y').set(5, 1, 'y').set(6, 1, 'e').set(7, 1, 'y').set(6, 2, 'Y');
  return p.outline('k').rows();
}

/** Снежинка: шесть… то есть восемь лучей с веточками, как на рубашке. */
function flakeBig(): string[] {
  const p = new Painter(13, 13);
  const c = 6;
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    for (let i = 1; i <= 6; i++) p.set(c + dx * i, c + dy * i, i >= 5 ? 'l' : 'b');
    // веточки
    for (const s of [1, -1]) {
      p.set(c + dx * 3 + dy * s, c + dy * 3 + dx * s, 'b');
      p.set(c + dx * 4 + dy * s * 2, c + dy * 4 + dx * s * 2, 'l');
    }
  }
  for (const [sx, sy] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ])
    for (let i = 1; i <= 3; i++) p.set(c + sx * i, c + sy * i, i === 3 ? 'l' : 'd');
  p.set(c, c, 'e').set(c + 1, c, 'h').set(c - 1, c, 'h').set(c, c + 1, 'h').set(c, c - 1, 'h');
  for (const [x, y] of [
    [c + 6, c],
    [c - 6, c],
    [c, c + 6],
    [c, c - 6],
  ])
    p.set(x, y, 'h');
  return p.outline('k').rows();
}

export const SUITS: SuitArt[] = [
  {
    name: 'шар',
    ink: '#c81e34',
    tint: 0xff5a6a,
    small: ['..yy...', '..YY...', '.rrrr..', 'rhrrrr.', 'rrrrrd.', 'rrrrdd.', '.rddd..'].map((r) => '.' + r.slice(0, 6)),
    big: baubleBig,
    pal: RED_PAL,
  },
  {
    name: 'колокольчик',
    ink: '#c81e34',
    tint: 0xffc04a,
    small: ['...y...', '..rrr..', '.rhrrr.', '.rhrrr.', '.rrrrd.', 'yyyyyyy', '...Y...'],
    big: bellBig,
    pal: RED_PAL,
  },
  {
    name: 'ёлка',
    ink: INK,
    tint: 0x7dff9a,
    small: ['...y...', '..lgg..', '.lgggd.', '..lgd..', '.lgggd.', 'lggggdd', '...t...'],
    big: treeBig,
    pal: TREE_PAL,
  },
  {
    name: 'снежинка',
    ink: INK,
    tint: 0x9fd0ff,
    small: ['...b...', '.b.b.b.', '..bbb..', 'bbbebbb', '..bbb..', '.b.b.b.', '...b...'],
    big: flakeBig,
    pal: FLAKE_PAL,
  },
];

// ---------- портреты для В, Д, К ----------

const COURT_PAL: Palette = {
  k: INK,
  R: '#d8283c',
  r: '#9a1830',
  q: '#ff7a84',
  W: '#ffffff',
  w: '#c8d4f2',
  s: '#f8d0b0',
  S: '#e8a888',
  p: '#ff8a9a',
  n: '#e86a6a',
  B: '#3a6ad8',
  b: '#8ab8ff',
  G: '#ffd257',
  g: '#c98a2b',
  Y: '#f2d27a',
  y: '#c9a24a',
  K: '#3a3450',
  O: '#ff8a2a',
};

/** Дед Мороз — король. */
const KING = [
  '....RRRRR....',
  '...RqRRRRr...',
  '..RqRRRRRRr..',
  '.WWWWWWWWWWW.',
  '.wWWWGWGWWWw.',
  '..sssssssss..',
  '..sskssskss..',
  '..psssnsssp..',
  '.WWWWsnsWWWW.',
  '.WWWWWWWWWWW.',
  'WWWWWWkWWWWWW',
  'wWWWWWWWWWWWw',
  '.wWWWWWWWWWw.',
  '..wWWWWWWWw..',
  '....wwwww....',
];

/** Снегурочка — дама: кокошник, косы, шубка с мехом. */
const QUEEN = [
  '......G......',
  '....BBGBB....',
  '...BbbGbbB...',
  '..BBbBBBbBB..',
  '..YYYYYYYYY..',
  '.YYsssssssYY.',
  '.YsskssskssY.',
  '.YspsssssspY.',
  '.YsssskssssY.',
  '.YYsssssssYY.',
  '.Yy.WWWWW.yY.',
  '.Yy.BBBBB.yY.',
  '.yYBBbWbBBYy.',
  '..YBBBWBBBY..',
  '..yBBBWBBBy..',
];

/** Снеговик — валет: цилиндр, нос-морковка, шарф. */
const JACK = [
  '...kkkkkkk...',
  '...kKKKKKk...',
  '...kKKKKKk...',
  '...kRRRRRk...',
  '.kkkkkkkkkkk.',
  '..WWWWWWWWW..',
  '.WWWkWWWkWWW.',
  '.WWWWWOOOOWW.',
  '.WwWkWkWkWwW.',
  '..wWWWWWWWw..',
  '.RRRRRRRRRRR.',
  'RrRrRRRRRrRrR',
  '..WWWWWRrWW..',
  '.WWWWWWRrWWW.',
  '.wWWWWWWWWWw.',
];

const COURTS: Record<number, string[]> = { 11: JACK, 12: QUEEN, 13: KING };

// ---------- рисование ----------

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function blit(ctx: CanvasRenderingContext2D, rows: string[], pal: Palette, x0: number, y0: number, flip = false): void {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = pal[row[x]];
      if (!col) continue;
      ctx.fillStyle = col;
      const yy = flip ? rows.length - 1 - y : y;
      const xx = flip ? row.length - 1 - x : x;
      ctx.fillRect(x0 + xx, y0 + yy, 1, 1);
    }
  });
}

/** Скруглённый прямоугольник карты: в углах срезано по два пикселя. */
export function cardShape(x: number, y: number, w = CW, h = CH): boolean {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const cx = Math.min(x, w - 1 - x);
  const cy = Math.min(y, h - 1 - y);
  return !((cx === 0 && cy <= 1) || (cy === 0 && cx <= 1));
}

/** Расстояние «по слоям» от края карты (0 — контур). */
function depth(x: number, y: number): number {
  let d = 0;
  while (d < 5) {
    if (!cardShape(x + d + 1, y) || !cardShape(x - d - 1, y) || !cardShape(x, y + d + 1) || !cardShape(x, y - d - 1)) break;
    d++;
  }
  return d;
}

/** Бумага лицевой стороны: светлая, с тенью справа-снизу. */
function paper(ctx: CanvasRenderingContext2D, court: boolean): void {
  const rand = rng(77);
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++) {
      if (!cardShape(x, y)) continue;
      const d = depth(x, y);
      let c: string;
      if (d === 0) c = INK;
      else if (d === 1) c = x + y < (CW + CH) / 2 - 3 ? '#ffffff' : '#d9c9a6';
      else {
        c = '#fff8e8';
        if (rand() < 0.05) c = '#f6ecd4';
        if (court && d === 2) c = (x + y) % 2 ? '#ffd257' : '#e8b440';
      }
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
}

/** Лицевая сторона карты. */
export function faceTexture(card: number): Texture {
  const s = suitOf(card);
  const r = rankOf(card);
  const suit = SUITS[s];
  const [c, ctx] = canvas(CW, CH);
  const court = r >= 11;
  paper(ctx, court);
  const glyph = GLYPHS[RANK_NAMES[r]];
  blit(ctx, glyph, { '#': suit.ink }, 3, 3);
  blit(ctx, suit.small, suit.pal, CW - 10, 3);
  if (court) {
    // портрет на бледной подложке цвета масти
    const bg = s < 2 ? '#ffe2e2' : s === 2 ? '#dff3e2' : '#e2ebff';
    ctx.fillStyle = bg;
    ctx.fillRect(3, 11, CW - 6, CH - 14);
    blit(ctx, COURTS[r], COURT_PAL, 3 + Math.floor((CW - 6 - 13) / 2), 11);
  } else {
    const big = suit.big();
    const bw = big[0].length;
    const bh = big.length;
    const x0 = Math.floor((CW - bw) / 2);
    const y0 = 11 + Math.floor((CH - 13 - bh) / 2);
    if (r === 1) {
      // туз: золотое сияние вокруг масти
      ctx.fillStyle = '#fff0b8';
      for (let y = 0; y < bh + 2; y++)
        for (let x = 0; x < bw + 2; x++) {
          const dx = (x - (bw + 1) / 2) / ((bw + 2) / 2);
          const dy = (y - (bh + 1) / 2) / ((bh + 2) / 2);
          if (dx * dx + dy * dy < 1) ctx.fillRect(x0 - 1 + x, y0 - 1 + y, 1, 1);
        }
      ctx.fillStyle = '#ffd257';
      for (const [x, y] of [
        [3, 12],
        [CW - 4, 12],
        [3, CH - 4],
        [CW - 4, CH - 4],
      ])
        ctx.fillRect(x, y, 1, 1);
    }
    blit(ctx, big, suit.pal, x0, y0);
  }
  return canvasTexture(c);
}

/** Рубашка: тёмно-синий ромбик, белая кайма, в центре снежинка, золотые уголки. */
export function backTexture(): Texture {
  const [c, ctx] = canvas(CW, CH);
  const cx = (CW - 1) / 2;
  const cy = (CH - 1) / 2;
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++) {
      if (!cardShape(x, y)) continue;
      const d = depth(x, y);
      let col: string;
      if (d === 0) col = INK;
      else if (d === 1) col = x + y < (CW + CH) / 2 - 2 ? '#ffffff' : '#c8d4f2';
      else if (d === 2) col = '#173070';
      else {
        const u = ((Math.round(x - cx + y - cy) % 4) + 4) % 4;
        const v = ((Math.round(x - cx - (y - cy)) % 4) + 4) % 4;
        col = (x + y) % 2 ? '#22408a' : '#203c84';
        if (u === 0 || v === 0) col = '#2d55a8';
        if (u === 0 && v === 0) col = '#6f96e4';
      }
      if (d === 2 && (x === 2 || x === CW - 3) && (y === 2 || y === CH - 3)) col = '#ffd257';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  // снежинка в центре с тёмным ореолом
  const flake = flakeBig().map((row) => row.replace(/k/g, 'o'));
  const fx = Math.round(cx - 6.5);
  const fy = Math.round(cy - 6.5);
  blit(ctx, flake, { o: '#132a64', b: '#cfe0ff', l: '#8fb4f4', d: '#9fc0f4', h: '#ffffff', e: '#ffffff' }, fx, fy);
  return canvasTexture(c);
}

/** Силуэт карты одним цветом — тень, вспышка, подсветка. */
export function solidCardTexture(color: string): Texture {
  const [c, ctx] = canvas(CW, CH);
  ctx.fillStyle = color;
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (cardShape(x, y)) ctx.fillRect(x, y, 1, 1);
  return canvasTexture(c);
}

/** Золотая рамка на 2 пикселя шире карты — подсветка, куда можно положить. */
export function glowFrameTexture(): Texture {
  const [c, ctx] = canvas(CW + 4, CH + 4);
  for (let y = 0; y < CH + 4; y++)
    for (let x = 0; x < CW + 4; x++) {
      if (cardShape(x - 2, y - 2)) continue;
      const near = cardShape(x - 1, y - 2) || cardShape(x - 3, y - 2) || cardShape(x - 2, y - 1) || cardShape(x - 2, y - 3);
      const near2 = !near && (cardShape(x, y - 2) || cardShape(x - 4, y - 2) || cardShape(x - 2, y) || cardShape(x - 2, y - 4));
      if (!near && !near2) continue;
      ctx.fillStyle = near ? '#ffe58a' : 'rgba(255, 210, 87, 0.45)';
      ctx.fillRect(x, y, 1, 1);
    }
  return canvasTexture(c);
}

/**
 * Пустое место под стопку: инеевый пунктир по контуру карты, внутри — полупрозрачный лёд.
 * kind: 'pile' — пусто, 'home' + масть — дом с бледной мастью, 'stock' — стрелка «перевернуть колоду».
 */
export function slotTexture(kind: 'pile' | 'home' | 'stock', suit = 0): Texture {
  const [c, ctx] = canvas(CW, CH);
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++) {
      if (!cardShape(x, y)) continue;
      const d = depth(x, y);
      if (d === 0) ctx.fillStyle = (x + y) % 3 === 0 ? 'rgba(200, 220, 255, 0.25)' : 'rgba(200, 220, 255, 0.7)';
      else ctx.fillStyle = d === 1 ? 'rgba(160, 190, 255, 0.16)' : 'rgba(120, 150, 230, 0.1)';
      ctx.fillRect(x, y, 1, 1);
    }
  if (kind === 'home') {
    const big = SUITS[suit].big();
    const ghost: Palette = {};
    for (const k of Object.keys(SUITS[suit].pal)) ghost[k] = k === 'k' ? 'rgba(200, 220, 255, 0.35)' : 'rgba(200, 220, 255, 0.18)';
    blit(ctx, big, ghost, Math.floor((CW - big[0].length) / 2), Math.floor((CH - big.length) / 2));
  } else if (kind === 'stock') {
    // круговая стрелка
    const p = new Painter(11, 11);
    p.ellipse(5.5, 5.5, 5, 5, 'a');
    p.ellipse(5.5, 5.5, 3, 3, '.');
    p.rect(6, 0, 5, 5, '.');
    p.rect(5, 0, 1, 2, '.');
    p.set(6, 1, 'a').set(7, 1, 'a').set(8, 1, 'a').set(7, 0, 'a').set(7, 2, 'a').set(6, 2, 'a').set(6, 0, 'a');
    blit(ctx, p.rows(), { a: 'rgba(220, 235, 255, 0.7)' }, Math.floor((CW - 11) / 2), Math.floor((CH - 11) / 2));
  }
  return canvasTexture(c);
}

/** Значок масти для HTML (крупно). */
export function suitRows(s: number): { rows: string[]; pal: Palette } {
  return { rows: SUITS[s].big(), pal: SUITS[s].pal };
}
