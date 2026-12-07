// Мини-игра «Витраж»: стёклышки окна задают плавный 2D-градиент, их перемешали.
// Тап по двум стёклышкам меняет их местами; стёклышки с гвоздиком закреплены.
// Всё на местах — витраж загорается. Несколько уровней подряд: поле растёт, оттенки ближе.
import { Application, Container, Sprite, Texture, type Ticker } from 'pixi.js';
import { easeInOut, easeOutBack, easeOutCubic } from '../anim';
import { artTexture, glowTexture, pixelTexture } from '../pixel';
import { sfx } from '../sound';
import { el } from '../ui/dom';
import { hillsTexture, skyTexture, SPARKLE, SPARKLE_PAL } from './match3Art';
import {
  archLitTexture,
  cursorTexture,
  gradientAt,
  gradientGrid,
  hexToRgb,
  LEAD,
  pinTexture,
  rgbToLab,
  sheenTexture,
  TILE,
  windowGeo,
  windowTexture,
  type Swatch,
  type WindowGeo,
} from './gradientArt';

/** Готовые новогодние палитры: угловые цвета слева-сверху, справа-сверху, слева-снизу, справа-снизу. */
export const PALETTES = {
  sunset: { title: 'Закат над ёлками', corners: ['#ffc56b', '#ff6f91', '#6a3fa8', '#15205a'] },
  garland: { title: 'Огни гирлянды', corners: ['#ff5f6d', '#ffd25e', '#ff8fd8', '#6fd8ff'] },
  frost: { title: 'Иней на рассвете', corners: ['#eaf7ff', '#8fd0ff', '#ffc9d9', '#b99cf2'] },
  aurora: { title: 'Северное сияние', corners: ['#16507a', '#55e8b0', '#2b2a7a', '#a879ff'] },
  cocoa: { title: 'Какао у камина', corners: ['#fff0c2', '#ffb35c', '#c27a52', '#5e3328'] },
} satisfies Record<string, GradientPalette>;

export type GradientPalette = { title: string; corners: [string, string, string, string] | string[] };
export type GradientPaletteName = keyof typeof PALETTES;

export type GradientLevel = {
  /** Стёклышек в ряду (3–7) и рядов (3–9). */
  cols: number;
  rows: number;
  /** Имя готовой палитры из PALETTES или своя { title, corners }. */
  palette: GradientPaletteName | GradientPalette;
  /**
   * Какие стёклышки закреплены (с гвоздиком). corners — только углы (сложнее всего),
   * lattice — углы и каждое второе в чётных рядах, border — вся рамка. По умолчанию corners.
   */
  pinned?: 'corners' | 'lattice' | 'border';
};

export type GradientParams = {
  /** Уровни по порядку, от простого к сложному. */
  levels: GradientLevel[];
};

const DEFAULT_LEVELS: GradientLevel[] = [
  { cols: 4, rows: 5, palette: 'sunset', pinned: 'corners' },
  { cols: 5, rows: 6, palette: 'garland', pinned: 'lattice' },
  { cols: 6, rows: 7, palette: 'frost', pinned: 'border' },
];

type Level = { cols: number; rows: number; title: string; corners: string[]; pinned: Set<number> };

type Tile = {
  /** Своё место (индекс клетки) и где лежит сейчас. */
  home: number;
  cell: number;
  color: Swatch;
  pinned: boolean;
  settled: boolean;
  node: Container;
  body: Sprite;
  sheen: Sprite;
  pin?: Sprite;
  flash: Sprite;
  glow: Sprite;
  shadow: Sprite;
  /** Приподнято (выбрано): 0…1, плавно. */
  lift: number;
  liftTo: number;
};

type Fx = {
  s: Sprite;
  life: number;
  max: number;
  vx: number;
  vy: number;
  g?: number;
  grow?: number;
  base?: number;
  fade?: boolean;
  spin?: number;
  pulse?: boolean;
};

const STEP = TILE + LEAD;

export function playGradient(app: Application, params: GradientParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new GradientGame(app, params, replay, resolve).start();
  });
}

class GradientGame {
  private root: HTMLElement;
  private stepEl: HTMLElement;
  private titleEl: HTMLElement;
  private banner: HTMLElement;
  private msg: HTMLElement;

