// Арт для игры «Повтори мелодию»: нарядная ёлка, колокольчики, звезда на макушке, сугроб с подарками.
import type { Texture } from 'pixi.js';
import { Painter } from '../painter';
import { artToCanvas, canvasTexture, rng, type Palette } from '../pixel';

/** Колокольчик — 15×18, крючок посередине сверху (7, 0). */
export const BELL_W = 15;
export const BELL_H = 18;

/** Колокольчики слева направо — от низкой ноты к высокой, цвета радугой. */
export const BELLS: { name: string; tint: number; pal: Palette }[] = [
  {
    name: 'красный',
    tint: 0xff5a5a,
    pal: { D: '#6e0f1e', d: '#a8182e', m: '#de3045', l: '#ff6b70', h: '#ffb3ae' },
  },
  {
    name: 'золотой',
    tint: 0xffc23d,
    pal: { D: '#7a4206', d: '#b8700c', m: '#eba51c', l: '#ffd45a', h: '#fff1b8' },
  },
  {
    name: 'зелёный',
    tint: 0x55e88a,
    pal: { D: '#0b4426', d: '#16703c', m: '#28a457', l: '#5ed98a', h: '#c4ffd6' },
  },
  {
    name: 'голубой',
    tint: 0x5fc0ff,
    pal: { D: '#0e2f6e', d: '#1a52a8', m: '#2f82de', l: '#6ec0ff', h: '#d2efff' },
  },
  {
    name: 'сиреневый',
    tint: 0xc77dff,
    pal: { D: '#3a1265', d: '#5e2499', m: '#8a42d0', l: '#ba7dff', h: '#ecd6ff' },
  },
];

/** Общие цвета колокольчика: контур, бант, язычок, блик. */
const BELL_COMMON: Palette = { o: '#1a1626', e: '#ffffff', b: '#ffe27a', B: '#c98a1e', r: '#e8344a', R: '#8f1428', c: '#3a2a20', C: '#8a6a40' };

export function bellPalette(i: number): Palette {
  return { ...BELL_COMMON, ...BELLS[i].pal };
}

/** Белый силуэт колокольчика — вспышка, когда он звенит. */
export const BELL_WHITE: Palette = Object.fromEntries('oebBrRcCDdmlh'.split('').map((k) => [k, '#ffffff']));

/** Колокольчик: купол, расширяется к юбке, по краю — ободок, снизу язычок, сверху бант. */
export function bellArt(): string[] {
  const p = new Painter(BELL_W, BELL_H);
  const cx = BELL_W / 2;
  // половина ширины купола по рядам (от верха купола)
  const prof = [1.6, 3.1, 3.9, 4.3, 4.6, 4.9, 5.3, 5.9, 6.6, 7.3];
  const top = 5;
  prof.forEach((hw, j) => {
    const y = top + j;
    for (let x = 0; x < BELL_W; x++) {
      const u = (x + 0.5 - cx) / hw;
      if (Math.abs(u) > 1) continue;
      let c = u < -0.72 ? 'm' : u < -0.38 ? 'l' : u < 0.2 ? 'm' : u < 0.62 ? 'd' : 'D';
      if (j === 0) c = u < 0.1 ? 'l' : 'm';
      // ободок юбки: светлая полоса и тень под ней
      if (j === prof.length - 2) c = u < -0.3 ? 'h' : u < 0.4 ? 'l' : 'm';
      if (j === prof.length - 1) c = u < 0.3 ? 'd' : 'D';
      p.set(x, y, c);
    }
  });
  // вертикальный блик слева и искорка
  p.dots([[5, 7], [5, 8], [4, 9], [4, 10], [4, 11]], 'h');
  p.set(5, 7, 'e');
  // поясок посередине купола
  for (let x = 0; x < BELL_W; x++) if (p.get(x, 10) !== '.' && x > 3 && x < 11) p.set(x, 10, x < 7 ? 'l' : 'd');
  // язычок под юбкой
  p.rect(7, 15, 1, 1, 'C').rect(6, 16, 3, 1, 'c').set(7, 16, 'C');
  p.outline('o');
  // бант поверх контура: две петли и хвостики
  p.dots([[3, 1], [4, 1], [2, 2], [5, 2], [3, 3], [4, 3]], 'r');
  p.dots([[10, 1], [11, 1], [9, 2], [12, 2], [10, 3], [11, 3]], 'r');
  p.dots([[3, 2], [4, 2], [10, 2], [11, 2]], 'R');
  p.dots([[6, 2], [7, 2], [8, 2], [7, 1], [7, 3]], 'r');
  p.set(7, 2, 'R');
  p.dots([[6, 4], [8, 4]], 'R');
  p.set(7, 0, 'b').set(7, 4, 'b');
  return p.outline('o').rows();
}

