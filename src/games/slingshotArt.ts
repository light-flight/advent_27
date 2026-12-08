// Арт «Рогатки»: блоки (снег, лёд, дерево, камень) с трещинами, снеговики-хулиганы с морковками,
// Зайчик в полный рост, рогатка, корзинка, снежок, земля. Всё рисуется пикселями в коде.
import type { Texture } from 'pixi.js';
import { Painter } from '../painter';
import { artTexture, canvasTexture, rng, type Palette } from '../pixel';
import { PAL } from '../sprites';
import { BEAR_PAL_EXTRA } from './bearArt';
import type { Material } from './slingshotPhysics';

/** Палитра игры: общая + своя (ключи только внутри этой игры). */
export const SL_PAL: Palette = {
  ...PAL,
  P: BEAR_PAL_EXTRA.P,
  q: '#7f8fc0', // контур снега
  Q: '#5d6ca3', // тень контура
  v: '#c46a2a', // тень морковки
  V: '#f0a050', // блик морковки
  i: '#4a9a3c', // ботва
  I: '#2f6e2a', // тень ботвы
  x: '#3d6fa8', // синяя кепка
  X: '#274b7a',
  m: '#6c3a1c', // ремешок рогатки
  M: '#a35a2b',
};

// ---------- блоки ----------

type Px = (x: number, y: number, c: string) => void;

function canvas(w: number, h: number): { c: HTMLCanvasElement; px: Px; ctx: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const px: Px = (x, y, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  };
  return { c, px, ctx };
}

const CRACK: Record<Material, string> = { snow: '#8d9cc8', ice: '#3d7db8', wood: '#3e2312', rock: '#2f3550' };

/** Трещины: ломаные от случайной точки края внутрь; уровень 1 — одна, 2 — паутина. */
function cracks(px: Px, w: number, h: number, level: number, col: string, seed: number): void {
  if (!level) return;
  const r = rng(seed);
  const lines = level === 1 ? 1 : 3;
  for (let l = 0; l < lines; l++) {
    let x = Math.floor(r() * w);
    let y = l % 2 ? h - 1 : 0;
    if (w > h * 2) {
      x = Math.floor(w * (0.25 + r() * 0.5));
    } else if (h > w * 2) {
      x = l % 2 ? w - 1 : 0;
      y = Math.floor(h * (0.25 + r() * 0.5));
    }
    const steps = Math.max(w, h) * (level === 1 ? 0.5 : 0.7);
    const dx = w > h * 2 ? 0 : x === 0 ? 1 : x === w - 1 ? -1 : 0;
    const dy = h > w * 2 ? 0 : y === 0 ? 1 : -1;
    for (let s = 0; s < steps; s++) {
      if (x < 0 || y < 0 || x >= w || y >= h) break;
      px(x, y, col);
      const k = r();
      if (dx && dy) {
        if (k < 0.45) x += dx;
        else if (k < 0.9) y += dy;
        else x -= dx;
      } else if (dx) {
        x += dx;
        if (k < 0.35) y += k < 0.17 ? 1 : -1;
      } else {
        y += dy || 1;
        if (k < 0.4) x += k < 0.2 ? 1 : -1;
      }
    }
  }
}

function snowBlock(px: Px, w: number, h: number, seed: number): void {
  const r = rng(seed);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let c = '#e9effd';
      if (y === 0) c = '#ffffff';
      else if (y === 1) c = '#f6f9ff';
      else if (y >= h - 2) c = '#c3cfec';
      else if (x === w - 2) c = '#d6dff4';
      else if ((x + y * 3) % 7 === 0 && r() < 0.6) c = '#dbe3f6';
      if (x === 0 || x === w - 1 || y === h - 1) c = '#8d9cc8';
      if (y === 0 && (x === 0 || x === w - 1)) c = '#b9c6e6';
      px(x, y, c);
    }
  // шов кладки: снежные кирпичи
  if (w >= 12 && h >= 8) for (let y = 1; y < h - 1; y++) px(Math.floor(w / 2), y, '#cdd8f1');
  if (h >= 8) for (let x = 1; x < w - 1; x++) px(x, Math.floor(h / 2), '#d3ddf3');
  px(1, 1, '#ffffff');
  px(2, 1, '#ffffff');
}

