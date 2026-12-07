// Арт «Снежной банки»: восемь предметов цепочки (рисуются по радиусу, поэтому годятся и как
// значки), стеклянная банка, уютная комната с окном в зимнюю ночь, гирлянда, кольцо вспышки.
// Предметы рисуются Painter'ом в строки (без DOM), всё остальное — прямо на canvas.
import type { Texture } from 'pixi.js';
import { Painter } from '../painter';
import { artToCanvas, canvasTexture, rng, type Palette } from '../pixel';

export type ItemDef = {
  name: string;
  /** Имя в винительном падеже: «собери снеговика». */
  acc: string;
  /** Основной цвет — для частиц и кольца при слиянии. */
  tint: number;
  /** Второй цвет частиц. */
  tint2: number;
  pal: Palette;
  draw: (p: Painter, c: number, R: number) => void;
};

/** Чередование 2×2 для мягких переходов теней (как в старых играх). */
const BAYER = [
  [0.125, 0.625],
  [0.875, 0.375],
];
const bayer = (x: number, y: number) => BAYER[y & 1][x & 1];

/**
 * Освещённый шар: свет слева сверху и спереди. ramp — от тени к свету.
 * edge — неровность края (для снежка), seed — её узор.
 */
function sphere(p: Painter, cx: number, cy: number, r: number, ramp: string, edge = 0, seed = 0): void {
  const n = ramp.length;
  for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++)
    for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const a = Math.atan2(dy, dx);
      const rr = r * (1 + edge * (Math.sin(a * 5 + seed) * 0.6 + Math.sin(a * 9 + seed * 2.3) * 0.4));
      const d = Math.hypot(dx, dy);
      if (d > rr) continue;
      const nx = dx / rr;
      const ny = dy / rr;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const b = -0.45 * nx - 0.55 * ny + 0.7 * nz; // −1…1
      const t = ((b + 0.3) / 1.25) * n + bayer(x, y) - 0.5;
      p.set(x, y, ramp[Math.max(0, Math.min(n - 1, Math.floor(t)))]);
    }
}

/** Блик: маленький эллипс и точка. */
function glint(p: Painter, x: number, y: number, s: number, c = 'h'): void {
  if (s >= 1.6) p.ellipse(x, y, s, s * 0.8, c);
  else p.set(Math.floor(x), Math.floor(y), c);
}

// ---------- предметы ----------

/** Снежинка: ледяной кругляш, на нём белая шестилучевая снежинка с веточками. */
function drawFlake(p: Painter, c: number, R: number): void {
  sphere(p, c, c, R - 0.5, 'Ddmml');
  const r = R - 1.6;
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 - Math.PI / 2;
    const ex = c + Math.cos(a) * r;
    const ey = c + Math.sin(a) * r;
    p.line([c, c], [ex, ey], 1, 'e');
    if (R > 7) {
      const bx = c + Math.cos(a) * r * 0.6;
      const by = c + Math.sin(a) * r * 0.6;
      for (const sgn of [-1, 1]) {
        const ba = a + sgn * 0.9;
        p.line([bx, by], [bx + Math.cos(ba) * r * 0.32, by + Math.sin(ba) * r * 0.32], 1, 'e');
      }
    }
  }
  p.set(Math.floor(c), Math.floor(c), 'h');
  p.set(Math.floor(c - R * 0.5), Math.floor(c - R * 0.55), 'h');
  p.outline('o');
}

/** Снежок: пушистый неровный шар с крупинками. */
function drawSnowball(p: Painter, c: number, R: number): void {
  sphere(p, c, c, R - 0.6, 'Ddmle', 0.05, 1.3);
  const rand = rng(7);
  for (let i = 0; i < R * 1.4; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * (R - 2);
    const x = Math.floor(c + Math.cos(a) * d);
    const y = Math.floor(c + Math.sin(a) * d);
    const cur = p.get(x, y);
    if (cur === 'e' || cur === 'l') p.set(x, y, 'm');
    else if (cur === 'm') p.set(x, y, 'l');
  }
  glint(p, c - R * 0.38, c - R * 0.42, R * 0.17);
  p.outline('o');
}

/** Варежка: красная вязаная, с белой снежинкой, оттопыренным большим пальцем и пушистой манжетой. */
function drawMitten(p: Painter, c: number, R: number): void {
  const k = R / 9;
  const px0 = c + 1 * k;
  const py0 = c - 2 * k;
  const rx = 5.4 * k;
  const ry = 6.2 * k;
  // большой палец (временно «t»), потом ладонь поверх
  p.ellipse(c - 4.6 * k, c + 0.6 * k, 2.3 * k, 3.2 * k, 't');
  p.ellipse(px0, py0, rx, ry, 'm');
  p.rect(Math.round(px0 - rx), Math.round(py0), Math.round(2 * rx), Math.round(6.2 * k), 'm');
  // шов между пальцем и ладонью
  p.recolor((x, y, col) => (col === 't' && p.get(x + 1, y) === 'm' ? 'D' : undefined));
  // объём: свет слева сверху
  p.recolor((x, y, col) => {
    if (col !== 'm' && col !== 't') return;
    const nx = (x + 0.5 - px0) / rx;
    const ny = (y + 0.5 - py0) / ry;
    const b = -0.75 * nx - 0.45 * ny + (bayer(x, y) - 0.5) * 0.5 - (col === 't' ? 0.2 : 0);
    return b > 0.55 ? 'l' : b < -0.5 ? 'd' : 'm';
  });
  // белая снежинка на ладони
  if (k > 0.75) {
    const sx = Math.round(px0);
    const sy = Math.round(py0 + 0.6 * k);
    p.dots(
      [
        [sx, sy],
        [sx, sy - 1],
        [sx, sy + 1],
        [sx - 1, sy],
        [sx + 1, sy],
        [sx, sy - 2],
        [sx, sy + 2],
        [sx - 2, sy],
        [sx + 2, sy],
      ],
      'P',
    );
    p.dots([[sx - 2, sy - 2], [sx + 2, sy - 2], [sx - 2, sy + 2], [sx + 2, sy + 2]], 'p');
  } else p.set(Math.round(px0), Math.round(py0 + 0.6 * k), 'P');
  // полоска над манжетой
  const cy = Math.round(c + 4.2 * k);
  for (let x = 0; x < p.w; x++) if (p.get(x, cy - 1) !== '.' && p.get(x, cy - 1) !== 'D') p.set(x, cy - 1, x % 2 ? 'p' : 'P');
  // пушистая манжета с фестонами
  const ch = Math.max(2, Math.round(3.8 * k));
  const x0 = Math.round(px0 - rx - 0.6 * k);
  const x1 = Math.round(px0 + rx + 0.6 * k);
  for (let y = cy; y < cy + ch; y++)
    for (let x = x0; x <= x1; x++) {
      if (y === cy + ch - 1 && (x - x0) % 3 === 2) continue;
      const t = (x - x0) / (x1 - x0);
      p.set(x, y, y === cy ? (t < 0.7 ? 'W' : 'w') : t > 0.72 || y === cy + ch - 1 ? ((x + y) % 2 ? 'v' : 'w') : (x + y) % 3 ? 'W' : 'w');
    }
  glint(p, px0 - 2.6 * k, py0 - 3.6 * k, 0.9 * k, 'h');
  p.outline('o');
}

