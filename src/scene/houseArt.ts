// ВРЕМЕННЫЙ арт: домик, небо и снег рисуются процедурно на canvas.
// Когда будут картинки из Frame River, этот файл заменяется загрузкой PNG
// с теми же слоями (sky / hills / house / front).
import { rng } from '../pixel';
import { ART_H, ART_W, HOUSE, MARGIN, WINDOWS, type Rect } from './layout';

export type Point = { x: number; y: number };

export type HouseArt = {
  sky: HTMLCanvasElement;
  hills: HTMLCanvasElement;
  house: HTMLCanvasElement;
  tree: HTMLCanvasElement;
  front: HTMLCanvasElement;
  /** Лампочки гирлянды (мерцают в сцене). */
  garland: Point[];
  /** Звёзды, которые мигают. */
  stars: Point[];
  /** Огоньки на ёлке. */
  treeLights: Point[];
  /** Тёплые огоньки: фонарь у двери, окошко дальней избушки. */
  warmLights: (Point & { r: number; far?: boolean })[];
};

/** Ёлка слева от дома: центр ствола, низ кроны, высота (в арт-пикселях). */
export const TREE = { x: 26, base: 446, h: 78 };

/** Полуширина кроны на строке y от макушки (0) вниз: ярусы — сверху уже, к низу шире. */
export function treeHalfWidth(y: number): number {
  const tier = y % 16;
  return Math.floor(3 + (y / TREE.h) * 18 - (16 - tier) * 0.35);
}

const layer = () => {
  const c = document.createElement('canvas');
  c.width = ART_W + MARGIN * 2;
  c.height = ART_H;
  const ctx = c.getContext('2d')!;
  ctx.translate(MARGIN, 0);
  return { c, ctx };
};

type Ctx = CanvasRenderingContext2D;

const px = (ctx: Ctx, x: number, y: number, color: string, w = 1, h = 1) => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
};

/** Пиксельная картинка из строк: символ → цвет по палитре, остальное прозрачно. */
const sprite = (ctx: Ctx, x: number, y: number, rows: string[], pal: Record<string, string>) =>
  rows.forEach((row, sy) => [...row].forEach((ch, sx) => pal[ch] && px(ctx, x + sx, y + sy, pal[ch])));

const DECOR: Record<string, string> = {
  k: '#3b2213', w: '#eef3ff', W: '#e9dcc0', r: '#c4473a', R: '#e5533f', y: '#ffd257', Y: '#fff3b0',
  g: '#2f7a4c', G: '#1f5536', b: '#c07a3e', h: '#d1a06a', i: '#ffffff', m: '#a9b6d6', M: '#6f7d9e', d: '#1b2756', s: '#8da0d6', o: '#ffcf6a',
};

// мелочи, которые висят под подоконниками
const ROWAN = ['.G.G.', 'GgGgG', '.rRr.', 'rRrRr', '.rRr.'];
const MITTENS = ['.k.....k.', '.k.....k.', 'www...www', 'RRR...RRR', 'RRRR.RRRR', 'RRR...RRR', '.R.....R.'];
const BELL = ['.rRr.', '..r..', '..y..', '.yyy.', '.yYy.', 'yyyyy', '..Y..'];
const GINGER = ['..k..', '.bbb.', '.bib.', 'bbbbb', '.bib.', '.bbb.', '.b.b.'];
const STAR_SMALL = ['..k..', '..y..', '.yYy.', 'yyYyy', '.yyy.', '.y.y.'];
type Hang = 'rowan' | 'mittens' | 'bell' | 'ginger' | 'star' | 'swag' | null;
/** По порядку WINDOWS: чердак, потом ряды сверху вниз. Нижний ряд пустой — там сугробы. */
const HANGS: Hang[] = ['swag', 'rowan', null, 'star', 'mittens', 'bell', 'ginger', 'swag', null, 'mittens', null, 'rowan', 'bell'];
/** Цвет резных точек на кокошниках — чуть разный, чтобы окошки не были близнецами. */
const TRIM_DOTS = ['#3c6fb0', '#c4473a', '#3f8a5a'];

