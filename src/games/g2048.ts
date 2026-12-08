// Мини-игра «Звезда на макушку» — механика 2048 на новогодних предметах.
// Поле 4×4, свайп (или стрелки) сдвигает все плитки в одну сторону, две одинаковые сливаются в следующую:
// снежинка → снежок → варежка → леденец → пряник → шарик → колокольчик → подарок → звезда.
// После каждого хода появляется новая снежинка (иногда снежок). Собрала звезду — она улетает на макушку ёлки.
// Ходов нет — начинаем заново. Над полем — ночь, ёлка без звезды и Ёлочный ангел; огоньки ёлки
// загораются по мере того, как растут предметы на поле.
import { Application, Container, Sprite, Texture, type Ticker } from 'pixi.js';
import { easeInOut, easeOutBack, easeOutCubic } from '../anim';
import type { G2048Params } from '../days';
import { artTexture, glowTexture, pixelTexture } from '../pixel';
import { RESIDENT_PAL_EXTRA, RESIDENT_PORTRAITS } from '../residentsArt';
import { sfx } from '../sound';
import { PAL } from '../sprites';
import { el } from '../ui/dom';
import { BEAR_PAL_EXTRA } from './bearArt';
import { chainFor, GAP, ghostStarTexture, itemCanvas, itemTexture, MAX_STAR, slotTexture, TILE, tileTexture, type ChainItem } from './g2048Art';
import { hillsTexture, skyTexture, SPARKLE, SPARKLE_PAL } from './match3Art';
import { groundTexture, treeTexture, type TreeGeom } from './melodyArt';
import { BOARD, boardTexture } from './memoryArt';

const N = 4;
const GRID = N * TILE + (N - 1) * GAP;
const BW = GRID + (BOARD.b + BOARD.pad) * 2;
const BH = BW + BOARD.cap + BOARD.icicles;
const SLIDE = 105;
const TREE_MIN = 58;
const BULB_TINTS = [0xff5a64, 0xffd257, 0x5bf08a, 0x6cc8ff, 0xff8fd0];

type Dir = 'left' | 'right' | 'up' | 'down';
const VEC: Record<Dir, [number, number]> = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };

type Tile = {
  lvl: number;
  r: number;
  c: number;
  node: Container;
  flash: Sprite;
  halo?: Sprite;
  dead: boolean;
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

type Bulb = { s: Sprite; glow: Sprite; tint: number; lit: number; target: number; phase: number };

export function playG2048(app: Application, params: G2048Params, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new G2048Game(app, params, replay, resolve).start();
  });
}

class G2048Game {
  private root: HTMLElement;
  private banner: HTMLElement;
  private msg: HTMLElement;
  private safeProbe: HTMLElement;
  private closeBtn: HTMLElement;
  private chainEl: HTMLElement;
  private links: HTMLElement[] = [];

  private world = new Container();
  private sky = new Sprite();
  private hills = new Sprite();
  private tree = new Sprite();
  private bulbLayer = new Container();
  private ground = new Sprite();
  private snowLayer = new Container();
  private ghost = new Sprite();
  private topGlow = new Sprite();
  private topStar = new Sprite();
  private angel = new Sprite();
  private angelGlow = new Sprite();
  private boardC = new Container();
  private boardSpr = new Sprite();
  private slots = new Container();
  private tileLayer = new Container();
  private fxLayer = new Container();

  private tex!: {
    tiles: Texture[];
    white: Texture[];
    items: Texture[];
    starTile: Texture;
    slot: Texture;
    sparkle: Texture;
    glow: Texture;
    px: Texture;
  };

  private chain: ChainItem[];
  private starLvl: number;
  private grid: (Tile | null)[] = Array(N * N).fill(null);
  private seen: boolean[];
  private bulbs: Bulb[] = [];
  private snow: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private fx: Fx[] = [];
  private tweens: { t: number; ms: number; fn: (k: number) => void; ease: (t: number) => number; resolve: () => void }[] = [];

