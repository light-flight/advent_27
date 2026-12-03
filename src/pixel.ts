// Пиксельные спрайты, нарисованные в коде: строки-«картинки» + палитра.
import { CanvasSource, Rectangle, Texture } from 'pixi.js';

export type Palette = Record<string, string>;

/** Нарисовать спрайт из строк на canvas. «.» и пробел — прозрачные пиксели. */
export function artToCanvas(rows: string[], palette: Palette, scale = 1): HTMLCanvasElement {
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const ctx = c.getContext('2d')!;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = palette[row[x]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  });
  return c;
}

export function canvasTexture(canvas: HTMLCanvasElement): Texture {
  return new Texture({ source: new CanvasSource({ resource: canvas, scaleMode: 'nearest' }) });
}

export function artTexture(rows: string[], palette: Palette): Texture {
  return canvasTexture(artToCanvas(rows, palette));
}

export function subTexture(tex: Texture, x: number, y: number, w: number, h: number): Texture {
  return new Texture({ source: tex.source, frame: new Rectangle(x, y, w, h) });
}

/** Спрайт как data-URL для HTML-интерфейса (крупно, чтобы не размывался). */
export function artDataUrl(rows: string[], palette: Palette, scale = 4): string {
  return artToCanvas(rows, palette, scale).toDataURL();
}

/** Мягкое радиальное свечение (для additive-бликов от окон и гирлянд). */
export function glowTexture(size = 64): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new Texture({ source: new CanvasSource({ resource: c, scaleMode: 'linear' }) });
}

let white: Texture | undefined;
/** Белый пиксель 1×1 — для снега, дыма, частиц. */
export function pixelTexture(): Texture {
  if (!white) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1, 1);
    white = canvasTexture(c);
  }
  return white;
}

// Крошечный шрифт 3×5 для номеров на ставнях.
const DIGITS: Record<string, string[]> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###', '..#', '###', '#..', '###'],
  '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '###'],
};

/** Нарисовать число пикселями на 2D-контексте. Возвращает ширину. */
export function drawNumber(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): number {
  ctx.fillStyle = color;
  let cx = x;
  for (const ch of text) {
    const glyph = DIGITS[ch];
    if (!glyph) continue;
    glyph.forEach((row, gy) => {
      for (let gx = 0; gx < row.length; gx++) if (row[gx] === '#') ctx.fillRect(cx + gx, y + gy, 1, 1);
    });
    cx += 4;
  }
  return cx - x - 1;
}

export function numberWidth(text: string): number {
  return text.length * 4 - 1;
}

/** Детерминированный ГПСЧ, чтобы плейсхолдер-арт рисовался одинаково. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