/** Звезда на макушке, 15×15. */
export function starArt(): string[] {
  const p = new Painter(15, 15);
  const cx = 7.5;
  const cy = 8;
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 3 : 7.2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  for (let y = 0; y < 15; y++)
    for (let x = 0; x < 15; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (!inside) continue;
      // каждый луч: светлая и тёмная половинки — звезда кажется гранёной
      const a = Math.atan2(py - cy, px - cx) + Math.PI / 2;
      const sector = ((a / (Math.PI / 5)) % 2 + 2) % 2;
      p.set(x, y, Math.hypot(px - cx, py - cy) < 1.6 ? 'e' : sector < 1 ? 'l' : 'd');
    }
  p.dots([[6, 6], [7, 5]], 'h');
  return p.outline('o').rows();
}
export const STAR_PAL: Palette = { o: '#5a2a04', d: '#e09a1a', l: '#ffd84a', h: '#fff6c8', e: '#ffffff' };

/** Нотка ♪ — улетает от колокольчика, 6×8. */
export const NOTE = ['...##.', '...#.#', '...#..', '...#..', '.###..', '####..', '.##...', '......'];
export const NOTE_PAL: Palette = { '#': '#ffffff' };

/** Двойная нотка ♫, 7×8. */
export const NOTE2 = ['.#####.', '.#...#.', '.#...#.', '.#...#.', '##..##.', '##..##.', '.....#.', '.......'];

/** Кружок прогресса над нотами, 7×7: пустой и полный. */
export const DOT_EMPTY = ['..ooo..', '.o...o.', 'o.....o', 'o.....o', 'o.....o', '.o...o.', '..ooo..'];
export const DOT_FULL = ['..ooo..', '.ohhmo.', 'ohhmmmo', 'ohmmmdo', 'ommmddo', '.omddo.', '..ooo..'];

export type TreeGeom = {
  /** Ширина и высота холста ёлки, центр по x. */
  w: number;
  h: number;
  cx: number;
  /** Где начинается крона (верх), где кончается крона и где низ ствола. */
  top: number;
  crownBottom: number;
  /** Полуширина кроны на высоте y (по силуэту, без веточек). */
  half: (y: number) => number;
};

const TREE_PAL: Palette = {
  o: '#08180f',
  D: '#0d3220',
  d: '#144a2d',
  m: '#1d6339',
  l: '#2a8049',
  h: '#45a462',
  S: '#ffffff',
  s: '#e6edff',
  q: '#a9b8e2',
  t: '#5a331c',
  T: '#3a1f10',
  y: '#7d4a29',
  // игрушки
  G: '#ffd257',
  g: '#c9861f',
  r: '#ff4f5e',
  R: '#a3182c',
  a: '#cfe2ff',
  A: '#7f9bd0',
  // мишура
  x: '#f2f6ff',
  X: '#b7c6ea',
};

/**
 * Ёлка ярусами: по нижнему краю каждого яруса свисают лапы со снегом, свет луны слева.
 * Рисуется снизу вверх, чтобы верхний ярус лежал на нижнем.
 */