/** Ёлочный шар: синий, с золотым пояском и колпачком с петелькой. */
function drawBauble(p: Painter, c: number, R: number): void {
  const k = R / 11.5;
  const r = R - 1.6 * k;
  const cy = c + 1.4 * k;
  sphere(p, c, cy, r, 'Ddmll');
  // золотой поясок, изогнутый по шару, и зигзаг
  p.recolor((x, y, col) => {
    if (!'Ddml'.includes(col)) return;
    const nx = (x + 0.5 - c) / r;
    const ny = (y + 0.5 - cy) / r;
    const curve = ny - 0.18 * (1 - nx * nx) + 0.02;
    if (Math.abs(curve) < 0.1) return nx < -0.2 ? 'g' : nx > 0.45 ? 'Y' : 'G';
    if (Math.abs(curve - 0.26) < 0.06 || Math.abs(curve + 0.26) < 0.06) return nx > 0.45 ? 'Y' : 'G';
    // белые снежные точки
    if (Math.abs(curve) > 0.36 && (x * 3 + y * 5) % 11 === 0 && nx < 0.5) return 'w';
    return undefined;
  });
  // колпачок
  const capW = Math.max(3, Math.round(5 * k));
  const capH = Math.max(2, Math.round(3 * k));
  const capX = Math.round(c - capW / 2);
  const capY = Math.round(cy - r - capH + 1);
  p.rect(capX, capY, capW, capH, 'G');
  for (let x = capX; x < capX + capW; x += 2) p.set(x, capY + capH - 1, 'Y');
  p.set(capX, capY, 'g');
  // петелька
  if (k > 0.7) p.dots([[Math.round(c) - 1, capY - 1], [Math.round(c), capY - 2], [Math.round(c) + 1, capY - 1], [Math.round(c) - 1, capY - 2]], 'Y');
  else p.set(Math.round(c), capY - 1, 'Y');
  glint(p, c - r * 0.42, cy - r * 0.45, Math.max(0.9, r * 0.16));
  if (k > 0.7) p.set(Math.round(c - r * 0.2), Math.round(cy - r * 0.62), 'h');
  p.outline('o');
}

/** Колокольчик: золотой, с алым бантом и остролистом, язычок снизу. */
function drawBell(p: Painter, c: number, R: number): void {
  const k = R / 14.5;
  const top = c - 9.5 * k;
  const lip = c + 8.5 * k;
  for (let y = Math.floor(top); y <= Math.ceil(lip); y++) {
    const t = (y + 0.5 - top) / (lip - top);
    if (t < 0 || t > 1) continue;
    // купол → талия → раструб
    const w = (3.8 + 5.2 * Math.sqrt(t) + (t > 0.72 ? ((t - 0.72) / 0.28) ** 2 * 4.4 : 0)) * k;
    for (let x = Math.floor(c - w); x <= Math.ceil(c + w); x++) {
      const dx = x + 0.5 - c;
      if (Math.abs(dx) > w) continue;
      const nx = dx / w;
      let b = -nx * 0.9 + 0.25 - (t > 0.86 ? 0.3 : 0) + (bayer(x, y) - 0.5) * 0.35;
      if (t < 0.12) b += 0.2;
      p.set(x, y, b > 0.75 ? 'g' : b > 0.15 ? 'G' : b > -0.45 ? 'Y' : 'y');
    }
  }
  // ободок у края
  const ly = Math.round(lip - 1.6 * k);
  for (let x = 0; x < p.w; x++) if (p.get(x, ly) !== '.') p.set(x, ly, x < c - 3 * k ? 'g' : 'Y');
  // язычок
  p.ellipse(c, lip + 1.6 * k, 2.2 * k, 2 * k, 'Y');
  p.set(Math.round(c - 1), Math.round(lip + 1 * k), 'G');
  // остролист и ягоды
  p.ellipse(c - 4.6 * k, top + 0.4 * k, 3.6 * k, 1.6 * k, 'L');
  p.ellipse(c + 4.6 * k, top + 0.4 * k, 3.6 * k, 1.6 * k, 'l');
  // бант
  p.ellipse(c - 3.6 * k, top - 2.4 * k, 3 * k, 2.2 * k, 'r');
  p.ellipse(c + 3.6 * k, top - 2.4 * k, 3 * k, 2.2 * k, 'R');
  p.rect(Math.round(c - 1.5 * k), Math.round(top - 3.6 * k), Math.max(2, Math.round(3 * k)), Math.max(2, Math.round(3 * k)), 'q');
  p.line([c - 1 * k, top - 1 * k], [c - 4 * k, top + 4.5 * k], Math.max(1, 1.4 * k), 'r');
  p.line([c + 1 * k, top - 1 * k], [c + 4.4 * k, top + 4 * k], Math.max(1, 1.4 * k), 'R');
  if (k > 0.6) {
    p.set(Math.round(c - 4.6 * k), Math.round(top - 3 * k), 'q');
    p.set(Math.round(c + 2.6 * k), Math.round(top - 3 * k), 'r');
  }
  glint(p, c - 4 * k, top + 6.5 * k, 1.1 * k);
  if (k > 0.6) p.line([c - 5.6 * k, top + 9 * k], [c - 6.6 * k, top + 14 * k], 1, 'g');
  p.outline('o');
}

