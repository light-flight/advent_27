// Арт для игры «Гирлянды»: рамка-доска с лапником и снегом, провода, лампочки.
import type { Texture } from 'pixi.js';
import { Painter } from '../painter';
import { artTexture, canvasTexture, rng } from '../pixel';
import { mixHex } from './gradientArt';

/** Сторона клетки в арт-пикселях. Провод идёт по середине клетки (пиксели 8–9). */
export const CELL = 18;
/** Рамка: дерево по бокам и снизу, снежная шапка сверху, сосульки снизу. */
export const FRAME = { side: 6, top: 9, bottom: 6, icicles: 6 };

const INK = '#1a1626';

export type BoardGeo = { cols: number; rows: number; W: number; H: number; ox: number; oy: number };

export function boardGeo(cols: number, rows: number): BoardGeo {
  const W = cols * CELL + FRAME.side * 2;
  const H = rows * CELL + FRAME.top + FRAME.bottom + FRAME.icicles;
  return { cols, rows, W, H, ox: FRAME.side, oy: FRAME.top };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, col: string, ww = 1, hh = 1) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, ww, hh);
  };
  return { c, ctx, px };
}

/**
 * Доска для гирлянд: тёмное дерево, внутри — ночная тёмно-синяя панель с гвоздиками-крючками
 * в центре каждой клетки, сверху снежная шапка и веточки лапника с шишками, снизу сосульки.
 */
export function boardTexture(g: BoardGeo): Texture {
  const { c, px } = canvas(g.W, g.H);
  const rand = rng(41);
  const frameTop = FRAME.top - 4;
  const frameH = g.rows * CELL + 4 + FRAME.bottom;
  // дерево с прожилками
  px(0, frameTop, INK, g.W, frameH);
  px(1, frameTop + 1, '#5e3720', g.W - 2, frameH - 2);
  for (let i = 0; i < g.W * 2; i++) px(1 + Math.floor(rand() * (g.W - 2)), frameTop + 1 + Math.floor(rand() * (frameH - 2)), rand() > 0.5 ? '#6f4227' : '#4c2c18', 1 + Math.floor(rand() * 3), 1);
  px(1, frameTop + 1, '#8c5a35', 1, frameH - 2);
  px(1, frameTop + frameH - 2, '#38200f', g.W - 2, 1);
  px(g.W - 2, frameTop + 1, '#38200f', 1, frameH - 2);
  // внутренний кант и ночная панель
  const iw = g.cols * CELL;
  const ih = g.rows * CELL;
  px(g.ox - 1, g.oy - 1, INK, iw + 2, ih + 2);
  for (let y = 0; y < ih; y++)
    for (let x = 0; x < iw; x++) {
      // мягкая виньетка: к краям темнее, в шахматном дизеринге
      const dx = (x - iw / 2) / (iw / 2);
      const dy = (y - ih / 2) / (ih / 2);
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy) / 1.25);
      const band = d < 0.45 ? 0 : d < 0.7 ? ((x + y) % 2 ? 0 : 1) : d < 0.85 ? 1 : (x + y) % 2 ? 1 : 2;
      px(g.ox + x, g.oy + y, ['#121a46', '#0e143a', '#0a0f2e'][band]);
    }
  // иней по верхнему краю панели
  for (let x = 0; x < iw; x++) {
    const len = Math.max(0, Math.round(1.2 + Math.sin(x * 0.7) * 1.1 + Math.sin(x * 0.23) * 0.8));
    for (let y = 0; y < len; y++) px(g.ox + x, g.oy + y, y === 0 ? '#3b4c8a' : '#22306a');
  }
  // клетки: пунктир по границам и латунный крючок в центре
  for (let r = 0; r < g.rows; r++)
    for (let q = 0; q < g.cols; q++) {
      const x = g.ox + q * CELL;
      const y = g.oy + r * CELL;
      if (q > 0) for (let k = 2; k < CELL - 1; k += 3) px(x, y + k, '#1c2760');
      if (r > 0) for (let k = 2; k < CELL - 1; k += 3) px(x + k, y, '#1c2760');
      px(x + 8, y + 8, '#2a3570', 2, 2);
      px(x + 8, y + 8, '#55618f');
    }
  // снежная шапка: неровные сугробы с бликами и тенью
  const capY = frameTop + 2;
  for (let x = 0; x < g.W; x++) {
    const hump = Math.round(2.5 + Math.sin(x * 0.19) * 1.6 + Math.sin(x * 0.07 + 1) * 1.3);
    const drip = x > 2 && x < g.W - 3 ? Math.max(0, Math.round(Math.sin(x * 0.47) * 1.6 + Math.sin(x * 0.13) * 1.2)) : 0;
    const y0 = capY - hump;
    const y1 = capY + 1 + drip;
    px(x, y0 - 1, INK);
    for (let y = y0; y <= y1; y++) px(x, y, y === y0 ? '#ffffff' : y === y1 ? '#b9c6e6' : '#eef3ff');
    px(x, y1 + 1, INK);
  }
  // веточки лапника с шишками в верхних углах
  const sprig = (x0: number, dir: 1 | -1) => {
    for (let i = 0; i < 16; i++) {
      const x = x0 + dir * i;
      const y = capY - 1 + Math.round(i * 0.18);
      for (const [ox, oy, col] of [
        [0, 0, '#1f5536'],
        [dir, -1, '#2f7a4c'],
        [dir * 2, -2, '#3f9a5e'],
        [dir, 1, '#2f7a4c'],
        [dir * 2, 2, '#1f5536'],
      ] as [number, number, string][])
        if (i % 2 === 0 || oy === 0) px(x + ox, y + oy, col);
    }
    // шишка и ягодки
    const cx = x0 + dir * 5;
    px(cx - 1, capY + 1, '#4f2e19', 3, 3);
    px(cx, capY + 1, '#7a4a2a');
    px(cx - 1, capY + 4, '#4f2e19', 3, 1);
    px(x0 + dir * 9, capY + 1, '#e5533f', 2, 2);
    px(x0 + dir * 9, capY + 1, '#ffb3a8');
    px(x0 + dir * 11, capY, '#e5533f', 2, 2);
  };
  sprig(1, 1);
  sprig(g.W - 2, -1);
  // сосульки снизу
  const ir = rng(53);
  const bottom = frameTop + frameH;
  for (let x = 3; x < g.W - 3; x += 2 + Math.floor(ir() * 4)) {
    const len = 1 + Math.floor(ir() * (FRAME.icicles - 1));
    for (let i = 0; i < len; i++) px(x, bottom + i, i === len - 1 ? '#8fb4e8' : '#d8ecff');
    px(x + 1, bottom, '#9fc4f0');
  }
  return canvasTexture(c);
}

