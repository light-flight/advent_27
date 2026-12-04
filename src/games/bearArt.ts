// Арт для игры «Комары»: спящий медвежонок, кровать, одеяло, комары. Рисуется фигурами через Painter.
import { Painter } from '../painter';

/** Цвета игры, дополнение к общей палитре. */
export const BEAR_PAL_EXTRA = {
  B: '#a06a43', // мех
  h: '#6f4529', // тень меха
  m: '#e8bd8a', // мордочка, подушечки лап
  P: '#f291a3', // розовые щёчки, уши
  i: 'rgba(214,230,255,0.7)', // крылышки комара
  x: '#d6dbec', // светлые полоски комара
  X: '#2d2840', // тёмные полоски комара
  '1': '#c4473d', // одеяло: красный
  '2': '#efe0b8', // одеяло: кремовый
  '3': '#3f7d55', // одеяло: зелёный
  '4': '#dd9f3d', // одеяло: горчичный
  '!': '#93302a',
  '@': '#c9b68a',
  '#': '#2c5b3d',
  $: '#a8742a',
};

export type Face = 'sleep' | 'snore' | 'annoyed' | 'awake' | 'happy';

/** Голова на подушке. Центр головы — HEAD.cx, HEAD.cy. */
export const HEAD = { w: 46, h: 36, cx: 27, cy: 21 };

export function bearHead(face: Face): string[] {
  const { cx, cy } = HEAD;
  const p = new Painter(HEAD.w, HEAD.h);
  // правое ухо (левое спрятано под колпаком)
  p.ellipse(cx + 11, 13.5, 4.4, 4.4, 'B').ellipse(cx + 11, 13.5, 2.2, 2.2, 'P');
  // голова: снизу справа тень
  p.ellipse(cx, cy, 12.5, 10.5, (x, y) => {
    const dx = (x + 0.5 - cx + 2.5) / 12.5;
    const dy = (y + 0.5 - cy + 2.5) / 10.5;
    return dx * dx + dy * dy > 1 ? 'h' : 'B';
  });
  // мордочка, нос с бликом, щёчки
  p.ellipse(cx + 1, 26, 6.5, 4.3, 'm');
  p.ellipse(cx + 1, 23.2, 2.4, 1.6, 'k').set(cx, 22, 'e');
  p.dots([[cx - 8, 25], [cx - 7, 25], [cx + 9, 25], [cx + 10, 25]], 'P');

  const L = cx - 6;
  const R = cx + 6;
  const E = 20;
  const closed = (x: number) => p.dots([[x - 2, E], [x - 1, E + 1], [x, E + 1], [x + 1, E + 1], [x + 2, E]], 'k');
  const happy = (x: number) => p.dots([[x - 2, E + 1], [x - 1, E], [x, E], [x + 1, E], [x + 2, E + 1]], 'k');
  const open = (x: number, lid: boolean) => {
    // круглый глаз: обводка без уголков, белок, зрачок
    p.rect(x - 1, E - 2, 3, 1, 'k').rect(x - 1, E + 2, 3, 1, 'k').rect(x - 2, E - 1, 1, 3, 'k').rect(x + 2, E - 1, 1, 3, 'k');
    p.rect(x - 1, E - 1, 3, 3, 'e').rect(x - 1, E, 2, 2, 'k');
    if (lid) p.rect(x - 1, E - 1, 3, 1, 'h').rect(x - 1, E - 2, 3, 1, 'k');
  };
  const mx = cx + 1;
  switch (face) {
    case 'sleep':
      closed(L);
      closed(R);
      p.dots([[mx, 25], [mx - 1, 26], [mx - 2, 26], [mx + 1, 26], [mx + 2, 26]], 'k');
      break;
    case 'snore':
      closed(L);
      closed(R);
      p.dots([[mx, 25]], 'k').rect(mx - 2, 26, 4, 3, 'k').rect(mx - 1, 27, 2, 1, 'R');
      break;
    case 'annoyed':
      closed(L);
      open(R, true);
      p.dots([[R - 3, E - 4], [R - 2, E - 4], [R - 1, E - 3], [R, E - 3], [R + 1, E - 3]], 'k');
      p.dots([[mx, 25], [mx - 3, 27], [mx - 2, 26], [mx - 1, 27], [mx, 26], [mx + 1, 27], [mx + 2, 26], [mx + 3, 27]], 'k');
      break;
    case 'awake':
      open(L, false);
      open(R, false);
      p.dots([[L - 3, E - 5], [L - 2, E - 5], [L - 1, E - 4], [L, E - 4], [L + 1, E - 3]], 'k');
      p.dots([[R - 1, E - 3], [R, E - 4], [R + 1, E - 4], [R + 2, E - 5], [R + 3, E - 5]], 'k');
      p.dots([[mx, 25], [mx - 3, 28], [mx - 2, 27], [mx - 1, 27], [mx, 27], [mx + 1, 27], [mx + 2, 27], [mx + 3, 28]], 'k');
      break;
    case 'happy':
      happy(L);
      happy(R);
      p.dots([[mx, 25], [mx - 3, 26], [mx - 2, 27], [mx - 1, 27], [mx, 27], [mx + 1, 27], [mx + 2, 27], [mx + 3, 26]], 'k');
      break;
  }

  // ночной колпак набок, кисточка свисает на подушку
  const A: [number, number] = [cx - 14, 18.5];
  const B: [number, number] = [cx + 8, 10.5];
  const T: [number, number] = [6, 7];
  p.tri(A, B, T, (x, y) => {
    // полоски поперёк колпака и тень снизу
    const along = ((x + 0.5 - T[0]) * (B[0] - T[0]) + (y + 0.5 - T[1]) * (B[1] - T[1])) / Math.hypot(B[0] - T[0], B[1] - T[1]);
    if (Math.floor(along / 5) % 2 === 1) return 'w';
    return y > 14 ? 'R' : 'r';
  });
  p.line([A[0] - 1, A[1] + 0.5], [B[0] + 1, B[1] - 0.5], 3.6, 'w');
  p.line([A[0] - 1, A[1] + 1.8], [B[0] + 1, B[1] + 0.8], 1.2, 'W');
  p.ellipse(5.5, 9, 3.6, 3.6, (x, y) => (x + y > 15 ? 'W' : 'w'));
  return p.outline().rows();
}