/** Подарок: изумрудная коробка в снежный горошек, алая лента и пышный бант. */
function drawGift(p: Painter, c: number, R: number): void {
  const k = R / 18;
  const bx0 = Math.round(c - 12 * k);
  const bx1 = Math.round(c + 12 * k);
  const lidY = Math.round(c - 9 * k);
  const boxY = Math.round(c - 4.5 * k);
  const bot = Math.round(c + 13.5 * k);
  // коробка
  for (let y = boxY; y <= bot; y++)
    for (let x = bx0; x <= bx1; x++) {
      const t = (x - bx0) / (bx1 - bx0);
      const b = 0.55 - t + (bayer(x, y) - 0.5) * 0.3 - (y > bot - 2 * k ? 0.25 : 0);
      p.set(x, y, b > 0.42 ? 'l' : b > -0.2 ? 'm' : 'd');
    }
  // горошек-снежинки
  for (let y = boxY + 2; y < bot - 1; y += Math.max(3, Math.round(4 * k)))
    for (let x = bx0 + 2 + ((y / Math.max(3, Math.round(4 * k))) % 2 ? 2 : 0); x < bx1 - 1; x += Math.max(4, Math.round(5 * k))) p.set(x, y, 'w');
  // крышка
  for (let y = lidY; y < boxY; y++)
    for (let x = bx0 - 1; x <= bx1 + 1; x++) {
      const t = (x - bx0) / (bx1 - bx0);
      p.set(x, y, y === lidY ? (t < 0.6 ? 'L' : 'l') : t < 0.25 ? 'l' : t > 0.8 ? 'd' : 'm');
    }
  for (let x = bx0 - 1; x <= bx1 + 1; x++) p.set(x, boxY, 'D');
  // лента
  const rw = Math.max(2, Math.round(2.4 * k));
  for (let y = lidY; y <= bot; y++)
    for (let x = Math.round(c - rw); x <= Math.round(c + rw); x++) p.set(x, y, x <= c - rw + 0.5 ? 'q' : x >= c + rw - 0.5 ? 'R' : 'r');
  for (let x = bx0; x <= bx1; x++) if (p.get(x, boxY) !== '.') p.set(x, boxY, p.get(x, boxY) === 'D' ? 'D' : 'R');
  // бант
  p.ellipse(c - 6 * k, lidY - 3.6 * k, 5.6 * k, 3.6 * k, 'r');
  p.ellipse(c + 6 * k, lidY - 3.6 * k, 5.6 * k, 3.6 * k, 'r');
  p.ellipse(c - 6.4 * k, lidY - 3.6 * k, 2.6 * k, 1.5 * k, 'R');
  p.ellipse(c + 6.4 * k, lidY - 3.6 * k, 2.6 * k, 1.5 * k, 'R');
  p.ellipse(c - 7.6 * k, lidY - 5.4 * k, 1.8 * k, 0.9 * k, 'q');
  p.ellipse(c + 4.4 * k, lidY - 5.4 * k, 1.8 * k, 0.9 * k, 'q');
  p.ellipse(c, lidY - 2.4 * k, 2.6 * k, 2.4 * k, 'q');
  p.set(Math.round(c - 1 * k), Math.round(lidY - 3.2 * k), 'h');
  // бирка
  if (k > 0.6) {
    const tx = Math.round(c + 6 * k);
    const ty = Math.round(c + 3 * k);
    p.line([c + rw, lidY + 1], [tx, ty], 1, 'Y');
    p.rect(tx, ty, Math.round(4 * k), Math.round(3 * k), 'G');
    p.set(tx + 1, ty + 1, 'g');
  }
  glint(p, bx0 + 2.5 * k, boxY + 3 * k, 1 * k);
  p.outline('o');
}

