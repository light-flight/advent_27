// Арт для игры «Найди пары»: новогодние предметы на карточках, снежная рубашка, лицевая сторона, доска.
import type { Texture } from 'pixi.js';
import { Painter } from '../painter';
import { canvasTexture, rng, type Palette } from '../pixel';

/** Карточка в арт-пикселях (нечётные стороны — у узоров есть центральный пиксель). */
export const CW = 27;
export const CH = 33;
/** Просвет между карточками. */
export const GAP = 4;
/** Предмет на карточке: 21×21 по центру. */
export const ITEM = 21;

/** Тёмный контур, как у остального пиксель-арта проекта. */
const INK = '#1a1626';

type Ramp = { h: string; l: string; m: string; d: string; D: string };

/**
 * Залить фигуру со светом слева сверху: у края, повёрнутого к свету, — блик,
 * у противоположного — тень, внутри — ровный средний тон (классический пиксель-арт).
 */
function shadeShape(p: Painter, inside: (x: number, y: number) => boolean, ramp: Ramp, only?: (x: number, y: number) => boolean): void {
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      if (!inside(x, y) || (only && !only(x, y))) continue;
      let nx = 0;
      let ny = 0;
      let near = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          if ((!dx && !dy) || dx * dx + dy * dy > 5) continue;
          if (inside(x + dx, y + dy)) continue;
          const w = dx * dx + dy * dy <= 1 ? 2 : 1;
          nx += dx * w;
          ny += dy * w;
          near += w;
        }
      let c = 'm';
      if (near) {
        const len = Math.hypot(nx, ny) || 1;
        const b = (-(nx * 0.55 + ny * 0.85) / len) * Math.min(1, near / 3);
        c = b > 0.6 ? 'h' : b > 0.2 ? 'l' : b > -0.3 ? 'm' : b > -0.65 ? 'd' : 'D';
      }
      p.set(x, y, ramp[c as keyof Ramp]);
    }
}

/** Шар со светом слева сверху и лёгким дизерингом между тонами. */
function shadeSphere(p: Painter, cx: number, cy: number, r: number, keys = { e: 'e', h: 'h', l: 'l', m: 'm', d: 'd', D: 'D' }): void {
  const bayer = [0, 0.5, 0.75, 0.25];
  const L = [-0.45, -0.6, 0.66];
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const nx = (x + 0.5 - cx) / r;
      const ny = (y + 0.5 - cy) / r;
      const q = nx * nx + ny * ny;
      if (q > 1) continue;
      const nz = Math.sqrt(1 - q);
      const b = nx * L[0] + ny * L[1] + nz * L[2] + (bayer[(x % 2) + (y % 2) * 2] - 0.4) * 0.12;
      p.set(x, y, b > 0.93 ? keys.e : b > 0.78 ? keys.h : b > 0.5 ? keys.l : b > 0.15 ? keys.m : b > -0.2 ? keys.d : keys.D);
    }
}

function inEllipse(x: number, y: number, cx: number, cy: number, rx: number, ry: number): boolean {
  const dx = (x + 0.5 - cx) / rx;
  const dy = (y + 0.5 - cy) / ry;
  return dx * dx + dy * dy <= 1;
}

/** Расстояние от центра пикселя до отрезка. */
function segDist(x: number, y: number, a: [number, number], b: [number, number]): number {
  const px = x + 0.5;
  const py = y + 0.5;
  const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * (b[0] - a[0]) + (py - a[1]) * (b[1] - a[1])) / len2));
  return Math.hypot(px - a[0] - t * (b[0] - a[0]), py - a[1] - t * (b[1] - a[1]));
}

// ---------- предметы ----------

/** Ёлочный шар: розовый, с золотым пояском и колпачком. */
function bauble(): string[] {
  const p = new Painter(ITEM, ITEM);
  const cx = 10.5;
  const cy = 12;
  const r = 7.3;
  shadeSphere(p, cx, cy, r);
  // золотой поясок по «экватору» — дугой, будто шар чуть снизу
  for (let x = 0; x < ITEM; x++) {
    const u = (x + 0.5 - cx) / r;
    if (Math.abs(u) >= 1) continue;
    const yb = cy - 0.6 + 1.5 * Math.sqrt(1 - u * u);
    for (const [dy, k] of [
      [0, 'G'],
      [1, 'Y'],
    ] as const) {
      const y = Math.floor(yb) + dy;
      if (p.get(x, y) === '.') continue;
      p.set(x, y, u < -0.55 ? (dy ? 'G' : 'g') : u > 0.55 ? 'y' : k);
    }
  }
  // золотые точки под пояском и снежинка над ним
  p.dots([[7, 15], [10, 16], [13, 15]], 'G');
  p.dots([[13, 8], [12, 9], [14, 9], [13, 10]], 'h');
  p.set(13, 9, 'e');
  // колпачок с рёбрышками и петелька
  p.rect(8, 3, 5, 2, 'G');
  p.set(8, 3, 'g').set(8, 4, 'g').set(12, 3, 'Y').set(12, 4, 'y').set(10, 4, 'Y');
  p.dots([[10, 1], [9, 2], [11, 2]], 'Y');
  return p.outline('o').rows();
}
const BAUBLE_PAL: Palette = {
  o: '#3a0a2a',
  D: '#6e1048',
  d: '#a81f68',
  m: '#de3f8e',
  l: '#ff7fb8',
  h: '#ffc2dc',
  e: '#ffffff',
  g: '#fff4c2',
  G: '#ffd257',
  Y: '#c98a1e',
  y: '#8f5a0a',
};

