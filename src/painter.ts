/**
 * Рисование пиксель-арта фигурами: эллипсы, прямоугольники, треугольники и контур вокруг.
 * Результат — строки, как у нарисованных вручную спрайтов (artTexture, artDataUrl).
 */
export class Painter {
  private g: string[][];

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.g = Array.from({ length: h }, () => Array<string>(w).fill('.'));
  }

  get(x: number, y: number): string {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.g[y][x] : '.';
  }

  set(x: number, y: number, c: string): this {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.g[y][x] = c;
    return this;
  }

  /** Поставить пиксели списком: [[x, y], …]. */
  dots(points: [number, number][], c: string): this {
    for (const [x, y] of points) this.set(x, y, c);
    return this;
  }

  rect(x: number, y: number, w: number, h: number, c: string): this {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c);
    return this;
  }

  /** Залитый эллипс. Центр в координатах пикселей (центр пикселя — x + 0,5). */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: string | ((x: number, y: number) => string | undefined)): this {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy > 1) continue;
        const col = typeof c === 'string' ? c : c(x, y);
        if (col) this.set(x, y, col);
      }
    return this;
  }

  /** Залитый треугольник. */
  tri(a: [number, number], b: [number, number], d: [number, number], c: string | ((x: number, y: number) => string | undefined)): this {
    const minX = Math.floor(Math.min(a[0], b[0], d[0]));
    const maxX = Math.ceil(Math.max(a[0], b[0], d[0]));
    const minY = Math.floor(Math.min(a[1], b[1], d[1]));
    const maxY = Math.ceil(Math.max(a[1], b[1], d[1]));
    const side = (p: [number, number], q: [number, number], x: number, y: number) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const s1 = side(a, b, px, py);
        const s2 = side(b, d, px, py);
        const s3 = side(d, a, px, py);
        if ((s1 < 0 || s2 < 0 || s3 < 0) && (s1 > 0 || s2 > 0 || s3 > 0)) continue;
        const col = typeof c === 'string' ? c : c(x, y);
        if (col) this.set(x, y, col);
      }
    return this;
  }

  /** Толстая линия от a до b. */
  line(a: [number, number], b: [number, number], width: number, c: string): this {
    const [x0, y0] = a;
    const [x1, y1] = b;
    const len2 = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1;
    for (let y = Math.floor(Math.min(y0, y1) - width); y <= Math.ceil(Math.max(y0, y1) + width); y++)
      for (let x = Math.floor(Math.min(x0, x1) - width); x <= Math.ceil(Math.max(x0, x1) + width); x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const t = Math.max(0, Math.min(1, ((px - x0) * (x1 - x0) + (py - y0) * (y1 - y0)) / len2));
        if ((px - x0 - t * (x1 - x0)) ** 2 + (py - y0 - t * (y1 - y0)) ** 2 <= (width / 2) ** 2) this.set(x, y, c);
      }
    return this;
  }

  /** Перекрасить закрашенные пиксели: fn возвращает новый цвет или undefined. */
  recolor(fn: (x: number, y: number, c: string) => string | undefined): this {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const c = this.g[y][x];
        if (c === '.') continue;
        const n = fn(x, y, c);
        if (n) this.g[y][x] = n;
      }
    return this;
  }

  /** Контур: пустые пиксели рядом с закрашенными (по четырём сторонам). */
  outline(c = 'k'): this {
    const add: [number, number][] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.g[y][x] !== '.') continue;
        if (this.get(x - 1, y) !== '.' || this.get(x + 1, y) !== '.' || this.get(x, y - 1) !== '.' || this.get(x, y + 1) !== '.') add.push([x, y]);
      }
    return this.dots(add, c);
  }

  rows(): string[] {
    return this.g.map((r) => r.join(''));
  }
}
