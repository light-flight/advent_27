// Арт для игры «Три в ряд»: огранённые новогодние кристаллы, искорки, рамка поля, ночной фон.
import { Painter } from '../painter';
import { canvasTexture, rng, type Palette } from '../pixel';
import type { Texture } from 'pixi.js';

/** Сторона клетки поля в арт-пикселях. Кристалл — 16×16 по центру клетки. */
export const TILE = 18;
export const GEM = 16;

type Shape = 'ruby' | 'tree' | 'ice' | 'star' | 'amethyst' | 'heart';

/** Кристаллы по порядку цветов: при colors = 5 берутся первые пять. */
export const GEMS: { shape: Shape; name: string; tint: number; pal: Palette }[] = [
  {
    shape: 'ruby',
    name: 'рубин',
    tint: 0xff5a6a,
    pal: { o: '#3d0817', D: '#7d1230', d: '#b41f3e', m: '#e8384f', l: '#ff7a80', h: '#ffc4c0', e: '#ffffff' },
  },
  {
    shape: 'tree',
    name: 'ёлочка',
    tint: 0x5bf08a,
    pal: { o: '#082a1a', D: '#0f5232', d: '#1a7d45', m: '#2eae5c', l: '#6ddf8c', h: '#c8ffd6', e: '#ffffff', G: '#ffd257', Y: '#c8843f' },
  },
  {
    shape: 'ice',
    name: 'льдинка',
    tint: 0x6cc8ff,
    pal: { o: '#0b1f4d', D: '#16408c', d: '#2464c4', m: '#3d96ec', l: '#84d0ff', h: '#d8f4ff', e: '#ffffff' },
  },
  {
    shape: 'star',
    name: 'звёздочка',
    tint: 0xffd257,
    pal: { o: '#4a2504', D: '#8f500a', d: '#cc8312', m: '#f4b824', l: '#ffdf6a', h: '#fff4c2', e: '#ffffff' },
  },
  {
    shape: 'amethyst',
    name: 'аметист',
    tint: 0xc07aff,
    pal: { o: '#240b45', D: '#4c1c86', d: '#7032bd', m: '#9a55e4', l: '#c891ff', h: '#efdaff', e: '#ffffff' },
  },
  {
    shape: 'heart',
    name: 'сердечко',
    tint: 0xff7ac0,
    pal: { o: '#460c2e', D: '#8d1c5c', d: '#c23784', m: '#ec64aa', l: '#ffa2d0', h: '#ffdff0', e: '#ffffff' },
  },
];

/** Белый силуэт кристалла — для вспышки, когда он лопается. */
export const WHITE_PAL: Palette = Object.fromEntries('oDdmlheGY'.split('').map((k) => [k, '#ffffff']));

const C = GEM / 2;
/** Свет падает слева сверху. */
const LIGHT = Math.atan2(-1, -0.75);

function shade(b: number): string {
  if (b > 0.75) return 'l';
  if (b > 0.05) return 'm';
  if (b > -0.6) return 'd';
  return 'D';
}

/** Правильный многоугольник: внутри ли точка (dx, dy от центра). n сторон, повёрнут на rot. */
function inPoly(dx: number, dy: number, n: number, r: number, rot: number): boolean {
  const a = Math.atan2(dy, dx) - rot;
  const sector = (Math.PI * 2) / n;
  const local = ((a % sector) + sector) % sector - sector / 2;
  return Math.hypot(dx, dy) * Math.cos(local) <= r * Math.cos(sector / 2);
}

