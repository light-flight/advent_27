// Арт для игры «Сани Деда Мороза»: сани, олень, тучи с сосульками, ёлки, домики с трубами,
// дальние горы, холмы, деревня и рамка-окошко для лица с камеры. Рисуется фигурами через Painter
// и попиксельно на canvas — всё в пиксель-арте, без сглаживания.
import { Painter } from '../painter';
import { PAL } from '../sprites';
import { canvasTexture, rng, type Palette } from '../pixel';
import type { Texture } from 'pixi.js';

/** Палитра игры: общая + своё. */
export const VS_PAL: Palette = {
  ...PAL,
  m: '#f2c29b', // лицо
  P: '#e98a8a', // румянец, нос
  q: '#a4703f', // мешок
  Q: '#6e4626', // тень мешка
  O: '#b8862a', // тёмное золото
  H: '#8e2b31', // корпус саней
  I: '#b8433f', // блик на корпусе
  B: '#9a6a43', // шерсть оленя
  h: '#6a4228', // тень шерсти
  // туча
  '1': '#ffffff',
  '2': '#e6ecf8',
  '3': '#c3cde6',
  '4': '#9eabcf',
  '5': '#5b6894',
  // сосульки
  V: '#a3b3e0', // глубокая тень снега
  i: '#f2fbff',
  j: '#a9dcf7',
  J: '#5f9fd3',
  // ёлка
  v: '#3f9460', // светлая хвоя
  K: '#0e2a1d', // контур ёлки
  // огоньки
  '6': '#ff5d5d',
  '7': '#ffd257',
  '8': '#6fd3ff',
  '9': '#ff8fe0',
  // дом
  z: '#a44a3a', // кирпич
  Z: '#6e2f26', // тень кирпича
  x: '#2c3a66', // тёмное стекло
  X: '#1d2747',
  L: '#ffc85e', // свет в окне
  M: '#fff0b8', // яркий центр окна
  // рамка-окошко
  f: '#9b6236',
  F: '#5e3a1f',
};

/** Сани с Дедом Морозом и мешком подарков, нос вправо. 32×24. Центр спрайта — (16, 12). */
export const SLEIGH = (() => {
  const p = new Painter(32, 24);
  // подарок выглядывает из мешка
  p.rect(5, 1, 5, 4, 'n').rect(7, 1, 1, 4, 'G').rect(5, 2, 5, 1, 'G').dots([[6, 0], [8, 0]], 'G');
  // мешок за спиной
  p.ellipse(7.5, 10, 4.6, 4.8, (x) => (x > 9 ? 'Q' : 'q'));
  p.rect(5, 5, 5, 1, 'Q').dots([[4, 4], [10, 4]], 'q');
  // шуба с белой опушкой
  p.ellipse(17, 12.5, 5, 4.5, (x) => (x > 19 ? 'R' : 'r'));
  p.rect(17, 9, 1, 6, 'w');
  // рука вперёд, к вожжам: опушка на рукаве, рукавица
  p.line([20, 11], [24, 10.5], 2.2, 'r');
  p.dots([[23, 10], [23, 11]], 'w').dots([[24, 10], [25, 10], [24, 11], [25, 11]], 'k');
  // лицо, борода, усы, глаз, нос
  p.ellipse(17.5, 6, 2.8, 2.8, 'm');
  p.ellipse(18, 9.2, 3.6, 2.8, (_, y) => (y > 10 ? 'W' : 'w'));
  p.dots([[16, 7], [17, 7], [18, 7], [19, 7], [20, 7]], 'w');
  p.set(18, 5, 'k').set(20, 6, 'P').set(19, 6, 'P');
  // колпак свисает назад, помпон
  p.tri([14.5, 4.5], [21, 4], [12, 0], (x) => (x < 15 ? 'R' : 'r'));
  p.rect(14, 3, 7, 2, 'w');
  p.ellipse(11.5, 1.5, 1.7, 1.7, 'w');
  // корпус саней: тёмная вишня с золотым бортом
  p.rect(3, 10, 4, 10, 'H');
  p.rect(4, 15, 22, 5, 'H');
  p.ellipse(25.5, 15, 4, 5, 'H');
  p.rect(5, 16, 20, 1, 'I').rect(3, 11, 1, 8, 'I');
  p.rect(4, 19, 23, 1, 'R');
  p.rect(3, 10, 4, 1, 'G').rect(7, 15, 17, 1, 'G');
  // узор на боку и завиток на носу
  p.dots([[9, 17], [10, 18], [11, 17], [14, 17], [15, 18], [16, 17], [19, 17], [20, 18], [21, 17]], 'O');
  p.dots([[27, 10], [28, 10], [29, 11], [29, 12], [28, 13], [27, 12]], 'G');
  // полозья
  p.rect(8, 20, 1, 2, 'G').rect(21, 20, 1, 2, 'G');
  p.rect(3, 22, 25, 1, 'G');
  p.dots([[2, 21], [28, 21], [29, 20], [29, 19], [28, 18], [27, 19]], 'G');
  return p.outline().rows();
})();