/** Ёлка: три пушистых яруса в снегу, огоньки гирлянды, звезда, ствол в горшке. */
function drawTree(p: Painter, c: number, R: number): void {
  const k = R / 22;
  const tiers: [number, number, number][] = [
    // вершина, низ, полуширина низа
    [c - 15 * k, c - 5 * k, 9.5 * k],
    [c - 9 * k, c + 3.5 * k, 14.5 * k],
    [c - 2.5 * k, c + 12.5 * k, 19.5 * k],
  ];
  // ствол и горшок
  p.rect(Math.round(c - 2.5 * k), Math.round(c + 11 * k), Math.round(5 * k), Math.round(4 * k), 'b');
  p.set(Math.round(c - 2.5 * k), Math.round(c + 12 * k), 'B');
  const potTop = Math.round(c + 14.5 * k);
  const potBot = Math.round(c + 20 * k);
  for (let y = potTop; y <= potBot; y++) {
    const w = (6.5 - ((y - potTop) / (potBot - potTop)) * 1.5) * k;
    for (let x = Math.round(c - w); x <= Math.round(c + w); x++) p.set(x, y, y === potTop ? 'q' : x < c - w * 0.4 ? 'r' : x > c + w * 0.5 ? 'R' : 'r');
  }
  for (let x = Math.round(c - 6.5 * k); x <= Math.round(c + 6.5 * k); x++) p.set(x, potTop + 1, x % 2 ? 'G' : 'Y');
  // ярусы снизу вверх
  for (let i = tiers.length - 1; i >= 0; i--) {
    const [ty, by, hw] = tiers[i];
    for (let y = Math.floor(ty); y <= Math.ceil(by); y++) {
      const t = (y + 0.5 - ty) / (by - ty);
      if (t < 0 || t > 1) continue;
      const w = hw * t + 0.6;
      for (let x = Math.floor(c - w); x <= Math.ceil(c + w); x++) {
        const dx = x + 0.5 - c;
        if (Math.abs(dx) > w) continue;
        // фестончатый низ: лапы
        const scal = Math.abs(Math.sin((dx / (3.2 * k)) * Math.PI));
        if (t > 0.9 && y + 0.5 > by - scal * 1.6 * k) continue;
        const nx = dx / w;
        const b = -0.8 * nx + 0.1 - t * 0.35 + (bayer(x, y) - 0.5) * 0.45;
        p.set(x, y, b > 0.4 ? 'L' : b > -0.15 ? 'l' : b > -0.6 ? 'm' : 'M');
      }
    }
    // снег на лапах слева сверху
    for (let x = Math.floor(c - hw); x < c + hw * 0.4; x++) {
      for (let y = Math.floor(ty); y <= by; y++) {
        if (p.get(x, y) === '.' || p.get(x, y - 1) !== '.') continue;
        if (y > ty + 1 && (x + i) % 4 !== 3) p.set(x, y, x < c - hw * 0.3 ? 'W' : 'w');
        break;
      }
    }
  }
  // гирлянда: дуги огоньков
  const lights = ['r', 'G', 'u', 'P', 'g'];
  let li = 0;
  for (const [ty, by, hw] of tiers) {
    const y0 = ty + (by - ty) * 0.62;
    for (let x = c - hw * 0.62; x <= c + hw * 0.62; x += Math.max(2, 3 * k)) {
      const u = (x - c) / (hw * 0.62);
      const y = Math.round(y0 + (1 - u * u) * 1.6 * k - u * 1.2 * k);
      const xx = Math.round(x);
      if (p.get(xx, y) === '.') continue;
      p.set(xx, y, lights[li++ % lights.length]);
    }
  }
  // звезда
  const sx = c;
  const sy = c - 16.5 * k;
  const sr = 4.6 * k;
  for (let y = Math.floor(sy - sr); y <= Math.ceil(sy + sr); y++)
    for (let x = Math.floor(sx - sr); x <= Math.ceil(sx + sr); x++) {
      if (!inStar(x + 0.5 - sx, y + 0.5 - sy, sr, sr * 0.45)) continue;
      p.set(x, y, x + 0.5 < sx - 0.5 ? 'g' : y + 0.5 > sy + sr * 0.3 ? 'Y' : 'G');
    }
  p.set(Math.floor(sx), Math.floor(sy), 'h');
  p.outline('o');
}