/** Вязаная варежка с белой снежинкой и пушистой манжетой. */
function mitten(): string[] {
  const p = new Painter(ITEM, ITEM);
  const body = (x: number, y: number) => inEllipse(x, y, 11.5, 7.6, 5.4, 5.9) || (x >= 6 && x <= 16 && y >= 8 && y <= 14);
  const thumb = (x: number, y: number) => inEllipse(x, y, 5.2, 10.3, 2.5, 3.2) && y <= 14;
  const all = (x: number, y: number) => body(x, y) || thumb(x, y);
  shadeShape(p, all, { h: 'l', l: 'l', m: 'm', d: 'd', D: 'D' });
  // шов между большим пальцем и ладонью
  for (let y = 8; y <= 14; y++)
    for (let x = 4; x <= 8; x++) if (thumb(x, y) && body(x + 1, y) && !thumb(x + 1, y)) p.set(x + 1, y, 'D');
  // вязка: лёгкие «косички» на ладони
  p.recolor((x, y, c) => (c === 'm' && (x + y * 2) % 4 === 0 ? 'n' : undefined));
  // снежинка на тыльной стороне
  const sx = 12;
  const sy = 8;
  p.dots([[sx, sy - 3], [sx, sy - 2], [sx, sy + 2], [sx, sy + 3], [sx - 3, sy], [sx - 2, sy], [sx + 2, sy], [sx + 3, sy]], 'w');
  p.dots([[sx - 1, sy - 1], [sx + 1, sy - 1], [sx - 1, sy + 1], [sx + 1, sy + 1]], 'W');
  p.set(sx, sy, 'W');
  // полоска узора у манжеты
  for (let x = 6; x <= 16; x++) p.set(x, 13, x % 2 ? 'w' : 'D');
  // манжета в резинку
  for (let y = 15; y <= 18; y++)
    for (let x = 5; x <= 17; x++) {
      let c = x % 2 ? 'W' : 'w';
      if (y === 15) c = 'W';
      if (y === 18 || x >= 16) c = 's';
      if (x === 5 && y > 15) c = 'w';
      p.set(x, y, c);
    }
  return p.outline('o').rows();
}
const MITTEN_PAL: Palette = {
  o: '#0b1a40',
  D: '#163a7e',
  d: '#2456b0',
  n: '#2f6acb',
  m: '#3d7ee0',
  l: '#7ab4ff',
  W: '#ffffff',
  w: '#d6e4ff',
  s: '#9fb2dc',
};