/** Цвета провода по цвету лампочек: тёмный, витой. */
export function wireShades(hex: string): { hi: string; lo: string; shadow: string } {
  return { hi: mixHex(hex, '#123a2a', 0.45), lo: mixHex(hex, INK, 0.68), shadow: 'rgba(0,0,0,0.35)' };
}

export type WirePath = { hex: string; path: number[]; bright?: boolean };

/**
 * Нарисовать все провода на canvas поля (cols×CELL на rows×CELL). Провод — два пикселя по середине
 * клетки, витой (светлые и тёмные пиксели чередуются), с тенью снизу-справа.
 */
export function drawWires(ctx: CanvasRenderingContext2D, cols: number, rows: number, wires: WirePath[]): void {
  ctx.clearRect(0, 0, cols * CELL, rows * CELL);
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  };
  for (const w of wires) {
    const sh = wireShades(w.hex);
    const hi = w.bright ? mixHex(w.hex, '#123a2a', 0.25) : sh.hi;
    const lo = sh.lo;
    // сначала тени всех кусков, потом сам провод — чтобы тень не ложилась поверх соседнего куска
    for (const pass of [0, 1])
      w.path.forEach((cell, k) => {
        const cx = (cell % cols) * CELL;
        const cy = Math.floor(cell / cols) * CELL;
        const arms: [number, number][] = [];
        for (const other of [w.path[k - 1], w.path[k + 1]]) {
          if (other === undefined) continue;
          arms.push([(other % cols) - (cell % cols), Math.floor(other / cols) - Math.floor(cell / cols)]);
        }
        // середина клетки
        if (pass === 0) {
          px(cx + 10, cy + 10, sh.shadow);
        } else {
          px(cx + 8, cy + 8, hi);
          px(cx + 9, cy + 8, hi);
          px(cx + 8, cy + 9, lo);
          px(cx + 9, cy + 9, lo);
        }
        for (const [dx, dy] of arms) {
          for (let t = 0; t < 9; t++) {
            if (dx !== 0) {
              const x = dx > 0 ? cx + 10 + t : cx + 7 - t;
              if (pass === 0) px(x, cy + 10, sh.shadow);
              else {
                const tw = (x + cy) % 4;
                px(x, cy + 8, tw === 3 ? lo : hi);
                px(x, cy + 9, tw === 1 ? hi : lo);
              }
            } else {
              const y = dy > 0 ? cy + 10 + t : cy + 7 - t;
              if (pass === 0) px(cx + 10, y, sh.shadow);
              else {
                const tw = (y + cx) % 4;
                px(cx + 8, y, tw === 3 ? lo : hi);
                px(cx + 9, y, tw === 1 ? hi : lo);
              }
            }
          }
        }
      });
  }
}

