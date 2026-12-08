// Мини-игра «Три в ряд»: новогодние кристаллы. Свайп меняет соседей, три одинаковых в ряд лопаются.
// Цель — собрать по goal кристаллов каждого цвета за moves ходов.
import { Application, Container, Graphics, Sprite, Texture, type Ticker } from 'pixi.js';
import { easeInOut, easeOutCubic } from '../anim';
import { artDataUrl, artTexture, glowTexture, pixelTexture } from '../pixel';
import { sfx } from '../sound';
import { el } from '../ui/dom';
import {
  CURSOR_PAL,
  cursorArt,
  FRAME,
  frameTexture,
  GEM,
  gemArt,
  GEMS,
  hillsTexture,
  skyTexture,
  SPARKLE,
  SPARKLE_PAL,
  TILE,
  WHITE_PAL,
} from './match3Art';
import { type Cell, collapse, type Fall, findMoves, findRuns, type Grid, matchedCells, newGrid, shuffle, swap, swapMatches } from './match3Board';

export type Match3Params = {
  /** Размер поля. */
  rows: number;
  cols: number;
  /** Сколько разных кристаллов (3–6). */
  colors: number;
  /** Сколько кристаллов каждого цвета надо собрать. */
  goal: number;
  /** За сколько ходов. */
  moves: number;
};

/** Ускорение падения, арт-пикселей в секунду². */
const GRAVITY = 1500;
/** Через сколько секунд бездействия подсказать ход. */
const HINT_AFTER = 7;
const CHAIN_WORDS = ['', '', 'Каскад!', 'Ещё!', 'Сказочно!', 'Волшебно!'];

type Gem = {
  color: number;
  node: Container;
  body: Sprite;
  flash: Sprite;
  glow: Sprite;
  /** Падение: скорость, куда падает, сколько ещё ждать старта. */
  vy: number;
  ty: number;
  delay: number;
  /** Когда приземлился — для пружинки. */
  landed: number;
  /** Насколько он сейчас белый: вспышка перед тем, как лопнуть (0…1). */
  pop: number;
  /** Когда по нему пробежал блик. */
  shine: number;
};
type Fx = {
  s: Sprite | Graphics;
  life: number;
  max: number;
  vx: number;
  vy: number;
  g?: number;
  grow?: number;
  base?: number;
  fade?: boolean;
  spin?: number;
  /** Искорка вырастает до base и гаснет. */
  pulse?: boolean;
};
type Flyer = { s: Sprite; color: number; t: number; dur: number; x0: number; y0: number; cx: number; cy: number; trail: number };

export function playMatch3(app: Application, params: Match3Params, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new Match3Game(app, params, replay, resolve).start();
  });
}

class Match3Game {
  private root: HTMLElement;
  private movesEl: HTMLElement;
  private goalEls: { item: HTMLElement; img: HTMLElement; num: HTMLElement }[] = [];
  private msg: HTMLElement;
  private banner: HTMLElement;

  private world = new Container();
  private sky = new Sprite();
  private moonGlow = new Sprite();
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private hills = new Sprite();
  private snow: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private board = new Container();
  private frame = new Sprite();
  private garland = new Graphics();
  private bulbs: { s: Sprite; g: Sprite; i: number }[] = [];
  private gemLayer = new Container();
  private gemMask = new Graphics();
  private cursor = new Sprite();
  private fxLayer = new Container();
  private flyLayer = new Container();
  private dim = new Graphics();

  private tex!: { gems: Texture[]; white: Texture[]; sparkle: Texture; glow: Texture; px: Texture };

  private scale = 2;
  private gw = 0;
  private gh = 0;

  private grid: Grid = [];
  private gems: (Gem | null)[][] = [];
  private falling: Gem[] = [];
  private landWaiters: (() => void)[] = [];
  private fx: Fx[] = [];
  private flyers: Flyer[] = [];
  private tweens: { t: number; ms: number; fn: (k: number) => void; ease: (t: number) => number; resolve: () => void }[] = [];