/** Олень в упряжке, скачет вправо. Два кадра галопа. 19×18. */
function reindeer(frame: 0 | 1): string[] {
  const p = new Painter(19, 18);
  // ноги под телом рисуем первыми
  const leg = (a: [number, number], b: [number, number]) => {
    p.line(a, b, 1.3, 'h');
    p.set(Math.round(b[0] - 0.5), Math.round(b[1] - 0.5), 'k');
  };
  if (frame === 0) {
    leg([12, 12], [16, 16]);
    leg([11, 12], [13.5, 16.5]);
    leg([5, 12], [1.5, 16]);
    leg([6, 12], [3.5, 16.5]);
  } else {
    leg([12, 12], [12.5, 16.5]);
    leg([11, 12], [10, 16]);
    leg([5, 12], [6.5, 16.5]);
    leg([6, 12], [4.5, 16]);
  }
  // туловище, светлое брюшко
  p.ellipse(8.5, 10, 5.8, 3.3, (_, y) => (y >= 12 ? 'h' : 'B'));
  p.dots([[6, 12], [7, 12], [8, 12], [9, 12], [10, 12]], 'c');
  // хвостик
  p.dots([[2, 8], [2, 9]], 'c');
  // шея и голова
  p.line([12, 9], [14.5, 5.5], 2.8, 'B');
  p.ellipse(15.5, 5, 2.3, 1.9, 'B');
  p.ellipse(17.3, 6, 1.4, 1.1, 'c');
  p.set(18, 5, 'k').set(16, 4, 'k').set(14, 3, 'h');
  // рога
  p.dots([[15, 2], [15, 1], [14, 0], [16, 0], [13, 1], [17, 1], [14, 2]], 'y');
  // упряжь с бубенчиком
  p.dots([[12, 8], [13, 7], [14, 6], [11, 9]], 'r');
  p.set(12, 10, 'G').set(10, 9, 'r').set(9, 9, 'r');
  return p.outline().rows();
}
export const REINDEER = [reindeer(0), reindeer(1)];

/** Иконка саней для полоски прогресса. */
export const SLEIGH_ICON = SLEIGH;

/** Ёлочная звезда для конца полоски прогресса. 9×9. */
export const STAR_ICON = (() => {
  const p = new Painter(9, 9);
  p.tri([4.5, 0], [1, 6], [8, 6], 'G');
  p.tri([4.5, 9], [1, 3], [8, 3], 'G');
  p.set(4, 3, 'e');
  return p.outline().rows();
})();

/**
 * Туча с сосульками свисает сверху: столб облачных клубов высотой h,
 * снизу пухлый край, под ним сосульки. Возвращает арт и высоту тела (без сосулек).
 */
