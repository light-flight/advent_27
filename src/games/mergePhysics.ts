// Физика «Снежной банки»: круглые тела в стеклянной банке — гравитация, столкновения, трение,
// слияние двух одинаковых в следующий по цепочке. Без DOM и Pixi: её же гоняет симуляция
// баланса (scripts/merge-sim.ts). Единицы — арт-пиксели и секунды.
// Начало координат — левый край дна банки сверху: x вправо, y вниз, y = 0 — край банки, y = H — дно.

/** Радиусы предметов цепочки: снежинка → снежок → варежка → шар → колокольчик → подарок → ёлка → снеговик. */
export const RADII = [5, 7, 9, 11.5, 14.5, 18, 22, 26.5];
export const MAX_LEVEL = RADII.length - 1;

export type Ball = {
  id: number;
  lvl: number;
  x: number;
  y: number;
  /** Положение на прошлом подшаге (Верле): скорость = x − px. */
  px: number;
  py: number;
  /** Радиус сейчас (после слияния плавно дорастает до RADII[lvl]). */
  r: number;
  /** Секунд в банке с момента броска. */
  age: number;
  /** Сколько секунд подряд торчит выше края банки. */
  above: number;
  /** Сильнейший удар за последний шаг — для звука и сплющивания. */
  hit: number;
  /** Сосед по касанию на последнем шаге (для наклона спрайта). */
  touching: boolean;
  dead?: boolean;
};

export type MergeEvent = { a: Ball; b: Ball; into: Ball };

export type JarConfig = {
  /** Внутренняя ширина и высота банки. */
  W: number;
  H: number;
  /** Ускорение свободного падения, px/с². */
  g?: number;
};

/** Подшаг физики, с. */
const H_STEP = 1 / 240;
const ITER = 3;
/** Трение между предметами и о стекло: 0 — лёд, 1 — липучка. */
const FRICTION = 0.12;
const WALL_FRICTION = 0.06;
/** Сопротивление: доля скорости, теряемая за подшаг. */
const DAMP = 0.004;
/** Предел скорости, px/с. */
const VMAX = 480;
/** Сколько секунд можно торчать над краем, пока банка не «переполнится». */
export const OVERFLOW_TIME = 2.2;
/** Только что брошенный предмет не считается: он ещё падает. */
const GRACE = 0.9;

export class Jar {
  readonly W: number;
  readonly H: number;
  readonly g: number;
  balls: Ball[] = [];
  private nextId = 1;

  constructor(cfg: JarConfig) {
    this.W = cfg.W;
    this.H = cfg.H;
    this.g = cfg.g ?? 520;
  }

  /** Бросить предмет уровня lvl из точки (x, y) — y обычно над краем, отрицательный. */
  drop(lvl: number, x: number, y: number): Ball {
    const r = RADII[lvl];
    x = clamp(x, r, this.W - r);
    const b: Ball = { id: this.nextId++, lvl, x, y, px: x, py: y, r, age: 0, above: 0, hit: 0, touching: false };
    this.balls.push(b);
    return b;
  }

  /** Самый долгий «торчок» над краем, в долях от OVERFLOW_TIME (0…1). */
  danger(): number {
    let m = 0;
    for (const b of this.balls) m = Math.max(m, b.above);
    return Math.min(1, m / OVERFLOW_TIME);
  }

  /** Самая высокая точка кучи (верх самого высокого предмета, не падающего). */
  top(): number {
    let t = this.H;
    for (const b of this.balls) if (b.age > GRACE) t = Math.min(t, b.y - b.r);
    return t;
  }

  /** Фиксированный подшаг: физика ведёт себя одинаково при 60 и 120 Гц экрана. */
  private acc = 0;