function iceBlock(px: Px, w: number, h: number): void {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let c = 'rgba(150,214,255,0.88)';
      const d = x + y;
      if (d % 9 === 2 || d % 9 === 3) c = 'rgba(214,244,255,0.95)';
      else if ((x * 2 + y) % 11 === 0) c = 'rgba(180,230,255,0.9)';
      if (y >= h - 1 || x >= w - 1) c = '#4f93cf';
      else if (y === 0 || x === 0) c = '#dff6ff';
      px(x, y, c);
    }
  px(1, 1, '#ffffff');
  if (w > 6) px(2, 1, '#ffffff');
  if (h > 6) px(1, 2, '#ffffff');
}

function woodBlock(px: Px, w: number, h: number, seed: number): void {
  const r = rng(seed);
  const horiz = w >= h;
  const len = horiz ? w : h;
  const wid = horiz ? h : w;
  // волокна вдоль длинной стороны, с сучками
  const grain: number[] = [];
  for (let j = 0; j < wid; j++) grain.push(r());
  const knot = Math.floor(len * (0.25 + r() * 0.5));
  for (let a = 0; a < len; a++)
    for (let j = 0; j < wid; j++) {
      const x = horiz ? a : j;
      const y = horiz ? j : a;
      let c = j === 0 ? '#d49a5a' : '#b87a40';
      if (j > 0 && j < wid - 1 && ((a + Math.floor(grain[j] * 9)) % 9 === 0 || (wid > 3 && j === Math.floor(wid / 2) && a % 5 < 3))) c = '#9a6030';
      if (j === wid - 1) c = '#6e4020';
      if (a === 0 || a === len - 1) c = '#5a3218';
      if (Math.abs(a - knot) <= 0 && j === Math.floor(wid / 2)) c = '#5a3218';
      px(x, y, c);
    }
  // гвоздики у концов
  if (len >= 12) {
    const m = Math.floor(wid / 2);
    for (const a of [2, len - 3]) px(horiz ? a : m, horiz ? m : a, '#c9d3ea');
  }
  // снежок на горизонтальной доске
  if (horiz) for (let x = 1; x < w - 1; x++) if (r() < 0.8) px(x, 0, '#f2f6ff');
}

function rockBlock(px: Px, w: number, h: number, seed: number): void {
  const r = rng(seed);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const edge = x === 0 || x === w - 1 || y === h - 1;
      let c = (x * 3 + y * 5) % 13 < 2 ? '#5b6582' : (x + y) % 2 === 0 && y > h / 2 ? '#5d6683' : '#6c7690';
      if (x > w - 4 && y > 2) c = '#565f7c';
      if (edge) c = '#3a4060';
      px(x, y, c);
    }
  // камни-валуны: тёмные швы
  for (let i = 0; i < Math.floor(w / 6); i++) {
    const sx = 3 + Math.floor(r() * (w - 6));
    for (let y = 4; y < h - 1; y++) if (r() < 0.8) px(sx + (y % 3 === 0 ? 1 : 0), y, '#454d6a');
  }
  // снежная шапка со свисающими языками
  for (let x = 0; x < w; x++) {
    const drip = 2 + (r() < 0.3 ? 1 + Math.floor(r() * 2) : 0);
    for (let y = 0; y < drip; y++) px(x, y, y === 0 ? '#ffffff' : y === drip - 1 ? '#c3cfec' : '#eef3ff');
  }
}

const blockCache = new Map<string, Texture>();
/** Блок w×h материала m с трещинами уровня crack (0–2). Кэшируется. */
export function blockTexture(m: Material, w: number, h: number, crack: number, seed: number): Texture {
  const key = `${m}:${w}:${h}:${crack}:${seed}`;
  let t = blockCache.get(key);
  if (t) return t;
  const { c, px } = canvas(w, h);
  if (m === 'snow') snowBlock(px, w, h, seed);
  else if (m === 'ice') iceBlock(px, w, h);
  else if (m === 'wood') woodBlock(px, w, h, seed);
  else rockBlock(px, w, h, seed);
  cracks(px, w, h, crack, CRACK[m], seed * 7 + crack);
  t = canvasTexture(c);
  blockCache.set(key, t);
  return t;
}

// ---------- снеговик-хулиган ----------