  private world = new Container();
  private sky = new Sprite();
  private moonGlow = new Sprite();
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private hills = new Sprite();
  private snow: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private houseGlow = new Sprite();
  private board = new Container();
  private frame = new Sprite();
  private archLit = new Sprite();
  private archGlow = new Sprite();
  private tileLayer = new Container();
  private cursor = new Sprite();
  private fxLayer = new Container();

  private tex!: {
    sheen: Texture;
    sheenSettled: Texture;
    pinDark: Texture;
    pinLight: Texture;
    cursor: Texture;
    sparkle: Texture;
    glow: Texture;
    px: Texture;
  };

  private levels: Level[];
  private li = 0;
  private geo!: WindowGeo;
  private tiles: Tile[] = [];
  /** cells[i] — стёклышко, которое сейчас лежит в клетке i. */
  private cells: Tile[] = [];
  private sel: Tile | null = null;
  private fx: Fx[] = [];
  private tweens: { t: number; ms: number; fn: (k: number) => void; ease: (t: number) => number; resolve: () => void }[] = [];

  private scale = 2;
  private gw = 0;
  private gh = 0;
  private mode: 'intro' | 'idle' | 'busy' | 'over' = 'intro';
  /** Витраж уровня собран и светится. */
  private lit = 0;
  private closed = false;
  private time = 0;
  private swaps = 0;
  private sparkleIn = 0.3;
  private litColor = 0xffd28a;

  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') this.finish(false);
  };
  private resizeHandler = () => this.layout();
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    params: GradientParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const list = params.levels?.length ? params.levels : DEFAULT_LEVELS;
    this.levels = list.map(parseLevel);
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    this.stepEl = el('span', 'grad-step');
    this.titleEl = el('b', 'grad-title');
    const level = el('div', 'grad-level', [this.stepEl, this.titleEl]);
    this.banner = el('div', 'game-banner');
    this.msg = el('div', 'game-msg');
    this.root = el('div', 'game game-gradient', [el('div', 'game-hud', [level, el('div', 'm3-spacer'), close]), this.banner, this.msg]);
    document.body.appendChild(this.root);
  }

  private get level(): Level {
    return this.levels[this.li];
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __grad: unknown }).__grad = this;

    this.tex = {
      sheen: sheenTexture(false),
      sheenSettled: sheenTexture(true),
      pinDark: pinTexture(false),
      pinLight: pinTexture(true),
      cursor: cursorTexture(),
      sparkle: artTexture(SPARKLE, SPARKLE_PAL),
      glow: glowTexture(64),
      px: pixelTexture(),
    };

    // ночь: небо, луна, звёзды, холмы, снегопад; за окном — тёплый свет из домика
    this.moonGlow.texture = this.tex.glow;
    this.moonGlow.anchor.set(0.5);
    this.moonGlow.blendMode = 'add';
    this.moonGlow.tint = 0xfff2c0;
    this.moonGlow.alpha = 0.35;
    this.moonGlow.width = this.moonGlow.height = 70;
    const starLayer = new Container();
    for (let i = 0; i < 18; i++) {
      const s = new Sprite(this.tex.sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.scale.set(0.35 + Math.random() * 0.3);
      starLayer.addChild(s);
      this.stars.push({ s, phase: Math.random() * 10, speed: 0.6 + Math.random() * 1.4 });
    }
    const snowLayer = new Container();
    for (let i = 0; i < 70; i++) {
      const s = new Sprite(this.tex.px);
      const big = Math.random() < 0.25;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.9 : 0.5 + Math.random() * 0.4;
      snowLayer.addChild(s);
      this.snow.push({ s, vy: big ? 14 + Math.random() * 6 : 7 + Math.random() * 6, vx: Math.random() * 4 - 2, phase: Math.random() * 10 });
    }
    this.houseGlow.texture = this.tex.glow;
    this.houseGlow.anchor.set(0.5);
    this.houseGlow.blendMode = 'add';
    this.archGlow.texture = this.tex.glow;
    this.archGlow.anchor.set(0.5);
    this.archGlow.blendMode = 'add';
    this.archGlow.alpha = 0;
    this.archLit.alpha = 0;
    this.cursor.texture = this.tex.cursor;
    this.cursor.anchor.set(0.5);
    this.cursor.visible = false;

    this.board.addChild(this.archGlow, this.frame, this.archLit, this.tileLayer, this.cursor, this.fxLayer);
    this.world.addChild(this.sky, this.moonGlow, starLayer, this.hills, this.houseGlow, snowLayer, this.board);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);

    this.build();
    this.layout();
    const n = this.levels.length;
    this.showMessage(
      `Лисичка: «Ах, дорогая, это же не стекло, это искусство! Только стёклышки перепутались — какой моветон!» Тапни два стёклышка — они поменяются местами. ` +
        `Стёклышки с гвоздиком прибиты на место. Сложи плавный перелив цвета` +
        (n > 1 ? ` — ${n} ${plural(n, 'витраж', 'витража', 'витражей')} подряд!` : '!'),
      'Начать!',
      () => void this.runLevel(),
    );
  }

  // ---------- уровень ----------

  /** Окно и стёклышки текущего уровня — в собранном виде, пока невидимые. */
  private build(): void {
    for (const t of this.tiles) t.node.destroy({ children: true });
    for (const f of this.fx) f.s.destroy();
    this.fx = [];
    this.tiles = [];
    this.sel = null;
    this.lit = 0;
    this.swaps = 0;
    this.cursor.visible = false;
    const lv = this.level;
    this.geo = windowGeo(lv.cols, lv.rows);
    setTex(this.frame, windowTexture(this.geo));
    const corners = lv.corners.map((h) => rgbToLab(hexToRgb(h)));
    setTex(this.archLit, archLitTexture(this.geo, (u) => gradientAt(corners, u, 0).hex));
    this.archLit.alpha = 0;
    this.archGlow.alpha = 0;
    this.archGlow.tint = gradientAt(corners, 0.5, 0).num;
    this.litColor = gradientAt(corners, 0.5, 0.5).num;

    const colors = gradientGrid(lv.corners, lv.cols, lv.rows);
    colors.forEach((color, i) => {
      const t = this.makeTile(i, color, lv.pinned.has(i));
      this.tiles.push(t);
    });
    this.cells = [...this.tiles];

    this.stepEl.textContent = this.levels.length > 1 ? `Витраж ${this.li + 1} из ${this.levels.length}` : 'Витраж';
    this.titleEl.textContent = lv.title;
  }

  private makeTile(i: number, color: Swatch, pinned: boolean): Tile {
    const node = new Container();
    const glow = new Sprite(this.tex.glow);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = color.num;
    glow.width = glow.height = TILE * 2.6;
    glow.alpha = 0;
    const shadow = new Sprite(this.tex.px);
    shadow.anchor.set(0.5);
    shadow.width = shadow.height = TILE;
    shadow.tint = 0x000000;
    shadow.alpha = 0;
    const body = new Sprite(this.tex.px);
    body.anchor.set(0.5);
    body.width = body.height = TILE;
    body.tint = color.num;
    const sheen = new Sprite(this.tex.sheen);
    sheen.anchor.set(0.5);
    const flash = new Sprite(this.tex.px);
    flash.anchor.set(0.5);
    flash.width = flash.height = TILE;
    flash.alpha = 0;
    node.addChild(glow, shadow, body, sheen, flash);
    let pin: Sprite | undefined;
    if (pinned) {
      pin = new Sprite(color.L < 0.55 ? this.tex.pinLight : this.tex.pinDark);
      pin.anchor.set(0.5);
      pin.alpha = 0;
      node.addChild(pin);
    }
    node.visible = false;
    this.tileLayer.addChild(node);
    const t: Tile = { home: i, cell: i, color, pinned, settled: true, node, body, sheen, pin, flash, glow, shadow, lift: 0, liftTo: 0 };
    this.place(t);
    return t;
  }

  private cellPos(i: number): { x: number; y: number } {
    const c = i % this.level.cols;
    const r = Math.floor(i / this.level.cols);
    return { x: this.geo.gx + LEAD + c * STEP + TILE / 2, y: this.geo.gy + LEAD + r * STEP + TILE / 2 };
  }

  private place(t: Tile): void {
    const p = this.cellPos(t.cell);
    t.node.position.set(p.x, p.y);
  }

  /** Показать собранный витраж, дать полюбоваться и перемешать. */
  private async runLevel(): Promise<void> {
    this.mode = 'busy';
    const lv = this.level;
    // стёклышки вспыхивают волной из левого верхнего угла
    await Promise.all(
      this.tiles.map((t) => {
        const c = t.home % lv.cols;
        const r = Math.floor(t.home / lv.cols);
        return this.anim((c + r) * 45, () => {}).then(() => {
          if (this.closed) return;
          t.node.visible = true;
          if (c === 0 || r === 0) sfx.collect();
          return this.anim(
            320,
            (k) => {
              t.node.scale.set(Math.max(0, k));
              t.flash.alpha = 0.8 * (1 - k);
            },
            easeOutBack,
          );
        });
      }),
    );
    if (this.closed) return;
    this.showBanner('Запомни перелив!');
    await this.anim(1500, () => {});
    if (this.closed) return;
    // гвоздики прибивают закреплённые стёклышки
    const pins = this.tiles.filter((t) => t.pinned);
    pins.forEach((t, i) =>
      void this.anim(i * 60, () => {}).then(() => {
        if (this.closed || !t.pin) return;
        if (i % 2 === 0) sfx.knock();
        return this.anim(260, (k) => {
          t.pin!.alpha = Math.min(1, k * 2);
          t.pin!.scale.set(1 + 1.2 * (1 - k));
        });
      }),
    );
    await this.anim(pins.length * 60 + 250, () => {});
    if (this.closed) return;
    this.hideBanner();
    await this.scramble();
    if (this.closed) return;
    // перемешивать нечего (всё закреплено или одно свободное стёклышко) — витраж уже собран
    if (this.tiles.every((t) => t.pinned || t.settled)) return this.complete();
    this.mode = 'idle';
  }

  /** Перемешать незакреплённые стёклышки: одна большая перестановка-цикл, никто не остаётся на своём месте. */
  private async scramble(): Promise<void> {
    const free = this.tiles.filter((t) => !t.pinned);
    const cellsFree = free.map((t) => t.cell);
    // алгоритм Саттоло: случайный цикл без неподвижных точек
    const perm = cellsFree.map((_, i) => i);
    for (let i = perm.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * i);
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    sfx.shuffle();
    const waits = free.map((t, i) => {
      const from = this.cellPos(t.cell);
      t.cell = cellsFree[perm[i]];
      this.cells[t.cell] = t;
      t.settled = false;
      t.sheen.texture = this.tex.sheen;
      const to = this.cellPos(t.cell);
      const amp = (Math.random() - 0.5) * 30;
      return this.anim(i * 18, () => {}).then(() => {
        if (this.closed) return;
        this.tileLayer.setChildIndex(t.node, this.tileLayer.children.length - 1);
        return this.anim(
          560,
          (k) => {
            const s = Math.sin(Math.PI * k);
            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const len = Math.hypot(dx, dy) || 1;
            t.node.position.set(from.x + dx * k - (dy / len) * amp * s, from.y + dy * k + (dx / len) * amp * s - 8 * s);
            t.node.scale.set(1 + 0.25 * s);
            t.node.rotation = 0.5 * s * Math.sign(amp);
            t.shadow.alpha = 0.35 * s;
            t.shadow.position.set(2 * s, 4 * s);
          },
          easeInOut,
        );
      });
    });
    await Promise.all(waits);
    for (const t of free) {
      t.node.rotation = 0;
      t.node.scale.set(1);
      t.shadow.alpha = 0;
      t.settled = t.cell === t.home;
      this.place(t);
    }
  }

  // ---------- ввод ----------

  private tileAt(x: number, y: number): Tile | null {
    const lx = x / this.scale - this.board.x - this.geo.gx - LEAD / 2;
    const ly = y / this.scale - this.board.y - this.geo.gy - LEAD / 2;
    const c = Math.floor(lx / STEP);
    const r = Math.floor(ly / STEP);
    const lv = this.level;
    if (c < 0 || r < 0 || c >= lv.cols || r >= lv.rows) return null;
    return this.cells[r * lv.cols + c] ?? null;
  }

  private onDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, .game-msg')) return;
    e.preventDefault();
    if (this.mode !== 'idle') return;
    const t = this.tileAt(e.clientX, e.clientY);
    if (!t) {
      if (this.sel) this.deselect();
      return;
    }
    if (t.pinned) {
      sfx.nope();
      void this.nudge(t);
      return;
    }
    if (!this.sel) return this.select(t);
    if (this.sel === t) return this.deselect();
    void this.swap(this.sel, t);
  }

  private select(t: Tile): void {
    this.sel = t;
    t.liftTo = 1;
    this.tileLayer.setChildIndex(t.node, this.tileLayer.children.length - 1);
    this.cursor.visible = true;
    this.cursor.position.copyFrom(t.node.position);
    sfx.glassPick();
  }

  private deselect(): void {
    if (!this.sel) return;
    this.sel.liftTo = 0;
    this.sel = null;
    this.cursor.visible = false;
  }

  /** Закреплённое стёклышко: гвоздик держит — дрожит на месте. */
  private nudge(t: Tile): Promise<void> {
    const p = this.cellPos(t.cell);
    return this.anim(
      260,
      (k) => {
        t.node.x = p.x + Math.sin(k * Math.PI * 6) * 1.2 * (1 - k);
        if (t.pin) t.pin.scale.set(1 + 0.6 * Math.sin(Math.PI * k));
      },
      (k) => k,
    ).then(() => {
      t.node.x = p.x;
      if (t.pin) t.pin.scale.set(1);
    });
  }

  private async swap(a: Tile, b: Tile): Promise<void> {
    this.mode = 'busy';
    this.sel = null;
    this.cursor.visible = false;
    this.swaps++;
    const pa = { x: a.node.x, y: a.node.y };
    const pb = this.cellPos(b.cell);
    [a.cell, b.cell] = [b.cell, a.cell];
    this.cells[a.cell] = a;
    this.cells[b.cell] = b;
    const ta = this.cellPos(a.cell);
    const tb = this.cellPos(b.cell);
    this.tileLayer.setChildIndex(b.node, this.tileLayer.children.length - 1);
    this.tileLayer.setChildIndex(a.node, this.tileLayer.children.length - 1);
    sfx.glassSwap();
    const dist = Math.hypot(ta.x - pa.x, ta.y - pa.y);
    const ms = Math.min(420, 220 + dist * 1.6);
    const arc = (from: { x: number; y: number }, to: { x: number; y: number }, side: number, k: number) => {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const s = Math.sin(Math.PI * k) * Math.min(10, 3 + len * 0.12) * side;
      return { x: from.x + dx * k - (dy / len) * s, y: from.y + dy * k + (dx / len) * s };
    };
    await this.anim(
      ms,
      (k) => {
        const s = Math.sin(Math.PI * k);
        const p1 = arc(pa, ta, 1, k);
        const p2 = arc(pb, tb, -1, k);
        a.node.position.set(p1.x, p1.y);
        b.node.position.set(p2.x, p2.y);
        b.lift = Math.max(b.lift, s);
      },
      easeInOut,
    );
    if (this.closed) return;
    a.liftTo = 0;
    b.liftTo = 0;
    this.place(a);
    this.place(b);
    const before = [a, b].map((t) => t.settled);
    const now = [a, b].map((t) => t.cell === t.home);
    [a, b].forEach((t, i) => {
      t.settled = now[i];
      t.sheen.texture = now[i] ? this.tex.sheenSettled : this.tex.sheen;
      if (now[i] && !before[i]) this.settle(t);
    });
    const free = this.tiles.filter((t) => !t.pinned);
    const right = free.filter((t) => t.settled).length;
    if (now.some((v, i) => v && !before[i])) sfx.glassRight(right / free.length);
    else sfx.land();
    if (right === free.length) return this.complete();
    this.mode = 'idle';
  }

  /** Стёклышко встало на место: вспышка и пара искорок. */
  private settle(t: Tile): void {
    void this.anim(380, (k) => (t.flash.alpha = 0.7 * (1 - k)));
    const { x, y } = this.cellPos(t.cell);
    for (let i = 0; i < 3; i++) this.spark(x + (Math.random() - 0.5) * TILE, y + (Math.random() - 0.5) * TILE, i ? t.color.num : 0xffffff, 0.8, -i * 0.07);
  }

  // ---------- победа ----------

  /** Всё на местах: швы растворяются, по витражу бежит свет, арка загорается. */
  private async complete(): Promise<void> {
    this.mode = 'busy';
    for (const t of this.tiles) {
      t.lift = t.liftTo = 0;
      t.shadow.alpha = 0;
    }
    await this.anim(250, () => {});
    if (this.closed) return;
    const seam = STEP / TILE;
    await this.anim(
      480,
      (k) => {
        for (const t of this.tiles) {
          t.node.scale.set(1 + (seam - 1) * k);
          t.sheen.alpha = 1 - k;
          if (t.pin) t.pin.alpha = 1 - k;
        }
      },
      easeInOut,
    );
    if (this.closed) return;
    sfx.glassShine();
    const lv = this.level;
    void this.anim(900, (k) => {
      this.archLit.alpha = k;
      this.archGlow.alpha = 0.55 * k;
    });
    await Promise.all(
      this.tiles.map((t) => {
        const c = t.home % lv.cols;
        const r = Math.floor(t.home / lv.cols);
        return this.anim((c + r) * 55, () => {}).then(() => {
          if (this.closed) return;
          const { x, y } = this.cellPos(t.cell);
          if (Math.random() < 0.5) this.spark(x, y, Math.random() < 0.5 ? 0xffffff : t.color.num, 1);
          return this.anim(520, (k) => {
            const s = Math.sin(Math.PI * k);
            t.flash.alpha = 0.75 * s;
            t.glow.alpha = Math.max(t.glow.alpha, 0.3 * k);
          });
        });
      }),
    );
    if (this.closed) return;
    this.lit = 1;
    await this.anim(1800, () => {});
    if (this.closed) return;

    const last = this.li === this.levels.length - 1;
    if (!last) {
      const next = this.levels[this.li + 1];
      this.showMessage(
        `Витраж «${lv.title}» сияет! Перемещений: ${this.swaps}. Следующий — «${next.title}», стёклышек побольше, а оттенки похитрее.`,
        'Следующий витраж',
        () => void this.nextLevel(),
        true,
      );
      return;
    }
    this.mode = 'over';
    sfx.fanfare();
    for (let i = 0; i < 24; i++) {
      const t = this.tiles[Math.floor(Math.random() * this.tiles.length)];
      const { x, y } = this.cellPos(t.cell);
      this.spark(x, y, i % 3 ? t.color.num : 0xffe58a, 1.3, -i * 0.04);
    }
    await this.anim(800, () => {});
    if (this.closed) return;
    const n = this.levels.length;
    this.showMessage(
      n > 1
        ? `Ура! Все ${n} ${plural(n, 'витраж собран', 'витража собраны', 'витражей собрано')} — окошко домика переливается всеми цветами зимы. Лисичка ахает: «Шедевр! Хоть сейчас в галерею!»`
        : 'Ура! Витраж собран — окошко домика переливается всеми цветами зимы. Лисичка ахает: «Шедевр! Хоть сейчас в галерею!»',
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
      true,
    );
  }

  private async nextLevel(): Promise<void> {
    this.mode = 'busy';
    await this.anim(
      420,
      (k) => {
        this.board.alpha = 1 - k;
        this.board.y = this.boardY + 10 * k;
      },
      easeInOut,
    );
    if (this.closed) return;
    this.li++;
    this.build();
    this.layout();
    this.board.alpha = 0;
    await this.anim(380, (k) => (this.board.alpha = k));
    if (this.closed) return;
    await this.runLevel();
  }

  // ---------- раскладка ----------

  private boardY = 0;

  private layout(): void {
    if (this.closed) return;
    const g = this.geo;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const top = this.root.querySelector('.game-hud')!.getBoundingClientRect().bottom + 10;
    const bottom = 18;
    this.scale = Math.min(sw / (g.W + 8), (sh - top - bottom) / g.H);
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    const bx = Math.round((this.gw - g.W) / 2);
    const freeTop = top / this.scale;
    const freeH = this.gh - freeTop - bottom / this.scale;
    const by = Math.round(freeTop + Math.max(0, (freeH - g.H) / 2));
    this.board.position.set(bx, by);
    this.boardY = by;

    const moonX = this.gw - 22;
    const moonY = Math.max(14, Math.round(top / this.scale) + 4);
    setTex(this.sky, skyTexture(this.gw, this.gh, moonX, moonY));
    this.moonGlow.position.set(moonX, moonY);
    const hillsH = Math.max(40, Math.round(this.gh - by - g.H * 0.55));
    setTex(this.hills, hillsTexture(this.gw, hillsH));
    this.hills.position.set(0, this.gh - hillsH);
    for (const st of this.stars) st.s.position.set(Math.random() * this.gw, Math.random() * this.gh * 0.55);
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);

    this.houseGlow.position.set(bx + g.W / 2, by + g.gy + g.IH / 2);
    this.houseGlow.width = g.W * 2.4;
    this.houseGlow.height = g.H * 1.7;
    this.archGlow.position.set(g.cx, g.yA - g.ry * 0.4);
    this.archGlow.width = g.rx * 3.2;
    this.archGlow.height = g.ry * 3;

    if (this.mode === 'idle' || this.mode === 'over') for (const t of this.tiles) this.place(t);
    if (this.sel) this.cursor.position.copyFrom(this.sel.node.position);
  }

  // ---------- кадр ----------

  private update(tk: Ticker): void {
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    this.time += dt;

    for (const tw of [...this.tweens]) {
      tw.t += dt * 1000;
      const k = Math.min(tw.t / tw.ms, 1);
      tw.fn(tw.ease(k));
      if (k >= 1) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.resolve();
      }
    }

    // выбранное стёклышко приподнято и чуть покачивается
    for (const t of this.tiles) {
      if (t.lift !== t.liftTo) {
        t.lift += (t.liftTo - t.lift) * Math.min(1, dt * 16);
        if (Math.abs(t.lift - t.liftTo) < 0.01) t.lift = t.liftTo;
      }
      if (this.lit) {
        // собранный витраж дышит светом, по нему бегут блики
        const ph = this.time * 2 - (t.home % this.level.cols) * 0.5 - Math.floor(t.home / this.level.cols) * 0.5;
        t.glow.alpha = 0.22 + 0.1 * Math.sin(ph);
        t.flash.alpha = Math.max(0, Math.sin(ph * 0.7)) ** 12 * 0.35;
        continue;
      }
      if (this.mode === 'busy' && t.lift === 0) continue;
      const wob = t === this.sel ? Math.sin(this.time * 6) * 0.03 : 0;
      t.node.scale.set(1 + 0.14 * t.lift + wob);
      t.shadow.alpha = 0.4 * t.lift;
      t.shadow.position.set(1.5 * t.lift, 3 * t.lift);
      if (t === this.sel) t.node.y = this.cellPos(t.cell).y - 2 * t.lift;
      else if (t.liftTo === 0 && this.mode === 'idle') t.node.y = this.cellPos(t.cell).y;
    }
    if (this.sel) {
      this.cursor.position.set(this.sel.node.x, this.sel.node.y);
      this.cursor.alpha = 0.75 + 0.25 * Math.sin(this.time * 8);
      this.cursor.scale.set(1 + 0.14 * this.sel.lift + 0.04 * Math.sin(this.time * 6));
    }

    // свет из домика и сияние арки
    const lit = this.lit;
    this.houseGlow.tint = lit ? this.litColor : 0xffc98a;
    this.houseGlow.alpha = (lit ? 0.32 : 0.14) + 0.04 * Math.sin(this.time * 1.7) + 0.02 * Math.sin(this.time * 5.3);
    if (lit) this.archGlow.alpha = 0.45 + 0.12 * Math.sin(this.time * 2.2);

    this.sparkleIn -= dt;
    if (this.sparkleIn <= 0) {
      this.sparkleIn = lit ? 0.08 + Math.random() * 0.1 : 0.5 + Math.random() * 0.6;
      this.twinkle();
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      if (f.life < 0) continue;
      f.s.visible = true;
      const k = f.life / f.max;
      if (f.g) f.vy += f.g * dt;
      f.s.x += f.vx * dt;
      f.s.y += f.vy * dt;
      if (f.pulse) f.s.scale.set((f.base ?? 1) * (0.15 + 0.85 * Math.sin(Math.PI * Math.min(k, 1))));
      else if (f.grow !== undefined) f.s.scale.set((f.base ?? 1) * (1 + f.grow * k));
      if (f.spin) f.s.rotation += f.spin * dt;
      if (f.fade) f.s.alpha = Math.max(0, 1 - k * k);
      if (k >= 1) {
        f.s.destroy();
        this.fx.splice(i, 1);
      }
    }

    for (const f of this.snow) {
      f.s.y += f.vy * dt;
      f.s.x += (f.vx + Math.sin(this.time * 0.8 + f.phase) * 3) * dt;
      if (f.s.y > this.gh) {
        f.s.y = -2;
        f.s.x = Math.random() * this.gw;
      }
      if (f.s.x < -2) f.s.x = this.gw;
      if (f.s.x > this.gw + 2) f.s.x = 0;
    }
    for (const st of this.stars) st.s.alpha = Math.max(0, Math.sin(this.time * st.speed + st.phase)) * 0.9;
  }

  /** Искорка: на собранном витраже — часто и цветом стёклышка, на поле — изредка на стёклышке на своём месте. */
  private twinkle(): void {
    if (!this.tiles.length || this.mode === 'intro') return;
    const t = this.tiles[Math.floor(Math.random() * this.tiles.length)];
    if (!t.node.visible) return;
    const { x, y } = this.cellPos(t.cell);
    if (this.lit) {
      this.spark(x + (Math.random() - 0.5) * STEP, y + (Math.random() - 0.5) * STEP, Math.random() < 0.4 ? 0xffffff : t.color.num, 0.8, 0, -10);
      return;
    }
    if (!t.settled || t.pinned || t === this.sel) return;
    this.spark(x - TILE / 2 + 2, y - TILE / 2 + 2, 0xffffff, 0.55);
  }

  private spark(x: number, y: number, tint: number, base = 1, delay = 0, vy = -6): void {
    const s = new Sprite(this.tex.sparkle);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.tint = tint;
    s.position.set(Math.round(x), Math.round(y));
    s.scale.set(0);
    s.visible = delay >= 0;
    this.fxLayer.addChild(s);
    this.fx.push({ s, life: delay, max: 0.7, vx: 0, vy, base, pulse: true, spin: 2 });
  }

  // ---------- HTML ----------

  private showBanner(text: string): void {
    this.banner.textContent = text;
    this.banner.classList.add('show');
  }

  private hideBanner(): void {
    this.banner.classList.remove('show');
  }

  /** low — карточка внизу без затемнения, чтобы было видно горящий витраж. */
  private showMessage(text: string, button: string, onClick: () => void, low = false): void {
    this.msg.classList.toggle('low', low);
    const btn = el('button', 'btn', [button]);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.msg.classList.remove('show');
      onClick();
    });
    this.msg.replaceChildren(el('div', 'pixel-card', [el('p', '', [text]), btn]));
    this.msg.classList.add('show');
  }

  /** Анимация на часах игры: закрыли игру — все анимации просто останавливаются. */
  private anim(ms: number, fn: (k: number) => void, ease: (t: number) => number = easeOutCubic): Promise<void> {
    if (ms <= 0) {
      fn(ease(1));
      return Promise.resolve();
    }
    return new Promise((resolve) => this.tweens.push({ t: 0, ms, fn, ease, resolve }));
  }

  private finish(won: boolean): void {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('resize', this.resizeHandler);
    this.root.classList.add('closing');
    setTimeout(() => {
      this.app.ticker.remove(this.tick);
      this.tweens = [];
      this.world.destroy({ children: true });
      this.root.remove();
      this.done(won);
    }, 250);
  }
}