/** Снеговик: два снежных кома, цилиндр с остролистом, полосатый шарф, руки-веточки машут. */
function drawSnowman(p: Painter, c: number, R: number): void {
  const k = R / 26.5;
  // руки-веточки (под телом)
  const arm = (x0: number, y0: number, x1: number, y1: number, fx: number) => {
    p.line([x0, y0], [x1, y1], Math.max(1, 1.5 * k), 'b');
    const mx = x0 + (x1 - x0) * 0.7;
    const my = y0 + (y1 - y0) * 0.7;
    p.line([mx, my], [mx + fx * 3 * k, my - 3.2 * k], 1, 'b');
    p.line([x1, y1], [x1 + fx * 2.2 * k, y1 - 1.5 * k], 1, 'B');
    p.line([x1, y1], [x1 + fx * 0.6 * k, y1 - 3 * k], 1, 'B');
  };
  arm(c - 10 * k, c + 4 * k, c - 23 * k, c - 6 * k, -1);
  arm(c + 10 * k, c + 4 * k, c + 23.5 * k, c - 4 * k, 1);
  // тело и голова
  sphere(p, c, c + 11 * k, 14.2 * k, 'Ddmle', 0.02, 2);
  sphere(p, c, c - 7.5 * k, 10.2 * k, 'Ddmle', 0.02, 4);
  // пуговицы-угольки
  for (const dy of [5 * k, 10.5 * k, 16 * k]) {
    p.ellipse(c - 0.5, c + dy, 1.3 * k, 1.3 * k, 'k');
    p.set(Math.round(c - 1), Math.round(c + dy - 1), 'K');
  }
  // лицо
  const ey = c - 9 * k;
  for (const ex of [c - 4.2 * k, c + 2.8 * k]) {
    p.rect(Math.round(ex), Math.round(ey), Math.max(1, Math.round(2 * k)), Math.max(1, Math.round(2 * k)), 'k');
    p.set(Math.round(ex), Math.round(ey), 'K');
  }
  // румянец
  p.ellipse(c - 6.4 * k, c - 5.4 * k, 1.6 * k, 1 * k, 'p');
  p.ellipse(c + 6 * k, c - 5.4 * k, 1.6 * k, 1 * k, 'p');
  // нос-морковка
  p.tri([c - 0.5 * k, c - 7.6 * k], [c - 0.5 * k, c - 4.8 * k], [c + 7.5 * k, c - 5.4 * k], 'n');
  p.line([c - 0.2 * k, c - 7 * k], [c + 4 * k, c - 6.4 * k], 1, 'N');
  // улыбка
  for (const [dx, dy] of [
    [-3.4, -2.6],
    [-1.8, -1.6],
    [0, -1.2],
    [1.8, -1.6],
    [3.4, -2.6],
  ])
    p.set(Math.round(c + dx * k), Math.round(c + dy * k), 'k');
  // шарф
  const sy = Math.round(c + 0.6 * k);
  const sh = Math.max(2, Math.round(3.6 * k));
  for (let y = sy; y < sy + sh; y++)
    for (let x = Math.round(c - 9.6 * k); x <= Math.round(c + 9.6 * k); x++) {
      const stripe = Math.floor((x - c + 40) / Math.max(2, Math.round(3 * k))) % 2;
      p.set(x, y, y === sy ? (stripe ? 'q' : 'W') : stripe ? 'r' : 'w');
    }
  // хвост шарфа
  for (let y = sy + sh; y < sy + sh + Math.round(8 * k); y++) {
    const x0 = Math.round(c + 4 * k + (y - sy - sh) * 0.25);
    for (let x = x0; x < x0 + Math.max(2, Math.round(3.6 * k)); x++) {
      const stripe = Math.floor((y - sy) / Math.max(2, Math.round(2.6 * k))) % 2;
      p.set(x, y, stripe ? 'R' : 'w');
    }
  }
  // цилиндр
  const brimY = Math.round(c - 16.5 * k);
  p.rect(Math.round(c - 9 * k), brimY, Math.round(18 * k), Math.max(2, Math.round(2.4 * k)), 'k');
  const crownTop = Math.round(c - 26 * k);
  for (let y = crownTop; y < brimY; y++)
    for (let x = Math.round(c - 6 * k); x <= Math.round(c + 6 * k); x++) {
      const t = (x - (c - 6 * k)) / (12 * k);
      p.set(x, y, t < 0.22 ? 'K' : t > 0.8 ? 'x' : 'k');
    }
  for (let y = brimY - Math.max(2, Math.round(3 * k)); y < brimY; y++)
    for (let x = Math.round(c - 6 * k); x <= Math.round(c + 6 * k); x++) p.set(x, y, y === brimY - 1 ? 'R' : 'r');
  p.set(Math.round(c - 9 * k), brimY, 'K');
  // остролист на шляпе
  p.ellipse(c + 3.4 * k, brimY - 3.4 * k, 2.4 * k, 1.2 * k, 'V');
  p.ellipse(c + 6.4 * k, brimY - 4 * k, 2.2 * k, 1.1 * k, 'v');
  p.ellipse(c + 4.2 * k, brimY - 1.8 * k, 1 * k, 1 * k, 'q');
  glint(p, c - 4.5 * k, c + 3.5 * k, 1.4 * k);
  glint(p, c - 5.4 * k, c - 13 * k, 1 * k);
  p.outline('o');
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

const SNOW = { D: '#7a8fc6', d: '#a5b9e6', m: '#cddcf7', l: '#eaf1ff', e: '#ffffff', h: '#ffffff' };
const GOLD = { g: '#fff3b0', G: '#ffd257', Y: '#d8962f', y: '#8f5514' };
const RED = { q: '#ff8a86', r: '#e23545', R: '#a3162e' };
const LEAF = { L: '#4fc072', l: '#2d8a4e' };

export const ITEMS: ItemDef[] = [
  {
    name: 'Снежинка',
    acc: 'снежинку',
    tint: 0xbfe6ff,
    tint2: 0xffffff,
    pal: { o: '#132a66', D: '#2a5fb8', d: '#3f7fd6', m: '#5aa0ea', l: '#8cc8fa', e: '#ffffff', h: '#ffffff' },
    draw: drawFlake,
  },
  {
    name: 'Снежок',
    acc: 'снежок',
    tint: 0xeaf1ff,
    tint2: 0xa5b9e6,
    pal: { o: '#26346e', ...SNOW },
    draw: drawSnowball,
  },
  {
    name: 'Варежка',
    acc: 'варежку',
    tint: 0xe0383f,
    tint2: 0xffffff,
    pal: { o: '#3d0817', t: '#dc3440', D: '#5c0c1c', d: '#a8182c', m: '#dc3440', l: '#ff6c68', p: '#fff4ea', P: '#ffd6cf', W: '#ffffff', w: '#e3eaf8', v: '#aab8d8', h: '#ffffff' },
    draw: drawMitten,
  },
  {
    name: 'Ёлочный шар',
    acc: 'ёлочный шар',
    tint: 0x3f7ff0,
    tint2: 0xffd257,
    pal: { o: '#0b1440', D: '#152a6b', d: '#2443a8', m: '#3d6fe0', l: '#7fb0ff', h: '#ffffff', w: '#e6f2ff', ...GOLD },
    draw: drawBauble,
  },
  {
    name: 'Колокольчик',
    acc: 'колокольчик',
    tint: 0xffd257,
    tint2: 0xe23545,
    pal: { o: '#3d2004', h: '#ffffff', ...GOLD, ...RED, ...LEAF },
    draw: drawBell,
  },
  {
    name: 'Подарок',
    acc: 'подарок',
    tint: 0x2eb86a,
    tint2: 0xe23545,
    pal: { o: '#08261a', D: '#0b3a26', d: '#167045', m: '#25a462', l: '#55d08a', L: '#8be8ae', w: '#e9fff0', h: '#ffffff', ...RED, ...GOLD },
    draw: drawGift,
  },
  {
    name: 'Ёлка',
    acc: 'ёлку',
    tint: 0x3fae5e,
    tint2: 0xffd257,
    pal: {
      o: '#06200f',
      M: '#0d3d22',
      m: '#17603a',
      l: '#258a4a',
      L: '#47b866',
      W: '#ffffff',
      w: '#cfe0f7',
      b: '#7a4a26',
      B: '#4d2c14',
      u: '#6fd0ff',
      P: '#ff8fd0',
      h: '#ffffff',
      ...RED,
      ...GOLD,
    },
    draw: drawTree,
  },
  {
    name: 'Снеговик',
    acc: 'снеговика',
    tint: 0xffffff,
    tint2: 0xe23545,
    pal: {
      o: '#1c2552',
      ...SNOW,
      k: '#1d1d2e',
      K: '#4b4b66',
      x: '#0c0c16',
      n: '#ff8a2a',
      N: '#ffc07a',
      p: '#ffb3c6',
      b: '#7a4a26',
      B: '#a8703f',
      W: '#ffffff',
      w: '#ffd6d6',
      V: '#4fc072',
      v: '#2d8a4e',
      ...RED,
    },
    draw: drawSnowman,
  },
];

/** Сторона квадрата арта для предмета радиуса R. */
export function itemSize(R: number): number {
  return 2 * Math.ceil(R) + 4;
}

/** Строки арта предмета уровня lvl, нарисованного радиусом R. */
export function itemRows(lvl: number, R: number): string[] {
  const S = itemSize(R);
  const p = new Painter(S, S);
  ITEMS[lvl].draw(p, S / 2, R);
  return p.rows();
}

export function itemTexture(lvl: number, R: number, white = false): Texture {
  const rows = itemRows(lvl, R);
  const pal = white ? whitePal(ITEMS[lvl].pal) : ITEMS[lvl].pal;
  return canvasTexture(artToCanvas(rows, pal));
}

/** Тёмный силуэт ещё не открытого предмета — для цепочки внизу. */
export function itemShadowTexture(lvl: number, R: number): Texture {
  const rows = itemRows(lvl, R);
  const pal: Palette = {};
  for (const key of Object.keys(ITEMS[lvl].pal)) pal[key] = key === 'o' ? '#1a0f1c' : '#3d2633';
  return canvasTexture(artToCanvas(rows, pal));
}

function whitePal(pal: Palette): Palette {
  return Object.fromEntries(Object.keys(pal).map((k) => [k, '#ffffff']));
}

// ---------- банка ----------

/** Толщина стекла, высота горлышка и дна, поле вокруг банки на текстуре (для банта). */
export const JAR = { T: 4, LIP: 8, BASE: 5, M: 8 };

/** Задняя стенка: тёмное стекло, чтобы предметы читались на фоне окна. */
export function jarBackTexture(W: number, H: number): Texture {
  const { T, LIP, BASE, M } = JAR;
  const cw = W + 2 * T + 2 * M;
  const ch = H + LIP + BASE + 2 * M;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d')!;
  const x0 = M + T;
  const y0 = M + LIP;
  for (let y = 0; y < H + 2; y++) {
    const t = y / H;
    ctx.fillStyle = `rgba(${Math.round(14 + 10 * t)},${Math.round(26 + 10 * t)},${Math.round(64 + 8 * t)},${0.5 + 0.14 * t})`;
    ctx.fillRect(x0, y0 + y, W, 1);
  }
  // открытое горлышко: тёмный эллипс
  ctx.fillStyle = 'rgba(8,14,40,0.55)';
  ctx.fillRect(x0, y0 - 3, W, 3);
  // слабые отражения на задней стенке
  ctx.fillStyle = 'rgba(180,220,255,0.06)';
  ctx.fillRect(x0 + W - 14, y0 + 6, 2, H - 20);
  ctx.fillRect(x0 + 20, y0 + 10, 1, H - 30);
  // дно изнутри чуть светлее
  ctx.fillStyle = 'rgba(160,200,255,0.10)';
  ctx.fillRect(x0 + 2, y0 + H - 2, W - 4, 2);
  return canvasTexture(c);
}

/** Передняя стенка: кромки стекла, горлышко с резьбой и бантом, длинные блики поверх предметов. */
export function jarFrontTexture(W: number, H: number): Texture {
  const { T, LIP, BASE, M } = JAR;
  const cw = W + 2 * T + 2 * M;
  const ch = H + LIP + BASE + 2 * M;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  };
  const L = M; // левый край стекла
  const R = M + T + W; // правая стенка начинается здесь
  const top = M + LIP;
  const bot = top + H;
  const OUT = '#0d1636';
  // стенки
  for (let y = top; y < bot; y++) {
    px(L, y, 1, 1, OUT);
    px(L + 1, y, 1, 1, 'rgba(214,240,255,0.75)');
    px(L + 2, y, 1, 1, 'rgba(140,196,236,0.45)');
    px(L + 3, y, 1, 1, 'rgba(230,246,255,0.55)');
    px(R, y, 1, 1, 'rgba(230,246,255,0.4)');
    px(R + 1, y, 1, 1, 'rgba(120,170,220,0.4)');
    px(R + 2, y, 1, 1, 'rgba(190,226,255,0.55)');
    px(R + 3, y, 1, 1, OUT);
  }
  // дно: толстое стекло со скруглёнными углами
  for (let i = 0; i < BASE; i++) {
    const inset = i >= BASE - 2 ? i - BASE + 3 : 0;
    const y = bot + i;
    px(L + inset, y, R + T - L - 2 * inset, 1, i === 0 ? 'rgba(230,246,255,0.6)' : i === BASE - 1 ? OUT : `rgba(150,200,240,${0.5 - i * 0.06})`);
    px(L + inset, y, 1, 1, OUT);
    px(R + T - 1 - inset, y, 1, 1, OUT);
  }
  px(L + 6, bot + 1, W - 4, 1, 'rgba(255,255,255,0.35)');
  px(L + 2, bot + 2, 3, 1, 'rgba(255,255,255,0.5)');
  // горлышко: стеклянный ободок с резьбой
  const lipL = L - 1;
  const lipW = R + T + 1 - lipL;
  for (let y = M; y < top; y++) {
    const k = y - M;
    const col =
      k === 0 ? OUT : k === 1 ? 'rgba(236,250,255,0.85)' : k === LIP - 1 ? 'rgba(80,130,190,0.55)' : k % 2 ? 'rgba(170,214,248,0.55)' : 'rgba(210,236,255,0.7)';
    px(lipL + 1, y, lipW - 2, 1, col);
    px(lipL, y, 1, 1, OUT);
    px(lipL + lipW - 1, y, 1, 1, OUT);
  }
  px(lipL + 2, M + 2, 8, 1, 'rgba(255,255,255,0.9)');
  // лента вокруг горлышка и бант слева
  const ry = M + 3;
  for (let x = lipL + 1; x < lipL + lipW - 1; x++) {
    px(x, ry, 1, 1, '#ff5a64');
    px(x, ry + 1, 1, 1, '#d0263a');
    px(x, ry + 2, 1, 1, '#8f1228');
  }
  const bow = new Painter(18, 16);
  bow.ellipse(4.5, 5, 4.2, 3.2, 'r').ellipse(13.5, 5, 4.2, 3.2, 'R');
  bow.ellipse(4, 4.5, 1.6, 1, 'D').ellipse(13.8, 4.5, 1.6, 1, 'D');
  bow.line([8, 7], [4, 14], 2, 'r').line([10, 7], [13, 14.5], 2, 'R');
  bow.rect(7, 3, 4, 4, 'q');
  bow.set(7, 3, 'h');
  bow.set(3, 3, 'q');
  bow.outline('o');
  ctx.drawImage(artToCanvas(bow.rows(), { r: '#e23545', R: '#a3162e', D: '#6e0b1f', q: '#ff8a86', h: '#ffffff', o: '#3d0817' }), lipL - 6, ry - 5);
  // блики поверх предметов
  const g = (x: number, y: number, h: number, a: number, w = 1) => px(x, y, w, h, `rgba(255,255,255,${a})`);
  g(L + T + 2, top + 6, H - 34, 0.2, 2);
  g(L + T + 2, top + H - 24, 6, 0.2, 2);
  g(L + T + 2, top + H - 14, 2, 0.2, 2);
  g(L + T + 6, top + 12, H * 0.45, 0.1);
  g(R - 4, top + 10, H * 0.6, 0.12);
  g(R - 4, top + 14 + H * 0.6, 4, 0.12);
  // искорка на ободке
  px(R + 1, M + 1, 1, 1, '#ffffff');
  px(R, M + 2, 3, 1, 'rgba(255,255,255,0.6)');
  return canvasTexture(c);
}

