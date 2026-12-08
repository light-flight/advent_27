// Арт игры «Звезда на макушку» (2048): цепочка новогодних предметов 15×15, плитки под ними,
// пустые лунки поля. Предметы рисуются Painter'ом в строки (без DOM), плитки — на canvas.
import type { Texture } from 'pixi.js';
import { Painter } from '../painter';
import { artToCanvas, canvasTexture, drawNumber, numberWidth, type Palette } from '../pixel';
import { STAR_PAL, starArt } from './melodyArt';

/** Плитка, зазор между плитками, предмет на плитке. */
export const TILE = 21;
export const GAP = 3;
export const ITEM = 15;

const INK = '#1a1626';

/** Общая палитра предметов (кроме звезды — у неё своя, как на ёлке в «Мелодии»). */
const PAL: Palette = {
  o: INK,
  e: '#ffffff',
  w: '#eef3ff',
  W: '#b9c6e6',
  u: '#7387c2',
  U: '#9fd6ff',
  r: '#ff4f5e',
  R: '#a3182c',
  q: '#d8344a',
  G: '#ffd257',
  g: '#c9861f',
  h: '#fff6c8',
  y: '#d68f4a',
  Y: '#8a5328',
  n: '#3fbf6e',
  N: '#1f7a45',
  b: '#6ec0ff',
  B: '#2f82de',
  D: '#1a4a9a',
  m: '#c79bff',
  M: '#8a42d0',
};

/** Чередование 2×2 для мягких переходов теней. */
const bayer = (x: number, y: number) => [0.125, 0.625, 0.875, 0.375][(y & 1) * 2 + (x & 1)];

/** Освещённый шар: свет слева сверху. ramp — от тени к свету. edge — неровность края (снежок). */
function sphere(p: Painter, cx: number, cy: number, r: number, ramp: string, edge = 0): void {
  const n = ramp.length;
  for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++)
    for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const a = Math.atan2(dy, dx);
      const rr = r * (1 + edge * (Math.sin(a * 5 + 1) * 0.6 + Math.sin(a * 9 + 2.3) * 0.4));
      if (Math.hypot(dx, dy) > rr) continue;
      const nx = dx / rr;
      const ny = dy / rr;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const b = -0.45 * nx - 0.55 * ny + 0.7 * nz;
      const t = ((b + 0.3) / 1.25) * n + bayer(x, y) - 0.5;
      p.set(x, y, ramp[Math.max(0, Math.min(n - 1, Math.floor(t)))]);
    }
}

// ---------- предметы ----------

/** Снежинка: шесть лучей с веточками, в серединке — голубой ромбик. */
function flake(): string[] {
  const p = new Painter(ITEM, ITEM);
  const c = 7.5;
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 - Math.PI / 2;
    const ex = c + Math.cos(a) * 6.6;
    const ey = c + Math.sin(a) * 6.6;
    p.line([c, c], [ex, ey], 1.2, 'w');
    const bx = c + Math.cos(a) * 3.9;
    const by = c + Math.sin(a) * 3.9;
    for (const s of [-1, 1]) {
      const ba = a + s * 0.95;
      p.line([bx, by], [bx + Math.cos(ba) * 2.2, by + Math.sin(ba) * 2.2], 1, 'w');
    }
  }
  p.recolor((x, y) => (x + y > 16 ? 'W' : undefined));
  p.dots([[7, 6], [6, 7], [8, 7], [7, 8]], 'b').set(7, 7, 'e');
  p.dots([[7, 1], [2, 4], [12, 4]], 'e');
  return p.outline('o').rows();
}

/** Снежок: пушистый кругляш с неровным краем и искорками. */
function snowball(): string[] {
  const p = new Painter(ITEM, ITEM);
  sphere(p, 7.5, 8, 6.2, 'uWwwe', 0.06);
  p.dots([[4, 5], [5, 4]], 'e').dots([[10, 11], [6, 12], [11, 8]], 'W').dots([[9, 12], [12, 10]], 'u');
  return p.outline('o').rows();
}