  /**
   * Продвинуть мир на dt секунд (подшагами по 1/240 с). Возвращает слияния за это время.
   * Переполнение — this.danger() === 1.
   */
  step(dt: number): MergeEvent[] {
    const events: MergeEvent[] = [];
    for (const b of this.balls) {
      b.hit = 0;
      b.touching = false;
    }
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= H_STEP - 1e-9) {
      this.acc -= H_STEP;
      this.substep(H_STEP, events);
    }
    return events;
  }

  private substep(h: number, events: MergeEvent[]): void {
    const gy = this.g * h * h;
    const vmax = VMAX * h;
    for (const b of this.balls) {
      let vx = (b.x - b.px) * (1 - DAMP);
      let vy = (b.y - b.py) * (1 - DAMP);
      // коррекция перекрытий в Верле превращается в скорость: зажатая мелочь может «выстрелить»
      const v2 = vx * vx + vy * vy;
      if (v2 > vmax * vmax) {
        const k = vmax / Math.sqrt(v2);
        vx *= k;
        vy *= k;
      }
      // вверх предметы сами не летают: только отскакивают и выталкиваются соседями
      if (vy < -vmax * 0.45) vy = -vmax * 0.45;
      b.px = b.x;
      b.py = b.y;
      b.x += vx;
      b.y += vy + gy;
      const R = RADII[b.lvl];
      if (b.r < R) b.r = Math.min(R, b.r + (R - b.r) * Math.min(1, h * 14) + h * 6);
    }
    for (let it = 0; it < ITER; it++) {
      const balls = this.balls;
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        for (let j = i + 1; j < balls.length; j++) this.collide(a, balls[j], it === 0);
      }
      for (const b of balls) this.walls(b, it === 0);
    }
    this.merge(events);
    for (const b of this.balls) {
      b.age += h;
      if (b.age > GRACE && b.y - b.r < 0) b.above += h;
      else b.above = Math.max(0, b.above - h * 3);
    }
  }

  private collide(a: Ball, b: Ball, first: boolean): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const rr = a.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr || d2 === 0) return;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    const over = rr - d;
    // тяжёлый сдвигается меньше: масса как площадь
    const ma = a.r * a.r;
    const mb = b.r * b.r;
    const ka = mb / (ma + mb);
    const kb = ma / (ma + mb);
    a.x -= nx * over * ka;
    a.y -= ny * over * ka;
    b.x += nx * over * kb;
    b.y += ny * over * kb;
    a.touching = b.touching = true;
    if (!first) return;
    // удар: скорость сближения по нормали
    const rvx = b.x - b.px - (a.x - a.px);
    const rvy = b.y - b.py - (a.y - a.py);
    const vn = -(rvx * nx + rvy * ny);
    if (vn > 0) {
      a.hit = Math.max(a.hit, vn * ka);
      b.hit = Math.max(b.hit, vn * kb);
    }
    // трение по касательной: гасим часть относительного скольжения
    const tx = -ny;
    const ty = nx;
    const vt = rvx * tx + rvy * ty;
    const f = vt * FRICTION;
    a.x += tx * f * ka;
    a.y += ty * f * ka;
    b.x -= tx * f * kb;
    b.y -= ty * f * kb;
  }

  private walls(b: Ball, first: boolean): void {
    if (b.x - b.r < 0) {
      b.x = b.r;
      if (first) b.py += (b.y - b.py) * WALL_FRICTION;
    } else if (b.x + b.r > this.W) {
      b.x = this.W - b.r;
      if (first) b.py += (b.y - b.py) * WALL_FRICTION;
    }
    if (b.y + b.r > this.H) {
      if (first) b.hit = Math.max(b.hit, b.y - b.py);
      b.y = this.H - b.r;
      // о дно трёмся заметнее: иначе мелочь катается бесконечно
      if (first) b.px += (b.x - b.px) * 0.08;
    }
  }

  private merge(events: MergeEvent[]): void {
    const balls = this.balls;
    const born: Ball[] = [];
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.dead || a.lvl >= MAX_LEVEL) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.dead || b.lvl !== a.lvl) continue;
        const rr = a.r + b.r + 0.4;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (dx * dx + dy * dy > rr * rr) continue;
        a.dead = b.dead = true;
        const x = (a.x + b.x) / 2;
        const y = (a.y + b.y) / 2;
        const vx = (a.x - a.px + b.x - b.px) / 4;
        const vy = (a.y - a.py + b.y - b.py) / 4;
        const lvl = a.lvl + 1;
        const r = Math.max(a.r, b.r);
        const into: Ball = {
          id: this.nextId++,
          lvl,
          x: clamp(x, r, this.W - r),
          y: Math.min(y, this.H - r),
          px: 0,
          py: 0,
          r,
          age: Math.min(a.age, b.age),
          above: 0,
          hit: 0,
          touching: true,
        };
        into.px = into.x - vx;
        into.py = into.y - vy;
        events.push({ a, b, into });
        born.push(into);
        break;
      }
    }
    if (!born.length) return;
    this.balls = balls.filter((b) => !b.dead).concat(born);
  }

  /** Куда приземлится предмет радиуса r, брошенный по x: верх кучи под ним (y центра) и на кого. */
  landing(x: number, r: number): { y: number; on: Ball | null } {
    let y = this.H - r;
    let on: Ball | null = null;
    for (const b of this.balls) {
      const dx = Math.abs(b.x - x);
      const rr = b.r + r;
      if (dx >= rr) continue;
      const cy = b.y - Math.sqrt(rr * rr - dx * dx);
      if (cy < y) {
        y = cy;
        on = b;
      }
    }
    return { y, on };
  }
}

/**
 * Какие предметы выпадают: только младшие. Веса — снежинка, снежок, варежка, шар.
 * Первые броски — самые мелкие, чтобы банка не начиналась с крупного.
 */
export const DROP_WEIGHTS = [0.36, 0.32, 0.22, 0.1];

export function randomDrop(rand: () => number, n: number): number {
  if (n < 2) return 0;
  const w = n < 5 ? DROP_WEIGHTS.slice(0, 2) : DROP_WEIGHTS;
  const sum = w.reduce((s, v) => s + v, 0);
  let t = rand() * sum;
  for (let i = 0; i < w.length; i++) {
    t -= w[i];
    if (t < 0) return i;
  }
  return 0;
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}