/** Пунктир края банки: шириной W. */
export function dashTexture(W: number): Texture {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = 1;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  for (let x = 1; x < W - 1; x += 5) ctx.fillRect(x, 0, 3, 1);
  return canvasTexture(c);
}

/** Пиксельное кольцо радиуса r — волна при слиянии. */
export function ringTexture(r: number): Texture {
  const S = 2 * r + 3;
  const p = new Painter(S, S);
  const cc = S / 2;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x + 0.5 - cc, y + 0.5 - cc);
      if (Math.abs(d - r) < 0.75) p.set(x, y, 'e');
      else if (Math.abs(d - r + 1.3) < 0.55 && (x + y) % 2 === 0) p.set(x, y, 'h');
    }
  return canvasTexture(artToCanvas(p.rows(), { e: '#ffffff', h: 'rgba(255,255,255,0.5)' }));
}

/** Лампочка гирлянды 3×5 (белая: красится tint), с цоколем. */
export const BULB = ['.k.', 'hee', 'eee', 'eee', '.e.'];
export const BULB_PAL: Palette = { k: '#2a2a3a', h: '#ffffff', e: '#dddddd' };

// ---------- комната ----------

export type RoomGeo = {
  /** Окно: x, y, ширина, высота (с рамой). */
  win: { x: number; y: number; w: number; h: number };
  /** Верх подоконника. */
  sillY: number;
  /** Где проходит фрамуга (горизонтальная перекладина окна). */
  transomY: number;
};