/** Варежка: красная, с белыми снежинками-точками и пушистой манжетой. */
function mitten(): string[] {
  const p = new Painter(ITEM, ITEM);
  p.ellipse(8.4, 6.4, 4.4, 5.6, (x, y) => (x + y * 0.4 > 13.5 ? 'R' : 'r'));
  p.ellipse(3.6, 7.6, 1.8, 2.8, (x) => (x < 3 ? 'r' : 'q'));
  p.dots([[5, 2], [6, 1]], 'e');
  // узор: две снежинки-крестика и ёлочка точками
  for (const [x, y] of [
    [7, 5],
    [10, 8],
  ])
    p.dots([[x, y - 1], [x - 1, y], [x, y], [x + 1, y], [x, y + 1]], 'w');
  p.dots([[6, 9], [7, 10], [8, 9]], 'G');
  // манжета
  p.rect(3, 11, 11, 3, 'w');
  p.dots([[4, 12], [6, 13], [8, 12], [10, 13], [12, 12], [13, 13]], 'W').dots([[3, 13], [13, 11]], 'W');
  return p.outline('o').rows();
}

/** Леденец-тросточка в косую красно-белую полоску. */
function candy(): string[] {
  const p = new Painter(ITEM, ITEM);
  p.line([9.5, 13.5], [9.5, 5.2], 3.2, 'w');
  // крючок: дуга
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI + (i / 12) * Math.PI;
    p.line([6.6 + Math.cos(a) * 2.9, 5.2 + Math.sin(a) * 2.9], [6.6 + Math.cos(a) * 2.9, 5.2 + Math.sin(a) * 2.9], 3.2, 'w');
  }
  p.line([3.7, 5.2], [3.7, 7.6], 3.2, 'w');
  p.recolor((x, y) => {
    const stripe = (x + y) % 4 < 2;
    const shade = x >= 10 && y > 5;
    return stripe ? (shade ? 'R' : 'r') : shade ? 'W' : 'w';
  });
  p.dots([[9, 7], [9, 10], [5, 3]], 'e');
  return p.outline('o').rows();
}

/** Пряничный человечек: глазурь волной на ручках и ножках, пуговки, румянец. */
function gingerbread(): string[] {
  const p = new Painter(ITEM, ITEM);
  const body = (x: number, y: number) => (x + y > 17 ? 'Y' : 'y');
  p.line([2.2, 7], [12.8, 7], 2.8, 'y');
  p.line([5.8, 10], [3.6, 13.6], 2.8, 'y').line([9.2, 10], [11.4, 13.6], 2.8, 'y');
  p.ellipse(7.5, 9, 3.2, 3.6, body);
  p.ellipse(7.5, 3.4, 2.9, 2.9, body);
  p.recolor((x, y, c) => (c === 'y' && x + y > 17 ? 'Y' : undefined));
  // глазурь
  p.dots([[2, 6], [2, 7], [12, 6], [12, 7], [3, 13], [4, 13], [11, 13], [10, 13]], 'w');
  p.dots([[6, 1], [7, 1], [8, 1]], 'w');
  // лицо
  p.dots([[6, 3], [8, 3]], 'o').dots([[6, 5], [7, 5], [8, 5]], 'R').dots([[5, 4], [9, 4]], 'r');
  // пуговки
  p.set(7, 8, 'r').set(7, 10, 'n');
  return p.outline('o').rows();
}

/** Ёлочный шар: синий, с золотой каёмкой и колпачком. */
function bauble(): string[] {
  const p = new Painter(ITEM, ITEM);
  sphere(p, 7.5, 8.8, 5.8, 'DBBbU');
  for (let x = 2; x <= 13; x++) if (p.get(x, 9) !== '.') p.set(x, 9, x < 9 ? 'G' : 'g');
  p.dots([[4, 8], [6, 8], [8, 8], [10, 8], [12, 8]], 'G');
  p.dots([[4, 6], [5, 5]], 'e').set(5, 6, 'U');
  p.rect(6, 2, 4, 2, 'G').dots([[8, 2], [9, 2], [9, 3]], 'g').set(6, 2, 'h');
  p.dots([[7, 0], [8, 0], [7, 1], [8, 1]], 'g').dots([[7, 1], [8, 1]], '.');
  return p.outline('o').rows();
}