  private scale = 3;
  private gw = 0;
  private gh = 0;
  private gridX = 0;
  private gridY = 0;
  private topPos = { x: 0, y: 0 };
  private anglePos = { x: 0, y: 0 };
  private mode: 'intro' | 'play' | 'over' | 'win' = 'intro';
  private busy = false;
  private pending: Dir | null = null;
  private closed = false;
  private time = 0;
  private movesCount = 0;
  private shake = 0;
  private won = false;
  private swipe: { x: number; y: number; fired: boolean } | null = null;

  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') return this.finish(false);
    const dir = KEYS[e.code];
    if (!dir) return;
    e.preventDefault();
    this.move(dir);
  };
  private resizeHandler = () => this.layout();
  private moveHandler = (e: PointerEvent) => {
    const s = this.swipe;
    if (!s || s.fired) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    s.fired = true;
    this.move(swipeDir(dx, dy));
  };
  private upHandler = (e: PointerEvent) => {
    const s = this.swipe;
    this.swipe = null;
    if (!s || s.fired) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= 12) this.move(swipeDir(dx, dy));
  };
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    params: G2048Params,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const star = clampStar(params.star ?? 512);
    this.chain = chainFor(star);
    this.starLvl = this.chain.length - 1;
    this.seen = this.chain.map(() => false);

    this.closeBtn = el('button', 'game-close', ['✕']);
    this.closeBtn.addEventListener('click', () => this.finish(false));
    this.banner = el('div', 'game-banner');
    this.msg = el('div', 'game-msg');
    this.safeProbe = el('div', 'mg-safe');
    this.chainEl = el(
      'div',
      'g2-chain',
      this.chain.map((it, i) => {
        const img = document.createElement('img');
        img.alt = it.name;
        img.title = it.name;
        img.src = itemCanvas(it, 4).toDataURL();
        const link = el('div', i === this.starLvl ? 'g2-link g2-star' : 'g2-link', [img, el('b', '', [i === this.starLvl ? '★' : String(i + 1)])]);
        this.links.push(link);
        return link;
      }),
    );
    this.root = el('div', 'game game-g2048', [el('div', 'game-hud', [el('div', 'm3-spacer'), this.closeBtn]), this.chainEl, this.banner, this.msg, this.safeProbe]);
    document.body.appendChild(this.root);
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', this.moveHandler);
    window.addEventListener('pointerup', this.upHandler);
    window.addEventListener('pointercancel', this.upHandler);
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __g2048: unknown }).__g2048 = this;

    const angelPal = { ...PAL, ...BEAR_PAL_EXTRA, ...RESIDENT_PAL_EXTRA };
    this.tex = {
      tiles: this.chain.map((it, i) => tileTexture(it.tile, i === this.starLvl ? null : i + 1, { star: i === this.starLvl })),
      white: this.chain.map(() => tileTexture('#ffffff', null, { white: true })),
      items: this.chain.map((it) => itemTexture(it)),
      starTile: tileTexture('#3a2c7a', null, { star: true }),
      slot: slotTexture(),
      sparkle: artTexture(SPARKLE, SPARKLE_PAL),
      glow: glowTexture(64),
      px: pixelTexture(),
    };

    // ночное небо: снегопад
    for (let i = 0; i < 60; i++) {
      const s = new Sprite(this.tex.px);
      const big = Math.random() < 0.25;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.85 : 0.45 + Math.random() * 0.4;
      this.snowLayer.addChild(s);
      this.snow.push({ s, vy: big ? 12 + Math.random() * 6 : 6 + Math.random() * 6, vx: Math.random() * 4 - 2, phase: Math.random() * 10 });
    }

    this.ghost.texture = ghostStarTexture();
    this.ghost.anchor.set(0.5);
    this.topStar.texture = this.tex.items[this.starLvl];
    this.topStar.anchor.set(0.5);
    this.topStar.visible = false;
    this.topGlow.texture = this.tex.glow;
    this.topGlow.anchor.set(0.5);
    this.topGlow.blendMode = 'add';
    this.topGlow.tint = 0xffe08a;
    this.topGlow.alpha = 0;

    this.angel.texture = artTexture(RESIDENT_PORTRAITS.angel, angelPal);
    this.angel.anchor.set(0.5);
    this.angelGlow.texture = this.tex.glow;
    this.angelGlow.anchor.set(0.5);
    this.angelGlow.blendMode = 'add';
    this.angelGlow.tint = 0xfff0c0;
    this.angelGlow.alpha = 0.3;
    this.angelGlow.width = this.angelGlow.height = 40;

    this.boardSpr.texture = boardTexture(GRID, GRID);
    for (let i = 0; i < N * N; i++) {
      const s = new Sprite(this.tex.slot);
      s.position.set((i % N) * (TILE + GAP) + BOARD.b + BOARD.pad, Math.floor(i / N) * (TILE + GAP) + BOARD.cap + BOARD.b + BOARD.pad);
      this.slots.addChild(s);
    }
    this.boardC.addChild(this.boardSpr, this.slots, this.tileLayer);

    this.world.addChild(
      this.sky,
      this.hills,
      this.tree,
      this.bulbLayer,
      this.ground,
      this.snowLayer,
      this.ghost,
      this.topGlow,
      this.topStar,
      this.angelGlow,
      this.angel,
      this.boardC,
      this.fxLayer,
    );
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);

    this.layout();
    this.see(0);
    this.spawn(true);
    this.spawn(true);
    this.showMessage(
      'Ангел: «Ёлка ждёт звезду с утра — значит, нам начать пора!» Смахивай поле пальчиком в любую сторону: все игрушки поедут туда, а две одинаковые сольются в следующую — от снежинки до самой звезды. Собери звезду, и я водружу её на макушку!',
      'Начать!',
      () => {
        this.mode = 'play';
      },
    );
  }

  // ---------- ввод ----------

  private onDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, .game-msg')) return;
    e.preventDefault();
    this.swipe = { x: e.clientX, y: e.clientY, fired: false };
  }

  // ---------- ход ----------

  private cellPos(r: number, c: number): { x: number; y: number } {
    return { x: this.gridX + c * (TILE + GAP) + TILE / 2, y: this.gridY + r * (TILE + GAP) + TILE / 2 };
  }

  /** Сдвинуть всё поле. Пока идёт анимация — запомнить последний свайп. */
  move(dir: Dir): void {
    if (this.mode !== 'play') return;
    if (this.busy) {
      this.pending = dir;
      return;
    }
    const [dr, dc] = VEC[dir];
    const order = [0, 1, 2, 3];
    const rows = dr === 1 ? [...order].reverse() : order;
    const cols = dc === 1 ? [...order].reverse() : order;
    const g = this.grid.slice();
    const merged = new Set<Tile>();
    const slides: { t: Tile; r: number; c: number }[] = [];
    const merges: { a: Tile; b: Tile; r: number; c: number }[] = [];
    for (const r of rows)
      for (const c of cols) {
        const t = g[r * N + c];
        if (!t) continue;
        let nr = r;
        let nc = c;
        let into: Tile | null = null;
        for (;;) {
          const tr = nr + dr;
          const tc = nc + dc;
          if (tr < 0 || tr >= N || tc < 0 || tc >= N) break;
          const o = g[tr * N + tc];
          if (!o) {
            nr = tr;
            nc = tc;
            continue;
          }
          if (o.lvl === t.lvl && t.lvl < this.starLvl && !merged.has(o)) {
            into = o;
            nr = tr;
            nc = tc;
          }
          break;
        }
        if (into) {
          g[r * N + c] = null;
          merged.add(into);
          merges.push({ a: t, b: into, r: nr, c: nc });
          slides.push({ t, r: nr, c: nc });
        } else if (nr !== r || nc !== c) {
          g[r * N + c] = null;
          g[nr * N + nc] = t;
          slides.push({ t, r: nr, c: nc });
        }
      }
    if (!slides.length) {
      this.bump(dir);
      return;
    }
    this.grid = g;
    this.busy = true;
    this.movesCount++;
    sfx.tileSlide();
    void this.runMove(slides, merges);
  }

  private async runMove(slides: { t: Tile; r: number; c: number }[], merges: { a: Tile; b: Tile; r: number; c: number }[]): Promise<void> {
    await Promise.all(
      slides.map(({ t, r, c }) => {
        t.r = r;
        t.c = c;
        const x0 = t.node.x;
        const y0 = t.node.y;
        const to = this.cellPos(r, c);
        return this.anim(SLIDE, (k) => {
          if (!t.dead) t.node.position.set(x0 + (to.x - x0) * k, y0 + (to.y - y0) * k);
        });
      }),
    );
    if (this.closed) return;
    let star: Tile | null = null;
    let top = -1;
    for (const m of merges) {
      this.killTile(m.a);
      this.killTile(m.b);
      const t = this.addTile(m.b.lvl + 1, m.r, m.c);
      this.grid[m.r * N + m.c] = t;
      this.mergeFx(t);
      top = Math.max(top, t.lvl);
      if (t.lvl === this.starLvl) star = t;
    }
    if (top >= 0) sfx.tileMerge(top, merges.length);
    if (star) {
      this.busy = false;
      void this.win(star);
      return;
    }
    this.spawn();
    this.updateBulbs();
    this.busy = false;
    if (!this.canMove()) {
      void this.lose();
      return;
    }
    const p = this.pending;
    this.pending = null;
    if (p) this.move(p);
  }

  /** Ход ничего не сдвинул — поле чуть вздрагивает в ту сторону. */
  private bump(dir: Dir): void {
    const [dr, dc] = VEC[dir];
    sfx.tileBump();
    const x0 = this.boardC.x;
    const y0 = this.boardC.y;
    void this.anim(140, (k) => {
      const s = Math.sin(Math.PI * k) * 1.5;
      this.boardC.position.set(x0 + dc * s, y0 + dr * s);
    }).then(() => this.boardC.position.set(x0, y0));
  }

  private canMove(): boolean {
    for (let r = 0; r < N; r++)
      for (let c = 0; c < N; c++) {
        const t = this.grid[r * N + c];
        if (!t) return true;
        if (t.lvl >= this.starLvl) continue;
        const right = c + 1 < N ? this.grid[r * N + c + 1] : null;
        const down = r + 1 < N ? this.grid[(r + 1) * N + c] : null;
        if (right?.lvl === t.lvl || down?.lvl === t.lvl) return true;
      }
    return false;
  }

  /** Новая плитка в случайной пустой клетке: снежинка, изредка снежок. */
  private spawn(quiet = false): void {
    const empty = this.grid.map((t, i) => (t ? -1 : i)).filter((i) => i >= 0);
    if (!empty.length) return;
    const i = empty[Math.floor(Math.random() * empty.length)];
    const lvl = Math.random() < 0.9 ? 0 : 1;
    const t = this.addTile(lvl, Math.floor(i / N), i % N);
    this.grid[i] = t;
    t.node.scale.set(0);
    if (!quiet) sfx.tileSpawn();
    void this.anim(
      170,
      (k) => {
        if (!t.dead) t.node.scale.set(Math.max(0, k));
      },
      easeOutBack,
    );
    if (lvl > 0) this.see(lvl);
  }

  // ---------- плитки ----------

  private addTile(lvl: number, r: number, c: number): Tile {
    const node = new Container();
    const isStar = lvl === this.starLvl;
    let halo: Sprite | undefined;
    if (isStar) {
      halo = new Sprite(this.tex.glow);
      halo.anchor.set(0.5);
      halo.blendMode = 'add';
      halo.tint = 0xffe08a;
      halo.width = halo.height = TILE * 2.6;
      node.addChild(halo);
    }
    const bg = new Sprite(this.tex.tiles[lvl]);
    bg.anchor.set(0.5);
    const item = new Sprite(this.tex.items[lvl]);
    item.anchor.set(0.5);
    item.position.set(0, isStar ? 0 : -1);
    const flash = new Sprite(this.tex.white[lvl]);
    flash.anchor.set(0.5);
    flash.alpha = 0;
    node.addChild(bg, item, flash);
    const p = this.cellPos(r, c);
    node.position.set(p.x, p.y);
    this.tileLayer.addChild(node);
    return { lvl, r, c, node, flash, halo, dead: false };
  }

  private killTile(t: Tile): void {
    t.dead = true;
    t.node.destroy({ children: true });
  }

  /** Слияние: плитка подпрыгивает и вспыхивает, кольцо света, искры и брызги цвета предмета. */
  private mergeFx(t: Tile): void {
    // эффекты живут в слое сцены, а плитка — внутри поля
    const x = t.node.x + this.boardC.x;
    const y = t.node.y + this.boardC.y;
    const tint = this.chain[t.lvl].tint;
    t.flash.alpha = 1;
    void this.anim(240, (k) => {
      if (t.dead) return;
      t.node.scale.set(1 + 0.28 * Math.sin(Math.PI * k));
      t.flash.alpha = 1 - k;
    });
    const ring = new Sprite(this.tex.glow);
    ring.anchor.set(0.5);
    ring.blendMode = 'add';
    ring.tint = tint;
    ring.position.set(x, y);
    this.fxLayer.addChild(ring);
    this.fx.push({ s: ring, life: 0, max: 0.38, vx: 0, vy: 0, grow: TILE * 3.2, base: TILE * 0.8, fade: true });
    const n = 6 + t.lvl * 2;
    for (let i = 0; i < n; i++) {
      const s = new Sprite(this.tex.px);
      s.anchor.set(0.5);
      s.tint = i % 3 === 0 ? 0xffffff : tint;
      s.width = s.height = i % 4 === 0 ? 2 : 1;
      s.position.set(x, y);
      this.fxLayer.addChild(s);
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const v = 28 + Math.random() * 30 + t.lvl * 3;
      this.fx.push({ s, life: 0, max: 0.45 + Math.random() * 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 10, g: 70, fade: true });
    }
    for (let i = 0; i < 2 + (t.lvl >> 1); i++) this.spark(x + rnd(-9, 9), y + rnd(-9, 9), i % 2 ? 0xffffff : tint, 0.7, i * 0.06);
    if (t.lvl >= 5) this.shake = Math.max(this.shake, 0.06 + (t.lvl - 5) * 0.04);
    this.see(t.lvl);
  }

  /** Отметить предмет в цепочке внизу; впервые собранный — восклицание Ангела. */
  private see(lvl: number): void {
    if (this.seen[lvl]) return;
    this.seen[lvl] = true;
    const link = this.links[lvl];
    link.classList.add('seen');
    if (lvl === 0) return;
    link.classList.remove('pop');
    void link.offsetWidth;
    link.classList.add('pop');
    const cheer = this.chain[lvl].cheer;
    if (cheer && this.mode === 'play') {
      this.showBanner(cheer, 2200);
      sfx.starChime(lvl);
    }
  }

  // ---------- ёлка ----------

  /** Огоньки зажигаются по спирали снизу вверх — тем выше, чем крупнее лучший предмет на поле. */
  private updateBulbs(all = false): void {
    let best = 0;
    for (const t of this.grid) if (t) best = Math.max(best, t.lvl);
    const lit = all ? this.bulbs.length : Math.round((this.bulbs.length * best) / this.starLvl);
    this.bulbs.forEach((b, i) => (b.target = i < lit ? 1 : 0));
  }

  private placeBulbs(tx: number, ty: number, g: TreeGeom): void {
    for (const b of this.bulbs) {
      b.s.destroy();
      b.glow.destroy();
    }
    const old = this.bulbs;
    this.bulbs = [];
    const pts: { x: number; y: number }[] = [];
    const y0 = g.crownBottom - 4;
    const y1 = g.top + 9;
    const turns = 3.3;
    for (let i = 0; i <= 160; i++) {
      const t = i / 160;
      const ph = t * Math.PI * 2 * turns;
      if (Math.cos(ph) < 0.15) continue;
      const y = y0 - t * (y0 - y1);
      const x = g.cx + Math.sin(ph) * g.half(y) * 0.82;
      const last = pts[pts.length - 1];
      if (last && Math.hypot(last.x - x, last.y - y) < 6) continue;
      pts.push({ x, y });
    }
    pts.forEach((p, i) => {
      const tint = BULB_TINTS[i % BULB_TINTS.length];
      const glow = new Sprite(this.tex.glow);
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.tint = tint;
      glow.width = glow.height = 14;
      glow.position.set(Math.round(tx + p.x), Math.round(ty + p.y));
      const s = new Sprite(this.tex.px);
      s.width = s.height = 2;
      s.anchor.set(0.5);
      s.position.copyFrom(glow.position);
      this.bulbLayer.addChild(glow, s);
      const prev = old[i];
      this.bulbs.push({ s, glow, tint, lit: prev?.lit ?? 0, target: prev?.target ?? 0, phase: i * 0.7 });
    });
  }

  // ---------- кадр ----------

  private update(tk: Ticker): void {
    if (this.closed) return;
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    this.time += dt;

    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt * 1000;
      const k = Math.min(1, tw.t / tw.ms);
      tw.fn(tw.ease(k));
      if (k >= 1) {
        this.tweens.splice(i, 1);
        tw.resolve();
      }
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      if (f.life < 0) continue;
      f.s.visible = true;
      const k = f.life / f.max;
      if (k >= 1) {
        f.s.destroy();
        this.fx.splice(i, 1);
        continue;
      }
      f.vy += (f.g ?? 0) * dt;
      f.s.x += f.vx * dt;
      f.s.y += f.vy * dt;
      if (f.spin) f.s.rotation += f.spin * dt;
      if (f.grow) f.s.width = f.s.height = (f.base ?? 0) + f.grow * easeOutCubic(k);
      if (f.pulse) f.s.scale.set((f.base ?? 1) * Math.sin(Math.PI * k));
      if (f.fade) f.s.alpha = 1 - k;
    }

    // снег
    for (const f of this.snow) {
      f.s.y += f.vy * dt;
      f.s.x += (f.vx + Math.sin(this.time * 0.8 + f.phase) * 3) * dt;
      if (f.s.y > this.gh) {
        f.s.y = -2;
        f.s.x = Math.random() * this.gw;
      }
      if (f.s.x < 0) f.s.x = this.gw;
      if (f.s.x > this.gw) f.s.x = 0;
    }

    // огоньки на ёлке: плавно загораются и мерцают
    for (const b of this.bulbs) {
      b.lit += (b.target - b.lit) * Math.min(1, dt * 5);
      const tw = 0.7 + 0.3 * Math.sin(this.time * 3 + b.phase);
      b.s.tint = b.lit > 0.5 ? b.tint : dim(b.tint);
      b.s.alpha = 0.75 + 0.25 * b.lit;
      b.glow.alpha = 0.55 * b.lit * tw;
    }

    // звезда-призрак ждёт, настоящая сияет
    this.ghost.alpha = this.topStar.visible ? 0 : 0.55 + 0.3 * Math.sin(this.time * 2.2);
    if (this.topStar.visible) {
      const p = 1 + 0.06 * Math.sin(this.time * 3);
      this.topGlow.alpha = 0.75 + 0.15 * Math.sin(this.time * 3);
      this.topGlow.width = this.topGlow.height = 54 * p;
      if (Math.random() < dt * 4) this.spark(this.topPos.x + rnd(-10, 10), this.topPos.y + rnd(-10, 10), 0xffe58a, 0.55);
    }

    // ангел парит у ёлки
    const ax = this.anglePos.x + Math.sin(this.time * 0.9) * 1.5;
    const ay = this.anglePos.y + Math.sin(this.time * 1.8) * 2;
    this.angel.position.set(Math.round(ax), Math.round(ay));
    this.angel.rotation = Math.sin(this.time * 0.9) * 0.05;
    this.angelGlow.position.set(ax, ay);
    this.angelGlow.alpha = 0.28 + 0.08 * Math.sin(this.time * 2.4);
    if (Math.random() < dt * 1.4) this.spark(ax + rnd(-8, 8), ay + rnd(4, 10), 0xfff0c0, 0.4);

    // звезда на поле светится
    for (const t of this.grid) {
      if (!t?.halo || t.dead) continue;
      t.halo.alpha = 0.55 + 0.25 * Math.sin(this.time * 4);
    }

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const a = this.shake * 18;
      this.world.position.set(Math.round(rnd(-a, a)) * this.scale * 0.5, Math.round(rnd(-a, a)) * this.scale * 0.5);
    } else this.world.position.set(0, 0);
  }

  // ---------- конец игры ----------

  /** Звезда собрана: поднимается с поля и летит на макушку, огоньки бегут по спирали вверх. */
  private async win(t: Tile): Promise<void> {
    this.mode = 'win';
    this.won = true;
    this.pending = null;
    this.root.classList.add('mg-end');
    this.hideBanner();
    await this.anim(450, () => {});
    if (this.closed) return;

    // звезда отрывается от плитки
    const from = { x: t.node.x + this.boardC.x, y: t.node.y + this.boardC.y };
    const flyer = new Container();
    const glow = new Sprite(this.tex.glow);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = 0xffe08a;
    glow.width = glow.height = 46;
    const star = new Sprite(this.tex.items[this.starLvl]);
    star.anchor.set(0.5);
    flyer.addChild(glow, star);
    flyer.position.set(from.x, from.y);
    this.fxLayer.addChild(flyer);
    t.node.visible = false;
    // поле притухает
    void this.anim(500, (k) => {
      this.tileLayer.alpha = 1 - 0.45 * k;
    });

    const fly = 1300;
    sfx.treeMagic(fly / 1000, fly / 1000);
    const to = this.topPos;
    const ctrl = { x: from.x + (from.x < this.gw / 2 ? -40 : 40), y: (from.y + to.y) / 2 };
    let trail = 0;
    this.updateBulbs(true);
    this.bulbs.forEach((b, i) => {
      b.lit = 0;
      b.target = 0;
      void this.anim((fly * 0.9 * i) / this.bulbs.length, () => {}).then(() => (b.target = 1));
    });
    await this.anim(
      fly,
      (k) => {
        const u = 1 - k;
        const x = u * u * from.x + 2 * u * k * ctrl.x + k * k * to.x;
        const y = u * u * from.y + 2 * u * k * ctrl.y + k * k * to.y;
        flyer.position.set(x, y);
        flyer.rotation = k * Math.PI * 2;
        flyer.scale.set(1 + 0.5 * Math.sin(Math.PI * k));
        trail += 1;
        if (trail % 2 === 0) this.spark(x + rnd(-3, 3), y + rnd(-3, 3), trail % 4 ? 0xffe58a : 0xffffff, 0.6);
      },
      easeInOut,
    );
    if (this.closed) return;
    flyer.destroy({ children: true });
    this.topStar.visible = true;
    this.topStar.position.set(to.x, to.y);
    this.topGlow.position.set(to.x, to.y);
    this.shake = 0.25;
    // вспышка и лучи
    const flash = new Sprite(this.tex.glow);
    flash.anchor.set(0.5);
    flash.blendMode = 'add';
    flash.tint = 0xfff6c8;
    flash.position.set(to.x, to.y);
    this.fxLayer.addChild(flash);
    this.fx.push({ s: flash, life: 0, max: 0.9, vx: 0, vy: 0, grow: 160, base: 20, fade: true });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const s = new Sprite(this.tex.sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.tint = i % 2 ? 0xffffff : 0xffe58a;
      s.position.set(to.x, to.y);
      this.fxLayer.addChild(s);
      this.fx.push({ s, life: 0, max: 0.9, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, base: 0.8, pulse: true, spin: 3 });
    }
    void this.anim(600, (k) => this.topStar.scale.set(0.3 + 0.7 * k), easeOutBack);
    this.showBanner('Звезда на ёлке!');
    sfx.fanfare();
    // салют над ёлкой
    for (let i = 0; i < 4; i++) {
      void this.anim(500 + i * 420, () => {}).then(() => {
        if (this.closed) return;
        this.firework(rnd(14, this.gw - 14), rnd(this.topPos.y - 4, this.topPos.y + 40), BULB_TINTS[i % BULB_TINTS.length]);
      });
    }
    await this.anim(2800, () => {});
    if (this.closed) return;
    this.hideBanner();
    this.showMessage(
      `Сияй, звезда, на радость нам — по всем домам и всем сердцам! Спасибо, родная, ёлочка теперь самая нарядная. Ходов: ${this.movesCount}.`,
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
      true,
    );
  }

  private firework(x: number, y: number, tint: number): void {
    sfx.firework();
    for (let i = 0; i < 26; i++) {
      const s = new Sprite(this.tex.px);
      s.anchor.set(0.5);
      s.tint = i % 4 === 0 ? 0xffffff : tint;
      s.width = s.height = i % 5 === 0 ? 2 : 1;
      s.position.set(x, y);
      this.fxLayer.addChild(s);
      const a = (i / 26) * Math.PI * 2;
      const v = 30 + Math.random() * 18;
      this.fx.push({ s, life: 0, max: 1.1 + Math.random() * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 26, fade: true });
    }
    this.spark(x, y, 0xffffff, 1.2);
  }

  private async lose(): Promise<void> {
    this.mode = 'over';
    this.pending = null;
    this.root.classList.add('mg-end');
    sfx.lose();
    this.showBanner('Ходов больше нет!');
    await this.anim(1300, (k) => {
      for (const t of this.grid) if (t && !t.dead) t.node.alpha = Math.sin(k * Math.PI * 6) > 0 ? 0.55 : 1;
    });
    if (this.closed) return;
    for (const t of this.grid) if (t && !t.dead) t.node.alpha = 1;
    this.hideBanner();
    let best = 0;
    for (const t of this.grid) if (t) best = Math.max(best, t.lvl);
    const got = best >= 3 ? ` А ведь ты уже дошла до ${this.chain[best].gen} — почти у цели!` : '';
    this.showMessage(`Ой, ходов больше нет…${got} Не беда, не беда — начнём сначала, и придёт звезда!`, 'Ещё раз', () => void this.restart());
  }

  /** Плитки лопаются по одной — и всё сначала. */
  private async restart(): Promise<void> {
    const list = this.grid.filter((t): t is Tile => !!t);
    sfx.poof();
    await Promise.all(
      list.map((t, i) =>
        this.anim(i * 30, () => {}).then(() =>
          this.anim(160, (k) => {
            if (!t.dead) t.node.scale.set(1 - k);
          }),
        ),
      ),
    );
    if (this.closed) return;
    for (const t of list) this.killTile(t);
    this.grid = Array(N * N).fill(null);
    this.movesCount = 0;
    this.spawn(true);
    this.spawn(true);
    this.updateBulbs();
    this.root.classList.remove('mg-end');
    this.mode = 'play';
  }

  // ---------- раскладка ----------

  private layout(): void {
    if (this.closed) return;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const hud = this.closeBtn.getBoundingClientRect();
    const safeB = this.safeProbe.getBoundingClientRect().height;
    const chainH = this.chainEl.getBoundingClientRect().height;
    const bottomPx = safeB + chainH + 18;
    const s = Math.min(sw / (BW + 6), (sh - hud.bottom - bottomPx) / (BH + TREE_MIN + 16));
    this.scale = s >= 2 ? Math.floor(s) : s;
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);
    const sc = this.scale;

    const boardTop = Math.round((sh - bottomPx) / sc - BH);
    const boardX = Math.round((this.gw - BW) / 2);
    this.boardC.position.set(boardX, boardTop);
    this.gridX = BOARD.b + BOARD.pad;
    this.gridY = BOARD.cap + BOARD.b + BOARD.pad;
    for (const t of this.grid) {
      if (!t || t.dead) continue;
      const p = this.cellPos(t.r, t.c);
      t.node.position.set(p.x, p.y);
    }

    const cx = Math.round(this.gw / 2);
    const groundTop = boardTop - 8;
    const treeBottom = groundTop + 4;
    const topLimit = Math.round(hud.top / sc + 9);
    const th = Math.max(TREE_MIN - 10, Math.min(130, treeBottom - topLimit));
    const tw = Math.round(th * 0.72) & ~1;
    setTex(this.sky, skyTexture(this.gw, this.gh, this.gw - 24, Math.round(hud.bottom / sc + 16)));
    const hillsH = 56;
    setTex(this.hills, hillsTexture(this.gw, hillsH));
    this.hills.position.set(0, groundTop + 12 - hillsH);
    const { tex, geom } = treeTexture(tw, th);
    setTex(this.tree, tex);
    const tx = cx - tw / 2;
    const ty = treeBottom - th;
    this.tree.position.set(tx, ty);
    this.placeBulbs(tx, ty, geom);
    if (this.mode !== 'win') this.updateBulbs();
    setTex(this.ground, groundTexture(this.gw, this.gh - groundTop + 5, cx));
    this.ground.position.set(0, groundTop - 5);
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);

    this.topPos = { x: cx, y: ty + geom.top + 2 };
    this.ghost.position.set(this.topPos.x, this.topPos.y);
    this.topStar.position.set(this.topPos.x, this.topPos.y);
    this.topGlow.position.set(this.topPos.x, this.topPos.y);
    this.anglePos = { x: Math.max(14, Math.round(cx - tw / 2 - 8)), y: Math.round(ty + th * 0.28) };

    this.banner.style.top = `${Math.max(hud.bottom + 4, (groundTop - 6) * sc - 44)}px`;
  }

  // ---------- мелочи ----------

  private spark(x: number, y: number, tint: number, base = 1, delay = 0): void {
    const s = new Sprite(this.tex.sparkle);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.tint = tint;
    s.position.set(Math.round(x), Math.round(y));
    s.scale.set(0);
    s.visible = delay <= 0;
    this.fxLayer.addChild(s);
    this.fx.push({ s, life: -delay, max: 0.7, vx: 0, vy: -6, base, pulse: true, spin: 2 });
  }

  private bannerTimer = 0;

  private showBanner(text: string, ms = 0): void {
    this.banner.textContent = text;
    this.banner.classList.add('show');
    clearTimeout(this.bannerTimer);
    if (ms) this.bannerTimer = window.setTimeout(() => this.hideBanner(), ms);
  }

  private hideBanner(): void {
    clearTimeout(this.bannerTimer);
    this.banner.classList.remove('show');
  }

  /** low — карточка внизу без затемнения, чтобы было видно ёлку со звездой. */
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
    clearTimeout(this.bannerTimer);
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('pointermove', this.moveHandler);
    window.removeEventListener('pointerup', this.upHandler);
    window.removeEventListener('pointercancel', this.upHandler);
    this.root.classList.add('closing');
    setTimeout(() => {
      this.app.ticker.remove(this.tick);
      this.tweens = [];
      this.world.destroy({ children: true });
      this.root.remove();
      this.done(won && this.won);
    }, 250);
  }

  // ---------- для проверки в превью (только dev) ----------

  /** Разложить поле: 16 ступеней по строкам, −1 — пусто. window.__g2048.setBoard([...]) */
  setBoard(levels: number[]): void {
    for (const t of this.grid) if (t) this.killTile(t);
    this.grid = Array(N * N).fill(null);
    levels.forEach((lvl, i) => {
      if (lvl < 0 || i >= N * N) return;
      this.grid[i] = this.addTile(Math.min(lvl, this.starLvl), Math.floor(i / N), i % N);
      this.see(Math.min(lvl, this.starLvl));
    });
    this.updateBulbs();
  }
}

const KEYS: Record<string, Dir> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'up',
  KeyS: 'down',
};

function swipeDir(dx: number, dy: number): Dir {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
}

/** Звезда — степень двойки от 16 до 512 (длина цепочки ограничена числом нарисованных предметов). */
function clampStar(v: number): number {
  const k = Math.round(Math.log2(Math.max(16, Math.min(MAX_STAR, v))));
  return 2 ** k;
}

/** Поменять текстуру спрайта, освободив старую (она у каждого спрайта своя). */
function setTex(s: Sprite, t: Texture): void {
  const old = s.texture;
  s.texture = t;
  if (old && old !== Texture.EMPTY && old !== Texture.WHITE) old.destroy(true);
}

/** Погасшая лампочка: тот же цвет, но тёмный. */
function dim(c: number): number {
  return (((c >> 16) * 0.3) << 16) | ((((c >> 8) & 255) * 0.3) << 8) | ((c & 255) * 0.3);
}

function rnd(a: number, b: number): number {
  return a + Math.random() * (b - a);
}