/** Подарок: зелёная коробка, красная лента, пышный бант. */
function gift(): string[] {
  const p = new Painter(ITEM, ITEM);
  // коробка
  for (let y = 10; y <= 18; y++)
    for (let x = 3; x <= 17; x++) {
      let c = 'm';
      if (x === 3) c = 'l';
      if (x >= 15) c = 'd';
      if (y === 18) c = x >= 15 ? 'D' : 'd';
      if (y === 10) c = 'D';
      p.set(x, y, c);
    }
  // золотой горошек
  const rand = rng(5);
  for (let y = 12; y <= 16; y += 2) for (let x = 4 + (y % 4 ? 1 : 0); x <= 16; x += 4) if (x < 9 || x > 11) p.set(x, y, rand() > 0.1 ? 'G' : 'g');
  // крышка
  for (let y = 7; y <= 9; y++)
    for (let x = 2; x <= 18; x++) {
      let c = 'm';
      if (y === 7) c = 'h';
      if (x === 2) c = 'l';
      if (x >= 16) c = y === 7 ? 'l' : 'd';
      if (y === 9) c = 'd';
      p.set(x, y, c);
    }
  // лента сверху вниз
  for (let y = 7; y <= 18; y++) {
    p.set(9, y, 'P').set(10, y, 'R').set(11, y, 'r');
    if (y === 9 || y === 18) p.set(9, y, 'R').set(10, y, 'r').set(11, y, 'q');
  }
  // бант: две петли с дырочками и узелок
  const loops = (x: number, y: number) => inEllipse(x, y, 6.3, 4.6, 3.3, 2.4) || inEllipse(x, y, 14.7, 4.6, 3.3, 2.4);
  for (let y = 1; y <= 7; y++)
    for (let x = 2; x <= 19; x++) {
      if (!loops(x, y)) continue;
      const top = !loops(x, y - 1);
      const bottom = !loops(x, y + 1);
      p.set(x, y, top ? 'P' : bottom ? 'q' : 'R');
    }
  p.dots([[6, 4], [7, 4], [14, 4], [15, 4]], 'q');
  p.rect(9, 3, 3, 4, 'R');
  p.set(9, 3, 'P').set(10, 3, 'P').set(11, 6, 'r').set(11, 5, 'r');
  // хвостики ленты
  p.dots([[8, 7], [7, 8]], 'R');
  p.dots([[12, 7], [13, 8]], 'r');
  return p.outline('o').rows();
}
const GIFT_PAL: Palette = {
  o: '#08261a',
  D: '#0c4128',
  d: '#16683a',
  m: '#239a50',
  l: '#4cc574',
  h: '#9ef0b0',
  P: '#ff8a8a',
  R: '#e8384f',
  r: '#a8182f',
  q: '#6e0c1e',
  G: '#ffd257',
  g: '#fff4c2',
};

/** Праздничная свеча с красной спиралью, огоньком и веточками остролиста. */
function candle(): { rows: string[]; flame: [number, number] } {
  const p = new Painter(ITEM, ITEM);
  // золотое блюдце
  for (let y = 16; y <= 20; y++)
    for (let x = 0; x < ITEM; x++) {
      if (!inEllipse(x, y, 10.5, 18.4, 7.6, 1.9)) continue;
      const top = !inEllipse(x, y - 1, 10.5, 18.4, 7.6, 1.9);
      p.set(x, y, top ? 'g' : x < 8 ? 'G' : x > 14 ? 'y' : 'Y');
    }
  // свеча
  for (let y = 8; y <= 17; y++)
    for (let x = 7; x <= 13; x++) {
      const stripe = (((y + x * 0.8) % 5) + 5) % 5 < 1.7;
      const tone = x === 7 ? 0 : x === 8 ? 1 : x <= 11 ? 2 : x === 12 ? 3 : 4;
      p.set(x, y, stripe ? ['P', 'R', 'R', 'r', 'q'][tone] : ['h', 'l', 'm', 'd', 'D'][tone]);
    }
  // подтаявший верх и потёки воска
  p.rect(7, 8, 7, 1, 'l');
  p.set(9, 8, 'd').set(10, 8, 'd').set(11, 8, 'd').set(12, 8, 'm');
  p.dots([[8, 9], [8, 10], [8, 11], [12, 9], [12, 10]], 'h');
  p.set(8, 12, 'l').set(12, 11, 'l');
  // остролист с ягодками у основания
  const leaf = (x: number, y: number) => inEllipse(x, y, 4.6, 16.7, 2.8, 1.2) || inEllipse(x, y, 16.4, 16.7, 2.8, 1.2);
  for (let y = 15; y <= 18; y++)
    for (let x = 1; x <= 20; x++) if (leaf(x, y)) p.set(x, y, leaf(x, y - 1) ? 'v' : 'V');
  p.dots([[6, 16], [14, 16]], 'B');
  p.dots([[6, 15], [15, 16]], 'b');
  const rows = p.outline('o');
  // фитилёк и огонёк поверх контура — пламя без обводки, оно светится
  rows.set(10, 7, 'k');
  const flame: [number, number, string][] = [
    [10, 1, 'O'],
    [10, 2, 'O'],
    [9, 3, 'O'],
    [10, 3, 'Y'],
    [11, 3, 'O'],
    [9, 4, 'O'],
    [10, 4, 'W'],
    [11, 4, 'Y'],
    [9, 5, 'O'],
    [10, 5, 'W'],
    [11, 5, 'O'],
    [10, 6, 'F'],
  ];
  for (const [x, y, c] of flame) rows.set(x, y, c);
  return { rows: rows.rows(), flame: [10.5, 4] };
}
const CANDLE_PAL: Palette = {
  o: '#2a1508',
  h: '#ffffff',
  l: '#fff6e0',
  m: '#f3e3c0',
  d: '#d9c193',
  D: '#a8895a',
  P: '#ff8a8a',
  R: '#e8384f',
  r: '#b4223a',
  q: '#7d1230',
  g: '#fff4c2',
  G: '#ffd257',
  Y: '#e0a030',
  y: '#9a6010',
  v: '#4cc574',
  V: '#1f7a40',
  B: '#ff4d5e',
  b: '#ffb0b8',
  k: '#3a2410',
  O: '#ff9a2a',
  F: '#ff6a1a',
  W: '#ffffff',
};