/** Колокольчик: золотой, с красным бантом и язычком. */
function bell(): string[] {
  const p = new Painter(ITEM, ITEM);
  for (let y = 3; y <= 12; y++) {
    const t = (y - 3) / 9;
    const hw = 2.3 + t * 2.6 + (y >= 11 ? 1.4 + (y - 11) * 0.6 : 0);
    for (let x = 0; x < ITEM; x++) {
      const dx = x + 0.5 - 7.5;
      if (Math.abs(dx) > hw) continue;
      const u = dx / hw;
      p.set(x, y, u < -0.55 ? 'h' : u < 0.1 ? 'G' : u < 0.7 ? 'g' : 'Y');
    }
  }
  p.rect(2, 12, 11, 1, 'g').set(2, 12, 'G').set(3, 12, 'G');
  p.ellipse(7.5, 13.6, 1.4, 1.2, 'Y').set(7, 13, 'g');
  p.dots([[5, 5], [5, 6]], 'e');
  // бант
  p.dots([[4, 1], [5, 1], [4, 2], [5, 2], [6, 2], [10, 1], [11, 1], [9, 2], [10, 2], [11, 2]], 'r').dots([[7, 2], [8, 2]], 'R');
  p.dots([[5, 3], [10, 3]], 'R');
  return p.outline('o').rows();
}

/** Подарок: красная коробка, золотая лента крест-накрест, пышный бант. */
function gift(): string[] {
  const p = new Painter(ITEM, ITEM);
  p.rect(2, 7, 11, 7, 'q').rect(10, 7, 3, 7, 'R');
  p.rect(1, 5, 13, 3, 'r').rect(11, 5, 3, 3, 'q').rect(1, 5, 13, 1, 'r');
  p.dots([[2, 5], [3, 5], [4, 5]], 'e');
  // лента
  p.rect(6, 5, 3, 9, 'G').rect(8, 5, 1, 9, 'g');
  p.rect(1, 6, 13, 1, 'G');
  // бант
  p.ellipse(4.8, 3, 2.3, 1.7, 'G').ellipse(10.2, 3, 2.3, 1.7, 'g');
  p.dots([[4, 3], [10, 3]], 'Y').dots([[7, 3], [8, 3], [7, 4]], 'G').set(4, 2, 'h');
  return p.outline('o').rows();
}

export type ChainItem = {
  name: string;
  /** Родительный падеж: «дошла до пряника». */
  gen: string;
  /** Восклицание Ангела, когда предмет собран впервые. */
  cheer: string;
  rows: string[];
  pal: Palette;
  /** Цвет плитки и частиц. */
  tile: string;
  tint: number;
};

/** Восемь ступенек до звезды. Звезда — отдельно, она всегда последняя. */
const STEPS: ChainItem[] = [
  { name: 'Снежинка', gen: 'снежинки', cheer: '', rows: flake(), pal: PAL, tile: '#3d5fae', tint: 0xcfeaff },
  { name: 'Снежок', gen: 'снежка', cheer: 'Снежок-снежок — пушистый бок!', rows: snowball(), pal: PAL, tile: '#2f7f8c', tint: 0xeef3ff },
  { name: 'Варежка', gen: 'варежки', cheer: 'Варежка с узором — согреет нас скоро!', rows: mitten(), pal: PAL, tile: '#2e7a52', tint: 0xff6a74 },
  { name: 'Леденец', gen: 'леденца', cheer: 'Леденец полосатый — сладкий, хвостатый!', rows: candy(), pal: PAL, tile: '#6a4aa8', tint: 0xff8a94 },
  { name: 'Пряник', gen: 'пряника', cheer: 'Пряничный человечек — сладкий, как сердечко!', rows: gingerbread(), pal: PAL, tile: '#3f78b8', tint: 0xf0b070 },
  { name: 'Шарик', gen: 'шарика', cheer: 'Шарик стеклянный — блестящий, румяный!', rows: bauble(), pal: PAL, tile: '#b8475e', tint: 0x6ec0ff },
  { name: 'Колокольчик', gen: 'колокольчика', cheer: 'Динь-динь-дилень — волшебный день!', rows: bell(), pal: PAL, tile: '#7a3a78', tint: 0xffd257 },
  { name: 'Подарок', gen: 'подарка', cheer: 'Подарок под ёлку — звезда недолго!', rows: gift(), pal: PAL, tile: '#277a70', tint: 0xff5a64 },
];

export const STAR_ITEM: ChainItem = { name: 'Звезда', gen: 'звезды', cheer: '', rows: starArt(), pal: STAR_PAL, tile: '#3a2c7a', tint: 0xffe58a };