export const PILLOW = (() => {
  const p = new Painter(48, 18);
  p.ellipse(24, 9, 22.5, 7.5, (_, y) => (y > 11 ? 'W' : 'w'));
  p.dots([[6, 5], [42, 5], [7, 13], [41, 13]], 'W');
  return p.outline().rows();
})();

/** Одеяло-лоскутное, под ним медвежонок. Левый край укрывает подбородок. */
export const QUILT = (() => {
  const W = 108;
  const H = 36;
  const p = new Painter(W, H);
  const ox = 1;
  const inBody = (x: number, y: number) => {
    const e = (cx: number, cy: number, rx: number, ry: number) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
    return e(ox + 34, 19, 34, 15) || e(ox + 78, 22, 26, 11) || (y >= 22 && y <= 33 && x >= ox && x <= ox + 102);
  };
  const top = (x: number) => {
    for (let y = 0; y < H; y++) if (inBody(x, y)) return y;
    return H;
  };
  const light = ['1', '2', '3', '4'];
  const dark = ['!', '@', '#', '$'];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inBody(x, y)) continue;
      // зубчатый подол
      if (y === 33 && (x - ox) % 5 === 4) continue;
      const depth = y - top(x);
      const cell = Math.floor((x - ox) / 9) + Math.floor((y + 3) / 8) * 3;
      const seam = (x - ox) % 9 === 0 || (y + 3) % 8 === 0;
      let c = seam ? dark[cell % 4] : light[cell % 4];
      // свисающий край — в тени
      if (y >= 27 && !seam && (x + y) % 2 === 0) c = dark[cell % 4];
      // отвёрнутая простыня у подбородка
      if (x - ox < 26 && depth < 4) c = depth === 3 ? 'W' : 'w';
      p.set(x, y, c);
    }
  // лапа поверх одеяла
  p.ellipse(ox + 16, 9.5, 5, 3.4, (_, y) => (y > 10 ? 'h' : 'B'));
  p.dots([[ox + 19, 8], [ox + 20, 10], [ox + 19, 11]], 'm');
  return p.outline().rows();
})();

/** Пятки торчат из-под одеяла. */
export const FEET = (() => {
  const p = new Painter(18, 22);
  const foot = (x: number, y: number) => {
    p.ellipse(x, y, 4.2, 6, 'B');
    p.ellipse(x, y + 1.5, 2.4, 3, 'm');
    p.dots([[x - 3, y - 4], [x, y - 5], [x + 2, y - 4]], 'm');
  };
  foot(6, 9);
  foot(12, 12);
  return p.outline().rows();
})();