function inStar(dx: number, dy: number, R: number, r: number): boolean {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r : R;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > dy !== yj > dy && dx < ((xj - xi) * (dy - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inHeart(dx: number, dy: number, s: number): boolean {
  const x = dx / s;
  const y = -(dy - 0.4) / s + 0.25;
  const q = x * x + y * y - 1;
  return q * q * q - x * x * y * y * y <= 0;
}

/**
 * Огранённый кристалл: внешние грани светятся по углу к свету, в середине — площадка,
 * на ней блик. Возвращает строки для artTexture.
 */
export function gemArt(shape: Shape): string[] {
  const p = new Painter(GEM, GEM);
  if (shape === 'tree') return treeArt(p);

  let cy = C;
  let inside: (dx: number, dy: number, k: number) => boolean;
  let facets: number;
  let facetRot = 0;
  switch (shape) {
    case 'ruby':
      inside = (dx, dy, k) => inPoly(dx, dy, 8, 6.9 * k, Math.PI / 8);
      facets = 8;
      break;
    case 'ice':
      inside = (dx, dy, k) => inPoly(dx, dy, 6, 6.6 * k, 0);
      facets = 6;
      break;
    case 'star':
      cy = C + 0.6;
      inside = (dx, dy, k) => inStar(dx, dy, 7.7 * k, 3.4 * k);
      facets = 10;
      facetRot = -Math.PI / 2;
      break;
    case 'amethyst':
      inside = (dx, dy, k) => Math.abs(dx) / (5.9 * k) + Math.abs(dy) / (7.4 * k) <= 1;
      facets = 4;
      facetRot = Math.PI / 4;
      break;
    case 'heart':
      cy = C - 0.3;
      inside = (dx, dy, k) => inHeart(dx, dy, 5.9 * k);
      facets = 8;
      facetRot = Math.PI / 8;
      break;
  }
  const table = shape === 'star' ? 0.42 : 0.5;
  for (let y = 0; y < GEM; y++)
    for (let x = 0; x < GEM; x++) {
      const dx = x + 0.5 - C;
      const dy = y + 0.5 - cy;
      if (!inside(dx, dy, 1)) continue;
      if (inside(dx, dy, table)) {
        // площадка: светлее к свету
        p.set(x, y, dx + dy < -0.5 ? 'l' : 'm');
        continue;
      }
      // грань: середина сектора и её угол к свету
      const step = (Math.PI * 2) / facets;
      const a = Math.atan2(dy, dx) - facetRot;
      const mid = (Math.floor(a / step) + 0.5) * step + facetRot;
      p.set(x, y, shade(Math.cos(mid - LIGHT)));
    }

  // блики на площадке и искорка на грани
  const glint: Record<Shape, [number, number][]> = {
    ruby: [[6, 5], [5, 6], [6, 6]],
    ice: [[6, 5], [5, 6], [6, 6]],
    star: [[7, 6], [6, 7]],
    amethyst: [[6, 6], [7, 5], [6, 7]],
    heart: [[4, 4], [5, 4], [4, 5]],
    tree: [],
  };
  const g = glint[shape];
  p.dots(g, 'h');
  p.set(g[0][0], g[0][1], 'e');
  if (shape === 'ice') {
    // в льдинке видна снежинка
    p.dots([[8, 6], [8, 9], [7, 7], [9, 7], [7, 8], [9, 8]], 'h');
    p.set(8, 7, 'e').set(8, 8, 'e');
  }
  if (shape === 'heart') p.dots([[3, 5], [10, 4]], 'h');
  return p.outline('o').rows();
}

/** Ёлочка из трёх ярусов-кристаллов, на макушке золотая звёздочка. */
function treeArt(p: Painter): string[] {
  const tiers = [
    { top: 2.2, base: 7.2, hw: 3.6 },
    { top: 4.6, base: 11.2, hw: 5.4 },
    { top: 7.6, base: 14.6, hw: 6.9 },
  ];
  for (let y = 0; y < GEM; y++)
    for (let x = 0; x < GEM; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      // верхний ярус перекрывает нижние
      for (const t of tiers) {
        if (py < t.top || py > t.base) continue;
        const half = ((py - t.top) / (t.base - t.top)) * t.hw;
        const u = (px - C) / Math.max(half, 0.5);
        if (Math.abs(u) > 1) continue;
        let c = u < -0.45 ? 'm' : u < 0.05 ? 'l' : u < 0.5 ? 'm' : 'd';
        if (py > t.base - 1.1) c = u < 0 ? 'd' : 'D';
        p.set(x, y, c);
        break;
      }
    }
  // ствол
  p.rect(7, 14, 2, 1, 'Y');
  // блики и гирлянда-искорки
  p.dots([[7, 4], [6, 8], [5, 12]], 'h');
  p.set(7, 4, 'e');
  p.dots([[9, 9], [10, 12], [7, 10]], 'G');
  const rows = p.outline('o');
  // звёздочка поверх контура
  rows.set(8, 0, 'G').set(7, 1, 'G').set(8, 1, 'e').set(9, 1, 'G').set(8, 2, 'G');
  return rows.rows();
}

/** Четырёхлучевая искорка 9×9: блеск на кристалле и брызги, когда он лопается. */
export const SPARKLE = [
  '....e....',
  '....e....',
  '....h....',
  '...heh...',
  'eehhehhee',
  '...heh...',
  '....h....',
  '....e....',
  '....e....',
];
export const SPARKLE_PAL: Palette = { e: '#ffffff', h: 'rgba(255,255,255,0.55)' };

/** Золотые уголки вокруг выбранного кристалла, 20×20. */
export function cursorArt(): string[] {
  const p = new Painter(TILE + 2, TILE + 2);
  const n = TILE + 2;
  const L = 5;
  for (const [x, y, sx, sy] of [
    [0, 0, 1, 1],
    [n - 1, 0, -1, 1],
    [0, n - 1, 1, -1],
    [n - 1, n - 1, -1, -1],
  ]) {
    for (let i = 0; i < L; i++) {
      p.set(x + i * sx, y, 'G').set(x, y + i * sy, 'G');
      p.set(x + i * sx, y + sy, i ? 'Y' : 'G').set(x + sx, y + i * sy, i ? 'Y' : 'G');
    }
  }
  return p.rows();
}
export const CURSOR_PAL: Palette = { G: '#ffe58a', Y: '#d99a2b' };

/**
 * Рамка поля: тёмное дерево, сверху шапка снега, снизу сосульки, внутри — клетки в шахматку.
 * Внутренняя область поля начинается в (B, B + CAP).
 */
export const FRAME = { b: 5, cap: 4, icicles: 6 };

export function frameTexture(cols: number, rows: number): Texture {
  const { b, cap, icicles } = FRAME;
  const W = cols * TILE + b * 2;
  const H = rows * TILE + b * 2 + cap + icicles;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, col: string, w = 1, h = 1) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  };
  const top = cap;
  const fh = rows * TILE + b * 2;
  // дерево с прожилками
  const rand = rng(17);
  px(0, top, '#1a1626', W, fh);
  px(1, top + 1, '#6b3e22', W - 2, fh - 2);
  for (let i = 0; i < W * 2; i++) px(1 + Math.floor(rand() * (W - 2)), top + 1 + Math.floor(rand() * (fh - 2)), rand() > 0.5 ? '#7d4a29' : '#5a331c', 1 + Math.floor(rand() * 3), 1);
  // светлая фаска сверху-слева, тень снизу-справа
  px(1, top + 1, '#9a6038', W - 2, 1);
  px(1, top + 1, '#9a6038', 1, fh - 2);
  px(1, top + fh - 2, '#40250f', W - 2, 1);
  px(W - 2, top + 1, '#40250f', 1, fh - 2);
  // внутренний тёмный кант
  px(b - 1, top + b - 1, '#1a1626', cols * TILE + 2, rows * TILE + 2);
  // клетки: тёмно-синяя шахматка с инеем по верхнему краю
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const x = b + q * TILE;
      const y = top + b + r * TILE;
      const odd = (r + q) % 2 === 1;
      px(x, y, odd ? '#111a4a' : '#0c1238', TILE, TILE);
      px(x, y, odd ? '#18245c' : '#121a48', TILE, 1);
      px(x, y, odd ? '#16205a' : '#101844', 1, TILE);
    }
  // снежная шапка с неровным низом и бликами
  for (let x = 0; x < W; x++) {
    const hump = Math.round(1.5 + Math.sin(x * 0.21) * 1.2 + Math.sin(x * 0.07 + 1) * 1.1);
    const drip = x > 2 && x < W - 3 ? Math.max(0, Math.round(Math.sin(x * 0.53) * 2.2 + Math.sin(x * 0.17) * 1.3)) : 0;
    const y0 = top - hump;
    const y1 = top + 2 + drip;
    px(x, y0 - 1, '#1a1626');
    for (let y = y0; y <= y1; y++) px(x, y, y === y0 ? '#ffffff' : y > y1 - 1 ? '#b9c6e6' : '#eef3ff');
    px(x, y1 + 1, '#1a1626');
  }
  // сосульки снизу
  const ir = rng(23);
  for (let x = 3; x < W - 3; x += 2 + Math.floor(ir() * 4)) {
    const len = 1 + Math.floor(ir() * (icicles - 1));
    const y = top + fh;
    for (let i = 0; i < len; i++) px(x, y + i, i === len - 1 ? '#8fb4e8' : '#d8ecff');
    px(x + 1, y, '#9fc4f0');
  }
  return canvasTexture(c);
}