const FRAME_W = 4;
const SILL_H = 7;

/** Высота подоконника под банкой. */
export const SILL = SILL_H;

/**
 * Комната: обои, окно в зимнюю ночь, деревянная рама с инеем и подоконник.
 * back — стена и вид за окном (между ними идёт снегопад), front — рама, иней и подоконник.
 */
export function roomTexture(w: number, h: number, geo: RoomGeo, layer: 'back' | 'front'): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, ww: number, hh: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, ww, hh);
  };
  const rand = rng(23);
  const { win, sillY } = geo;
  const gx = win.x + FRAME_W;
  const gy = win.y + FRAME_W;
  const gw = win.w - 2 * FRAME_W;
  const gh = sillY - gy;
  if (layer === 'front') {
    roomFront(px, rand, w, geo, gx, gy, gw, gh);
    return canvasTexture(c);
  }
  // обои: тёплые полосы и ромбики
  for (let x = 0; x < w; x++) px(x, 0, 1, h, x % 8 < 4 ? '#3a1f2e' : '#33192a');
  for (let y = 4; y < h; y += 10)
    for (let x = 4 + ((y / 10) % 2) * 4; x < w; x += 8) {
      px(x - 1, y, 3, 1, '#57303d');
      px(x, y - 1, 1, 3, '#57303d');
      px(x, y, 1, 1, '#7a4a45');
    }

  // небо за окном
  const bands = ['#050820', '#070c28', '#0a1234', '#0e1a44', '#142354', '#1b2d64', '#24376e'];
  for (let y = 0; y < gh; y++) {
    const f = Math.min((y / (gh * 0.85)) * bands.length, bands.length - 1);
    const i = Math.floor(f);
    for (let x = 0; x < gw; x++) {
      const next = i + 1 < bands.length && f - i > 0.55 && (x + y) % 2 === 0;
      px(gx + x, gy + y, 1, 1, next ? bands[i + 1] : bands[i]);
    }
  }
  for (let i = 0; i < (gw * gh) / 120; i++) px(gx + Math.floor(rand() * gw), gy + Math.floor(rand() * gh * 0.62), 1, 1, rand() > 0.7 ? '#ffffff' : '#6f7cb4');
  // луна
  const mx = gx + gw - 16;
  const my = geo.transomY + 15;
  for (let y = -7; y <= 7; y++)
    for (let x = -7; x <= 7; x++) {
      if (x * x + y * y > 50) continue;
      px(mx + x, my + y, 1, 1, (x + 2) ** 2 + (y + 2) ** 2 > 60 ? '#d9cfa6' : '#f6efcf');
    }
  px(mx + 1, my - 3, 2, 2, '#e2d6ad');
  px(mx - 4, my + 1, 2, 1, '#e2d6ad');
  // дальние холмы, ёлочки и домики с огоньками
  const ridge = (x: number, base: number, amp: number, ph: number) => Math.round(base + Math.sin(x * 0.05 + ph) * amp + Math.sin(x * 0.13 + ph) * amp * 0.4);
  const hillA = gy + gh * 0.62;
  for (let x = 0; x < gw; x++) {
    const t = ridge(x, hillA, 4, 1.2);
    for (let y = t; y < gy + gh; y++) px(gx + x, y, 1, 1, y === t ? '#6f82bf' : (x + y) % 2 ? '#3c4f8c' : '#44579a');
  }
  for (let x = 3; x < gw - 3; x += 4 + Math.floor(rand() * 7)) {
    const th = 4 + Math.floor(rand() * 6);
    const yb = ridge(x, hillA, 4, 1.2) + 1;
    for (let r = 0; r < th; r++) {
      const half = Math.floor(r * 0.4);
      px(gx + x - half, yb - th + r, half * 2 + 1, 1, r === 0 ? '#c9d4f2' : '#1f2c60');
    }
  }
  const hillB = gy + gh * 0.78;
  for (let x = 0; x < gw; x++) {
    const t = ridge(x, hillB, 3, 3.1);
    for (let y = t; y < gy + gh; y++) px(gx + x, y, 1, 1, y === t ? '#eef3ff' : (x + y) % 2 && y - t < 4 ? '#b9c6e6' : '#a3b3df');
  }
  // домики на дальнем холме
  for (const fx of [0.18, 0.74]) {
    const hx = gx + Math.round(gw * fx);
    const hy = ridge(Math.round(gw * fx), hillA, 4, 1.2) - 1;
    px(hx - 4, hy - 5, 9, 6, '#2a2440');
    for (let r = 0; r < 4; r++) px(hx - 5 + r, hy - 6 - r, 11 - r * 2, 1, r === 3 ? '#eef3ff' : '#dfe7fb');
    px(hx - 2, hy - 3, 2, 2, '#ffd47a');
    px(hx + 2, hy - 3, 1, 2, '#ffb84d');
    px(hx + 2, hy - 9, 2, 3, '#2a2440');
  }
  return canvasTexture(c);
}