// резное «полотенце» под коньком
const TOWEL = ['WWWWW', 'WrWrW', 'WWrWW', 'WrWrW', 'WWWWW', 'WWRWW', 'WRRRW', 'WWRWW', 'WWWWW', 'WrWrW', 'WWrWW', 'WWWWW', 'W.W.W', 'W...W'];
const LANTERN = ['..k..', '.kkk.', 'kkkkk', 'kYYYk', 'kYiYk', 'kYYYk', 'koYok', 'kkkkk', '.kkk.'];
const SHOVEL = ['.hhh.', '..h..', '..h..', '..h..', '..h..', '..h..', '..h..', '..h..', '..h..', '..h..', '..h..', '..h..', '.wwww', 'mmmmm', 'mMmMm', 'mmmmm', '.mmm.'];
const CABIN = ['....s....', '...sss...', '..sssss..', '.sssssss.', 'sssssssss', '.ddddddd.', '.dooddd.d', '.dooddd.d', '.ddddddd.'];

const disc = (ctx: Ctx, cx: number, cy: number, r: number, color: string) => {
  ctx.fillStyle = color;
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) ctx.fillRect(cx + x, cy + y, 1, 1);
};

export function drawHouseArt(): HouseArt {
  const rand = rng(27);
  const L = -MARGIN;
  const R = ART_W + MARGIN;

  // ---------- Небо ----------
  const sky = layer();
  const bands = ['#050820', '#081030', '#0c1640', '#121f50', '#1a2b62', '#243a74'];
  const bandH = 400 / bands.length;
  for (let y = 0; y < ART_H; y++) {
    const f = Math.min(y / bandH, bands.length - 1);
    const i = Math.floor(f);
    const t = f - i;
    for (let x = L; x < R; x++) {
      // дизеринг шахматкой на переходах между полосами
      const next = i + 1 < bands.length && t > 0.66 && (x + y) % 2 === 0;
      px(sky.ctx, x, y, next ? bands[i + 1] : bands[i]);
    }
  }
  const stars: Point[] = [];
  for (let i = 0; i < 110; i++) {
    const x = L + Math.floor(rand() * (R - L));
    const y = Math.floor(Math.pow(rand(), 1.6) * 330);
    const b = rand();
    px(sky.ctx, x, y, b > 0.8 ? '#ffffff' : b > 0.5 ? '#aebbe8' : '#5d6aa0');
    if (b > 0.9) stars.push({ x, y });
  }
  // Луна
  const moon = { x: 192, y: 62 };
  for (let r = 22; r > 13; r -= 3) {
    sky.ctx.globalAlpha = 0.06;
    disc(sky.ctx, moon.x, moon.y, r, '#f7eecb');
  }
  sky.ctx.globalAlpha = 1;
  disc(sky.ctx, moon.x, moon.y, 11, '#f6efcf');
  disc(sky.ctx, moon.x + 3, moon.y - 2, 3, '#e2d6ad');
  disc(sky.ctx, moon.x - 4, moon.y + 4, 2, '#e2d6ad');
  disc(sky.ctx, moon.x + 2, moon.y + 6, 1, '#e2d6ad');

  // ---------- Холмы и дальний лес ----------
  const hills = layer();
  for (let x = L; x < R; x++) {
    const h = 372 + Math.sin(x * 0.035) * 14 + Math.sin(x * 0.11 + 1) * 5;
    for (let y = Math.floor(h); y < ART_H; y++) {
      const depth = y - h;
      px(hills.ctx, x, y, depth < 3 ? '#7f92c8' : depth < 8 && (x + y) % 2 === 0 ? '#6276b0' : '#4a5c96');
    }
  }
  // ёлочки дальнего леса
  for (let i = 0; i < 46; i++) {
    const x = L + Math.floor(rand() * (R - L));
    const base = 402 + Math.floor(rand() * 26);
    const h = 10 + Math.floor(rand() * 12);
    for (let y = 0; y < h; y++) {
      const w = Math.floor((y / h) * (h / 2.4)) + 1;
      for (let dx = -w; dx <= w; dx++) px(hills.ctx, x + dx, base - h + y, y % 4 === 0 && Math.abs(dx) > w - 2 ? '#8da0d6' : '#1b2756');
    }
    px(hills.ctx, x, base, '#141c40', 1, 2);
  }
  // избушка вдалеке, в окне горит свет
  const cabin = { x: 226, y: 400 };
  sprite(hills.ctx, cabin.x, cabin.y, CABIN, DECOR);
  for (let k = 1; k < 4; k++) px(hills.ctx, cabin.x + 5, cabin.y - 2 - k * 2, '#5d6aa0');

  // снежная равнина
  for (let y = 428; y < ART_H; y++)
    for (let x = L; x < R; x++) px(hills.ctx, x, y, y < 430 ? '#8a9dd4' : (x * 7 + y * 13) % 97 === 0 ? '#e9f0ff' : '#9fb2e2');

  // ---------- Дом ----------
  const house = layer();
  const h = house.ctx;
  const { apex, eaveLeft, eaveRight, body, chimney, ground } = HOUSE;
  const slope = (eaveLeft.y - apex.y) / (apex.x - eaveLeft.x);
  const roofY = (x: number) => (x <= apex.x ? eaveLeft.y - (x - eaveLeft.x) * slope : eaveRight.y - (eaveRight.x - x) * slope);

  // снег у дома (земля)
  for (let y = 434; y < ART_H; y++)
    for (let x = L; x < R; x++) {
      const sparkle = (x * 31 + y * 17) % 89 === 0;
      px(h, x, y, sparkle ? '#ffffff' : y < 437 ? '#b8c7ef' : '#c9d6f6');
    }

  // труба (за крышей)
  for (let y = chimney.y; y < chimney.y + chimney.h; y++)
    for (let x = chimney.x; x < chimney.x + chimney.w; x++) {
      const row = Math.floor((y - chimney.y) / 3);
      const mortar = (y - chimney.y) % 3 === 0 || (x + (row % 2) * 3) % 6 === 0;
      px(h, x, y, mortar ? '#4a2520' : x < chimney.x + 3 ? '#9a4536' : '#7a3328');
    }
  for (let x = chimney.x - 2; x < chimney.x + chimney.w + 2; x++) px(h, x, chimney.y - 2, '#3b1d18', 1, 3);
  for (let x = chimney.x - 2; x < chimney.x + chimney.w + 2; x++)
    px(h, x, chimney.y - 4 - (x % 3 === 0 ? 1 : 0), '#eef3ff', 1, 3 + (x % 3 === 0 ? 1 : 0));

  // брёвна: фронтон + сруб
  const log = (x: number, y: number) => {
    const k = (y - apex.y) % 6;
    const row = Math.floor((y - apex.y) / 6);
    let c = row % 2 ? '#7e4a29' : '#74431f';
    if (k === 0) c = '#3b2213';
    else if (k === 1) c = '#a0653a';
    else if ((x * 13 + row * 7) % 23 === 0) c = '#5c351b';
    px(h, x, y, c);
  };
  for (let y = apex.y; y < body.y; y++)
    for (let x = body.x; x < body.x + body.w; x++) if (y > roofY(x) + 6) log(x, y);
  for (let y = body.y; y < ground; y++) for (let x = body.x; x < body.x + body.w; x++) log(x, y);
  // торцы брёвен по углам
  for (let y = body.y + 1; y < ground - 3; y += 6) {
    for (const cx of [body.x - 2, body.x + body.w - 3]) {
      px(h, cx, y + 1, '#6d3f22', 5, 4);
      px(h, cx + 1, y, '#6d3f22', 3, 6);
      px(h, cx + 1, y + 1, '#c08a55', 3, 4);
      px(h, cx + 2, y + 2, '#8a5a32', 1, 2);
      // снег налип на торцы через один
      if ((y - body.y) % 12 === 1) px(h, cx + 1, y, '#eef3ff', 3, 1);
    }
  }

  // крыша: доски по скатам и снежная шапка
  for (let x = eaveLeft.x - 2; x <= eaveRight.x + 2; x++) {
    const y0 = Math.round(roofY(Math.min(Math.max(x, eaveLeft.x), eaveRight.x)));
    for (let k = 0; k < 7; k++) px(h, x, y0 + k, k === 0 ? '#6b3e22' : k > 4 ? '#2c180d' : '#4a2a18');
    const bump = 3 + Math.round(Math.sin(x * 0.9) + Math.sin(x * 0.37) * 1.5);
    for (let k = 1; k <= bump; k++) px(h, x, y0 - k, k === bump ? '#ffffff' : k < 2 ? '#b9c6e6' : '#eef3ff');
  }
  // сосульки
  for (let x = eaveLeft.x; x <= eaveRight.x; x += 3) {
    if (rand() < 0.45) continue;
    const y0 = Math.round(roofY(x)) + 7;
    const len = 2 + Math.floor(rand() * 6);
    for (let k = 0; k < len; k++) px(h, x, y0 + k, k > len - 2 ? '#ffffff' : '#bfe6ff');
  }

  // наличники окошек
  const trim = (r: Rect, i: number) => {
    px(h, r.x - 1, r.y - 1, '#e9dcc0', r.w + 2, r.h + 2);
    px(h, r.x, r.y, '#2a170c', r.w, r.h);
    // резной «кокошник» сверху
    for (let i = 0; i < 5; i++) px(h, r.x - 3 + i, r.y - 3 - i, '#e9dcc0', r.w + 6 - i * 2, 1);
    for (let k = 0; k < r.w; k += 4) px(h, r.x + 1 + k, r.y - 3, TRIM_DOTS[i % TRIM_DOTS.length]);
    for (let x = r.x - 3; x < r.x + r.w + 3; x++) px(h, x, r.y - 8 + (Math.abs(x - r.x - r.w / 2) > r.w / 2 - 3 ? 2 : 0), '#eef3ff', 1, 2);
    // подоконник со снегом
    px(h, r.x - 3, r.y + r.h + 1, '#c9b894', r.w + 6, 2);
    for (let x = r.x - 3; x < r.x + r.w + 3; x++) px(h, x, r.y + r.h - 1 - (x % 4 === 0 ? 1 : 0), '#eef3ff', 1, 2 + (x % 4 === 0 ? 1 : 0));
  };
  WINDOWS.forEach((w, i) => trim(w.rect, i));

  // под подоконниками: рябина, варежки, колокольчики, пряники, еловые ветки
  WINDOWS.forEach(({ rect: r }, i) => {
    const what = HANGS[i];
    const top = r.y + r.h + 3;
    const mid = r.x + Math.floor(r.w / 2);
    if (what === 'rowan') sprite(h, r.x - 3, top, ROWAN, DECOR);
    if (what === 'mittens') sprite(h, mid - 4, top, MITTENS, DECOR);
    if (what === 'bell') sprite(h, mid - 2, top, BELL, DECOR);
    if (what === 'ginger') sprite(h, mid - 2, top, GINGER, DECOR);
    if (what === 'star') sprite(h, mid - 2, top, STAR_SMALL, DECOR);
    if (what === 'swag') {
      // провисающая еловая ветка с ягодками
      for (let x = -2; x <= r.w + 2; x++) {
        const y = top + Math.round(Math.sin((Math.PI * (x + 2)) / (r.w + 4)) * 3);
        px(h, r.x + x, y - 1, (x * 3) % 5 === 0 ? '#1f5536' : '#2f7a4c', 1, 3);
        if ((x + 2) % 7 === 3) px(h, r.x + x, y + 1, '#e5533f', 2, 2);
      }
    }
  });

  // дверь: наличник, ступенька, венок
  const d = HOUSE.door;
  px(h, d.x - 2, d.y - 2, '#e9dcc0', d.w + 4, d.h + 2);
  px(h, d.x, d.y, '#2a170c', d.w, d.h);
  for (let i = 0; i < 6; i++) px(h, d.x - 4 + i, d.y - 4 - i, '#e9dcc0', d.w + 8 - i * 2, 1);
  px(h, d.x - 6, ground - 2, '#9a8a70', d.w + 12, 3);
  const wreath = { x: apex.x, y: d.y - 14 };
  for (let a = 0; a < 24; a++) {
    const ang = (a / 24) * Math.PI * 2;
    px(h, wreath.x + Math.round(Math.cos(ang) * 5), wreath.y + Math.round(Math.sin(ang) * 5), a % 5 === 0 ? '#e5533f' : '#2f7a4c', 2, 2);
  }
  px(h, wreath.x - 1, wreath.y + 4, '#e5533f', 3, 2);

  // резное полотенце под коньком
  sprite(h, apex.x - 2, apex.y + 7, TOWEL, DECOR);

  // фонарь на кронштейне слева от двери
  const lantern = { x: d.x - 7, y: d.y + 10 };
  px(h, lantern.x + 2, lantern.y - 1, '#3b2213', d.x - 2 - lantern.x - 2, 1);
  sprite(h, lantern.x, lantern.y, LANTERN, DECOR);
  px(h, lantern.x + 1, lantern.y + 1, '#eef3ff', 3, 1);

  // лопата у крыльца
  sprite(h, d.x + d.w + 2, ground - 17, SHOVEL, DECOR);

  // сугробы вдоль стены
  for (let x = body.x - 6; x < body.x + body.w + 6; x++) {
    if (x > d.x - 6 && x < d.x + d.w + 6) continue;
    const hgt = 4 + Math.round(Math.sin(x * 0.21) * 2 + Math.sin(x * 0.07) * 2);
    for (let k = 0; k < hgt; k++) px(h, x, ground + 1 - k, k === hgt - 1 ? '#ffffff' : '#dfe7fb');
  }

  // следы от крыльца: кто-то уже выходил за дровами
  for (let k = 0; k < 6; k++) {
    const y = ground + 4 + k * 5;
    const x = d.x + d.w / 2 - 2 - k * 2 + (k % 2 ? 4 : 0);
    px(h, x, y, '#97a9da', 2, 3);
    px(h, x, y + 1, '#8193c8', 2, 1);
  }

  // тёплый свет из окон на снегу
  h.globalAlpha = 0.35;
  for (const r of [...WINDOWS.filter((w) => w.rect.y > 390).map((w) => w.rect), d]) {
    for (let y = 0; y < 16; y++)
      for (let x = -8; x < r.w + 8; x++) if ((x + y) % 2 === 0 && Math.abs(x - r.w / 2) < r.w / 2 + 8 - y * 0.6) px(h, r.x + x, ground + 2 + y, '#ffd28a');
  }
  h.globalAlpha = 1;

  // ёлка слева от дома, чуть заходит на угол — на своём слое: она ближе дома и при наклоне телефона сдвигается сильнее
  const treeLayer = layer();
  const tc = treeLayer.ctx;
  const treeLights: Point[] = [];
  const tree = TREE;
  for (let y = 0; y < tree.h; y++) {
    const tier = y % 16;
    const w = treeHalfWidth(y);
    for (let dx = -w; dx <= w; dx++) {
      const snow = tier < 2 && Math.abs(dx) < w - 1;
      px(tc, tree.x + dx, tree.base - tree.h + y, snow ? '#eef3ff' : (dx * 5 + y * 3 + (dx * y) % 4) % 9 === 0 ? '#1f5536' : tier > 12 && Math.abs(dx) > w - 3 ? '#1f5536' : '#2f7a4c');
    }
    if (y > 6 && y % 8 === 4) treeLights.push({ x: tree.x - w + 2 + Math.floor(rand() * (w * 2 - 3)), y: tree.base - tree.h + y });
  }
  px(tc, tree.x - 2, tree.base, '#4f2e19', 4, 4);
  // пятиконечная звезда на макушке
  const STAR = ['   #   ', '  #o#  ', '###o###', ' ##### ', '  ###  ', ' ## ## ', '##   ##'];
  STAR.forEach((row, sy) =>
    [...row].forEach((ch, sx) => {
      if (ch !== ' ') px(tc, tree.x - 3 + sx, tree.base - tree.h + sy, ch === 'o' ? '#fff3b0' : '#ffd257');
    }),
  );

  // ---------- Передний план ----------
  const front = layer();
  for (let x = L; x < R; x++) {
    const top = 466 + Math.round(Math.sin(x * 0.06) * 6 + Math.sin(x * 0.17 + 2) * 3);
    for (let y = top; y < ART_H; y++) px(front.ctx, x, y, y === top ? '#ffffff' : y < top + 3 ? '#eef3ff' : (x + y) % 2 === 0 ? '#d4def7' : '#dfe7fb');
  }

  // заборчик по краям, почти утонул в сугробе
  const drift = (x: number) => 466 + Math.round(Math.sin(x * 0.06) * 6 + Math.sin(x * 0.17 + 2) * 3);
  const fence = (from: number, to: number) => {
    for (let x = from; x <= to; x++) {
      const y = drift(x) - 5;
      px(front.ctx, x, y, '#5c3a22');
      px(front.ctx, x, y - 1, '#eef3ff');
    }
    for (let x = from; x <= to; x += 7) {
      const top = drift(x) - 11;
      px(front.ctx, x, top, '#6b4a30', 3, drift(x) - top);
      px(front.ctx, x, top, '#8a6040', 1, drift(x) - top);
      px(front.ctx, x, top - 2, '#ffffff', 3, 2);
      px(front.ctx, x - 1, top - 1, '#eef3ff', 5, 1);
    }
  };
  fence(L + 2, 26);
  fence(214, R - 2);

  // ---------- Гирлянда по скатам крыши ----------
  const garland: Point[] = [];
  for (let x = eaveLeft.x + 3; x <= eaveRight.x - 3; x += 7) garland.push({ x, y: Math.round(roofY(x)) + 9 });

  const warmLights = [
    { x: lantern.x + 2.5, y: lantern.y + 5, r: 34 },
    { x: cabin.x + 3, y: cabin.y + 7, r: 10, far: true },
  ];
  return { sky: sky.c, hills: hills.c, house: house.c, tree: treeLayer.c, front: front.c, garland, stars, treeLights, warmLights };
}
