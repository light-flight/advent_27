// Мини-игра «Найди пары»: карточки рубашкой вверх, тап переворачивает. Две одинаковые — пара найдена.
// По желанию — лимит ходов (ход = открыть две карточки).
import { Application, Container, Graphics, Sprite, Texture, type Ticker } from 'pixi.js';
import { easeInOut, easeOutCubic } from '../anim';
import { artDataUrl, artTexture, glowTexture, pixelTexture } from '../pixel';
import { sfx } from '../sound';
import { el } from '../ui/dom';
import { hillsTexture, skyTexture, SPARKLE, SPARKLE_PAL } from './match3Art';
import { BOARD, backTexture, boardTexture, CH, CW, faceTexture, GAP, ITEM, ITEMS, matchedFrameTexture, solidCardTexture, solidPal } from './memoryArt';

export type MemoryParams = {
  /** Сколько пар на поле (2–8). Предметы при pairs < 8 выбираются случайно. */
  pairs: number;
  /** Карточек в ряду, по умолчанию 4: 8 пар = поле 4×4. */
  cols?: number;
  /** Лимит ходов (ход — открыть две карточки). Не задан — ходов сколько угодно. */
  moves?: number;
};

/** Сколько длится переворот, мс. */
const FLIP_MS = 280;
/** Сколько не совпавшая пара лежит открытой, мс. */
const MISS_PAUSE = 650;

type Card = {
  item: number;
  node: Container;
  /** Переворачивается (scale.x) — внутри обе стороны. */
  body: Container;
  back: Sprite;
  face: Container;
  flash: Sprite;
  shadow: Sprite;
  glow: Sprite;
  frame: Sprite;
  /** Огонёк свечи — живое свечение поверх. */
  flame?: Sprite;
  /** Место на доске (координаты доски, центр карточки). */
  hx: number;
  hy: number;
  up: boolean;
  matched: boolean;
  /** Когда найдена пара — для мерцания. */
  matchedAt: number;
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
  pulse?: boolean;
};
type Flyer = { s: Sprite; item: number; t: number; dur: number; x0: number; y0: number; cx: number; cy: number; trail: number };

export function playMemory(app: Application, params: MemoryParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new MemoryGame(app, params, replay, resolve).start();
  });
}

class MemoryGame {
  private root: HTMLElement;
  private movesEl: HTMLElement;
  private movesLabel: HTMLElement;
  private pairsEl: HTMLElement;
  private slotEls = new Map<number, HTMLElement>();
  private msg: HTMLElement;

  private world = new Container();
  private sky = new Sprite();
  private moonGlow = new Sprite();
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private hills = new Sprite();
  private snow: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private board = new Container();
  private boardBg = new Sprite();
  private garland = new Graphics();
  private bulbs: { s: Sprite; g: Sprite; i: number }[] = [];
  private cardLayer = new Container();
  private fxLayer = new Container();
  private flyLayer = new Container();
  private dim = new Graphics();

  private tex!: {
    back: Texture;
    face: Texture;
    white: Texture;
    shadow: Texture;
    frame: Texture;
    items: Texture[];
    itemsWhite: Texture[];
    sparkle: Texture;
    glow: Texture;
    px: Texture;
  };

  private scale = 2;
  private gw = 0;
  private gh = 0;
  private gridW = 0;
  private gridH = 0;

  /** Какие предметы в этой раскладке. */
  private used: number[] = [];
  private cards: Card[] = [];
  private open: Card[] = [];
  private fx: Fx[] = [];
  private flyers: Flyer[] = [];
  private tweens: { t: number; ms: number; fn: (k: number) => void; ease: (t: number) => number; resolve: () => void }[] = [];