/** Золотой колокольчик с красным бантом. */
function bell(): string[] {
  const p = new Painter(ITEM, ITEM);
  const cx = 10.5;
  const hw: Record<number, number> = { 4: 2.4, 5: 3.4, 6: 4, 7: 4.3, 8: 4.5, 9: 4.7, 10: 4.9, 11: 5.2, 12: 5.5, 13: 5.9, 14: 6.4, 15: 7.1, 16: 7.9, 17: 7.9 };
  for (let y = 4; y <= 17; y++)
    for (let x = 0; x < ITEM; x++) {
      const u = (x + 0.5 - cx) / hw[y];
      if (Math.abs(u) > 1) continue;
      let c = u < -0.78 ? 'm' : u < -0.38 ? 'h' : u < 0.1 ? 'l' : u < 0.55 ? 'm' : u < 0.85 ? 'd' : 'D';
      if (y === 4) c = u < 0 ? 'l' : 'm';
      if (y === 15) c = u < -0.4 ? 'm' : 'd';
      if (y === 16) c = u < -0.5 ? 'h' : u < 0.4 ? 'l' : 'm';
      if (y === 17) c = u < 0.3 ? 'd' : 'D';
      p.set(x, y, c);
    }
  // гравировка — поясок из точек
  for (let x = 5; x <= 15; x += 2) if (p.get(x, 12) !== '.') p.set(x, 12, 'd');
  // язычок
  shadeSphere(p, 10.5, 18.9, 1.6, { e: 'l', h: 'l', l: 'm', m: 'm', d: 'd', D: 'D' });
  // блик
  p.set(7, 7, 'e').set(7, 8, 'e').set(6, 14, 'e');
  // бант
  const loops = (x: number, y: number) => inEllipse(x, y, 7, 2.6, 2.6, 1.7) || inEllipse(x, y, 14, 2.6, 2.6, 1.7);
  for (let y = 0; y <= 5; y++)
    for (let x = 3; x <= 18; x++) if (loops(x, y)) p.set(x, y, loops(x, y - 1) ? (loops(x, y + 1) ? 'R' : 'r') : 'P');
  p.rect(9, 1, 3, 3, 'R');
  p.set(9, 1, 'P').set(11, 3, 'r');
  p.dots([[8, 4], [12, 4]], 'r');
  return p.outline('o').rows();
}
const BELL_PAL: Palette = {
  o: '#3a2004',
  D: '#7a4806',
  d: '#b8760e',
  m: '#eaa81c',
  l: '#ffd257',
  h: '#fff0a0',
  e: '#ffffff',
  P: '#ff8a8a',
  R: '#e8384f',
  r: '#a8182f',
};

/** Леденец-трость в косую красно-белую полоску. */
function candyCane(): string[] {
  const p = new Painter(ITEM, ITEM);
  // ось трости: вверх по прямой, крючок полукругом, кончик вниз
  const pts: [number, number][] = [];
  const cx = 10.5;
  const cy = 7.4;
  const R = 3.6;
  pts.push([14.1, 19.2], [14.1, cy]);
  for (let i = 1; i <= 16; i++) {
    const a = (Math.PI * i) / 16;
    pts.push([cx + R * Math.cos(a), cy - R * Math.sin(a)]);
  }
  pts.push([cx - R, 10.6]);
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const W = 1.85;
  for (let y = 0; y < ITEM; y++)
    for (let x = 0; x < ITEM; x++) {
      let best = Infinity;
      let s = 0;
      let qx = 0;
      let qy = 0;
      let tx = 0;
      let ty = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const d = segDist(x, y, a, b);
        if (d < best) {
          best = d;
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const t = Math.max(0, Math.min(1, ((x + 0.5 - a[0]) * (b[0] - a[0]) + (y + 0.5 - a[1]) * (b[1] - a[1])) / (len * len)));
          s = lens[i - 1] + t * len;
          qx = a[0] + t * (b[0] - a[0]);
          qy = a[1] + t * (b[1] - a[1]);
          tx = (b[0] - a[0]) / len;
          ty = (b[1] - a[1]) / len;
        }
      }
      if (best > W) continue;
      const vx = (x + 0.5 - qx) / W;
      const vy = (y + 0.5 - qy) / W;
      const light = -(vx * 0.6 + vy * 0.8);
      const perp = tx * vy - ty * vx;
      const red = Math.floor((s + perp * 1.5) / 2.1) % 2 === 0;
      const k = light > 0.45 ? 0 : light > -0.35 ? 1 : 2;
      p.set(x, y, (red ? ['P', 'R', 'r'] : ['W', 'w', 's'])[k]);
    }
  // блик вдоль трости
  p.dots([[13, 12], [13, 14], [13, 16], [8, 5], [9, 4]], 'e');
  return p.outline('o').rows();
}
const CANE_PAL: Palette = {
  o: '#3d0817',
  P: '#ff7a80',
  R: '#e8384f',
  r: '#a8182f',
  W: '#ffffff',
  w: '#f1e6ea',
  s: '#c9b4bd',
  e: '#ffffff',
};