/** Цепочка для звезды на ступени 2^k: k−1 предмет и звезда. */
export function chainFor(starValue: number): ChainItem[] {
  const k = Math.round(Math.log2(starValue));
  return [...STEPS.slice(0, k - 1), STAR_ITEM];
}

export const MAX_STAR = 2 ** (STEPS.length + 1);

export function itemTexture(it: ChainItem): Texture {
  return canvasTexture(artToCanvas(it.rows, it.pal));
}

// ---------- плитки ----------

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k));
  const r = f(n >> 16);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}

/** Скруглённый квадрат TILE×TILE: срезанные уголки. */
function inTile(x: number, y: number): boolean {
  const n = TILE - 1;
  const cx = Math.min(x, n - x);
  const cy = Math.min(y, n - y);
  return cx + cy >= 2;
}

/**
 * Плитка: цветная, с фаской (свет слева сверху), ледяными крапинками, номер ступени в уголке.
 * white — белый силуэт для вспышки при слиянии. star — золотая рамка.
 */
export function tileTexture(color: string, step: number | null, opts: { white?: boolean; star?: boolean } = {}): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  };
  const light = shade(color, 0.28);
  const dark = shade(color, -0.32);
  const deep = shade(color, -0.52);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      if (!inTile(x, y)) continue;
      if (opts.white) {
        px(x, y, '#ffffff');
        continue;
      }
      const edge = !inTile(x - 1, y) || !inTile(x + 1, y) || !inTile(x, y - 1) || !inTile(x, y + 1);
      let col = color;
      if (edge) col = opts.star ? '#ffd257' : INK;
      else if (y >= TILE - 3) col = y === TILE - 2 ? deep : dark;
      else if (y === 1 || x === 1) col = light;
      else if (x === TILE - 2) col = dark;
      else if ((x * 3 + y * 5) % 17 === 0) col = shade(color, 0.1);
      if (opts.star && !edge && (x === 1 || y === 1 || x === TILE - 2 || y === TILE - 2)) col = (x + y) % 2 ? '#c9861f' : '#ffe58a';
      px(x, y, col);
    }
  if (!opts.white) {
    // блик в уголке
    px(3, 2, 'rgba(255,255,255,0.7)');
    px(2, 3, 'rgba(255,255,255,0.45)');
    if (step !== null) {
      // номер ступени в правом нижнем углу на тёмной подложке
      const s = String(step);
      const w = numberWidth(s);
      const x = TILE - 3 - w;
      const y = TILE - 9;
      ctx.fillStyle = 'rgba(20,16,38,0.75)';
      ctx.fillRect(x - 1, y - 1, w + 2, 7);
      drawNumber(ctx, s, x, y, '#ffffff');
    }
  }
  return canvasTexture(c);
}

/** Пустая лунка поля: утопленная, тёмная, с инеем по краю. */
export function slotTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      if (!inTile(x, y)) continue;
      const edge = !inTile(x - 1, y) || !inTile(x, y - 1);
      const edgeB = !inTile(x + 1, y) || !inTile(x, y + 1);
      let col = (x + y) % 2 ? '#141d4e' : '#121a48';
      if (edge) col = '#070b26';
      else if (edgeB) col = '#2a3a7a';
      else if (x === 1 || y === 1) col = '#0b1134';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  // иней в уголке
  ctx.fillStyle = 'rgba(160,190,255,0.35)';
  for (const [x, y] of [
    [TILE - 4, 3],
    [TILE - 3, 4],
    [TILE - 5, 4],
    [3, TILE - 4],
  ])
    ctx.fillRect(x, y, 1, 1);
  return canvasTexture(c);
}

/** Звезда-призрак на макушке: силуэт ждёт настоящую. */
export function ghostStarTexture(): Texture {
  const rows = starArt().map((r) => r.replace(/[^.o]/g, 'g'));
  return canvasTexture(artToCanvas(rows, { o: 'rgba(255,229,138,0.55)', g: 'rgba(255,229,138,0.12)' }));
}

/** Картинка предмета для HTML (цепочка внизу). */
export function itemCanvas(it: ChainItem, scale: number): HTMLCanvasElement {
  return artToCanvas(it.rows, it.pal, scale);
}