/** Лампочка гирлянды, 10×11 с контуром: цоколь сверху (пиксели 4–5, как провод), колба-капля вниз. */
export function smallBulbTexture(hex: string, lit: boolean): Texture {
  const p = new Painter(10, 11);
  const body = lit ? hex : mixHex(hex, INK, 0.58);
  const shade = lit ? mixHex(hex, '#7a1f3a', 0.35) : mixHex(hex, INK, 0.75);
  const light = lit ? mixHex(hex, '#ffffff', 0.55) : mixHex(hex, INK, 0.38);
  // цоколь
  p.rect(4, 1, 2, 2, 'm').set(4, 1, 'M');
  // колба
  p.ellipse(5, 6.3, 2.9, 3.3, (x, y) => (x + y >= 12 ? 's' : 'b'));
  p.dots([[4, 9], [5, 9]], 's');
  p.set(3, 5, 'l');
  if (lit) p.set(3, 5, 'e').set(4, 5, 'l').set(3, 6, 'l');
  p.outline();
  return artTexture(p.rows(), { k: INK, m: '#8d93ad', M: '#c9cee3', b: body, s: shade, l: light, e: '#ffffff' });
}

/** Большая лампочка на концах гирлянды, 13×16 с контуром: латунный цоколь, колба-капля. Центр колбы — (6.5, 9.5). */
export function endBulbTexture(hex: string): Texture {
  const p = new Painter(13, 16);
  // цоколь с резьбой
  p.rect(4, 1, 5, 4, 'm').dots([[4, 2], [5, 2], [6, 2], [7, 2], [8, 2]], 'M').dots([[4, 4], [5, 4], [6, 4], [7, 4], [8, 4]], 'M');
  p.set(5, 1, 'e').set(5, 3, 'h');
  // колба
  p.ellipse(6.5, 9.6, 4.6, 5.2, (x, y) => {
    const d = (x - 4) * (x - 4) + (y - 7) * (y - 7);
    if (x + y * 0.8 > 17.5) return 's';
    return d < 3 ? 'l' : 'b';
  });
  p.dots([[6, 14], [7, 14]], 's');
  p.dots([[4, 7], [4, 8], [5, 7]], 'e');
  p.set(9, 11, 'l');
  p.outline();
  return artTexture(p.rows(), {
    k: INK,
    m: '#b8892e',
    M: '#7a5a1e',
    h: '#ffe08a',
    e: '#ffffff',
    b: hex,
    s: mixHex(hex, '#5a1838', 0.4),
    l: mixHex(hex, '#ffffff', 0.5),
  });
}

/** Кольцо-подсветка вокруг лампочки, которую тянут сейчас: 16×16, светлые уголки. */
export function ringTexture(): Texture {
  const { c, px } = canvas(18, 18);
  const corner = (x: number, y: number, dx: number, dy: number) => {
    for (let i = 0; i < 4; i++) {
      px(x + dx * i, y, '#ffffff');
      px(x, y + dy * i, '#ffffff');
    }
  };
  corner(0, 0, 1, 1);
  corner(17, 0, -1, 1);
  corner(0, 17, 1, -1);
  corner(17, 17, -1, -1);
  return canvasTexture(c);
}