/** Носок для подарков: красный, с белой опушкой, зелёными пяткой и мыском и золотой звёздочкой. */
function stocking(): string[] {
  const p = new Painter(ITEM, ITEM);
  const leg = (x: number, y: number) => x >= 9 && x <= 15 && y >= 6 && y <= 14;
  const foot = (x: number, y: number) => inEllipse(x, y, 9.5, 15.8, 7, 3.4) || inEllipse(x, y, 13.4, 15.2, 3, 3.6);
  const all = (x: number, y: number) => leg(x, y) || foot(x, y);
  const heel = (x: number, y: number) => (x - 13.2) ** 2 / 9 + (y - 17.2) ** 2 / 5 <= 1 && x >= 12;
  const toe = (x: number) => x <= 5;
  shadeShape(p, all, { h: 'l', l: 'l', m: 'm', d: 'd', D: 'D' });
  p.recolor((x, y, c) => (heel(x, y) || toe(x) ? { l: 'V', m: 'v', d: 'u', D: 'U' }[c] : undefined));
  // шовчики по краю зелёных вставок
  p.recolor((x, y, c) => (c === 'm' && (heel(x + 1, y) || heel(x, y + 1) || toe(x - 1)) ? 'd' : undefined));
  // звёздочка
  p.dots([[12, 8], [11, 9], [12, 9], [13, 9], [12, 10]], 'G');
  p.dots([[11, 11], [13, 11]], 'Y');
  p.set(12, 9, 'g');
  // пушистая опушка
  for (let y = 2; y <= 6; y++)
    for (let x = 8; x <= 16; x++) {
      let c = 'W';
      if (y === 6 || x === 16) c = 's';
      else if (y === 5 || x === 15) c = 'w';
      if (x === 8 && y < 6) c = 'w';
      p.set(x, y, c);
    }
  p.dots([[9, 7], [12, 7], [14, 7]], 's');
  p.dots([[9, 3], [11, 2], [13, 4]], 'f');
  // петелька, чтобы повесить
  p.dots([[16, 1], [17, 1], [18, 2], [18, 3]], 'Y');
  return p.outline('o').rows();
}
const STOCKING_PAL: Palette = {
  o: '#2e0610',
  D: '#6e0c1e',
  d: '#a8182f',
  m: '#d92f44',
  l: '#ff7a80',
  v: '#2eae5c',
  V: '#6ddf8c',
  u: '#1a7d45',
  U: '#0f5232',
  W: '#ffffff',
  w: '#e6edff',
  s: '#a9b9e4',
  f: '#c8d4f2',
  G: '#ffd257',
  g: '#fff4c2',
  Y: '#c98a1e',
};