  private mode: 'intro' | 'idle' | 'busy' | 'over' = 'intro';
  private closed = false;
  private time = 0;
  private movesLeft = 0;
  /** Сколько собрано (для победы) и сколько уже долетело до счётчика (для экрана). */
  private got: number[] = [];
  private shown: number[] = [];
  private sel: Cell | null = null;
  private drag: { cell: Cell; x: number; y: number; id: number } | null = null;
  private idle = 0;
  private hintMove: [Cell, Cell] | null = null;
  private hintT = 0;
  private sparkleIn = 0.3;
  private lastTick = 0;
  private lastLand = 0;

  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') this.finish(false);
  };
  private resizeHandler = () => this.layout();
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    private params: Match3Params,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const colors = this.colors;
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    this.movesEl = el('b', '', [String(params.moves)]);
    const moves = el('div', 'm3-moves', [el('span', '', ['Ходы']), this.movesEl]);
    const goals = el('div', 'm3-goals');
    for (let i = 0; i < colors; i++) {
      const img = el('img') as HTMLImageElement;
      img.src = artDataUrl(gemArt(GEMS[i].shape), GEMS[i].pal, 4);
      const num = el('span', 'm3-num');
      const item = el('div', 'm3-goal', [img, num]);
      goals.appendChild(item);
      this.goalEls.push({ item, img, num });
    }
    this.msg = el('div', 'game-msg');
    this.banner = el('div', 'game-banner');
    this.root = el('div', 'game game-match3', [el('div', 'game-hud', [moves, el('div', 'm3-spacer'), close]), goals, this.banner, this.msg]);
    document.body.appendChild(this.root);
  }

  private get colors(): number {
    return Math.max(3, Math.min(GEMS.length, this.params.colors));
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    this.root.addEventListener('pointermove', (e) => this.onMove(e));
    this.root.addEventListener('pointerup', (e) => this.onUp(e));
    this.root.addEventListener('pointercancel', () => (this.drag = null));
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __m3: unknown }).__m3 = this;

    this.tex = {
      gems: GEMS.map((g) => artTexture(gemArt(g.shape), g.pal)),
      white: GEMS.map((g) => artTexture(gemArt(g.shape), WHITE_PAL)),
      sparkle: artTexture(SPARKLE, SPARKLE_PAL),
      glow: glowTexture(64),
      px: pixelTexture(),
    };

    // ночь: небо, звёзды, луна, холмы, снегопад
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

    // поле: рамка, гирлянда, кристаллы под маской, искры поверх
    this.cursor.texture = artTexture(cursorArt(), CURSOR_PAL);
    this.cursor.anchor.set(0.5);
    this.cursor.visible = false;
    this.gemLayer.mask = this.gemMask;
    this.board.addChild(this.frame, this.gemMask, this.gemLayer, this.cursor, this.garland, this.fxLayer);
    this.world.addChild(this.sky, this.moonGlow, starLayer, this.hills, snowLayer, this.board, this.dim, this.flyLayer);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);
    this.layout();
    this.reset();
    this.dropIn();
    const { goal, moves } = this.params;
    this.showMessage(
      `Енот: «Тс-с, дорогуша! Товар — огонь, кристаллы чистейшие, почти не краденые. Только перемешались…» Собери по ${goal} каждого цвета за ${moves} ${plural(moves, 'ход', 'хода', 'ходов')}. Проведи пальцем по кристаллу — он поменяется с соседним. Три одинаковых в ряд лопаются — и прыг к еноту в мешок!`,
      'Начать!',
      () => {
        this.mode = 'idle';
        this.idle = 0;
      },
    );
  }

  // ---------- раскладка ----------

  private layout(): void {
    if (this.closed) return;
    const { rows, cols } = this.params;
    const { b, cap, icicles } = FRAME;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    // поле — во всю ширину телефона, под шапкой с целями
    const goalsRect = this.root.querySelector('.m3-goals')!.getBoundingClientRect();
    const top = goalsRect.bottom + 14;
    const bw = cols * TILE + b * 2;
    const bh = rows * TILE + b * 2 + cap + icicles;
    this.scale = Math.min(sw / (bw + 6), (sh - top - 16) / bh);
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    const bx = Math.round((this.gw - cols * TILE) / 2);
    const freeTop = top / this.scale + cap + b;
    const freeH = this.gh - freeTop - 8 / this.scale - b - icicles;
    const by = Math.round(freeTop + Math.max(0, (freeH - rows * TILE) / 2));
    this.board.position.set(bx, by);

    // луна — справа, в просвете между целями и полем
    const moonX = this.gw - 24;
    const moonY = Math.round((top / this.scale + by - cap - b) / 2);
    this.sky.texture = skyTexture(this.gw, this.gh, moonX, moonY);
    this.moonGlow.position.set(moonX, moonY);
    const hillsH = Math.max(40, this.gh - by - rows * TILE * 0.7);
    this.hills.texture = hillsTexture(this.gw, Math.ceil(hillsH));
    this.hills.position.set(0, this.gh - hillsH);
    for (const st of this.stars) st.s.position.set(Math.random() * this.gw, Math.random() * this.gh * 0.55);
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);
    this.dim.clear().rect(0, 0, this.gw, this.gh).fill(0x050820);
    this.dim.alpha = 0;

    this.frame.texture = frameTexture(cols, rows);
    this.frame.position.set(-b, -b - cap);
    this.gemMask.clear().rect(0, 0, cols * TILE, rows * TILE).fill(0xffffff);

    // гирлянда провисает тремя дугами по верху рамки
    for (const bl of this.bulbs) {
      bl.s.destroy();
      bl.g.destroy();
    }
    this.bulbs = [];
    const W = cols * TILE + b * 2;
    const x0 = -b;
    const y0 = -b - cap + 1;
    const span = W / 3;
    const sag = (x: number) => y0 + 4 * Math.sin(Math.PI * ((((x - x0) / span) % 1) + 1e-6));
    this.garland.clear().moveTo(x0, sag(x0));
    for (let x = x0 + 1; x <= x0 + W; x++) this.garland.lineTo(x, sag(x));
    this.garland.stroke({ width: 1, color: 0x1a1626 });
    const colors = [0xff6b6b, 0xffd257, 0x7ee0ff, 0x7dff9a, 0xff9de2];
    let i = 0;
    for (let x = x0 + 5; x < x0 + W - 2; x += 9, i++) {
      const s = new Sprite(this.tex.px);
      s.width = 2;
      s.height = 3;
      s.tint = colors[i % colors.length];
      s.position.set(Math.round(x), Math.round(sag(x)) + 1);
      this.garland.addChild(s);
      const g = new Sprite(this.tex.glow);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.tint = s.tint;
      g.width = g.height = 14;
      g.position.set(x + 1, sag(x) + 3);
      this.garland.addChild(g);
      this.bulbs.push({ s, g, i });
    }
  }

  private cellX(c: number): number {
    return c * TILE + TILE / 2;
  }

  private cellY(r: number): number {
    return r * TILE + TILE / 2;
  }

  /** Клетка под пальцем (экранные координаты). */
  private cellAt(x: number, y: number): Cell | null {
    const lx = x / this.scale - this.board.x;
    const ly = y / this.scale - this.board.y;
    const c = Math.floor(lx / TILE);
    const r = Math.floor(ly / TILE);
    if (r < 0 || c < 0 || r >= this.params.rows || c >= this.params.cols) return null;
    return { r, c };
  }

  // ---------- партия ----------

  private reset(): void {
    for (const row of this.gems) for (const g of row) g?.node.destroy({ children: true });
    for (const f of this.fx) f.s.destroy();
    for (const f of this.flyers) f.s.destroy();
    this.fx = [];
    this.flyers = [];
    this.falling = [];
    this.landWaiters = [];
    this.sel = null;
    this.cursor.visible = false;
    this.hintMove = null;
    this.idle = 0;
    this.dim.alpha = 0;
    this.movesLeft = this.params.moves;
    this.got = Array(this.colors).fill(0);
    this.shown = Array(this.colors).fill(0);
    this.banner.classList.remove('show');
    this.renderMoves();
    for (let i = 0; i < this.colors; i++) this.renderGoal(i);
    this.grid = newGrid(this.params.rows, this.params.cols, this.colors);
    this.gems = this.grid.map((row) => row.map(() => null));
  }

  /** Кристаллы сыплются на пустое поле сверху. */
  private dropIn(): Promise<void> {
    const { rows } = this.params;
    const falls: Fall[] = [];
    this.grid.forEach((row, r) => row.forEach((color, c) => falls.push({ c, from: r - rows - 1, to: r, color, fresh: true })));
    return this.dropGems(falls, true);
  }

  private makeGem(color: number): Gem {
    const node = new Container();
    const glow = new Sprite(this.tex.glow);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = GEMS[color].tint;
    glow.width = glow.height = 30;
    glow.alpha = 0.2;
    // кристалл стоит на нижней грани — так он сплющивается при приземлении
    const body = new Sprite(this.tex.gems[color]);
    body.anchor.set(0.5, 1);
    body.y = GEM / 2;
    const flash = new Sprite(this.tex.white[color]);
    flash.anchor.set(0.5, 1);
    flash.alpha = 0;
    body.addChild(flash);
    flash.position.set(0, 0);
    node.addChild(glow, body);
    this.gemLayer.addChild(node);
    return { color, node, body, flash, glow, vy: 0, ty: 0, delay: 0, landed: -10, pop: 0, shine: -10 };
  }

  private dropGems(falls: Fall[], intro = false): Promise<void> {
    for (const f of falls) {
      let gem: Gem;
      if (f.fresh) {
        gem = this.makeGem(f.color);
        gem.node.position.set(this.cellX(f.c), this.cellY(f.from));
      } else {
        gem = this.gems[f.from][f.c]!;
        this.gems[f.from][f.c] = null;
      }
      this.gems[f.to][f.c] = gem;
      gem.ty = this.cellY(f.to);
      gem.vy = 0;
      // волна по столбцам; на старте ещё и снизу вверх по рядам
      gem.delay = f.c * 0.025 + (intro ? (this.params.rows - f.to) * 0.04 + 0.15 : 0);
      if (!this.falling.includes(gem)) this.falling.push(gem);
    }
    if (!this.falling.length) return Promise.resolve();
    return new Promise((resolve) => this.landWaiters.push(resolve));
  }

  private onDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, .game-msg')) return;
    e.preventDefault();
    this.idle = 0;
    this.clearHint();
    if (this.mode !== 'idle') return;
    const cell = this.cellAt(e.clientX, e.clientY);
    if (!cell) {
      this.select(null);
      return;
    }
    this.drag = { cell, x: e.clientX, y: e.clientY, id: e.pointerId };
  }

  private onMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.id !== e.pointerId || this.mode !== 'idle') return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) < TILE * this.scale * 0.3) return;
    this.drag = null;
    const to = Math.abs(dx) > Math.abs(dy) ? { r: d.cell.r, c: d.cell.c + Math.sign(dx) } : { r: d.cell.r + Math.sign(dy), c: d.cell.c };
    if (to.r < 0 || to.c < 0 || to.r >= this.params.rows || to.c >= this.params.cols) return;
    void this.trySwap(d.cell, to);
  }

  /** Без свайпа: тап по кристаллу выбирает его, тап по соседнему — меняет. */
  private onUp(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (!d || d.id !== e.pointerId || this.mode !== 'idle') return;
    const s = this.sel;
    if (s && Math.abs(s.r - d.cell.r) + Math.abs(s.c - d.cell.c) === 1) void this.trySwap(s, d.cell);
    else if (s && s.r === d.cell.r && s.c === d.cell.c) this.select(null);
    else this.select(d.cell);
  }

  /** Подсказка покачивала два кристалла — вернуть их на места. */
  private clearHint(): void {
    if (!this.hintMove) return;
    for (const c of this.hintMove) this.gems[c.r][c.c]?.node.position.set(this.cellX(c.c), this.cellY(c.r));
    this.hintMove = null;
  }

  private select(cell: Cell | null): void {
    if (this.sel) this.gems[this.sel.r][this.sel.c]?.node.scale.set(1);
    this.sel = cell;
    this.cursor.visible = !!cell;
    if (cell) {
      sfx.swap();
      this.cursor.position.set(this.cellX(cell.c), this.cellY(cell.r));
    }
  }

  private async trySwap(a: Cell, b: Cell): Promise<void> {
    this.mode = 'busy';
    this.select(null);
    const ga = this.gems[a.r][a.c]!;
    const gb = this.gems[b.r][b.c]!;
    const ax = this.cellX(a.c);
    const ay = this.cellY(a.r);
    const bx = this.cellX(b.c);
    const by = this.cellY(b.r);
    const ok = swapMatches(this.grid, a, b);
    sfx.swap();
    // тот, кого тянули, — поверх и чуть приподнят
    this.gemLayer.setChildIndex(ga.node, this.gemLayer.children.length - 1);
    const move = (k: number) => {
      ga.node.position.set(ax + (bx - ax) * k, ay + (by - ay) * k);
      gb.node.position.set(bx + (ax - bx) * k, by + (ay - by) * k);
      ga.node.scale.set(1 + 0.18 * Math.sin(Math.PI * k));
    };
    await this.anim(170, move, easeInOut);
    if (this.closed) return;
    if (!ok) {
      sfx.nope();
      await this.anim(200, (k) => move(1 - k), easeInOut);
      this.mode = 'idle';
      return;
    }
    swap(this.grid, a, b);
    this.gems[a.r][a.c] = gb;
    this.gems[b.r][b.c] = ga;
    this.movesLeft--;
    this.renderMoves(true);
    await this.resolve();
  }

  /** Лопаем всё, что совпало, роняем, досыпаем — и так, пока каскады не кончатся. */
  private async resolve(): Promise<void> {
    let chain = 0;
    for (;;) {
      const runs = findRuns(this.grid);
      if (!runs.length) break;
      chain++;
      const cells = matchedCells(runs);
      const longest = Math.max(...runs.map((r) => r.cells.length));
      await this.pop(cells, chain, longest);
      if (this.closed) return;
      for (const c of cells) this.grid[c.r][c.c] = -1;
      await this.dropGems(collapse(this.grid, this.colors));
      if (this.closed) return;
    }

    if (this.got.every((n) => n >= this.params.goal)) return this.win();
    if (this.movesLeft <= 0) return this.lose();
    if (!findMoves(this.grid).length) await this.reshuffle();
    if (this.closed) return;
    this.mode = 'idle';
    this.idle = 0;
  }

  private async pop(cells: Cell[], chain: number, longest: number): Promise<void> {
    sfx.shatter(chain);
    const gems = cells.map((c) => this.gems[c.r][c.c]!);
    if (chain >= 2 || longest >= 4) {
      const mid = cells[Math.floor(cells.length / 2)];
      const word = longest >= 5 ? 'Пять в ряд!' : chain >= 2 ? CHAIN_WORDS[Math.min(chain, CHAIN_WORDS.length - 1)] : 'Четыре!';
      this.word(this.cellX(mid.c), this.cellY(mid.r) - 6, word, chain >= 3 ? 'pop-combo' : '');
    }
    // вспышка: кристалл белеет и раздувается
    await this.anim(110, (k) => {
      for (const g of gems) {
        g.pop = k;
        g.node.scale.set(1 + 0.3 * k);
      }
    });
    if (this.closed) return;
    gems.forEach((g, i) => {
      const c = cells[i];
      this.burst(g.node.x, g.node.y, g.color);
      const need = this.got[g.color] < this.params.goal;
      this.got[g.color]++;
      if (need) this.launch(g.color, g.node.x, g.node.y, i);
      this.gems[c.r][c.c] = null;
    });
    await this.anim(120, (k) => {
      for (const g of gems) {
        g.node.scale.set(1.3 * (1 - k));
        g.node.alpha = 1 - k;
      }
    });
    for (const g of gems) g.node.destroy({ children: true });
  }

  /** Осколки, искры и световая волна на месте лопнувшего кристалла (координаты поля). */
  private burst(x: number, y: number, color: number, big = 1): void {
    const pal = GEMS[color].pal;
    const shardCols = [pal.h, pal.l, pal.m, pal.m, pal.d].map((c) => parseInt(c.slice(1), 16));
    for (let i = 0; i < 7 * big; i++) {
      const s = new Sprite(this.tex.px);
      const size = Math.random() < 0.4 ? 2 : 1;
      s.width = s.height = size;
      s.tint = shardCols[i % shardCols.length];
      s.position.set(x, y);
      this.fxLayer.addChild(s);
      const a = Math.random() * Math.PI * 2;
      const v = 35 + Math.random() * 55;
      this.fx.push({ s, life: 0, max: 0.45 + Math.random() * 0.35, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, g: 180, fade: true });
    }
    for (let i = 0; i < 2 * big; i++) {
      const s = new Sprite(this.tex.sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.tint = i ? GEMS[color].tint : 0xffffff;
      s.position.set(x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 8);
      this.fxLayer.addChild(s);
      const a = Math.random() * Math.PI * 2;
      this.fx.push({ s, life: 0, max: 0.5, vx: Math.cos(a) * 12, vy: Math.sin(a) * 12, grow: 0.6, base: 1.1, fade: true, spin: 3 });
    }
    const glow = new Sprite(this.tex.glow);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = GEMS[color].tint;
    glow.position.set(x, y);
    this.fxLayer.addChild(glow);
    this.fx.push({ s: glow, life: 0, max: 0.35, vx: 0, vy: 0, grow: 2.2, base: 0.45, fade: true });
    const ring = new Graphics().circle(0, 0, 6).stroke({ width: 1, color: GEMS[color].tint });
    ring.blendMode = 'add';
    ring.position.set(x, y);
    this.fxLayer.addChild(ring);
    this.fx.push({ s: ring, life: 0, max: 0.3, vx: 0, vy: 0, grow: 1.6, base: 1, fade: true });
  }

  /** Маленький кристалл летит из поля к своей цели в шапке. */
  private launch(color: number, x: number, y: number, i: number): void {
    const s = new Sprite(this.tex.gems[color]);
    s.anchor.set(0.5);
    s.scale.set(0.8);
    const wx = this.board.x + x;
    const wy = this.board.y + y;
    s.position.set(wx, wy);
    s.visible = false;
    this.flyLayer.addChild(s);
    this.flyers.push({ s, color, t: -i * 0.035, dur: 0.55 + Math.random() * 0.15, x0: wx, y0: wy, cx: wx + (Math.random() - 0.5) * 60, cy: wy - 20 - Math.random() * 30, trail: 0 });
  }

  /** Куда лететь: середина значка цели в координатах мира. */
  private goalPos(color: number): { x: number; y: number } {
    const r = this.goalEls[color].img.getBoundingClientRect();
    return { x: (r.left + r.width / 2) / this.scale, y: (r.top + r.height / 2) / this.scale };
  }

  private arrive(color: number): void {
    this.shown[color] = Math.min(this.params.goal, this.shown[color] + 1);
    const reached = this.shown[color] === this.params.goal;
    this.renderGoal(color, true);
    if (reached) sfx.goal();
    else if (this.time - this.lastTick > 0.045) {
      this.lastTick = this.time;
      sfx.collect();
    }
  }

  private async reshuffle(): Promise<void> {
    this.showBanner('Ходов нет — перемешиваю!');
    await this.anim(700, () => {});
    if (this.closed) return;
    sfx.shuffle();
    const { cols } = this.params;
    const old = this.gems.flat();
    const order = shuffle(this.grid, this.colors);
    if (!order) {
      // кристаллы переродились: старые лопаются, новые сыплются сверху
      for (const g of old) if (g) this.burst(g.node.x, g.node.y, g.color);
      for (const g of old) g?.node.destroy({ children: true });
      this.gems = this.grid.map((row) => row.map(() => null));
      await this.dropIn();
    } else {
      const moves = order.map((from, to) => {
        const g = old[from]!;
        return { g, x0: g.node.x, y0: g.node.y, x1: this.cellX(to % cols), y1: this.cellY(Math.floor(to / cols)) };
      });
      this.gems = this.grid.map((row, r) => row.map((_, c) => moves[r * cols + c].g));
      const cx = (cols * TILE) / 2;
      const cy = (this.params.rows * TILE) / 2;
      // по спирали через середину поля и на новые места
      await this.anim(
        800,
        (k) => {
          const pull = Math.sin(Math.PI * k) * 0.55;
          for (const m of moves) {
            const x = m.x0 + (m.x1 - m.x0) * k;
            const y = m.y0 + (m.y1 - m.y0) * k;
            m.g.node.position.set(x + (cx - x) * pull, y + (cy - y) * pull);
            m.g.node.scale.set(1 - 0.35 * Math.sin(Math.PI * k));
          }
        },
        easeInOut,
      );
    }
    this.banner.classList.remove('show');
  }

  private async win(): Promise<void> {
    this.mode = 'over';
    this.select(null);
    // ждём, пока кристаллики долетят до счётчиков
    while (this.flyers.length && !this.closed) await this.anim(100, () => {});
    if (this.closed) return;
    sfx.fanfare();
    // праздничная волна блеска от середины поля
    const { rows, cols } = this.params;
    const all: { g: Gem; d: number }[] = [];
    this.gems.forEach((row, r) => row.forEach((g, c) => g && all.push({ g, d: Math.hypot(r - (rows - 1) / 2, c - (cols - 1) / 2) })));
    const start = this.time;
    const fired = new Set<Gem>();
    await this.anim(1600, () => {
      const t = this.time - start;
      for (const { g, d } of all) {
        const k = t - d * 0.12;
        if (k < 0) continue;
        if (!fired.has(g)) {
          fired.add(g);
          this.burst(g.node.x, g.node.y, g.color, 0.6);
        }
        g.pop = Math.max(0, 1 - k * 3) * 0.8;
        g.node.y = g.ty - Math.sin(Math.min(k * 6, Math.PI)) * 4;
      }
    });
    if (this.closed) return;
    const used = this.params.moves - this.movesLeft;
    this.showMessage(
      `Ура! Все кристаллы собраны за ${used} ${plural(used, 'ход', 'хода', 'ходов')}! Енот завязал мешок и шепчет: «С тобой, дорогуша, работать — одно удовольствие!»`,
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
    );
  }

  private async lose(): Promise<void> {
    this.mode = 'over';
    this.select(null);
    while (this.flyers.length && !this.closed) await this.anim(100, () => {});
    if (this.closed) return;
    sfx.lose();
    await this.anim(500, (k) => (this.dim.alpha = 0.45 * k));
    if (this.closed) return;
    const left = this.got.reduce((s, n) => s + Math.max(0, this.params.goal - n), 0);
    this.showMessage(
      left <= 8
        ? `Ходы закончились, а до цели осталось всего ${left} ${plural(left, 'кристалл', 'кристалла', 'кристаллов')}. Совсем чуть-чуть! Попробуем ещё разок?`
        : 'Ходы закончились, а кристаллы ещё не все собраны. Енот не в обиде: «Товара много, дорогуша, разложим заново!»',
      'Ещё разок',
      () => void this.restart(),
    );
  }

  private async restart(): Promise<void> {
    this.mode = 'busy';
    const old = this.gems.flat();
    await this.anim(250, (k) => {
      this.dim.alpha = 0.45 * (1 - k);
      for (const g of old) g?.node.scale.set(1 - k);
    });
    if (this.closed) return;
    this.reset();
    await this.dropIn();
    if (this.closed) return;
    this.mode = 'idle';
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

    // падение с пружинкой на приземлении
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const g = this.falling[i];
      if (g.delay > 0) {
        g.delay -= dt;
        continue;
      }
      g.vy += GRAVITY * dt;
      g.node.y += g.vy * dt;
      if (g.node.y >= g.ty) {
        g.node.y = g.ty;
        g.landed = this.time;
        this.falling.splice(i, 1);
        if (this.time - this.lastLand > 0.06 && this.mode !== 'intro') {
          this.lastLand = this.time;
          sfx.land();
        }
      }
    }
    if (!this.falling.length && this.landWaiters.length) {
      const w = this.landWaiters;
      this.landWaiters = [];
      // даём пружинке чуть отыграть, прежде чем искать новые совпадения
      void this.anim(90, () => {}).then(() => w.forEach((f) => f()));
    }

    // кристаллы: пружинка, мерцание свечения, блики
    for (const row of this.gems)
      for (const g of row) {
        if (!g) continue;
        const t = this.time - g.landed;
        if (t < 0.7) {
          const s = Math.exp(-7 * t) * Math.cos(20 * t) * Math.min(1, Math.abs(g.vy) / 250);
          g.body.scale.set(1 + 0.16 * s, 1 - 0.2 * s);
        } else if (g.body.scale.x !== 1) g.body.scale.set(1);
        const st = (this.time - g.shine) / 0.7;
        const shine = st > 0 && st < 1 ? Math.sin(Math.PI * st) : 0;
        g.flash.alpha = Math.max(g.pop, shine * 0.35);
        g.glow.alpha = 0.16 + 0.07 * Math.sin(this.time * 2 + g.node.x * 0.1 + g.node.y * 0.07) + 0.8 * g.pop + 0.25 * shine;
      }
    this.sparkleIn -= dt;
    if (this.sparkleIn <= 0) {
      this.sparkleIn = 0.18 + Math.random() * 0.3;
      this.twinkle();
    }

    // выбранный кристалл покачивается
    if (this.sel) {
      const g = this.gems[this.sel.r][this.sel.c];
      g?.node.scale.set(1.08 + 0.04 * Math.sin(this.time * 8));
      this.cursor.alpha = 0.75 + 0.25 * Math.sin(this.time * 8);
    }

    // подсказка, если долго не ходит
    if (this.mode === 'idle') {
      this.idle += dt;
      if (this.idle > HINT_AFTER && !this.hintMove) {
        const moves = findMoves(this.grid);
        this.hintMove = moves[Math.floor(Math.random() * moves.length)] ?? null;
        this.hintT = 0;
      }
    }
    if (this.hintMove && this.mode === 'idle') {
      this.hintT += dt;
      const [a, b] = this.hintMove;
      const k = Math.sin(this.hintT * 14) * Math.max(0, Math.sin(Math.min(this.hintT % 2.2, 1.1) * (Math.PI / 1.1)));
      const dx = (b.c - a.c) * 2 * k;
      const dy = (b.r - a.r) * 2 * k;
      this.gems[a.r][a.c]?.node.position.set(this.cellX(a.c) + dx, this.cellY(a.r) + dy);
      this.gems[b.r][b.c]?.node.position.set(this.cellX(b.c) - dx, this.cellY(b.r) - dy);
    } else this.clearHint();

    // искры и осколки
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      const k = f.life / f.max;
      if (f.g) f.vy += f.g * dt;
      f.s.x += f.vx * dt;
      f.s.y += f.vy * dt;
      if (f.pulse) f.s.scale.set((f.base ?? 1) * (0.15 + 0.85 * Math.sin(Math.PI * k)));
      else if (f.grow !== undefined) f.s.scale.set((f.base ?? 1) * (1 + f.grow * k));
      if (f.spin) f.s.rotation += f.spin * dt;
      if (f.fade) f.s.alpha = 1 - k * k;
      if (k >= 1) {
        f.s.destroy();
        this.fx.splice(i, 1);
      }
    }

    // кристаллики летят к целям по дуге, за ними тянется искристый след
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t += dt;
      if (f.t < 0) continue;
      f.s.visible = true;
      const k = Math.min(f.t / f.dur, 1);
      const e = easeInOut(k);
      const to = this.goalPos(f.color);
      const x = (1 - e) * (1 - e) * f.x0 + 2 * (1 - e) * e * f.cx + e * e * to.x;
      const y = (1 - e) * (1 - e) * f.y0 + 2 * (1 - e) * e * f.cy + e * e * to.y;
      f.s.position.set(x, y);
      f.s.scale.set(0.8 + 0.3 * Math.sin(Math.PI * k));
      f.trail -= dt;
      if (f.trail <= 0) {
        f.trail = 0.03;
        const p = new Sprite(this.tex.sparkle);
        p.anchor.set(0.5);
        p.blendMode = 'add';
        p.tint = GEMS[f.color].tint;
        p.position.set(x - this.board.x, y - this.board.y);
        this.fxLayer.addChild(p);
        this.fx.push({ s: p, life: 0, max: 0.35, vx: 0, vy: 6, grow: -0.8, base: 0.55, fade: true });
      }
      if (k >= 1) {
        f.s.destroy();
        this.flyers.splice(i, 1);
        this.arrive(f.color);
      }
    }

    // ночь: снег, звёзды, гирлянда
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
    for (const bl of this.bulbs) {
      const on = Math.sin(this.time * 2.2 - bl.i * 0.9) > -0.3;
      bl.s.alpha = on ? 1 : 0.45;
      bl.g.alpha = on ? 0.55 + 0.2 * Math.sin(this.time * 5 + bl.i) : 0.1;
    }
  }

  /** Блик пробегает по случайному кристаллу, на грани вспыхивает искорка. */
  private twinkle(): void {
    if (this.mode === 'over') return;
    const r = Math.floor(Math.random() * this.params.rows);
    const c = Math.floor(Math.random() * this.params.cols);
    const g = this.gems[r][c];
    if (!g || g.pop > 0 || this.falling.includes(g)) return;
    g.shine = this.time;
    const s = new Sprite(this.tex.sparkle);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.scale.set(0);
    s.position.set(g.node.x - 4 + Math.round(Math.random() * 4), g.node.y - 5 + Math.round(Math.random() * 4));
    this.fxLayer.addChild(s);
    this.fx.push({ s, life: 0, max: 0.7, vx: 0, vy: 0, base: 0.9, pulse: true, spin: 1.5 });
  }

  // ---------- HTML ----------

  private renderMoves(bump = false): void {
    this.movesEl.textContent = String(this.movesLeft);
    const box = this.movesEl.parentElement!;
    box.classList.toggle('low', this.movesLeft <= 3);
    if (bump) restartAnim(box, 'bump');
  }

  private renderGoal(color: number, bump = false): void {
    const { item, num } = this.goalEls[color];
    const left = this.params.goal - this.shown[color];
    item.classList.toggle('done', left <= 0);
    num.textContent = left <= 0 ? '✓' : String(left);
    if (bump) restartAnim(item, 'bump');
  }

  private word(x: number, y: number, text: string, cls: string): void {
    const node = el('div', `swat-pop m3-pop ${cls}`, [text]);
    node.style.left = `${(this.board.x + x) * this.scale}px`;
    node.style.top = `${(this.board.y + y) * this.scale}px`;
    this.root.appendChild(node);
    setTimeout(() => node.remove(), 1000);
  }

  private showBanner(text: string): void {
    this.banner.textContent = text;
    this.banner.classList.add('show');
  }

  private showMessage(text: string, button: string, onClick: () => void): void {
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

/** Перезапустить CSS-анимацию на элементе. */
function restartAnim(node: HTMLElement, cls: string): void {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

/** 1 ход, 2 хода, 5 ходов. */
function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