/** Ночное небо со звёздами по всему экрану, луна — в (mx, my). */
export function skyTexture(w: number, h: number, mx: number, my: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const bands = ['#050820', '#070c28', '#0a1234', '#0e1a44', '#142354', '#1b2d64'];
  for (let y = 0; y < h; y++) {
    const f = Math.min((y / (h * 0.8)) * bands.length, bands.length - 1);
    const i = Math.floor(f);
    for (let x = 0; x < w; x++) {
      const next = i + 1 < bands.length && f - i > 0.6 && (x + y) % 2 === 0;
      ctx.fillStyle = next ? bands[i + 1] : bands[i];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const rand = rng(11);
  for (let i = 0; i < (w * h) / 260; i++) {
    ctx.fillStyle = rand() > 0.75 ? '#ffffff' : '#6f7cb4';
    ctx.fillRect(Math.floor(rand() * w), Math.floor(rand() * h * 0.75), 1, 1);
  }
  // луна с кратерами и тенью
  for (let y = -9; y <= 9; y++)
    for (let x = -9; x <= 9; x++) {
      const d = x * x + y * y;
      if (d > 80) continue;
      ctx.fillStyle = (x + 3) * (x + 3) + (y + 3) * (y + 3) > 110 ? '#d9cfa6' : '#f6efcf';
      ctx.fillRect(mx + x, my + y, 1, 1);
    }
  ctx.fillStyle = '#e2d6ad';
  ctx.fillRect(mx + 2, my - 4, 3, 3);
  ctx.fillRect(mx - 5, my + 1, 2, 2);
  ctx.fillRect(mx + 3, my + 4, 2, 1);
  return canvasTexture(c);
}

/** Снежные холмы с ёлками внизу экрана (ширина w, высота h). */
export function hillsTexture(w: number, h: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = rng(29);
  const layer = (base: number, amp: number, freq: number, phase: number, cols: [string, string, string], trees: string) => {
    const ridge = (x: number) => Math.round(base + Math.sin((x / w) * Math.PI * freq + phase) * amp + Math.sin((x / w) * Math.PI * freq * 3.1 + phase) * amp * 0.3);
    // ёлки по гребню
    for (let x = 2 + Math.floor(rand() * 6); x < w - 2; x += 5 + Math.floor(rand() * 12)) {
      const th = 6 + Math.floor(rand() * 9);
      const yb = ridge(x) + 2;
      for (let r = 0; r < th; r++) {
        const half = Math.floor((r % Math.ceil(th / 2.5)) * 0.6 + r * 0.22);
        ctx.fillStyle = r === 0 ? '#eef3ff' : r % Math.ceil(th / 2.5) === 0 ? '#b9c6e6' : trees;
        ctx.fillRect(x - half, yb - th + r, half * 2 + 1, 1);
      }
    }
    for (let x = 0; x < w; x++) {
      const top = ridge(x);
      for (let y = Math.max(0, top); y < h; y++) {
        ctx.fillStyle = y - top < 1 ? cols[0] : (x + y) % 2 === 0 && y - top < 5 ? cols[1] : cols[2];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  };
  layer(h * 0.25, 7, 2, 0.6, ['#7f92cc', '#5a6ea8', '#3c4f8c'], '#1f2c60');
  layer(h * 0.55, 6, 3, 2.1, ['#dfe7fb', '#b9c6e6', '#a9b9e4'], '#2a3870');
  return canvasTexture(c);
}