/** Имбирный пряник с глазурью и пуговками-драже. */
function gingerbread(): string[] {
  const p = new Painter(ITEM, ITEM);
  const head = (x: number, y: number) => inEllipse(x, y, 10.5, 4.7, 3.7, 3.5);
  const body = (x: number, y: number) => inEllipse(x, y, 10.5, 12, 4.3, 4.6);
  const armL = (x: number, y: number) => segDist(x, y, [8, 9.6], [3.2, 11.6]) <= 1.75;
  const armR = (x: number, y: number) => segDist(x, y, [13, 9.6], [17.8, 11.6]) <= 1.75;
  const legL = (x: number, y: number) => segDist(x, y, [8.6, 14.5], [5.8, 18.6]) <= 1.85;
  const legR = (x: number, y: number) => segDist(x, y, [12.4, 14.5], [15.2, 18.6]) <= 1.85;
  const all = (x: number, y: number) => head(x, y) || body(x, y) || armL(x, y) || armR(x, y) || legL(x, y) || legR(x, y);
  shadeShape(p, all, { h: 'h', l: 'l', m: 'm', d: 'd', D: 'D' });
  // глазурь на запястьях и щиколотках — волной
  for (let y = 0; y < ITEM; y++)
    for (let x = 0; x < ITEM; x++) {
      if (armL(x, y) && x === 4) p.set(x, y, 'W');
      if (armR(x, y) && x === 16) p.set(x, y, 'W');
      if ((legL(x, y) || legR(x, y)) && y === 17) p.set(x, y, 'W');
    }
  // лицо: глазки, щёчки, улыбка
  p.dots([[9, 4], [12, 4]], 'k');
  p.dots([[8, 6], [13, 6]], 'c');
  p.dots([[9, 6], [10, 7], [11, 7], [12, 6]], 'W');
  // пуговки-драже
  p.set(10, 10, 'R').set(10, 12, 'V').set(10, 14, 'R');
  p.set(11, 10, 'r').set(11, 12, 'v').set(11, 14, 'r');
  return p.outline('o').rows();
}
const GINGER_PAL: Palette = {
  o: '#2a1206',
  D: '#5e2e10',
  d: '#8a4a1c',
  m: '#b8692c',
  l: '#d98c45',
  h: '#f0b070',
  W: '#ffffff',
  k: '#2a1206',
  c: '#e8706a',
  R: '#ff4d5e',
  r: '#b4223a',
  V: '#5bf08a',
  v: '#1f9a50',
};

export type MemoryItem = { name: string; rows: string[]; pal: Palette; tint: number; flame?: [number, number] };

const candleArt = candle();

/** Все предметы: при pairs < 8 берутся случайные. */
export const ITEMS: MemoryItem[] = [
  { name: 'ёлочный шар', rows: bauble(), pal: BAUBLE_PAL, tint: 0xff7ac0 },
  { name: 'варежка', rows: mitten(), pal: MITTEN_PAL, tint: 0x6cb8ff },
  { name: 'подарок', rows: gift(), pal: GIFT_PAL, tint: 0x5bf08a },
  { name: 'свеча', rows: candleArt.rows, pal: CANDLE_PAL, tint: 0xffb040, flame: candleArt.flame },
  { name: 'колокольчик', rows: bell(), pal: BELL_PAL, tint: 0xffd257 },
  { name: 'леденец', rows: candyCane(), pal: CANE_PAL, tint: 0xff5a6a },
  { name: 'носок', rows: stocking(), pal: STOCKING_PAL, tint: 0xff6a7a },
  { name: 'пряник', rows: gingerbread(), pal: GINGER_PAL, tint: 0xf0a050 },
];

/** Перекрасить палитру целиком в один цвет — для вспышки. */
export function solidPal(pal: Palette, color = '#ffffff'): Palette {
  return Object.fromEntries(Object.keys(pal).map((k) => [k, color]));
}

// ---------- карточки ----------

/** Скруглённый прямоугольник карточки: срезаны по два пикселя в углах. */
function cardShape(x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= CW || y >= CH) return false;
  const cx = Math.min(x, CW - 1 - x);
  const cy = Math.min(y, CH - 1 - y);
  return !((cx === 0 && cy <= 1) || (cy === 0 && cx <= 1));
}

function cardCanvas(paint: (px: (x: number, y: number, c: string) => void) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CW;
  c.height = CH;
  const ctx = c.getContext('2d')!;
  paint((x, y, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  });
  return c;
}

/** Расстояние «по слоям» от края карточки (0 — контур). */
function depth(x: number, y: number): number {
  let d = 0;
  while (d < 6) {
    let ok = true;
    for (const [dx, dy] of [
      [d + 1, 0],
      [-d - 1, 0],
      [0, d + 1],
      [0, -d - 1],
    ])
      if (!cardShape(x + dx, y + dy)) ok = false;
    if (!ok) break;
    d++;
  }
  return d;
}

/** Пиксельная снежинка с ветками: точки относительно центра. */
function snowflake(R: number): { pts: [number, number][]; tips: [number, number][] } {
  const pts: [number, number][] = [];
  const tips: [number, number][] = [];
  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dy] of dirs) {
    for (let i = 1; i <= R; i++) pts.push([dx * i, dy * i]);
    tips.push([dx * R, dy * R]);
    // веточки «ёлочкой» на двух третях луча
    const b = Math.round(R * 0.6);
    pts.push([dx * b + dy, dy * b + dx], [dx * b - dy, dy * b - dx]);
    pts.push([dx * (b + 1) + dy * 2, dy * (b + 1) + dx * 2], [dx * (b + 1) - dy * 2, dy * (b + 1) - dx * 2]);
  }
  // короткие диагональные лучи
  const D = Math.round(R * 0.55);
  for (const [sx, sy] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    for (let i = 1; i <= D; i++) pts.push([sx * i, sy * i]);
    tips.push([sx * D, sy * D]);
  }
  return { pts, tips };
}

