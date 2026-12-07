// Арт для игры «Витраж»: цветовая математика (OKLab), стёклышки, витражное окно со снегом.
import type { Texture } from 'pixi.js';
import { canvasTexture, rng } from '../pixel';

/** Сторона стёклышка и толщина свинцовой перемычки между ними, в арт-пикселях. */
export const TILE = 14;
export const LEAD = 2;

const INK = '#1a1626';

// ---------- цвет: OKLab ----------

export type Lab = [number, number, number];

const toLinear = (c: number) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toSrgb = (c: number) => {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToLab([r8, g8, b8]: [number, number, number]): Lab {
  const r = toLinear(r8);
  const g = toLinear(g8);
  const b = toLinear(b8);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function labToRgb([L, A, B]: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpLab = (a: Lab, b: Lab, k: number): Lab => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

export const rgbNum = ([r, g, b]: [number, number, number]) => (r << 16) | (g << 8) | b;
export const rgbHex = (c: [number, number, number]) => '#' + rgbNum(c).toString(16).padStart(6, '0');

export type Swatch = { rgb: [number, number, number]; num: number; hex: string; L: number };

/** Цвет в точке (u, v) ∈ [0,1]² квадрата с угловыми цветами: TL, TR, BL, BR. Смешиваем в OKLab. */
export function gradientAt(corners: Lab[], u: number, v: number): Swatch {
  const lab = lerpLab(lerpLab(corners[0], corners[1], u), lerpLab(corners[2], corners[3], u), v);
  const rgb = labToRgb(lab);
  return { rgb, num: rgbNum(rgb), hex: rgbHex(rgb), L: lab[0] };
}

/** Цвета всех стёклышек поля cols×rows построчно. */
export function gradientGrid(cornersHex: string[], cols: number, rows: number): Swatch[] {
  const corners = cornersHex.map((h) => rgbToLab(hexToRgb(h)));
  const out: Swatch[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) out.push(gradientAt(corners, x / (cols - 1), y / (rows - 1)));
  return out;
}

/** Смешать два hex-цвета в OKLab. */
export function mixHex(a: string, b: string, k: number): string {
  return rgbHex(labToRgb(lerpLab(rgbToLab(hexToRgb(a)), rgbToLab(hexToRgb(b)), k)));
}

// ---------- стёклышки ----------

function canvas(w: number, h: number): { c: HTMLCanvasElement; px: (x: number, y: number, col: string, w?: number, h?: number) => void } {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return {
    c,
    px: (x, y, col, ww = 1, hh = 1) => {
      ctx.fillStyle = col;
      ctx.fillRect(x, y, ww, hh);
    },
  };
}

/**
 * Блик старого стекла поверх цветного квадрата: светлая фаска сверху-слева, тень снизу-справа,
 * косой отблеск и пузырьки. settled — стёклышко на своём месте: в углу загорается искорка.
 */
export function sheenTexture(settled: boolean): Texture {
  const T = TILE;
  const { c, px } = canvas(T, T);
  px(0, 0, 'rgba(255,255,255,0.42)', T, 1);
  px(0, 1, 'rgba(255,255,255,0.28)', 1, T - 1);
  px(1, T - 1, 'rgba(0,0,0,0.30)', T - 1, 1);
  px(T - 1, 1, 'rgba(0,0,0,0.22)', 1, T - 2);
  // косой отблеск от луны
  for (let i = 0; i < 4; i++) px(3 + i, 6 - i, 'rgba(255,255,255,0.22)');
  for (let i = 0; i < 2; i++) px(3 + i, 8 - i, 'rgba(255,255,255,0.14)');
  // пузырьки в стекле
  px(9, 9, 'rgba(255,255,255,0.16)');
  px(10, 4, 'rgba(255,255,255,0.12)');
  px(5, 11, 'rgba(0,0,0,0.10)');
  if (settled) {
    px(1, 1, 'rgba(255,255,255,0.95)');
    px(2, 1, 'rgba(255,255,255,0.6)');
    px(1, 2, 'rgba(255,255,255,0.6)');
    px(12, 12, 'rgba(255,255,255,0.4)');
  }
  return canvasTexture(c);
}

/** Шляпка гвоздика: закреплённое стёклышко. light — светлая, для тёмных стёкол. */
export function pinTexture(light: boolean): Texture {
  const { c, px } = canvas(4, 4);
  const body = light ? 'rgba(255,250,235,0.85)' : 'rgba(26,22,38,0.7)';
  const rim = light ? 'rgba(255,250,235,0.55)' : 'rgba(26,22,38,0.45)';
  px(1, 0, rim, 2, 1);
  px(0, 1, body, 4, 2);
  px(1, 3, body, 2, 1);
  px(0, 1, rim, 1, 2);
  px(1, 1, light ? '#ffffff' : 'rgba(255,255,255,0.55)');
  return canvasTexture(c);
}

/** Золотые уголки вокруг выбранного стёклышка. */
export function cursorTexture(): Texture {
  const n = TILE + 6;
  const { c, px } = canvas(n, n);
  const L = 5;
  for (const [x, y, sx, sy] of [
    [0, 0, 1, 1],
    [n - 1, 0, -1, 1],
    [0, n - 1, 1, -1],
    [n - 1, n - 1, -1, -1],
  ]) {
    for (let i = 0; i < L; i++) {
      px(x + i * sx, y, '#ffe58a');
      px(x, y + i * sy, '#ffe58a');
      px(x + i * sx, y + sy, i ? '#d99a2b' : '#ffe58a');
      px(x + sx, y + i * sy, i ? '#d99a2b' : '#ffe58a');
    }
    px(x - sx, y, INK);
  }
  return canvasTexture(c);
}

// ---------- окно ----------

/** Геометрия окна в арт-пикселях текстуры. Поле стёклышек начинается в (gx, gy). */
export type WindowGeo = {
  W: number;
  H: number;
  gx: number;
  gy: number;
  IW: number;
  IH: number;
  /** Центр арки по x и её основание по y; радиусы проёма арки. */
  cx: number;
  yA: number;
  rx: number;
  ry: number;
  /** Сколько лучей-стёкол в арке. */
  rays: number;
};

const F = 6; // рама
const TR = 4; // перекладина между аркой и полем
const RB = 3; // нижний брус
const S = 4; // подоконник выступает
const SH = 5; // толщина подоконника
const SN = 4; // место под снег на арке
const ICY = 7; // сосульки

export function windowGeo(cols: number, rows: number): WindowGeo {
  const IW = cols * TILE + (cols + 1) * LEAD;
  const IH = rows * TILE + (rows + 1) * LEAD;
  const rx = IW / 2;
  const ry = Math.round(Math.min(40, Math.max(12, rx * 0.6)));
  const W = IW + 2 * F + 2 * S;
  const yA = SN + F + ry;
  const gy = yA + TR;
  const sy = gy + IH + RB;
  return { W, H: sy + SH + ICY, gx: S + F, gy, IW, IH, cx: W / 2, yA, rx, ry, rays: cols % 2 ? cols + 2 : cols + 1 };
}

const EMPTY = 0;
const WOOD = 1;
const ARCH = 2;
const GRID = 3;
const SILL = 4;

function windowMask(g: WindowGeo): Uint8Array {
  const { W, H, cx, yA, rx, ry, gx, gy, IW, IH } = g;
  const m = new Uint8Array(W * H);
  const sy = gy + IH + RB;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = EMPTY;
      const dx = x + 0.5 - cx;
      if (y < yA) {
        const dy = yA - (y + 0.5);
        if ((dx / (rx + F)) ** 2 + (dy / (ry + F)) ** 2 <= 1) v = WOOD;
        if ((dx / rx) ** 2 + (dy / ry) ** 2 <= 1) v = ARCH;
      } else if (y < sy) {
        if (x >= S && x < W - S) v = WOOD;
        if (y >= gy && y < gy + IH && x >= gx && x < gx + IW) v = GRID;
      } else if (y < sy + SH) v = SILL;
      m[y * W + x] = v;
    }
  return m;
}

type ArchPiece = { kind: 'lead' | 'hub' | 'glass'; ray: number; inner: boolean };

/** Что за кусочек витража в арке в пикселе (x, y): свинец, середина-солнышко или стекло луча. */
function archPiece(g: WindowGeo, x: number, y: number): ArchPiece {
  const dx = x + 0.5 - g.cx;
  const dy = g.yA - (y + 0.5);
  const nx = dx / g.rx;
  const ny = dy / g.ry;
  const rn = Math.hypot(nx, ny);
  const d = Math.hypot(dx, dy);
  const hub = Math.min(6, g.ry * 0.3);
  if (d < hub) return { kind: 'hub', ray: 0, inner: true };
  if (d < hub + 1.2) return { kind: 'lead', ray: 0, inner: true };
  const a = Math.atan2(ny, nx);
  const K = g.rays;
  const step = Math.PI / K;
  const ray = Math.min(K - 1, Math.max(0, Math.floor(a / step)));
  // расстояние до ближайшей перемычки между лучами (у самой рамы перемычки нет)
  const lo = ray > 0 ? a - ray * step : Infinity;
  const hi = ray < K - 1 ? (ray + 1) * step - a : Infinity;
  if (Math.min(lo, hi) * d < 0.7) return { kind: 'lead', ray, inner: false };
  const ring = 0.56;
  if (Math.abs(rn - ring) * Math.min(g.rx, g.ry) < 0.6) return { kind: 'lead', ray, inner: false };
  return { kind: 'glass', ray, inner: rn < ring };
}

/** Деревянное окно с аркой-витражом (тёмным), снегом сверху, подоконником в снегу и сосульками. */
export function windowTexture(g: WindowGeo): Texture {
  const { W, H, gx, gy, IW, IH } = g;
  const m = windowMask(g);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? EMPTY : m[y * W + x]);
  const solid = (v: number) => v === WOOD || v === SILL;
  const { c, px } = canvas(W, H);
  const rand = rng(41);

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = at(x, y);
      if (v === EMPTY) {
        // контур вокруг рамы
        if (solid(at(x - 1, y)) || solid(at(x + 1, y)) || solid(at(x, y - 1)) || solid(at(x, y + 1))) px(x, y, INK);
        continue;
      }
      if (solid(v)) {
        let col = rand() < 0.22 ? (rand() > 0.5 ? '#7d4a29' : '#5a331c') : '#6b3e22';
        const up = at(x, y - 1);
        const left = at(x - 1, y);
        const down = at(x, y + 1);
        const right = at(x + 1, y);
        if (up === EMPTY || left === EMPTY) col = '#9a6038';
        else if (down === EMPTY || right === EMPTY) col = '#40250f';
        // внутренняя фаска у стекла: сверху и слева тень, снизу и справа свет
        if (down === GRID || down === ARCH || right === GRID || right === ARCH) col = '#40250f';
        if (up === GRID || up === ARCH || left === GRID || left === ARCH) col = '#8a5532';
        // подоконник чуть светлее и с полосой тени под окном
        if (v === SILL && col === '#6b3e22') col = '#74442a';
        px(x, y, col);
        continue;
      }
      if (v === GRID) {
        const lx = x - gx;
        const ly = y - gy;
        const inLead = lx % (TILE + LEAD) < LEAD || ly % (TILE + LEAD) < LEAD;
        px(x, y, inLead ? ((lx + ly) % 7 === 0 ? '#3a3456' : '#2a2540') : '#0d0b1c');
        continue;
      }
      // арка: стёкла ночью тёмные, с отсветом луны
      const p = archPiece(g, x, y);
      if (solid(at(x, y - 1)) || solid(at(x - 1, y)) || solid(at(x + 1, y))) px(x, y, '#2a2540');
      else if (p.kind === 'lead') px(x, y, '#2a2540');
      else if (p.kind === 'hub') px(x, y, '#5a4520');
      else {
        let col = p.ray % 2 ? '#1c2656' : '#172049';
        if (p.inner) col = p.ray % 2 ? '#232f66' : '#1e2858';
        if (rand() < 0.05) col = '#2e3c78';
        px(x, y, col);
      }
    }

  // нижний край поля: тень от перекладины на свинце
  px(gx, gy, 'rgba(0,0,0,0.25)', IW, 1);

  // снег на арке: толще там, где она пологая
  const top: number[] = [];
  for (let x = 0; x < W; x++) {
    let t = -1;
    for (let y = 0; y < g.yA; y++)
      if (at(x, y) === WOOD) {
        t = y;
        break;
      }
    top.push(t);
  }
  const sr = rng(7);
  for (let x = 1; x < W - 1; x++) {
    const t = top[x];
    if (t < 0 || top[x - 1] < 0 || top[x + 1] < 0) continue;
    const slope = Math.abs(top[x + 1] - top[x - 1]) / 2;
    let th = slope < 0.5 ? 3 : slope < 1 ? 2 : slope < 1.8 ? 1 : 0;
    if (th && sr() < 0.25) th--;
    if (!th) continue;
    const y0 = t - th + 1;
    px(x, y0 - 1, INK);
    for (let y = y0; y <= t + 1; y++) px(x, y, y === y0 ? '#ffffff' : y >= t + 1 ? '#b9c6e6' : '#eef3ff');
  }

  // снег на подоконнике и сосульки
  const sy = gy + IH + RB;
  for (let x = 0; x < W; x++) {
    const hump = Math.max(1, Math.round(1.6 + Math.sin(x * 0.23) * 1.1 + Math.sin(x * 0.07 + 2) * 0.9));
    const y0 = sy - Math.min(3, hump);
    const y1 = sy + 1;
    px(x, y0 - 1, INK);
    for (let y = y0; y <= y1; y++) px(x, y, y === y0 ? '#ffffff' : y === y1 ? '#b9c6e6' : '#eef3ff');
  }
  const ir = rng(19);
  for (let x = 2; x < W - 2; x += 2 + Math.floor(ir() * 4)) {
    const len = 1 + Math.floor(ir() * (ICY - 1));
    const y = sy + SH;
    for (let i = 0; i < len; i++) px(x, y + i, i === len - 1 ? '#8fb4e8' : '#d8ecff');
    px(x + 1, y, '#9fc4f0');
  }
  return canvasTexture(c);
}