/** Размер спрайта снеговика и где в нём тело (физический прямоугольник 12×17). */
export const SNOWMAN_ART = { w: 22, h: 25, bodyX: 5, bodyY: 8 };

/**
 * Снеговик смотрит влево, на Зайчика: брови домиком, ухмылка, вместо носа — краденая морковка.
 * hat: 0 — красная шапка с помпоном, 1 — ведро, 2 — зелёная шапка, 3 — кепка козырьком назад.
 * hurt — после удара: глаза-крестики. nose: false — морковки уже нет.
 */
export function snowmanRows(hat: number, hurt = false, nose = true): string[] {
  const p = new Painter(SNOWMAN_ART.w, SNOWMAN_ART.h);
  const ox = SNOWMAN_ART.bodyX;
  const oy = SNOWMAN_ART.bodyY;
  const cx = ox + 6;
  // три кома
  p.ellipse(cx, oy + 13.9, 6, 3.4, (x, y) => (x * 0.7 + y > cx * 0.7 + oy + 15 ? 'W' : 'w'));
  p.ellipse(cx, oy + 9.8, 4.6, 2.7, (x, y) => (x * 0.7 + y > cx * 0.7 + oy + 10.8 ? 'W' : 'w'));
  p.ellipse(cx, oy + 4, 4.3, 3.7, (x, y) => (x * 0.7 + y > cx * 0.7 + oy + 5.8 ? 'W' : 'w'));
  // пуговицы-угольки
  p.dots([[cx, oy + 9], [cx, oy + 11], [cx, oy + 14]], 'k');
  // шарф
  const sc = hat === 2 ? ['r', 'R'] : ['n', 'N'];
  p.rect(cx - 3, oy + 8, 7, 1, sc[0]).set(cx + 3, oy + 9, sc[1]).set(cx + 4, oy + 10, sc[0]).set(cx - 1, oy + 8, sc[1]);
  p.outline('q');
  // руки-веточки: левая грозит, правая в бок
  p.line([cx - 4, oy + 10], [cx - 9, oy + 6], 1, 't').set(cx - 10, oy + 5, 't').set(cx - 9, oy + 4, 't');
  p.line([cx + 4, oy + 10], [cx + 8, oy + 8], 1, 't').set(cx + 9, oy + 7, 't').set(cx + 9, oy + 9, 't');
  // лицо смотрит влево: злые брови, глаза, ухмылка набок
  if (hurt) {
    p.dots([[cx - 4, oy + 3], [cx - 3, oy + 4], [cx - 4, oy + 5]], 'k').dots([[cx + 3, oy + 3], [cx + 2, oy + 4], [cx + 3, oy + 5]], 'k');
    p.dots([[cx, oy + 7], [cx + 1, oy + 6], [cx + 2, oy + 7]], 'k');
  } else {
    p.dots([[cx - 4, oy + 2], [cx - 3, oy + 2], [cx - 2, oy + 3]], 'k').dots([[cx + 2, oy + 2], [cx + 1, oy + 3]], 'k');
    p.dots([[cx - 3, oy + 4], [cx + 2, oy + 4]], 'k');
    p.dots([[cx + 1, oy + 7], [cx + 2, oy + 7], [cx + 3, oy + 6]], 'k');
  }
  // краденая морковка вместо носа — торчит влево
  if (nose) {
    p.dots([[cx, oy + 5], [cx - 1, oy + 5], [cx - 2, oy + 5], [cx - 3, oy + 5], [cx - 4, oy + 5], [cx - 5, oy + 5]], 'o');
    p.dots([[cx, oy + 6], [cx - 1, oy + 6], [cx - 2, oy + 6]], 'v').set(cx - 6, oy + 5, 'v').set(cx - 1, oy + 5, 'V');
  }
  drawHat(p, hat, cx, oy);
  return p.outline('k').rows();
}