/** Рубашка: тёмно-синее поле в ромбик, белая окантовка, в центре — большая снежинка. */
export function backTexture(): Texture {
  const cx = (CW - 1) / 2;
  const cy = (CH - 1) / 2;
  const flake = snowflake(6);
  const flakeSet = new Set(flake.pts.map(([x, y]) => `${cx + x},${cy + y}`));
  const tipSet = new Set(flake.tips.map(([x, y]) => `${cx + x},${cy + y}`));
  return canvasTexture(
    cardCanvas((px) => {
      for (let y = 0; y < CH; y++)
        for (let x = 0; x < CW; x++) {
          if (!cardShape(x, y)) continue;
          const d = depth(x, y);
          let c: string;
          if (d === 0) c = INK;
          else if (d === 1) c = x + y < (CW + CH) / 2 - 2 ? '#ffffff' : '#c8d4f2';
          else if (d === 2) c = '#1a2c66';
          else {
            // ромбическая сетка с точками-снежинками на пересечениях
            const u = (((x - cx) + (y - cy)) % 6 + 6) % 6;
            const v = (((x - cx) - (y - cy)) % 6 + 6) % 6;
            c = (x + y) % 2 ? '#22408a' : '#203c84';
            if (u === 0 || v === 0) c = '#2d55a8';
            if (u === 0 && v === 0) c = '#7fa6ee';
            if (d === 3) c = '#173070';
          }
          // уголки окантовки — золотые точки
          if (d === 3 && (Math.abs(x - cx) > cx - 4 && Math.abs(y - cy) > cy - 4)) c = '#ffd257';
          px(x, y, c);
        }
      // тёмный ореол вокруг снежинки, чтобы она читалась поверх сетки
      for (const key of flakeSet) {
        const [fx, fy] = key.split(',').map(Number);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          if (!flakeSet.has(`${fx + dx},${fy + dy}`)) px(fx + dx, fy + dy, '#152a64');
      }
      for (const key of flakeSet) {
        const [fx, fy] = key.split(',').map(Number);
        const r = Math.hypot(fx - cx, fy - cy);
        px(fx, fy, r < 2.5 ? '#ffffff' : r < 4.5 ? '#e6f0ff' : '#b8d2ff');
      }
      for (const key of tipSet) {
        const [fx, fy] = key.split(',').map(Number);
        px(fx, fy, '#ffffff');
      }
      px(cx, cy, '#ffffff');
      // маленькие снежинки-крестики сверху и снизу
      for (const [sx, sy] of [
        [cx, 5],
        [cx, CH - 6],
      ]) {
        px(sx, sy, '#ffffff');
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          px(sx + dx, sy + dy, '#9fc0f4');
      }
    }),
  );
}

/** Лицевая сторона: тёплая бумага с золотой рамкой и веточками по углам. */
export function faceTexture(): Texture {
  const rand = rng(41);
  return canvasTexture(
    cardCanvas((px) => {
      for (let y = 0; y < CH; y++)
        for (let x = 0; x < CW; x++) {
          if (!cardShape(x, y)) continue;
          const d = depth(x, y);
          let c: string;
          if (d === 0) c = INK;
          else if (d === 1) c = x + y < (CW + CH) / 2 - 2 ? '#ffe9a8' : '#d9a441';
          else if (d === 2) c = '#fff6e0';
          else if (d === 3) c = (x + y) % 2 ? '#e8c98a' : '#fff6e0';
          else {
            // бумага: светлее к середине, чуть зернистая
            const r = Math.hypot((x - (CW - 1) / 2) / CW, (y - (CH - 1) / 2) / CH);
            c = r > 0.36 ? '#f6e6c4' : r > 0.26 ? '#fbeed2' : '#fff6e0';
            if (rand() < 0.06) c = '#f1dfb8';
          }
          px(x, y, c);
        }
      // веточки остролиста в углах
      for (const [x, y, sx, sy] of [
        [4, 4, 1, 1],
        [CW - 5, 4, -1, 1],
        [4, CH - 5, 1, -1],
        [CW - 5, CH - 5, -1, -1],
      ]) {
        px(x + sx, y, '#2eae5c');
        px(x, y + sy, '#2eae5c');
        px(x + sx * 2, y, '#1f7a40');
        px(x, y + sy * 2, '#1f7a40');
        px(x, y, '#e8384f');
      }
    }),
  );
}