export const BED = (() => {
  const W = 152;
  const H = 54;
  const p = new Painter(W, H);
  // изголовье
  p.rect(1, 6, 10, 48, 'Y').rect(2, 6, 2, 48, 'y').rect(4, 14, 5, 2, 't').rect(4, 22, 5, 2, 't');
  p.ellipse(6, 5, 4, 4, (x, y) => (x + y < 9 ? 'e' : 'y'));
  // матрас и рама
  p.rect(11, 30, 136, 6, 'w').rect(11, 34, 136, 2, 'W');
  p.rect(11, 36, 136, 6, 'y').rect(11, 41, 136, 1, 'Y');
  for (let x = 20; x < 140; x += 14) p.rect(x, 38, 6, 1, 'Y');
  p.rect(13, 42, 4, 12, 'Y').rect(139, 42, 4, 12, 'Y');
  // изножье
  p.rect(143, 24, 7, 30, 'Y').rect(144, 24, 2, 30, 'y');
  p.ellipse(146.5, 23, 3.5, 3.5, (x, y) => (x + y < 167 ? 'e' : 'y'));
  return p.outline().rows();
})();

/** Тапочки у кровати. */
export const SLIPPERS = (() => {
  const p = new Painter(30, 8);
  for (const x of [2, 16]) {
    p.ellipse(x + 6, 4.5, 6, 2.8, (_, py) => (py > 5 ? 'R' : 'r'));
    p.ellipse(x + 9, 3, 2.3, 2, 'w');
  }
  return p.outline().rows();
})();

/** Комар (полосатый, чтобы видно было и на тёмном), смотрит влево. Два кадра крыльев. */
export const MOSQUITO_UP = [
  '.....iii.....',
  '....iiiii....',
  '.....iiXX....',
  'XXXXXXXXxXxX.',
  '....xX.XxXxXx',
  '...x.x.x.....',
  '..x..x..x....',
  '.x...x...x...',
];
export const MOSQUITO_DOWN = [
  '.............',
  '.............',
  '.......XX....',
  'XXXXXXXXxXxX.',
  '....xXiXxXxXx',
  '...xiiiii....',
  '..x.iiix.x...',
  '.x...x.......',
];
/** Насосался: брюшко красное и раздутое. */
export const fullMosquito = (rows: string[]) =>
  rows.map((r, y) => (y === 3 || y === 4 ? r.slice(0, 8) + r.slice(8).replace(/[xX]/g, (c) => (c === 'x' ? 'r' : 'R')) : r));

/** Прихлопнутый комар: клякса, лапки и крылышки в разные стороны. */
export const SPLAT = [
  '..x...i..x.',
  '.x..XXX..i.',
  'i..XXXXX...',
  '..XXxXXxX.x',
  '.xXXXXXXX..',
  '...XXxXX..i',
  '.i..XXX..x.',
  '..x..x.....',
];
export const bloodySplat = (rows: string[]) => rows.map((r, y) => r.replace(/X/g, (_, x: number) => ((x + y) % 3 === 0 ? 'X' : 'r')));

/** Храп: буква Z улетает вверх. */
export const ZED = ['wwwww', '...w.', '..w..', '.w...', 'wwwww'];

/** Шишка от укуса. */
export const BUMP = ['.P.', 'PrP', '.P.'];

export const MOON_ICON = (() => {
  const p = new Painter(11, 11);
  p.ellipse(5.5, 5.5, 4.8, 4.8, 'w');
  p.ellipse(7.6, 4, 3.8, 3.8, '.');
  return p.recolor((x, y) => ((x + y) % 5 === 0 ? 'W' : undefined)).rows();
})();

export const SUN_ICON = (() => {
  const p = new Painter(13, 13);
  p.dots([[6, 0], [6, 1], [6, 11], [6, 12], [0, 6], [1, 6], [11, 6], [12, 6], [2, 2], [10, 2], [2, 10], [10, 10]], 'G');
  p.ellipse(6.5, 6.5, 3.8, 3.8, 'G').ellipse(5.5, 5.5, 1.2, 1.2, 'e');
  return p.rows();
})();

/** Медвежонок для окошка дома и облачка с репликой: голова в колпаке. 18×16 */
export const BEAR_PORTRAIT = (() => {
  const p = new Painter(18, 16);
  const cx = 9;
  p.ellipse(3.5, 6.5, 2.4, 2.4, 'B').ellipse(14.5, 6.5, 2.4, 2.4, 'B').set(3, 6, 'P').set(14, 6, 'P');
  p.ellipse(cx, 10, 6.6, 5.6, (_, y) => (y > 13 ? 'h' : 'B'));
  p.ellipse(cx, 12, 3, 2.1, 'm');
  p.dots([[cx - 1, 11], [cx, 11]], 'k');
  p.dots([[cx - 3, 9], [cx + 2, 9]], 'k').dots([[cx - 3, 8], [cx + 2, 8]], 'e');
  p.dots([[cx - 5, 11], [cx + 4, 11]], 'P');
  p.tri([4, 6.5], [14, 6.5], [15, 1], (_, y) => (y < 3 ? 'R' : 'r'));
  p.rect(4, 5, 10, 2, 'w');
  p.ellipse(15.5, 2, 1.7, 1.7, 'w');
  return p.outline().rows();
})();