/** Шапка снеговика: cx — центр головы, top — макушка. */
function drawHat(p: Painter, hat: number, cx: number, top: number): void {
  if (hat === 0) {
    p.ellipse(cx + 0.5, top + 0.2, 4, 2.6, (_, y) => (y > top ? undefined : 'r'));
    p.rect(cx - 4, top, 9, 1, 'R').dots([[cx - 3, top], [cx - 1, top], [cx + 1, top], [cx + 3, top]], 'w');
    p.ellipse(cx + 1.5, top - 3.2, 1.4, 1.3, 'w').set(cx + 1, top - 4, 'e');
    p.dots([[cx - 1, top - 2], [cx + 2, top - 1]], 'R');
  } else if (hat === 1) {
    p.rect(cx - 3, top - 4, 7, 4, 's').rect(cx - 4, top, 9, 1, 'S').rect(cx - 3, top - 4, 7, 1, 'l');
    p.dots([[cx + 2, top - 3], [cx + 2, top - 2], [cx + 2, top - 1]], 'S').dots([[cx - 2, top - 3]], 'e');
  } else if (hat === 2) {
    p.ellipse(cx, top + 0.2, 4, 2.6, (_, y) => (y > top ? undefined : 'n'));
    p.rect(cx - 4, top, 9, 1, 'N').dots([[cx - 3, top], [cx, top], [cx + 3, top]], 'G');
    p.line([cx + 1, top - 2], [cx + 4, top - 4], 1, 'n').ellipse(cx + 5, top - 4.5, 1.3, 1.3, 'G');
  } else {
    // кепка козырьком назад (вправо)
    p.ellipse(cx, top + 0.3, 4, 2.4, (_, y) => (y > top ? undefined : 'x'));
    p.rect(cx - 4, top, 8, 1, 'X').rect(cx + 3, top, 4, 1, 'X').set(cx + 6, top - 1, 'X');
    p.set(cx, top - 2, 'r');
  }
}

const snowmanCache = new Map<string, Texture>();
export function snowmanTexture(hat: number, hurt = false): Texture {
  const key = `${hat}:${hurt}`;
  let t = snowmanCache.get(key);
  if (!t) {
    t = artTexture(snowmanRows(hat, hurt), SL_PAL);
    snowmanCache.set(key, t);
  }
  return t;
}

/** Шапки отдельно — слетают, когда снеговик рассыпается. */
export function hatTexture(hat: number): Texture {
  const p = new Painter(14, 9);
  drawHat(p, hat, 6, 6);
  return artTexture(p.outline('k').rows(), SL_PAL);
}

// ---------- морковка, снежок, комки ----------