/** Поменять текстуру спрайта, освободив старую (она у каждого спрайта своя). */
function setTex(s: Sprite, t: Texture): void {
  const old = s.texture;
  s.texture = t;
  if (old && old !== Texture.EMPTY && old !== Texture.WHITE) old.destroy(true);
}

function parseLevel(l: GradientLevel): Level {
  const cols = Math.max(3, Math.min(7, Math.round(l.cols)));
  const rows = Math.max(3, Math.min(9, Math.round(l.rows)));
  const pal = typeof l.palette === 'string' ? (PALETTES[l.palette] ?? PALETTES.sunset) : l.palette;
  const corners = pal.corners.length >= 4 ? pal.corners.slice(0, 4) : PALETTES.sunset.corners;
  const pinned = new Set<number>();
  const add = (c: number, r: number) => pinned.add(r * cols + c);
  for (const [c, r] of [
    [0, 0],
    [cols - 1, 0],
    [0, rows - 1],
    [cols - 1, rows - 1],
  ])
    add(c, r);
  const mode = l.pinned ?? 'corners';
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (mode === 'border' && (r === 0 || c === 0 || r === rows - 1 || c === cols - 1)) add(c, r);
      if (mode === 'lattice' && r % 2 === 0 && c % 2 === 0) add(c, r);
    }
  return { cols, rows, title: pal.title, corners, pinned };
}

/** 1 витраж, 2 витража, 5 витражей. */
function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