export function treeArt(w: number, h: number): { rows: string[]; geom: TreeGeom } {
  const p = new Painter(w, h);
  const cx = w / 2;
  const top = 2;
  const trunkH = 9;
  const crownBottom = h - trunkH;
  const CH = crownBottom - top;
  const tiers = 5;
  const half = (y: number) => Math.max(0, ((y - top) / CH) * (w / 2 - 2));
  const rand = rng(41);

  // ствол
  for (let y = crownBottom - 4; y < h; y++)
    for (let x = Math.floor(cx - 4); x < Math.ceil(cx + 4); x++) {
      const u = x + 0.5 - cx;
      p.set(x, y, u < -2 ? 'y' : u < 2 ? 't' : 'T');
    }

  for (let i = tiers - 1; i >= 0; i--) {
    const yB = top + (CH * (i + 1)) / tiers;
    const yT = i === 0 ? top : yB - CH * 0.36;
    const hwB = half(yB) + 5;
    // верх яруса не шире силуэта — иначе у ёлки «плоская макушка»
    const hwT = i === 0 ? 0 : Math.min(hwB * 0.3, half(yT));
    // нижний край яруса — лапы зубчиками, к краям чуть приподнимаются
    const tipW = 5 + (i > 2 ? 1 : 0);
    const edge = (x: number) => {
      const dx = Math.abs(x + 0.5 - cx);
      const k = ((x + i * 2) % tipW) / tipW;
      const saw = k < 0.5 ? k * 2 : 2 - k * 2;
      // к краям лапы опускаются под тяжестью снега
      return yB + 1.5 * saw + (dx / hwB) * (dx / hwB) * 3 - 2;
    };
    for (let y = Math.floor(yT); y <= Math.ceil(yB + 2); y++)
      for (let x = 0; x < w; x++) {
        const py = y + 0.5;
        const t = Math.min(1, Math.max(0, (py - yT) / (yB - yT)));
        // слегка вогнутый силуэт яруса
        const hw = hwT + (hwB - hwT) * Math.pow(t, 1.35);
        const dx = x + 0.5 - cx;
        if (Math.abs(dx) > hw || py < yT || py > edge(x)) continue;
        const u = dx / Math.max(hw, 0.5);
        let c = u < -0.6 ? 'l' : u < -0.15 ? 'm' : u < 0.45 ? 'd' : 'D';
        // хвоя: косые штрихи светлее и темнее
        if ((x * 2 + y * 3) % 7 === 0 && c !== 'l') c = c === 'D' ? 'd' : c === 'd' ? 'm' : 'l';
        else if ((x * 3 - y * 2 + 70) % 9 === 0) c = c === 'l' ? 'm' : c === 'm' ? 'd' : 'D';
        if (u < -0.75 && (x + y) % 3 === 0) c = 'h';
        // тень под вышележащим ярусом
        if (i > 0 && t < 0.18) c = c === 'l' || c === 'h' ? 'm' : 'D';
        p.set(x, y, c);
      }
    // снег на лапах: полоса вдоль нижнего края, толще посередине, слева светлее
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - cx;
      if (Math.abs(dx) > hwB - 0.5) continue;
      const e = Math.floor(edge(x));
      if (p.get(x, e) === '.' && p.get(x, e - 1) === '.') continue;
      // снег клочками: местами лапа голая, местами шапка потолще
      const patch = Math.sin(x * 0.55 + i * 2.1) + Math.sin(x * 0.23 + i) * 0.8;
      if (patch < -0.9) continue;
      const thick = 1 + (patch > 0.2 ? 1 : 0) + (patch > 1.1 && rand() < 0.6 ? 1 : 0);
      for (let k = 0; k < thick; k++) {
        const yy = e - 1 - k;
        if (p.get(x, yy) === '.') continue;
        p.set(x, yy, k === thick - 1 ? (dx < 0 ? 'S' : 's') : dx < 0 ? 's' : 'q');
      }
      if (p.get(x, e) !== '.') p.set(x, e, 'q');
    }
    // пара снежных шапок на лапах повыше
    for (let n = 0; n < 3 + i; n++) {
      const x = Math.round(cx + (rand() * 2 - 1) * hwB * 0.7);
      const y = Math.round(yT + (yB - yT) * (0.45 + rand() * 0.3));
      if (p.get(x, y) === '.' || p.get(x - 1, y) === '.' || p.get(x + 1, y) === '.') continue;
      p.set(x - 1, y, 's').set(x, y, 'S').set(x + 1, y, x < cx ? 's' : 'q').set(x, y + 1, 'q');
    }
  }

  // мелкие игрушки: шарики и сосульки — неподвижный декор между лампочками
  const toys: [string, string][] = [
    ['G', 'g'],
    ['r', 'R'],
    ['a', 'A'],
  ];
  for (let n = 0; n < Math.round(CH / 9); n++) {
    const y = Math.round(top + 10 + rand() * (CH - 16));
    const hw = half(y) - 4;
    if (hw < 3) continue;
    const x = Math.round(cx + (rand() * 2 - 1) * hw);
    const [hi, lo] = toys[n % toys.length];
    if (p.get(x, y) === '.' || p.get(x + 1, y + 1) === '.') continue;
    p.set(x, y, hi).set(x + 1, y, hi).set(x, y + 1, hi).set(x + 1, y + 1, lo);
    p.set(x, y - 1, 'X');
  }

  const rows = p.outline('o');
  return { rows: rows.rows(), geom: { w, h, cx, top, crownBottom, half } };
}