export function cloudArt(w: number, h: number, seed: number): string[] {
  const rand = rng(seed);
  const p = new Painter(w, h + 11);
  const puff = (cx: number, cy: number, r: number) =>
    p.ellipse(cx, cy, r, r * 0.9, (x, y) => {
      const dx = (x + 0.5 - cx) / r;
      const dy = (y + 0.5 - cy) / (r * 0.9);
      const lit = -dx * 0.55 - dy * 0.85;
      const shade = dx * 0.5 + dy * 0.85;
      if (shade > 0.78) return '4';
      if (shade > 0.45) return '3';
      if (lit > 0.6) return '1';
      return '2';
    });
  // крупные клубы сверху вниз, то левее, то правее: нижние ложатся поверх верхних
  let side = rand() < 0.5 ? -1 : 1;
  for (let y = -10; y < h - 14; y += 10 + rand() * 4) {
    const r = Math.min(w / 2 - 1, 12 + rand() * 5);
    puff(w / 2 + side * (w / 2 - r - 0.5) * (0.5 + rand() * 0.5), y, r);
    // мелкий клуб с другого края — неровный силуэт
    if (rand() < 0.7) {
      const r2 = 5 + rand() * 3;
      puff(w / 2 - side * (w / 2 - r2 - 0.5), y + 5 + rand() * 3, r2);
    }
    side = -side;
  }
  // пухлый низ: три-четыре больших клуба
  const n = 3 + Math.floor(rand() * 2);
  for (let i = 0; i < n; i++) {
    const r = 6 + rand() * 3;
    const cx = r + 0.5 + ((w - 2 * r - 1) * i) / (n - 1);
    puff(cx, h - r - (i % 2 === 0 ? 0 : 2) - rand() * 2, r);
  }
  p.outline('5');
  // сосульки по нижней кромке
  const bottom = (x: number) => {
    for (let y = p.h - 1; y >= 0; y--) if (p.get(x, y) !== '.') return y;
    return -1;
  };
  for (let x = 3; x < w - 3; x += 2 + Math.floor(rand() * 3)) {
    const b = bottom(x);
    if (b < 0 || b < h - 9) continue;
    const len = 2 + Math.floor(rand() * rand() * 9);
    for (let k = 1; k <= len; k++) p.set(x, b + k, k === len ? 'J' : k === 1 ? 'i' : 'j');
    if (len > 5) {
      p.set(x + 1, b + 1, 'j').set(x + 1, b + 2, 'J');
    }
  }
  return p.rows();
}