type Px = (x: number, y: number, w: number, h: number, col: string) => void;

function roomFront(px: Px, rand: () => number, w: number, geo: RoomGeo, gx: number, gy: number, gw: number, gh: number): void {
  const { win, sillY } = geo;
  // иней по углам стёкол
  const frost = (cx: number, cy: number, sx: number, sy: number, R: number) => {
    for (let y = 0; y < R; y++)
      for (let x = 0; x < R; x++) {
        const d = Math.hypot(x, y) / R + (rand() - 0.5) * 0.35;
        if (d > 1) continue;
        const col = d < 0.45 ? 'rgba(235,245,255,0.85)' : d < 0.75 ? 'rgba(200,225,255,0.55)' : (x + y) % 2 ? 'rgba(180,210,255,0.3)' : '';
        if (col) px(cx + sx * x, cy + sy * y, 1, 1, col);
      }
  };
  frost(gx, gy, 1, 1, 14);
  frost(gx + gw - 1, gy, -1, 1, 11);
  frost(gx, gy + gh - 1, 1, -1, 16);
  frost(gx + gw - 1, gy + gh - 1, -1, -1, 18);
  // рама
  const wood = ['#2e180f', '#5b331f', '#80502f', '#a46c40'];
  for (let i = 0; i < FRAME_W; i++) {
    const col = wood[Math.min(3, i === 0 ? 0 : i === FRAME_W - 1 ? 1 : 2 + (i % 2))];
    px(win.x + i, win.y + i, win.w - 2 * i, 1, i === 1 ? wood[3] : col);
    px(win.x + i, win.y + i, 1, sillY - win.y - i, i === 1 ? wood[3] : col);
    px(win.x + win.w - 1 - i, win.y + i, 1, sillY - win.y - i, col);
  }
  // переплёт: фрамуга над банкой (сквозь банку рама не просвечивает)
  const my2 = geo.transomY;
  px(gx, my2, gw, 3, wood[2]);
  px(gx, my2, gw, 1, wood[3]);
  px(gx, my2 + 3, gw, 1, wood[0]);
  frost(gx, my2 + 4, 1, 1, 9);
  frost(gx + gw - 1, my2 + 4, -1, 1, 8);
  frost(gx, my2 - 1, 1, -1, 7);
  frost(gx + gw - 1, my2 - 1, -1, -1, 6);
  // подоконник
  px(0, sillY - 1, w, 1, '#2e180f');
  px(0, sillY, w, 2, '#d39a62');
  px(0, sillY + 2, w, 1, '#b07a48');
  px(0, sillY + 3, w, SILL_H - 4, '#80502f');
  for (let x = 2; x < w; x += 9) px(x, sillY + 4, 4, 1, '#8f5c37');
  px(0, sillY + SILL_H - 1, w, 1, '#2e180f');
  px(0, sillY + SILL_H, w, 2, 'rgba(0,0,0,0.35)');
}

/** Деревянная табличка под цепочкой предметов. */
export function plaqueTexture(w: number, h: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, ww: number, hh: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, ww, hh);
  };
  px(1, 0, w - 2, h, '#2e180f');
  px(0, 1, w, h - 2, '#2e180f');
  px(1, 1, w - 2, h - 2, '#6b3f26');
  px(2, 2, w - 4, h - 4, '#5b331f');
  for (let y = 3; y < h - 3; y += 3) px(3 + ((y * 7) % 11), y, 6 + ((y * 5) % 9), 1, '#64391f');
  px(2, 1, w - 4, 1, '#a46c40');
  // гвоздики
  for (const x of [3, w - 4]) {
    px(x, Math.floor(h / 2) - 1, 1, 1, '#d8c7a0');
    px(x, Math.floor(h / 2), 1, 1, '#6e5a3a');
  }
  return canvasTexture(c);
}