  private mode: 'intro' | 'idle' | 'busy' | 'over' = 'intro';
  private closed = false;
  private time = 0;
  private moves = 0;
  private found = 0;
  private streak = 0;
  private sparkleIn = 0.4;

  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') this.finish(false);
  };
  private resizeHandler = () => this.layout();
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    private params: MemoryParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    this.movesLabel = el('span', '', ['Ходы']);
    this.movesEl = el('b', '', ['0']);
    const moves = el('div', 'm3-moves', [this.movesLabel, this.movesEl]);
    this.pairsEl = el('div', 'mem-pairs');
    this.msg = el('div', 'game-msg');
    this.root = el('div', 'game game-memory', [el('div', 'game-hud', [moves, el('div', 'm3-spacer'), close]), this.pairsEl, this.msg]);
    document.body.appendChild(this.root);
  }

  private get pairs(): number {
    return Math.max(2, Math.min(ITEMS.length, Math.round(this.params.pairs || ITEMS.length)));
  }

  private get cols(): number {
    return Math.max(2, Math.min(6, this.params.cols ?? 4));
  }

  private get rows(): number {
    return Math.ceil((this.pairs * 2) / this.cols);
  }

  private get limit(): number | undefined {
    return this.params.moves && this.params.moves > 0 ? this.params.moves : undefined;
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __mem: unknown }).__mem = this;

    this.tex = {
      back: backTexture(),
      face: faceTexture(),
      white: solidCardTexture('#ffffff'),
      shadow: solidCardTexture('#000000'),
      frame: matchedFrameTexture(),
      items: ITEMS.map((it) => artTexture(it.rows, it.pal)),
      itemsWhite: ITEMS.map((it) => artTexture(it.rows, solidPal(it.pal))),
      sparkle: artTexture(SPARKLE, SPARKLE_PAL),
      glow: glowTexture(64),
      px: pixelTexture(),
    };

    // ночь: небо, луна, звёзды, холмы, снегопад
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

    this.board.addChild(this.boardBg, this.cardLayer, this.garland, this.fxLayer);
    this.world.addChild(this.sky, this.moonGlow, starLayer, this.hills, snowLayer, this.board, this.dim, this.flyLayer);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);
    this.reset();
    this.layout();
    // играть можно, когда и карточки разложены, и приветствие закрыто
    let ready = 0;
    const go = () => {
      if (++ready === 2 && !this.closed) this.mode = 'idle';
    };
    void this.deal().then(go);
    const lim = this.limit;
    this.showMessage(
      `Белочка: «Так-так-так! Я всё попрятала под снежные карточки — и забыла куда!» Под карточками ёлочные игрушки, каждой по паре. Открывай по две карточки и найди все ${this.pairs} ${plural(this.pairs, 'пару', 'пары', 'пар')}!` +
        (lim ? ` У тебя ${lim} ${plural(lim, 'ход', 'хода', 'ходов')}.` : ''),
      'Начать!',
      go,
    );
  }

  // ---------- раскладка ----------

  private layout(): void {
    if (this.closed) return;
    const { b, pad, cap, icicles } = BOARD;
    const cols = this.cols;
    const rows = this.rows;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    this.gridW = cols * CW + (cols - 1) * GAP;
    this.gridH = rows * CH + (rows - 1) * GAP;
    const top = this.pairsEl.getBoundingClientRect().bottom + 14;
    const bw = this.gridW + (b + pad) * 2;
    const bh = this.gridH + (b + pad) * 2 + cap + icicles;
    this.scale = Math.min(sw / (bw + 6), (sh - top - 16) / bh);
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    // доска по центру свободного места под шапкой
    const bx = Math.round((this.gw - this.gridW) / 2);
    const freeTop = top / this.scale + cap + b + pad;
    const freeH = this.gh - freeTop - 8 / this.scale - b - pad - icicles;
    const by = Math.round(freeTop + Math.max(0, (freeH - this.gridH) / 2));
    this.board.position.set(bx, by);
    this.boardBg.texture = boardTexture(this.gridW, this.gridH);
    this.boardBg.position.set(-b - pad, -b - pad - cap);

    const moonX = this.gw - 24;
    const moonY = Math.max(14, Math.round((top / this.scale + by - cap - b - pad) / 2));
    this.sky.texture = skyTexture(this.gw, this.gh, moonX, moonY);
    this.moonGlow.position.set(moonX, moonY);
    const hillsH = Math.max(40, this.gh - by - this.gridH * 0.6);
    this.hills.texture = hillsTexture(this.gw, Math.ceil(hillsH));
    this.hills.position.set(0, this.gh - hillsH);
    for (const st of this.stars) st.s.position.set(Math.random() * this.gw, Math.random() * this.gh * 0.55);
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);
    this.dim.clear().rect(0, 0, this.gw, this.gh).fill(0x050820);
    this.dim.alpha = 0;

    // карточки — на свои места (если не летят прямо сейчас)
    this.cards.forEach((c, i) => {
      const { x, y } = this.home(i);
      c.hx = x;
      c.hy = y;
      if (this.mode !== 'intro') c.node.position.set(x, y);
    });

    // гирлянда провисает дугами по верху рамки
    for (const bl of this.bulbs) {
      bl.s.destroy();
      bl.g.destroy();
    }
    this.bulbs = [];
    const W = this.gridW + (b + pad) * 2;
    const x0 = -b - pad;
    const y0 = -b - pad - cap + 1;
    const span = W / 3;
    const sag = (x: number) => y0 + 4 * Math.sin(Math.PI * ((((x - x0) / span) % 1) + 1e-6));
    this.garland.removeChildren();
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

  /** Центр i-й карточки на доске; неполный последний ряд — по центру. */
  private home(i: number): { x: number; y: number } {
    const cols = this.cols;
    const total = this.pairs * 2;
    const r = Math.floor(i / cols);
    const c = i % cols;
    const inRow = Math.min(cols, total - r * cols);
    const shift = ((cols - inRow) * (CW + GAP)) / 2;
    return { x: shift + c * (CW + GAP) + CW / 2, y: r * (CH + GAP) + CH / 2 };
  }

  // ---------- партия ----------

  private reset(): void {
    for (const c of this.cards) c.node.destroy({ children: true });
    for (const f of this.fx) f.s.destroy();
    for (const f of this.flyers) f.s.destroy();
    this.cards = [];
    this.fx = [];
    this.flyers = [];
    this.open = [];
    this.moves = 0;
    this.found = 0;
    this.streak = 0;
    this.dim.alpha = 0;

    // случайные предметы, по два каждого, перемешать
    const pool = ITEMS.map((_, i) => i);
    shuffle(pool);
    this.used = pool.slice(0, this.pairs).sort((a, b) => a - b);
    const deck = this.used.flatMap((i) => [i, i]);
    shuffle(deck);
    deck.forEach((item, i) => this.cards.push(this.makeCard(item, i)));

    this.pairsEl.replaceChildren();
    this.slotEls.clear();
    for (const i of this.used) {
      const img = el('img') as HTMLImageElement;
      img.src = artDataUrl(ITEMS[i].rows, ITEMS[i].pal, 4);
      const slot = el('div', 'mem-pair', [img]);
      this.pairsEl.appendChild(slot);
      this.slotEls.set(i, slot);
    }
    this.renderMoves();
  }

  private makeCard(item: number, i: number): Card {
    const node = new Container();
    const body = new Container();
    const shadow = new Sprite(this.tex.shadow);
    shadow.anchor.set(0.5);
    shadow.alpha = 0.35;
    shadow.position.set(1, 2);
    const glow = new Sprite(this.tex.glow);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = ITEMS[item].tint;
    glow.width = CW * 1.9;
    glow.height = CH * 1.7;
    glow.alpha = 0;
    const frame = new Sprite(this.tex.frame);
    frame.anchor.set(0.5);
    frame.alpha = 0;
    const back = new Sprite(this.tex.back);
    back.anchor.set(0.5);
    const face = new Container();
    const faceBg = new Sprite(this.tex.face);
    faceBg.anchor.set(0.5);
    const pic = new Sprite(this.tex.items[item]);
    pic.anchor.set(0.5);
    pic.position.set(0, (CH - ITEM) % 2 ? 0.5 : 0);
    face.addChild(faceBg, pic);
    const it = ITEMS[item];
    let flame: Sprite | undefined;
    if (it.flame) {
      flame = new Sprite(this.tex.glow);
      flame.anchor.set(0.5);
      flame.blendMode = 'add';
      flame.tint = 0xffb040;
      flame.width = flame.height = 14;
      flame.position.set(it.flame[0] - ITEM / 2, it.flame[1] - ITEM / 2);
      face.addChild(flame);
    }
    face.visible = false;
    const flash = new Sprite(this.tex.white);
    flash.anchor.set(0.5);
    flash.alpha = 0;
    body.addChild(shadow, back, face, flash);
    node.addChild(glow, frame, body);
    this.cardLayer.addChild(node);
    const { x, y } = this.home(i);
    node.position.set(x, y);
    return { item, node, body, back, face, flash, shadow, glow, frame, flame, hx: x, hy: y, up: false, matched: false, matchedAt: 0 };
  }

  /** Раздача: карточки слетают из стопки под доской на свои места. */
  private async deal(): Promise<void> {
    const sx = this.gridW / 2;
    const sy = this.gridH + 40;
    const waits: Promise<void>[] = [];
    this.cards.forEach((c, i) => {
      c.node.position.set(sx, sy);
      c.node.rotation = (Math.random() - 0.5) * 0.3;
      c.node.visible = false;
      waits.push(
        this.anim(70 * i, () => {}).then(() => {
          if (this.closed) return;
          c.node.visible = true;
          this.cardLayer.setChildIndex(c.node, this.cardLayer.children.length - 1);
          sfx.cardDeal();
          const x0 = c.node.x;
          const y0 = c.node.y;
          const r0 = c.node.rotation;
          return this.anim(
            380,
            (k) => {
              c.node.position.set(x0 + (c.hx - x0) * k, y0 + (c.hy - y0) * k - Math.sin(Math.PI * k) * 14);
              c.node.rotation = r0 * (1 - k);
              c.node.scale.set(1 + 0.15 * Math.sin(Math.PI * k));
              c.shadow.position.set(1 + 3 * Math.sin(Math.PI * k), 2 + 5 * Math.sin(Math.PI * k));
            },
            easeOutCubic,
          );
        }),
      );
    });
    await Promise.all(waits);
  }

  private cardAt(x: number, y: number): Card | null {
    const lx = x / this.scale - this.board.x;
    const ly = y / this.scale - this.board.y;
    for (const c of this.cards) if (Math.abs(lx - c.hx) <= CW / 2 + GAP / 2 && Math.abs(ly - c.hy) <= CH / 2 + GAP / 2) return c;
    return null;
  }

  private onDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, .game-msg')) return;
    e.preventDefault();
    if (this.mode !== 'idle') return;
    const c = this.cardAt(e.clientX, e.clientY);
    if (!c) return;
    if (c.up || c.matched) {
      // уже открыта — лёгкое покачивание
      void this.wiggle(c, 0.6);
      return;
    }
    void this.pick(c);
  }

  private async pick(c: Card): Promise<void> {
    this.open.push(c);
    const second = this.open.length === 2;
    if (second) this.mode = 'busy';
    await this.flip(c, true);
    if (this.closed || !second) return;

    const [a, b] = this.open;
    this.open = [];
    this.moves++;
    this.renderMoves(true);
    if (a.item === b.item) await this.match(a, b);
    else await this.miss(a, b);
    if (this.closed) return;

    if (this.found === this.pairs) return this.win();
    const lim = this.limit;
    if (lim && this.moves >= lim) return this.lose();
    this.mode = 'idle';
  }

  /** Переворот: карточка приподнимается, сжимается по ширине, на ребре меняет сторону. */
  private flip(c: Card, up: boolean, ms = FLIP_MS, sound = true): Promise<void> {
    if (sound) sfx.cardFlip();
    this.cardLayer.setChildIndex(c.node, this.cardLayer.children.length - 1);
    let swapped = false;
    return this.anim(
      ms,
      (k) => {
        const lift = Math.sin(Math.PI * k);
        c.body.scale.x = Math.max(0.04, Math.abs(Math.cos(Math.PI * k)));
        // перспектива: ближний край чуть выше
        c.body.skew.y = (k < 0.5 ? -1 : 1) * 0.12 * lift;
        c.node.scale.y = 1 + 0.08 * lift;
        c.node.y = c.hy - 3 * lift;
        c.shadow.position.set(1 + 2 * lift, 2 + 4 * lift);
        if (!swapped && k >= 0.5) {
          swapped = true;
          c.up = up;
          c.back.visible = !up;
          c.face.visible = up;
        }
      },
      easeInOut,
    ).then(() => {
      c.body.scale.x = 1;
      c.body.skew.y = 0;
      c.node.scale.y = 1;
      c.node.y = c.hy;
    });
  }

  private async match(a: Card, b: Card): Promise<void> {
    this.streak++;
    this.found++;
    sfx.cardMatch(this.streak);
    for (const c of [a, b]) {
      c.matched = true;
      c.matchedAt = this.time;
      this.burst(c.hx, c.hy, c.item);
    }
    this.launch(a.item, a.hx, a.hy);
    await this.anim(
      420,
      (k) => {
        for (const c of [a, b]) {
          c.node.scale.set(1 + 0.16 * Math.sin(Math.PI * Math.min(1, k * 1.4)));
          c.flash.alpha = 0.85 * (1 - k);
          c.frame.alpha = k;
          c.glow.alpha = 0.45 * k;
        }
      },
      easeOutCubic,
    );
    for (const c of [a, b]) c.node.scale.set(1);
  }

  private async miss(a: Card, b: Card): Promise<void> {
    this.streak = 0;
    await this.anim(120, () => {});
    if (this.closed) return;
    sfx.cardMiss();
    // карточки «мотают головой» и розовеют
    await Promise.all([this.wiggle(a, 1), this.wiggle(b, 1)]);
    if (this.closed) return;
    await this.anim(MISS_PAUSE - 420, () => {});
    if (this.closed) return;
    await Promise.all([this.flip(a, false), this.flip(b, false, FLIP_MS, false)]);
  }

  private wiggle(c: Card, k0: number): Promise<void> {
    const pink = k0 >= 1;
    return this.anim(
      300,
      (k) => {
        c.node.x = c.hx + Math.sin(k * Math.PI * 5) * 1.6 * k0 * (1 - k);
        if (pink) c.face.tint = lerpColor(0xffffff, 0xff9aa8, Math.sin(Math.PI * k));
      },
      (t) => t,
    ).then(() => {
      c.node.x = c.hx;
      c.face.tint = 0xffffff;
    });
  }

  /** Искры, световая волна и колечко вокруг найденной карточки (координаты доски). */
  private burst(x: number, y: number, item: number, big = 1): void {
    const tint = ITEMS[item].tint;
    const cols = [0xffffff, 0xffe58a, tint, tint];
    for (let i = 0; i < 10 * big; i++) {
      const s = new Sprite(this.tex.px);
      s.width = s.height = Math.random() < 0.4 ? 2 : 1;
      s.tint = cols[i % cols.length];
      // разлетаются от краёв карточки
      const a = Math.random() * Math.PI * 2;
      s.position.set(x + Math.cos(a) * CW * 0.45, y + Math.sin(a) * CH * 0.45);
      this.fxLayer.addChild(s);
      const v = 30 + Math.random() * 50;
      this.fx.push({ s, life: 0, max: 0.5 + Math.random() * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 25, g: 140, fade: true });
    }
    for (let i = 0; i < 4 * big; i++) {
      const s = new Sprite(this.tex.sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.tint = i % 2 ? tint : 0xffffff;
      s.position.set(x + (Math.random() - 0.5) * CW, y + (Math.random() - 0.5) * CH);
      s.scale.set(0);
      this.fxLayer.addChild(s);
      this.fx.push({ s, life: -i * 0.06, max: 0.6, vx: 0, vy: -8, base: 1.1, pulse: true, spin: 2.5 });
    }
    const glow = new Sprite(this.tex.glow);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = tint;
    glow.position.set(x, y);
    this.fxLayer.addChild(glow);
    this.fx.push({ s: glow, life: 0, max: 0.45, vx: 0, vy: 0, grow: 1.6, base: 0.8, fade: true });
    const ring = new Graphics().roundRect(-CW / 2 - 1, -CH / 2 - 1, CW + 2, CH + 2, 3).stroke({ width: 1, color: 0xffe58a });
    ring.blendMode = 'add';
    ring.position.set(x, y);
    this.fxLayer.addChild(ring);
    this.fx.push({ s: ring, life: 0, max: 0.4, vx: 0, vy: 0, grow: 0.35, base: 1, fade: true });
  }

  /** Маленький предмет летит из найденной пары к своему значку в шапке. */
  private launch(item: number, x: number, y: number): void {
    const s = new Sprite(this.tex.items[item]);
    s.anchor.set(0.5);
    const wx = this.board.x + x;
    const wy = this.board.y + y;
    s.position.set(wx, wy);
    s.visible = false;
    this.flyLayer.addChild(s);
    this.flyers.push({ s, item, t: -0.15, dur: 0.7, x0: wx, y0: wy, cx: wx + (Math.random() - 0.5) * 50, cy: wy - 30 - Math.random() * 20, trail: 0 });
  }

  private slotPos(item: number): { x: number; y: number } {
    const r = this.slotEls.get(item)!.getBoundingClientRect();
    return { x: (r.left + r.width / 2) / this.scale, y: (r.top + r.height / 2) / this.scale };
  }

  private arrive(item: number): void {
    const slot = this.slotEls.get(item);
    if (!slot) return;
    slot.classList.add('found');
    restartAnim(slot, 'bump');
    sfx.collect();
  }

  private async win(): Promise<void> {
    this.mode = 'over';
    while (this.flyers.length && !this.closed) await this.anim(100, () => {});
    if (this.closed) return;
    await this.anim(200, () => {});
    if (this.closed) return;
    sfx.fanfare();
    // волна от середины: каждая карточка подпрыгивает, крутится и рассыпает искры
    const cx = this.gridW / 2;
    const cy = this.gridH / 2;
    const order = this.cards.map((c) => ({ c, d: Math.hypot(c.hx - cx, c.hy - cy) / (CW + GAP) }));
    await Promise.all(
      order.map(({ c, d }) =>
        this.anim(d * 110, () => {}).then(() => {
          if (this.closed) return;
          this.burst(c.hx, c.hy, c.item, 0.5);
          return this.anim(
            600,
            (k) => {
              const lift = Math.sin(Math.PI * k);
              c.body.scale.x = Math.cos(Math.PI * 2 * k);
              c.node.y = c.hy - 6 * lift;
              c.node.scale.y = 1 + 0.1 * lift;
              c.shadow.position.set(1 + 2 * lift, 2 + 7 * lift);
              c.flash.alpha = 0.5 * lift;
            },
            easeInOut,
          ).then(() => {
            c.body.scale.x = 1;
            c.node.y = c.hy;
            c.node.scale.y = 1;
          });
        }),
      ),
    );
    if (this.closed) return;
    await this.anim(350, () => {});
    if (this.closed) return;
    this.showMessage(
      `Ура! Все пары найдены за ${this.moves} ${plural(this.moves, 'ход', 'хода', 'ходов')}! Белочка всё развесила на ёлку: «Ой, золотце, всё нашлось!»`,
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
    );
  }

  private async lose(): Promise<void> {
    this.mode = 'over';
    while (this.flyers.length && !this.closed) await this.anim(100, () => {});
    if (this.closed) return;
    sfx.lose();
    await this.anim(500, (k) => (this.dim.alpha = 0.45 * k));
    if (this.closed) return;
    const left = this.pairs - this.found;
    this.showMessage(
      left <= 2
        ? `Ходы закончились, а осталось всего ${left} ${plural(left, 'пара', 'пары', 'пар')}. Совсем чуть-чуть! Попробуем ещё разок?`
        : 'Ходы закончились, а пары ещё не все нашлись. Белочка машет хвостом: «Ничего-ничего, перепрячу — и снова!» Попробуем ещё разок?',
      'Ещё разок',
      () => void this.restart(),
    );
  }

  private async restart(): Promise<void> {
    this.mode = 'busy';
    void this.anim(300, (k) => (this.dim.alpha = 0.45 * (1 - k)));
    // открытые карточки ложатся рубашкой вверх, все собираются в стопку
    const up = this.cards.filter((c) => c.up);
    await Promise.all(up.map((c, i) => this.flip(c, false, FLIP_MS, i === 0)));
    if (this.closed) return;
    const sx = this.gridW / 2;
    const sy = this.gridH + 40;
    sfx.shuffle();
    await Promise.all(
      this.cards.map((c, i) =>
        this.anim(i * 25, () => {}).then(() =>
          this.anim(
            320,
            (k) => {
              c.node.position.set(c.hx + (sx - c.hx) * k, c.hy + (sy - c.hy) * k);
              c.node.alpha = 1 - k;
              c.glow.alpha *= 1 - k;
              c.frame.alpha *= 1 - k;
            },
            easeInOut,
          ),
        ),
      ),
    );
    if (this.closed) return;
    this.reset();
    await this.deal();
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

    // найденные пары мерцают: сияние дышит, по рамке бегут искорки
    for (const c of this.cards) {
      if (c.flame) c.flame.alpha = c.face.visible ? 0.55 + 0.25 * Math.sin(this.time * 9 + c.hx) + 0.1 * Math.sin(this.time * 23) : 0;
      if (!c.matched || this.time - c.matchedAt < 0.45) continue;
      const ph = this.time * 2.2 + c.hx * 0.05 + c.hy * 0.03;
      c.glow.alpha = 0.24 + 0.1 * Math.sin(ph);
      c.frame.alpha = 0.75 + 0.25 * Math.sin(ph * 1.3);
    }
    this.sparkleIn -= dt;
    if (this.sparkleIn <= 0) {
      this.sparkleIn = 0.25 + Math.random() * 0.35;
      this.twinkle();
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      if (f.life < 0) continue;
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

    // предметы летят к значкам по дуге со шлейфом искр
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t += dt;
      if (f.t < 0) continue;
      f.s.visible = true;
      const k = Math.min(f.t / f.dur, 1);
      const e = easeInOut(k);
      const to = this.slotPos(f.item);
      const x = (1 - e) * (1 - e) * f.x0 + 2 * (1 - e) * e * f.cx + e * e * to.x;
      const y = (1 - e) * (1 - e) * f.y0 + 2 * (1 - e) * e * f.cy + e * e * to.y;
      f.s.position.set(x, y);
      f.s.scale.set((1 - 0.35 * e) * (1 + 0.25 * Math.sin(Math.PI * k)));
      f.trail -= dt;
      if (f.trail <= 0) {
        f.trail = 0.03;
        const p = new Sprite(this.tex.sparkle);
        p.anchor.set(0.5);
        p.blendMode = 'add';
        p.tint = ITEMS[f.item].tint;
        p.position.set(x - this.board.x, y - this.board.y);
        this.fxLayer.addChild(p);
        this.fx.push({ s: p, life: 0, max: 0.35, vx: 0, vy: 6, grow: -0.8, base: 0.55, fade: true });
      }
      if (k >= 1) {
        f.s.destroy();
        this.flyers.splice(i, 1);
        this.arrive(f.item);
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
    for (const bl of this.bulbs) {
      const on = Math.sin(this.time * 2.2 - bl.i * 0.9) > -0.3;
      bl.s.alpha = on ? 1 : 0.45;
      bl.g.alpha = on ? 0.55 + 0.2 * Math.sin(this.time * 5 + bl.i) : 0.1;
    }
  }

  /** Искорка: на найденной паре — по рамке, на закрытой — в центре снежинки. */
  private twinkle(): void {
    if (this.mode === 'intro' || !this.cards.length) return;
    const c = this.cards[Math.floor(Math.random() * this.cards.length)];
    if (c.node.alpha < 1 || (c.up && !c.matched)) return;
    let x = c.hx;
    let y = c.hy;
    if (c.matched) {
      // точка на периметре карточки
      const t = Math.random() * 2 * (CW + CH);
      if (t < CW) [x, y] = [c.hx - CW / 2 + t, c.hy - CH / 2 - 1];
      else if (t < CW + CH) [x, y] = [c.hx + CW / 2 + 1, c.hy - CH / 2 + (t - CW)];
      else if (t < 2 * CW + CH) [x, y] = [c.hx + CW / 2 - (t - CW - CH), c.hy + CH / 2 + 1];
      else [x, y] = [c.hx - CW / 2 - 1, c.hy + CH / 2 - (t - 2 * CW - CH)];
    } else if (Math.random() < 0.6) return;
    const s = new Sprite(this.tex.sparkle);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.scale.set(0);
    if (c.matched) s.tint = Math.random() < 0.5 ? 0xffe58a : ITEMS[c.item].tint;
    s.position.set(Math.round(x), Math.round(y));
    this.fxLayer.addChild(s);
    this.fx.push({ s, life: 0, max: 0.7, vx: 0, vy: 0, base: c.matched ? 0.9 : 0.7, pulse: true, spin: 1.5 });
  }

  // ---------- HTML ----------

  private renderMoves(bump = false): void {
    const lim = this.limit;
    this.movesLabel.textContent = 'Ходы';
    this.movesEl.textContent = String(lim ? lim - this.moves : this.moves);
    const box = this.movesEl.parentElement!;
    box.classList.toggle('low', !!lim && lim - this.moves <= 3);
    if (bump) restartAnim(box, 'bump');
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

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function lerpColor(a: number, b: number, k: number): number {
  const ch = (s: number) => {
    const x = (a >> s) & 255;
    const y = (b >> s) & 255;
    return Math.round(x + (y - x) * k) << s;
  };
  return ch(16) | ch(8) | ch(0);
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