/** Облачная пелена вдоль верха экрана — от неё свисают тучи. Повторяется по ширине. */
export function cloudBandTexture(): Texture {
  const w = 120;
  const h = 30;
  const rand = rng(41);
  const p = new Painter(w + 20, h);
  const puff = (cx: number, cy: number, r: number) =>
    p.ellipse(cx, cy, r, r * 0.85, (x, y) => {
      const dx = (x + 0.5 - cx) / r;
      const dy = (y + 0.5 - cy) / (r * 0.85);
      const shade = dx * 0.5 + dy * 0.85;
      if (shade > 0.78) return '4';
      if (shade > 0.45) return '3';
      if (-dx * 0.55 - dy * 0.85 > 0.6) return '1';
      return '2';
    });
  p.rect(0, 0, w + 20, 10, '3');
  for (let x = 0; x < w + 20; x += 7 + rand() * 4) puff(x, 8 + rand() * 3, 6 + rand() * 3);
  for (let x = 4; x < w + 20; x += 9 + rand() * 5) puff(x, 15 + rand() * 4, 5 + rand() * 3);
  p.outline('5');
  // бесшовный повтор: правый хвост накладываем на левый край
  const rows = p.rows();
  const out = rows.map((row) => {
    const chars = row.slice(0, w).split('');
    for (let x = 0; x < 20; x++) if (row[w + x] !== '.' && x < w) chars[x] = row[w + x];
    return chars.join('');
  });
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  out.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = VS_PAL[row[x]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return canvasTexture(c);
}

/** Ёлка от земли вверх, высотой h. Огоньки гирлянды — отдельным списком, чтобы светились ночью. */
export function firArt(h: number, seed: number): { rows: string[]; w: number; bulbs: [number, number, number][]; star: boolean } {
  const rand = rng(seed);
  let w = Math.round(Math.min(34, Math.max(20, h * 0.42)));
  if (w % 2 === 0) w += 1;
  const cx = w / 2;
  const p = new Painter(w, h);
  const trunk = 5;
  // ствол
  p.rect(Math.floor(cx) - 2, h - trunk, 4, trunk, 't').rect(Math.floor(cx) + 1, h - trunk, 1, trunk, 'T');
  // ярусы веток сверху вниз, каждый шире и наползает на предыдущий
  const star = rand() < 0.5;
  let y = star ? 4 : 2;
  const tiers: [number, number, number][] = [];
  while (y < h - trunk - 4) {
    const th = 7 + Math.floor(rand() * 3);
    const yb = Math.min(y + th + 3, h - trunk + 1);
    const hw = Math.min(w / 2 - 0.5, 4 + (yb - 2) * 0.32 + rand());
    tiers.push([y, yb, hw]);
    y += th;
  }
  for (const [yt, yb, hw] of tiers) {
    p.tri([cx, yt], [cx - hw - 0.5, yb], [cx + hw + 0.5, yb], (x, yy) => {
      const rel = (x + 0.5 - cx) / hw;
      if (yy >= yb - 1 && (x % 3 === 0)) return 'N';
      if (rel > 0.25) return 'N';
      if (rel < -0.45 && (x + yy) % 2 === 0) return 'v';
      return 'n';
    });
  }
  // снег на ветках: куда сверху ничего не закрывает
  const snow: [number, number][] = [];
  for (let yy = 1; yy < h - trunk; yy++)
    for (let x = 0; x < w; x++) {
      const c = p.get(x, yy);
      if (c !== 'n' && c !== 'N' && c !== 'v') continue;
      if (p.get(x, yy - 1) === '.') snow.push([x, yy]);
      else if (p.get(x, yy - 2) === '.' && p.get(x, yy - 1) !== 'w' && rand() < 0.4) snow.push([x, yy]);
    }
  for (const [x, yy] of snow) p.set(x, yy, p.get(x, yy - 1) === '.' ? 'w' : 'W');
  // огоньки гирлянды
  const bulbs: [number, number, number][] = [];
  for (let k = 0; k < h / 5; k++) {
    const yy = 6 + Math.floor(rand() * (h - trunk - 8));
    const x = Math.floor(rand() * w);
    const c = p.get(x, yy);
    if ((c !== 'n' && c !== 'N') || p.get(x - 1, yy) === '.' || p.get(x + 1, yy) === '.') continue;
    const color = Math.floor(rand() * 4);
    p.set(x, yy, String(6 + color));
    bulbs.push([x, yy, color]);
  }
  if (star) {
    const sx = Math.floor(cx);
    p.dots([[sx, 0], [sx - 1, 1], [sx, 1], [sx + 1, 1], [sx, 2], [sx - 1, 3], [sx + 1, 3]], 'G').set(sx, 1, 'e');
  }
  p.outline('K');
  return { rows: p.rows(), w, bulbs, star };
}

/** Огни ёлочной гирлянды (в порядке номеров огоньков в firArt). */
export const BULB_COLORS = [0xff5d5d, 0xffd257, 0x6fd3ff, 0xff8fe0];

/**
 * Домик с печной трубой, от земли вверх высотой h. Крыша под толстым снегом.
 * Если h больше домика — домик стоит на заснеженной горке с камнями.
 * lit — те же размеры, только светящиеся окна: показываем их ночью поверх тёмных.
 * ox — где в картинке левый край домика (горка шире него).
 */
export function houseArt(
  h: number,
  seed: number,
): { rows: string[]; lit: string[]; w: number; ox: number; houseW: number; houseH: number; roofY: number; chimney: { x: number; w: number }; windows: [number, number][] } {
  const rand = rng(seed);
  const hw = 44;
  const houseH = Math.min(h, 52 + Math.floor(rand() * 12));
  const hillH = h - houseH;
  const pad = hillH > 0 ? Math.min(22, Math.round(6 + hillH * 0.3)) : 0;
  const w = hw + pad * 2;
  const ox = pad;
  const p = new Painter(w, h);
  const lit = new Painter(w, h);

  // горка: снег с камнями, книзу шире
  if (hillH > 0) {
    const top = houseH - 3;
    for (let y = top; y < h; y++) {
      const t = (y - top) / Math.max(1, h - top);
      const half = hw / 2 + 1 + pad * Math.sqrt(t) - Math.sin(y * 0.7) * 0.6;
      for (let x = 0; x < w; x++) {
        const rel = (x + 0.5 - w / 2) / half;
        if (Math.abs(rel) > 1) continue;
        // свет слева, справа тень шахматкой, у правого края — глубже
        let c = 'w';
        if (rel > 0.78) c = (x + y) % 2 === 0 ? 'V' : 'W';
        else if (rel > 0.45) c = 'W';
        else if (rel > 0.2) c = (x + y) % 2 === 0 ? 'W' : 'w';
        else if (rel < -0.6 && (x * 3 + y) % 7 === 0) c = 'e';
        p.set(x, y, c);
      }
    }
    // камни торчат из снега, сверху на них снег
    for (let k = 0; k < hillH / 9; k++) {
      const ry = top + 6 + Math.floor(rand() * Math.max(1, hillH - 8));
      const t = (ry - top) / Math.max(1, h - top);
      const half = hw / 2 + pad * Math.sqrt(t) - 4;
      const rx = w / 2 + (rand() * 2 - 1) * half * 0.8;
      const rr = 2.5 + rand() * 3;
      p.ellipse(rx, ry, rr * 1.3, rr, (x, y) => (y < ry - rr * 0.35 ? 'w' : x > rx ? 'S' : 's'));
    }
    // ёлочки на склонах горки
    for (let k = 0; k < Math.min(3, Math.floor(hillH / 14)); k++) {
      const ty = top + 14 + Math.floor(rand() * Math.max(1, hillH - 18));
      const t = (ty - top) / Math.max(1, h - top);
      const half = hw / 2 + 1 + pad * Math.sqrt(t);
      const side = k % 2 === 0 ? -1 : 1;
      const tx = Math.round(w / 2 + side * (half - 4 - rand() * 4));
      const th = 9 + Math.floor(rand() * 5);
      p.tri([tx + 0.5, ty - th], [tx - th * 0.4, ty], [tx + 1 + th * 0.4, ty], (x, y) => ((x + y) % 4 === 0 && y < ty - 2 ? 'w' : x > tx ? 'N' : 'n'));
      p.set(tx, ty - th, 'w');
    }
  }

  const chimneyAbove = 9 + Math.floor(rand() * 4);
  const roofH = 15;
  const roofY = chimneyAbove; // верх конька
  const eaves = roofY + roofH;
  const cx = ox + hw / 2;
  const chimney = { x: ox + (rand() < 0.5 ? 28 : 9), w: 7 };
  // стена из брёвен
  for (let y = eaves; y < houseH; y++)
    for (let x = ox + 4; x < ox + hw - 4; x++) {
      const row = (y - eaves) % 4;
      p.set(x, y, row === 3 ? 'T' : row === 0 ? 'y' : (x * 7 + y * 3) % 11 === 0 ? 'Y' : 't');
    }
  p.rect(ox + 4, eaves, 1, houseH - eaves, 'T').rect(ox + hw - 5, eaves, 1, houseH - eaves, 'T');
  // окна и дверь
  const windows: [number, number][] = [];
  const wy = eaves + 6;
  if (wy + 10 < houseH) {
    for (const wx of [ox + 9, ox + hw - 17]) {
      windows.push([wx, wy]);
      p.rect(wx - 1, wy - 1, 10, 10, 'F').rect(wx, wy, 8, 8, 'x');
      p.rect(wx, wy, 8, 2, 'X').rect(wx + 3, wy, 2, 8, 'F').rect(wx, wy + 3, 8, 2, 'F');
      p.rect(wx - 2, wy + 9, 12, 1, 'w').rect(wx - 1, wy + 10, 10, 1, 'W');
      lit.rect(wx, wy, 8, 8, 'L').rect(wx + 1, wy + 1, 2, 2, 'M').rect(wx + 5, wy + 5, 2, 2, 'M');
      lit.rect(wx + 3, wy, 2, 8, 'F').rect(wx, wy + 3, 8, 2, 'F');
    }
  }
  // сугроб у стены
  for (let x = ox + 2; x < ox + hw - 2; x++) {
    const sh = 2 + Math.round(Math.sin(x * 0.5) + Math.sin(x * 0.23));
    for (let k = 0; k < sh; k++) p.set(x, houseH - 1 - k, k === sh - 1 ? 'w' : 'W');
  }
  // кирпичная труба
  for (let y = 2; y < eaves; y++)
    for (let x = chimney.x; x < chimney.x + chimney.w; x++) {
      const brick = y % 3 === 0 || (x + (Math.floor(y / 3) % 2) * 2) % 4 === 0;
      p.set(x, y, brick || x === chimney.x + chimney.w - 1 ? 'Z' : 'z');
    }
  p.rect(chimney.x - 1, 2, chimney.w + 2, 2, 'z').rect(chimney.x - 1, 3, chimney.w + 2, 1, 'Z');
  // снежная шапка на трубе
  p.rect(chimney.x - 1, 0, chimney.w + 2, 2, 'w').set(chimney.x - 1, 1, 'W').set(chimney.x + chimney.w, 2, 'w');
  // крыша: доски под толстым снегом, свесы с сосульками
  p.tri([cx, roofY], [ox - 1, eaves + 1], [ox + hw + 1, eaves + 1], (x, y) => {
    const fromEdge = y - (roofY + Math.abs(x + 0.5 - cx) * (roofH / (hw / 2 + 1)));
    if (fromEdge > 3.2) return (x + y) % 3 === 0 ? 'Y' : 'y';
    return fromEdge > 2.2 ? 'W' : 'w';
  });
  p.rect(ox, eaves + 1, hw, 1, 'W').rect(ox + 1, eaves + 2, hw - 2, 1, 'F');
  for (let x = ox + 2; x < ox + hw - 2; x += 2 + Math.floor(rand() * 3)) {
    const len = 1 + Math.floor(rand() * 4);
    for (let k = 0; k < len; k++) p.set(x, eaves + 3 + k, k === len - 1 ? 'J' : 'j');
  }
  // слуховое окошко на крыше
  const dx = Math.round(cx) - 3;
  const dy = roofY + 6;
  p.rect(dx - 1, dy - 1, 8, 7, 'F').rect(dx, dy, 6, 5, 'x').rect(dx + 2, dy, 2, 5, 'F');
  lit.rect(dx, dy, 6, 5, 'L').rect(dx + 2, dy, 2, 5, 'F').set(dx + 1, dy + 1, 'M');
  windows.push([dx, dy]);
  p.outline();
  return { rows: p.rows(), lit: lit.rows(), w, ox, houseW: hw, houseH, roofY, chimney, windows };
}

/** Рамка-окошко для лица с камеры: брёвнышки, снег сверху, сосульки снизу, гирлянда. */
export const CAM_FRAME = { w: 40, h: 50, hole: { x: 5, y: 8, w: 30, h: 36 } };
export function camFrameCanvas(): HTMLCanvasElement {
  const { w, h, hole } = CAM_FRAME;
  const p = new Painter(w, h);
  // наличник
  p.rect(1, 4, w - 2, h - 8, 'f');
  for (let y = 4; y < h - 4; y++) for (let x = 1; x < w - 1; x++) if ((x * 5 + y * 3) % 13 === 0) p.set(x, y, 'Y');
  p.rect(hole.x - 1, hole.y - 1, hole.w + 2, hole.h + 2, 'F');
  // вырезаем окошко
  for (let y = hole.y; y < hole.y + hole.h; y++) for (let x = hole.x; x < hole.x + hole.w; x++) p.set(x, y, '.');
  // снег на крыше наличника
  p.ellipse(w / 2, 5, w / 2, 3.6, (_, y) => (y >= 6 ? 'W' : 'w'));
  p.ellipse(7, 3.5, 5, 3, 'w').ellipse(31, 3.6, 6, 3, 'w').ellipse(19, 2.6, 6, 2.6, 'w');
  p.rect(1, 7, w - 2, 1, 'F');
  // подоконник со снегом
  p.rect(0, h - 5, w, 3, 'y').rect(0, h - 3, w, 1, 'Y');
  p.rect(0, h - 6, w, 1, 'w');
  p.outline();
  // гирлянда под снегом
  const colors = ['6', '7', '8', '9'];
  for (let i = 0; i < 6; i++) {
    const x = 4 + i * 6.4;
    const y = 8 + Math.round(Math.sin((i / 5) * Math.PI) * 1.5);
    p.set(Math.round(x), y, colors[i % 4]).set(Math.round(x), y + 1, colors[i % 4]);
  }
  // сосульки под подоконником
  for (const [x, len] of [[3, 3], [8, 2], [12, 4], [18, 2], [23, 3], [29, 2], [33, 4], [37, 2]] as const)
    for (let k = 0; k < len; k++) p.set(x, h - 2 + k > h - 1 ? h - 1 : h - 2 + k, k === len - 1 ? 'J' : 'j');
  const rows = p.rows();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = VS_PAL[row[x]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return c;
}

// ---------- Фон: небо, горы, холмы, деревня, снег у земли ----------

/** Небо полосами с шахматными переходами. */
export function skyTexture(bands: string[], w: number, h: number, horizon: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < h; y++) {
    const f = Math.min((y / horizon) * (bands.length - 1), bands.length - 1);
    const i = Math.floor(f);
    for (let x = 0; x < w; x++) {
      const t = f - i;
      const next = i + 1 < bands.length && ((t > 0.66) || (t > 0.33 && (x + y) % 2 === 0));
      ctx.fillStyle = next ? bands[i + 1] : bands[i];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvasTexture(c);
}

export const SKY_DAY = ['#4f86d6', '#5f95de', '#73a6e6', '#8bb8ee', '#a6caf3', '#c3dcf7', '#dbeaf9'];
export const SKY_SUNSET = ['#262a68', '#3b3580', '#5c3f95', '#8a4a9a', '#bb5891', '#e46f7d', '#fb9a6c', '#ffc77a', '#ffe1a0'];
export const SKY_NIGHT = ['#04061a', '#060a24', '#09102f', '#0d163c', '#121e4b', '#18285c', '#20346e'];

/** Солнце или луна: пиксельный круг. */
export function discTexture(r: number, colors: { body: string; rim: string; spots?: string }): Texture {
  const s = r * 2 + 1;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const d = x * x + y * y;
      if (d > r * r + r * 0.6) continue;
      ctx.fillStyle = d > (r - 1.2) ** 2 ? colors.rim : colors.body;
      ctx.fillRect(x + r, y + r, 1, 1);
    }
  if (colors.spots) {
    ctx.fillStyle = colors.spots;
    ctx.fillRect(r + 2, r - 3, 3, 3);
    ctx.fillRect(r - 4, r + 2, 2, 2);
    ctx.fillRect(r - 2, r - 5, 2, 1);
  }
  return canvasTexture(c);
}

/** Крестик-звёздочка 5×5. */
export function crossStarTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 5;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9fb3ff';
  ctx.fillRect(2, 0, 1, 5);
  ctx.fillRect(0, 2, 5, 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(1, 2, 3, 1);
  ctx.fillRect(2, 1, 1, 3);
  return canvasTexture(c);
}

/** Столбик северного сияния: снизу яркая зелень, выше бирюза, сверху фиолетовая дымка. Полосами. */
export function auroraTexture(): Texture {
  const h = 64;
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const bands: [number, string][] = [
    [0, 'rgba(150,110,255,0.10)'],
    [10, 'rgba(150,110,255,0.22)'],
    [20, 'rgba(90,200,230,0.32)'],
    [32, 'rgba(70,235,180,0.45)'],
    [44, 'rgba(110,255,170,0.7)'],
    [54, 'rgba(200,255,220,0.95)'],
    [58, 'rgba(110,255,170,0.5)'],
    [61, 'rgba(110,255,170,0.18)'],
  ];
  bands.forEach(([y, col], i) => {
    const next = bands[i + 1]?.[0] ?? h;
    ctx.fillStyle = col;
    ctx.fillRect(0, y, 1, next - y);
  });
  return canvasTexture(c);
}

/** Дальние горы: два хребта со снежными шапками. Ширина — период повтора. */
export function mountainsTexture(): Texture {
  const w = 256;
  const h = 96;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const tri = (x: number, period: number, phase: number) => {
    const t = (((x / period + phase) % 1) + 1) % 1;
    return 1 - Math.abs(t * 2 - 1);
  };
  const back = (x: number) => Math.round(h - 34 - tri(x, 64, 0.2) * 34 - tri(x, 128, 0.6) * 18 - Math.sin((x / w) * Math.PI * 8) * 2);
  const front = (x: number) => Math.round(h - 18 - tri(x, 85.333, 0.5) * 30 - tri(x, 256, 0.1) * 16 + Math.sin((x / w) * Math.PI * 12) * 2);
  for (let x = 0; x < w; x++) {
    const b = back(x);
    for (let y = b; y < h; y++) {
      const d = y - b;
      const slope = back(x + 1) - back(x);
      let col = '#9fb0da';
      if (d < 6 - (x % 3)) col = slope > 0 ? '#d4def4' : '#f3f7ff';
      else if (slope > 0 && (x + y) % 2 === 0) col = '#8798c6';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  for (let x = 0; x < w; x++) {
    const f = front(x);
    for (let y = f; y < h; y++) {
      const d = y - f;
      const slope = front(x + 1) - front(x);
      let col = '#7486b8';
      if (d < 5 - ((x * 7) % 3)) col = slope > 0 ? '#c3d0ee' : '#eef3ff';
      else if (slope > 0) col = (x + y) % 2 === 0 ? '#5f70a4' : '#6a7bae';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvasTexture(c);
}

/** Холмы с лесом по гребню. */
export function hillsTexture(): Texture {
  const w = 192;
  const h = 70;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const ridge = (x: number) => Math.round(30 + Math.sin((x / w) * Math.PI * 2) * 9 + Math.sin((x / w) * Math.PI * 6 + 1) * 4);
  const rand = rng(11);
  // лес по гребню: тёмные ёлочки разной высоты
  for (let x = 2; x < w - 2; x += 2 + Math.floor(rand() * 5)) {
    const th = 6 + Math.floor(rand() * 8);
    const base = ridge(x) + 3;
    for (let r = 0; r < th; r++) {
      const half = Math.floor(r * 0.42);
      ctx.fillStyle = r === 0 ? '#5d6fa3' : r % 3 === 0 ? '#eef3ff' : '#3e4f85';
      if (r % 3 === 0 && r > 0) {
        ctx.fillRect(x - half, base - th + r, 1, 1);
        ctx.fillStyle = '#3e4f85';
        ctx.fillRect(x - half + 1, base - th + r, half * 2, 1);
      } else ctx.fillRect(x - half, base - th + r, half * 2 + 1, 1);
    }
  }
  for (let x = 0; x < w; x++) {
    const top = ridge(x);
    for (let y = top; y < h; y++) {
      const d = y - top;
      ctx.fillStyle = d < 1 ? '#ffffff' : d < 3 ? '#e4ecfb' : (x + y) % 2 === 0 && d < 7 ? '#c6d3f0' : '#d3def6';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvasTexture(c);
}

/** Деревня вдалеке: домики под снегом. lit — только окна, для ночи. */
export function villageTextures(): { base: Texture; lit: Texture } {
  const w = 288;
  const h = 48;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  const cb = make();
  const cl = make();
  const ctx = cb.getContext('2d')!;
  const lctx = cl.getContext('2d')!;
  const px = (g: CanvasRenderingContext2D, x: number, y: number, ww: number, hh: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(x, y, ww, hh);
  };
  const rand = rng(23);
  const ground = h - 8;
  for (let x = 6; x < w - 26; x += 22 + Math.floor(rand() * 18)) {
    const hw = 14 + Math.floor(rand() * 8);
    const wallH = 9 + Math.floor(rand() * 5);
    const top = ground - wallH;
    // стена
    px(ctx, x, top, hw, wallH, rand() < 0.5 ? '#6b5470' : '#5c4d72');
    px(ctx, x + hw - 2, top, 2, wallH, '#4a3d5e');
    // крыша под снегом
    const roofH = Math.ceil(hw / 2);
    for (let r = 0; r < roofH; r++) {
      const half = r + 1;
      px(ctx, x + hw / 2 - half - 1, top - roofH + r, half * 2 + 2, 1, r < 2 ? '#ffffff' : r === roofH - 1 ? '#aab8dc' : '#e8eefb');
    }
    // труба
    if (rand() < 0.7) px(ctx, x + hw - 5, top - roofH - 1, 3, 5, '#7a3a34'), px(ctx, x + hw - 6, top - roofH - 2, 5, 1, '#ffffff');
    // окна
    const n = hw > 18 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const wx = x + Math.round(((k + 1) * hw) / (n + 1)) - 2;
      const wy = top + 3;
      px(ctx, wx, wy, 4, 4, '#2d335a');
      px(lctx, wx, wy, 4, 4, '#ffc85e');
      px(lctx, wx, wy, 2, 2, '#fff0b8');
    }
  }
  // снежная земля и сугробы
  for (let x = 0; x < w; x++) {
    const top = ground + Math.round(Math.sin((x / w) * Math.PI * 8) * 1.5);
    for (let y = top; y < h; y++) px(ctx, x, y, 1, 1, y === top ? '#ffffff' : (x + y) % 2 === 0 ? '#d7e1f6' : '#e6edfb');
  }
  return { base: canvasTexture(cb), lit: canvasTexture(cl) };
}

/** Передний снег у земли: сугробы с блёстками. Верх неровный — закрывает низ ёлок и домов. */
export const GROUND_H = 22;
export function groundTexture(): Texture {
  const w = 128;
  const h = GROUND_H + 4;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const top = (x: number) => Math.round(4 + Math.sin((x / w) * Math.PI * 4) * 2 + Math.sin((x / w) * Math.PI * 10 + 1) * 1.2);
  const rand = rng(31);
  for (let x = 0; x < w; x++) {
    const t = top(x);
    for (let y = t; y < h; y++) {
      const d = y - t;
      let col = '#dfe7fb';
      if (d === 0) col = '#ffffff';
      else if (d < 3) col = '#f2f6ff';
      else if (d > 12) col = (x + y) % 2 === 0 ? '#b9c6e8' : '#c8d4f1';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 26; i++) ctx.fillRect(Math.floor(rand() * w), 6 + Math.floor(rand() * (h - 8)), 1, 1);
  ctx.fillStyle = '#a9b8e0';
  for (let i = 0; i < 18; i++) ctx.fillRect(Math.floor(rand() * w), 8 + Math.floor(rand() * (h - 10)), 2, 1);
  return canvasTexture(c);
}

/** Клубок дыма 5×5. */
export function puffTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 5;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(1, 0, 3, 5);
  ctx.fillRect(0, 1, 5, 3);
  return canvasTexture(c);
}