/**
 * Загоревшаяся арка: каждый луч — цвет верхнего края градиента под ним, внутреннее кольцо светлее,
 * в середине — золотое солнышко. Только пиксели арки, остальное прозрачное.
 */
export function archLitTexture(g: WindowGeo, colorAt: (u: number) => string): Texture {
  const { W } = g;
  const H = g.yA;
  const m = windowMask(g);
  const { c, px } = canvas(W, H);
  const K = g.rays;
  const cols: { outer: string; inner: string; light: string }[] = [];
  for (let k = 0; k < K; k++) {
    const base = colorAt(1 - (k + 0.5) / K);
    cols.push({ outer: base, inner: mixHex(base, '#ffffff', 0.35), light: mixHex(base, '#ffffff', 0.6) });
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (m[y * W + x] !== ARCH) continue;
      const p = archPiece(g, x, y);
      if (p.kind === 'lead') continue;
      if (p.kind === 'hub') {
        const d = Math.hypot(x + 0.5 - g.cx, g.yA - (y + 0.5));
        px(x, y, d < 2.5 ? '#fff4c2' : '#ffd257');
        continue;
      }
      const cl = cols[p.ray];
      let col = p.inner ? cl.inner : cl.outer;
      if ((x + 2 * y) % 5 === 0) col = cl.light;
      px(x, y, col);
    }
  return canvasTexture(c);
}