export function treeTexture(w: number, h: number): { tex: Texture; geom: TreeGeom } {
  const { rows, geom } = treeArt(w, h);
  return { tex: canvasTexture(artToCanvas(rows, TREE_PAL)), geom };
}

/**
 * Сугроб перед ёлкой: снежный холм во всю ширину с искорками, на нём подарки.
 * cx — где стоит ствол; подарки по бокам от него.
 */
export function groundTexture(w: number, h: number, cx: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, col: string, ww = 1, hh = 1) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, ww, hh);
  };
  const ridge = (x: number) => Math.round(5 + Math.sin(x * 0.045 + 0.7) * 2.5 + Math.sin(x * 0.13) * 1.2 + (Math.abs(x - cx) < 14 ? -2 : 0));
  for (let x = 0; x < w; x++) {
    const top = ridge(x);
    for (let y = top; y < h; y++) {
      const d = y - top;
      px(x, y, d === 0 ? '#ffffff' : d < 3 ? '#eef3ff' : (x + y) % 2 === 0 && d < 7 ? '#dfe7fb' : d > 14 && (x + y) % 2 === 0 ? '#b9c6e6' : '#cdd8f3');
    }
    px(x, top - 1, '#8696c8');
  }
  // голубые тени и искорки на снегу
  const rand = rng(7);
  for (let i = 0; i < w / 3; i++) px(Math.floor(rand() * w), ridge(0) + 4 + Math.floor(rand() * (h - 8)), rand() > 0.6 ? '#ffffff' : '#a9b8e2');

  // подарки: коробка, лента крест-накрест, бант
  const gift = (x: number, bw: number, bh: number, box: [string, string, string], rib: [string, string]) => {
    const y = ridge(x + bw / 2) + 3 - bh;
    px(x - 1, y - 1, '#1a1626', bw + 2, bh + 2);
    px(x, y, box[0], bw, bh);
    px(x, y, box[1], 2, bh);
    px(x + bw - 2, y, box[2], 2, bh);
    px(x, y, box[1], bw, 1);
    const rx = x + Math.floor(bw / 2) - 1;
    px(rx, y, rib[0], 2, bh);
    px(x, y + Math.floor(bh / 2) - 1, rib[0], bw, 2);
    px(rx + 1, y, rib[1], 1, bh);
    // бант
    px(rx - 3, y - 3, '#1a1626', 8, 4);
    px(rx - 2, y - 2, rib[0], 2, 2);
    px(rx + 2, y - 2, rib[0], 2, 2);
    px(rx, y - 1, rib[1], 2, 1);
    // снег на крышке
    px(x + 1, y, '#ffffff', Math.max(2, bw - 6), 1);
  };
  gift(Math.round(cx - 30), 14, 11, ['#d8344a', '#ff6b78', '#8f1428'], ['#ffd257', '#c98a1e']);
  gift(Math.round(cx - 15), 9, 8, ['#2f82de', '#6ec0ff', '#1a52a8'], ['#f2f6ff', '#a9b8e2']);
  gift(Math.round(cx + 8), 12, 13, ['#28a457', '#5ed98a', '#16703c'], ['#ff4f5e', '#a3182c']);
  gift(Math.round(cx + 22), 10, 7, ['#8a42d0', '#ba7dff', '#5e2499'], ['#ffd257', '#c98a1e']);
  return canvasTexture(c);
}