/** Морковка 9×4, кончиком влево. */
export const CARROT = (() => {
  const p = new Painter(10, 5);
  p.dots([[1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [3, 3], [4, 3], [5, 3], [6, 3]], 'o');
  p.dots([[3, 3], [5, 3], [6, 3]], 'v').dots([[3, 1], [4, 1]], 'V').set(4, 2, 'v');
  p.dots([[7, 1], [8, 0], [7, 2], [8, 2], [9, 1], [7, 3], [8, 4]], 'i').dots([[8, 2], [7, 3]], 'I');
  return p.outline('k').rows();
})();

export const BALL = (() => {
  const p = new Painter(7, 7);
  p.ellipse(3.5, 3.5, 3.5, 3.5, 'q');
  p.ellipse(3.5, 3.5, 2.7, 2.7, (x, y) => (x + y > 7 ? 'W' : 'w'));
  p.dots([[2, 1], [1, 2]], 'e').dots([[2, 2]], 'e');
  return p.rows();
})();

/** Комок снега 4×4 (осколок снеговика). */
export const CHUNK = ['.ww.', 'wwwW', 'wwWW', '.WW.'];

/** Осколок льда 3×3. */
export const SHARD = ['e..', 'bc.', 'bbc'];
export const SHARD_PAL: Palette = { e: '#ffffff', b: '#8fd3ff', c: '#dff6ff' };

// ---------- Зайчик ----------

export type BunnyPose = 'idle' | 'aim' | 'cheer' | 'sad';
export const BUNNY_ART = { w: 22, h: 30 };

/**
 * Зайчик-задира в полный рост, смотрит вправо: красный шарф развевается, уши торчком (одно заломлено).
 * aim — тянется лапой вперёд, cheer — кулаки вверх, sad — уши повисли.
 */
export function bunnyRows(pose: BunnyPose, blink = false): string[] {
  const p = new Painter(BUNNY_ART.w, BUNNY_ART.h);
  // уши
  if (pose === 'sad') {
    p.line([8, 9], [2, 6], 2.6, 'a').line([13, 9], [19, 6], 2.6, 'a');
    p.line([7, 8], [3, 6.5], 1, 'P').line([14, 8], [18, 6.5], 1, 'P');
    p.dots([[1, 5], [1, 6], [20, 5], [20, 6]], 'A');
  } else {
    p.line([8.5, 9], [7.5, 1.5], 3, 'a').line([8.5, 7], [7.8, 2.5], 1, 'P');
    p.dots([[7, 0], [8, 0]], 'A');
    // правое ухо заломлено кончиком вперёд — для форсу
    p.line([13, 9], [14, 3.5], 3, 'a').line([13.2, 7.5], [13.8, 4.5], 1, 'P');
    p.dots([[15, 2], [16, 2], [17, 3], [16, 3], [15, 3]], 'a').dots([[17, 2], [18, 3]], 'A');
  }
  // задние лапы
  p.ellipse(8, 27.6, 3, 1.6, 'a').ellipse(14, 27.6, 3, 1.6, 'a');
  p.dots([[6, 28], [12, 28]], 'c');
  // туловище и пузико
  p.ellipse(11, 22, 5.4, 5.2, (x, y) => (x < 8 && y > 21 ? 'A' : 'a'));
  p.ellipse(12, 22.8, 3, 3.8, 'c');
  // хвостик-пуховка сзади
  p.ellipse(5.3, 23.5, 1.6, 1.6, 'c');
  // голова
  p.ellipse(11, 12.6, 5.6, 4.8, (x, y) => (x < 8 && y > 13 ? 'A' : 'a'));
  // щёки-мордочка
  p.ellipse(13.6, 14.5, 2.8, 2, 'c');
  // шарф с концом по ветру
  p.rect(6, 17, 11, 2, 'r').dots([[7, 18], [9, 17], [11, 18], [13, 17], [15, 18]], 'R');
  p.dots([[5, 18], [4, 18], [3, 19], [2, 19], [3, 20], [1, 20]], 'r').dots([[4, 19], [2, 20]], 'R');
  // лапы
  if (pose === 'cheer') {
    p.line([7, 20], [4.5, 14.5], 2, 'a').line([16, 20], [18.5, 14.5], 2, 'a');
    p.ellipse(4.3, 13.6, 1.5, 1.5, 'c').ellipse(18.6, 13.6, 1.5, 1.5, 'c');
  } else if (pose === 'aim') {
    p.line([15, 20], [20, 18.6], 2, 'a').ellipse(20.4, 18.4, 1.4, 1.4, 'c');
    p.line([8, 20], [9.5, 23], 2, 'A');
  } else if (pose === 'sad') {
    p.line([8, 20], [7.5, 24], 2, 'A').line([15, 20], [15.5, 24], 2, 'a');
  } else {
    // кулаки в боки
    p.line([7, 20], [5.5, 22.5], 2, 'A').line([15.5, 20], [17.5, 22.5], 2, 'a');
    p.dots([[5, 23], [6, 23], [17, 23], [18, 23]], 'c');
  }
  p.outline('k');
  // лицо поверх контура: глаза, брови, нос, зубы
  if (pose === 'sad') {
    p.dots([[10, 12], [14, 12]], 'k').dots([[9, 11], [13, 11]], 'A').dots([[11, 11], [15, 11]], 'A');
    p.dots([[13, 16], [14, 16]], 'k');
  } else if (blink) {
    p.dots([[9, 12], [10, 12], [13, 12], [14, 12]], 'k');
  } else {
    p.dots([[10, 12], [14, 12], [10, 11], [14, 11]], 'k').dots([[10, 11], [14, 11]], 'e');
    // брови: сурово сведены — «щас как дам»
    p.dots([[9, 9], [10, 10], [15, 9], [14, 10]], 'k');
  }
  p.dots([[15, 13], [16, 13]], 'P');
  if (pose !== 'sad') {
    // ухмылка набок и два передних зуба
    p.dots([[12, 15], [13, 16], [14, 16], [15, 15], [16, 15]], 'k').dots([[14, 17], [15, 17]], 'e');
    p.set(11, 14, 'P');
  }
  return p.rows();
}

const bunnyCache = new Map<string, Texture>();
export function bunnyTexture(pose: BunnyPose, blink = false): Texture {
  const key = `${pose}:${blink}`;
  let t = bunnyCache.get(key);
  if (!t) {
    t = artTexture(bunnyRows(pose, blink), SL_PAL);
    bunnyCache.set(key, t);
  }
  return t;
}

// ---------- рогатка и корзинка ----------

/** Рогатка 16×34: ствол в сугробе, развилка. Кончики развилки — точки крепления резинок. */
export const SLING_ART = { w: 16, h: 34, tips: [[2, 2], [13, 2]] as [number, number][], baseY: 33 };

export function slingRows(part: 'back' | 'front'): string[] {
  const p = new Painter(SLING_ART.w, SLING_ART.h);
  if (part === 'back') {
    // задний рог развилки (правый) — рисуется за снежком
    p.line([9, 17], [13, 3], 2.6, 'Y').line([9.5, 15], [12.5, 4], 1, 'y');
    p.rect(12, 1, 3, 3, 'm').set(13, 2, 'M');
    return p.outline('k').rows();
  }
  // ствол и левый рог — перед снежком
  p.line([8, 33], [8, 17], 3.4, 'Y').line([7.4, 32], [7.4, 18], 1, 'y');
  p.line([8, 18], [3, 3], 2.6, 'Y').line([6.6, 16], [3.4, 4], 1, 'y');
  p.rect(1, 1, 3, 3, 'm').set(2, 2, 'M');
  // обмотка на рукояти
  p.rect(6, 22, 4, 1, 'r').rect(6, 24, 4, 1, 'R').rect(6, 26, 4, 1, 'r');
  // снег у основания и шапочка на развилке
  p.ellipse(8, 33.2, 5, 1.8, 'w').dots([[6, 17], [7, 16], [8, 16], [9, 16]], 'w');
  return p.outline('k').rows();
}

export function slingTexture(part: 'back' | 'front'): Texture {
  return artTexture(slingRows(part), SL_PAL);
}

/** Корзинка 16×9 под морковки: back — задняя стенка, front — передняя с ручкой. */
export const BASKET_ART = { w: 18, h: 12 };
export function basketRows(part: 'back' | 'front'): string[] {
  const p = new Painter(BASKET_ART.w, BASKET_ART.h);
  if (part === 'back') {
    p.rect(2, 4, 14, 2, 'Y');
    return p.rows();
  }
  // плетёнка: шашечкой, ободок светлый
  for (let y = 5; y < 11; y++)
    for (let x = 2 + (y > 9 ? 1 : 0); x < 16 - (y > 9 ? 1 : 0); x++) p.set(x, y, (x + y) % 3 === 0 ? 'Y' : y === 5 ? 'G' : 'y');
  p.rect(1, 5, 16, 1, 'y').dots([[1, 5], [16, 5]], 'Y');
  // ручка дугой
  p.dots([[2, 4], [2, 3], [3, 2], [4, 1], [5, 0], [6, 0], [7, 0], [8, 0], [9, 0], [10, 0], [11, 0], [12, 0], [13, 1], [14, 2], [15, 3], [15, 4]], 'Y');
  // снег на ободке
  p.dots([[3, 5], [4, 5], [9, 5], [10, 5], [11, 5]], 'w');
  return p.outline('k').rows().map((r) => r);
}

export function basketTexture(part: 'back' | 'front'): Texture {
  return artTexture(basketRows(part), SL_PAL);
}

// ---------- земля и сугробы на переднем плане ----------

/**
 * Снежная земля: сверху ровная площадка поля (на ней стоят постройки), ниже — передний план:
 * второй сугроб с заборчиком, заячьи следы, блёстки, снег темнеет к низу экрана.
 * fx — где начинается поле (по x), чтобы следы вели от Зайчика.
 */
export function fieldGroundTexture(w: number, h: number, fx: number): Texture {
  const { c, px } = canvas(w, h);
  const r = rng(77);
  const top = (x: number) => {
    // по краям экрана — сугробы, середина ровная (там стоит крепость)
    const edge = Math.max(0, 1 - Math.min(x, w - x) / 26);
    return 6 - Math.round(edge * (2 + Math.sin(x * 0.35) * 2 + 2));
  };
  // второй сугроб пониже: волной через весь экран
  const ridgeY = Math.max(26, Math.round(h * 0.36));
  const ridge = (x: number) => ridgeY + Math.round(Math.sin(x * 0.045 + 1.3) * 4 + Math.sin(x * 0.13) * 1.5);
  const deep = ['#d4def5', '#c4d0ef', '#b1c0e8', '#9cade0', '#8798d2', '#7282c2', '#6170b2'];
  const shade = (y: number, x: number) => {
    const f = Math.min(deep.length - 1, Math.max(0, ((y - 8) / (h - 8)) * deep.length));
    const i = Math.floor(f);
    const next = i + 1 < deep.length && (f - i > 0.66 || (f - i > 0.33 && (x + y) % 2 === 0));
    return next ? deep[i + 1] : deep[i];
  };
  for (let x = 0; x < w; x++) {
    const t = top(x);
    const rg = ridge(x);
    for (let y = t; y < h; y++) {
      const d = y - t;
      let col: string;
      if (d === 0) col = '#ffffff';
      else if (d < 3) col = '#f2f6ff';
      else if (d < 7) col = '#e2e9fb';
      else col = shade(y, x);
      // второй сугроб: светлая шапка и тень под ней
      const dr = y - rg;
      if (dr === 0) col = '#ffffff';
      else if (dr > 0 && dr < 3) col = '#eef3ff';
      else if (dr >= 3 && dr < 6) col = '#dfe7fb';
      else if (dr < 0 && dr > -3) col = (x + y) % 2 === 0 ? '#9fb0dc' : shade(y, x);
      px(x, y, col);
    }
  }
  // заборчик на втором сугробе: слева и справа
  const fence = (x0: number, x1: number) => {
    for (let x = x0; x <= x1; x++) {
      const y = ridge(x) - 2;
      px(x, y - 5, '#7a4a2a');
      px(x, y - 2, '#7a4a2a');
      if ((x - x0) % 7 === 0) {
        for (let k = -9; k <= 1; k++) px(x, y + k, k < -7 ? '#ffffff' : '#5c3a22');
        px(x + 1, y - 8, '#ffffff');
        px(x - 1, y - 8, '#eef3ff');
      }
      if ((x - x0) % 3 === 0) px(x, y - 6, '#ffffff');
    }
  };
  fence(3, Math.min(54, Math.round(w * 0.3)));
  fence(Math.max(w - 54, Math.round(w * 0.7)), w - 4);
  // заячьи следы: от Зайчика вниз-вправо, парами
  for (let i = 0; i < 9; i++) {
    const x = fx + 14 + i * 9 + (i % 2) * 2;
    const y = 12 + i * 4 + (i % 2) * 2;
    if (y > ridge(x) - 3) break;
    for (const [dx, dy] of [
      [0, 0],
      [3, -1],
    ])
      for (const [ex, ey] of [
        [0, 0],
        [1, 0],
        [0, 1],
      ])
        px(x + dx + ex, y + dy + ey, '#a9b8e0');
  }
  // блёстки и тени-ямки
  for (let i = 0; i < (w * h) / 90; i++) px(Math.floor(r() * w), 8 + Math.floor(r() * (h - 8)), '#ffffff');
  for (let i = 0; i < (w * h) / 260; i++) {
    const x = Math.floor(r() * w);
    const y = 10 + Math.floor(r() * (h - 10));
    px(x, y, '#9fb0dc');
    px(x + 1, y, '#9fb0dc');
  }
  return canvasTexture(c);
}

/** Ёлочка-силуэт для дальнего плана поля, h — высота. */
export function firRows(h: number): string[] {
  const w = Math.round(h * 0.7) | 1;
  const p = new Painter(w, h);
  const cx = (w - 1) / 2;
  for (let y = 0; y < h - 2; y++) {
    const tier = (y % 5) / 5;
    const half = Math.max(0, ((y + 1) / h) * (w / 2) * (0.75 + tier * 0.35));
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) p.set(x, y, y % 5 === 0 && Math.abs(x - cx) > half - 1.5 ? 'w' : x > cx ? 'N' : 'n');
  }
  p.rect(Math.round(cx) - 1, h - 2, 2, 2, 'T');
  return p.rows();
}