/** Белый силуэт карточки — вспышка при совпадении и тень под ней. */
export function solidCardTexture(color: string): Texture {
  return canvasTexture(
    cardCanvas((px) => {
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (cardShape(x, y)) px(x, y, color);
    }),
  );
}

/** Золотая рамка-сияние вокруг найденной пары (на 2 пикселя шире карточки). */
export function matchedFrameTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = CW + 4;
  c.height = CH + 4;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < CH + 4; y++)
    for (let x = 0; x < CW + 4; x++) {
      const inner = cardShape(x - 2, y - 2);
      if (inner) continue;
      const near = cardShape(x - 1, y - 2) || cardShape(x - 3, y - 2) || cardShape(x - 2, y - 1) || cardShape(x - 2, y - 3);
      const near2 = !near && (cardShape(x, y - 2) || cardShape(x - 4, y - 2) || cardShape(x - 2, y) || cardShape(x - 2, y - 4));
      if (!near && !near2) continue;
      ctx.fillStyle = near ? '#ffe58a' : 'rgba(255, 210, 87, 0.45)';
      ctx.fillRect(x, y, 1, 1);
    }
  return canvasTexture(c);
}

// ---------- доска ----------

/** Рамка доски: снаружи b пикселей дерева, сверху снежная шапка cap, снизу сосульки. */
export const BOARD = { b: 5, pad: 5, cap: 4, icicles: 6 };

/** Доска под карточки: деревянная рамка со снегом, внутри — тёмно-синее сукно со звёздочками. */
export function boardTexture(iw: number, ih: number): Texture {
  const { b, pad, cap, icicles } = BOARD;
  const W = iw + (b + pad) * 2;
  const fh = ih + (b + pad) * 2;
  const H = fh + cap + icicles;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, col: string, w = 1, h = 1) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  };
  const top = cap;
  const rand = rng(31);
  // дерево с прожилками
  px(0, top, INK, W, fh);
  px(1, top + 1, '#6b3e22', W - 2, fh - 2);
  for (let i = 0; i < W * 2; i++) px(1 + Math.floor(rand() * (W - 2)), top + 1 + Math.floor(rand() * (fh - 2)), rand() > 0.5 ? '#7d4a29' : '#5a331c', 1 + Math.floor(rand() * 3), 1);
  px(1, top + 1, '#9a6038', W - 2, 1);
  px(1, top + 1, '#9a6038', 1, fh - 2);
  px(1, top + fh - 2, '#40250f', W - 2, 1);
  px(W - 2, top + 1, '#40250f', 1, fh - 2);
  // сукно
  const fx = b - 1;
  const fy = top + b - 1;
  const fw = iw + pad * 2 + 2;
  const fhh = ih + pad * 2 + 2;
  px(fx, fy, INK, fw, fhh);
  for (let y = 1; y < fhh - 1; y++)
    for (let x = 1; x < fw - 1; x++) {
      let col = (x + y) % 2 ? '#0e1640' : '#0c133a';
      if (y === 1 || x === 1) col = '#060a24';
      else if (y === 2 || x === 2) col = '#0a1034';
      px(fx + x, fy + y, col);
    }
  // россыпь звёздочек по сукну
  const sr = rng(9);
  for (let i = 0; i < (fw * fhh) / 70; i++) {
    const x = fx + 3 + Math.floor(sr() * (fw - 5));
    const y = fy + 3 + Math.floor(sr() * (fhh - 5));
    px(x, y, sr() > 0.7 ? '#4a5fa8' : '#26346e');
  }
  // снежная шапка
  for (let x = 0; x < W; x++) {
    const hump = Math.round(1.5 + Math.sin(x * 0.19) * 1.2 + Math.sin(x * 0.06 + 2) * 1.1);
    const drip = x > 2 && x < W - 3 ? Math.max(0, Math.round(Math.sin(x * 0.47) * 2.2 + Math.sin(x * 0.13) * 1.3)) : 0;
    const y0 = top - hump;
    const y1 = top + 2 + drip;
    px(x, y0 - 1, INK);
    for (let y = y0; y <= y1; y++) px(x, y, y === y0 ? '#ffffff' : y > y1 - 1 ? '#b9c6e6' : '#eef3ff');
    px(x, y1 + 1, INK);
  }
  // сосульки
  const ir = rng(13);
  for (let x = 3; x < W - 3; x += 2 + Math.floor(ir() * 4)) {
    const len = 1 + Math.floor(ir() * (icicles - 1));
    const y = top + fh;
    for (let i = 0; i < len; i++) px(x, y + i, i === len - 1 ? '#8fb4e8' : '#d8ecff');
    px(x + 1, y, '#9fc4f0');
  }
  return canvasTexture(c);
}
