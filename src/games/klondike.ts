// Мини-игра «Косынка» (Klondike): из колоды по одной карте, проходов по колоде сколько угодно.
// Карты перетаскиваются пальцем, тап по карте — авто-ход в подходящее место. «Отменить ход» —
// без ограничений. Когда закрытых карт не осталось, всё само улетает в дома.
//
// Раздача всегда решаемая: seed берётся из SOLVABLE_SEEDS (каждый проверен солвером и
// проигрыванием решения по настоящим правилам, см. scripts/klondike-seeds.ts). Если в days.ts
// задан seed не из списка — его тут же проверяет солвер, не решился — берём seed из списка.
import { Application, Container, Sprite, Texture, type Ticker } from 'pixi.js';
import { easeInOut, easeOutCubic } from '../anim';
import { artTexture, glowTexture, pixelTexture } from '../pixel';
import { sfx } from '../sound';
import { el } from '../ui/dom';
import { backTexture, CH, CW, faceTexture, GAP, glowFrameTexture, slotTexture, solidCardTexture, SUITS } from './klondikeArt';
import {
  apply,
  clone,
  deal,
  expand,
  fitsColumn,
  fitsHome,
  hasUsefulMove,
  hiddenCount,
  legal,
  rankOf,
  solve,
  SOLVABLE_SEEDS,
  suitOf,
  won,
  type Loc,
  type Move,
  type State,
} from './klondikeRules';
import { hillsTexture, skyTexture, SPARKLE, SPARKLE_PAL } from './match3Art';

export type KlondikeParams = {
  /** Номер раздачи из SOLVABLE_SEEDS (games/klondikeRules.ts). Не задан — каждый раз случайная решаемая. */
  seed?: number;
};

/** Поля по бокам, арт-пиксели. */
const SIDE = 3;
/** Сдвиг закрытых и открытых карт в столбце. */
const FAN_DOWN = 4;
const FAN_UP = 9;
/** Сколько длится перелёт карты, мс. */
const MOVE_MS = 200;
/** С какого сдвига пальца (CSS px) тап становится перетаскиванием. */
const DRAG_PX = 6;

type Card = {
  id: number;
  node: Container;
  body: Container;
  back: Sprite;
  face: Sprite;
  shadow: Sprite;
  /** Видимая сторона (меняется на середине переворота). */
  up: boolean;
  /** Цель: левый верхний угол и лицом ли вверх. */
  tx: number;
  ty: number;
  tUp: boolean;
  z: number;
  mv?: { x0: number; y0: number; t: number; ms: number; arc: number };
  fl?: { t: number; ms: number; to: boolean };
};

type Fx = { s: Sprite; life: number; max: number; vx: number; vy: number; g?: number; grow?: number; base?: number; fade?: boolean; spin?: number; pulse?: boolean; drag?: number };
type Bouncer = { s: Sprite; vx: number; vy: number; trail: number; life: number };
type Drag = { from: Loc; ids: number[]; sx: number; sy: number; ox: number; oy: number; started: boolean; pointer: number };

export function playKlondike(app: Application, params: KlondikeParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new KlondikeGame(app, params, replay, resolve).start();
  });
}

/** Выбрать решаемую раздачу. */
function pickSeed(want?: number): number {
  const fromList = () => SOLVABLE_SEEDS[Math.floor(Math.random() * SOLVABLE_SEEDS.length)];
  if (want === undefined) return fromList();
  if (SOLVABLE_SEEDS.includes(want)) return want;
  return solve(deal(want), 150_000) ? want : fromList();
}

class KlondikeGame {
  private root: HTMLElement;
  private movesEl: HTMLElement;
  private msg: HTMLElement;
  private banner: HTMLElement;
  private undoBtn: HTMLButtonElement;
  private bar: HTMLElement;

  private world = new Container();
  private sky = new Sprite();
  private moonGlow = new Sprite();
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private hills = new Sprite();
  private snow: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private table = new Container();
  private slotLayer = new Container();
  private cardLayer = new Container();
  private hint = new Sprite();
  private fxLayer = new Container();
  private trailLayer = new Container();
  private bounceLayer = new Container();

  private tex!: {
    back: Texture;
    faces: Texture[];
    shadow: Texture;
    frame: Texture;
    pile: Texture;
    stock: Texture;
    homes: Texture[];
    sparkle: Texture;
    glow: Texture;
    px: Texture;
  };

  private scale = 2;
  private gw = 0;
  private gh = 0;
  /** Левый край столбцов и верх рядов (в арт-пикселях). */
  private x0 = 0;
  private topY = 0;
  private tabY = 0;
  private tabBottom = 0;

  private seed: number;
  private s!: State;
  private undo: State[] = [];
  private cards: Card[] = [];
  private fx: Fx[] = [];
  private bouncers: Bouncer[] = [];
  private tweens: { t: number; ms: number; fn: (k: number) => void; ease: (t: number) => number; resolve: () => void }[] = [];
  private drag: Drag | null = null;

  private mode: 'intro' | 'idle' | 'busy' | 'over' = 'intro';
  private closed = false;
  private time = 0;
  private moves = 0;
  private sparkleIn = 0.5;
  private fireworksIn = 0;
  private bannerTimer = 0;

  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') this.finish(false);
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ') this.onUndo();
  };
  private resizeHandler = () => this.layout();
  private moveHandler = (e: PointerEvent) => this.onMove(e);
  private upHandler = (e: PointerEvent) => this.onUp(e);
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    params: KlondikeParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    this.seed = pickSeed(params.seed);
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    this.movesEl = el('b', '', ['0']);
    const moves = el('div', 'm3-moves', [el('span', '', ['Ходы']), this.movesEl]);
    this.msg = el('div', 'game-msg');
    this.banner = el('div', 'game-banner');
    this.undoBtn = el('button', 'btn btn-small kl-undo', ['↶ Отменить ход']) as HTMLButtonElement;
    this.undoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onUndo();
    });
    this.bar = el('div', 'kl-bar', [this.undoBtn]);
    this.root = el('div', 'game game-klondike', [el('div', 'game-hud', [moves, el('div', 'm3-spacer'), close]), this.banner, this.bar, this.msg]);
    document.body.appendChild(this.root);
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', this.moveHandler);
    window.addEventListener('pointerup', this.upHandler);
    window.addEventListener('pointercancel', this.upHandler);
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __klon: unknown }).__klon = this;

    this.tex = {
      back: backTexture(),
      faces: Array.from({ length: 52 }, (_, i) => faceTexture(i)),
      shadow: solidCardTexture('#000000'),
      frame: glowFrameTexture(),
      pile: slotTexture('pile'),
      stock: slotTexture('stock'),
      homes: [0, 1, 2, 3].map((s) => slotTexture('home', s)),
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
    for (let i = 0; i < 16; i++) {
      const s = new Sprite(this.tex.sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.scale.set(0.3 + Math.random() * 0.3);
      starLayer.addChild(s);
      this.stars.push({ s, phase: Math.random() * 10, speed: 0.6 + Math.random() * 1.4 });
    }
    const snowLayer = new Container();
    for (let i = 0; i < 60; i++) {
      const s = new Sprite(this.tex.px);
      const big = Math.random() < 0.25;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.8 : 0.4 + Math.random() * 0.4;
      snowLayer.addChild(s);
      this.snow.push({ s, vy: big ? 14 + Math.random() * 6 : 7 + Math.random() * 6, vx: Math.random() * 4 - 2, phase: Math.random() * 10 });
    }
    this.hint.texture = this.tex.frame;
    this.hint.visible = false;
    this.cardLayer.sortableChildren = true;
    this.table.addChild(this.slotLayer, this.trailLayer, this.hint, this.cardLayer, this.bounceLayer, this.fxLayer);
    this.world.addChild(this.sky, this.moonGlow, starLayer, this.hills, snowLayer, this.table);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);

    this.s = deal(this.seed);
    for (let id = 0; id < 52; id++) this.cards.push(this.makeCard(id));
    this.layout();
    // карты лежат колодой — раздача после приветствия
    for (const c of this.cards) {
      c.tx = this.colX(0);
      c.ty = this.topY;
      c.tUp = false;
      this.place(c);
    }
    this.renderHud();
    this.showMessage(
      'Котик: «Мур-р, сударыня… разложим пасьянсик? Сам я, признаться, ленюсь-с». Собери карты в четыре домика — от туза до короля, каждую масть в свой. В столбцах клади карту на старшую на единицу другого цвета. Перетаскивай пальцем или просто тапай по карте.',
      'Раздать!',
      () => void this.dealAnim(),
    );
  }

  // ---------- раскладка ----------

  private colX(i: number): number {
    return this.x0 + i * (CW + GAP);
  }

  private layout(): void {
    if (this.closed) return;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const W = 7 * CW + 6 * GAP + SIDE * 2;
    const hudBottom = (this.root.querySelector('.game-hud') as HTMLElement).getBoundingClientRect().bottom;
    const barTop = this.bar.getBoundingClientRect().top || sh - 60;
    // по ширине — во весь экран; по высоте нужно хотя бы на два ряда карт и столбец в 12 карт
    const needH = CH * 2 + 10 + 6 * FAN_DOWN + 11 * FAN_UP;
    this.scale = Math.min(sw / W, (barTop - hudBottom - 16) / needH);
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    this.x0 = Math.round((this.gw - (7 * CW + 6 * GAP)) / 2);
    this.topY = Math.round(hudBottom / this.scale + 6);
    this.tabY = this.topY + CH + 8;
    this.tabBottom = Math.floor(barTop / this.scale) - 4;

    // луна — в свободном небе справа, под столбцами (вверху её закрыли бы шапка и дома)
    const moonX = this.gw - 26;
    const moonY = Math.round(this.tabY + (this.gh - this.tabY) * 0.42);
    this.sky.texture = skyTexture(this.gw, this.gh, moonX, moonY);
    this.moonGlow.position.set(moonX, moonY);
    const hillsH = Math.max(40, Math.round(this.gh * 0.3));
    this.hills.texture = hillsTexture(this.gw, hillsH);
    this.hills.position.set(0, this.gh - hillsH);
    this.hills.alpha = 0.85;
    for (const st of this.stars) st.s.position.set(Math.random() * this.gw, Math.random() * this.gh * 0.5);
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);

    // места под стопки
    this.slotLayer.removeChildren();
    const slot = (t: Texture, x: number, y: number) => {
      const s = new Sprite(t);
      s.position.set(x, y);
      this.slotLayer.addChild(s);
    };
    slot(this.tex.stock, this.colX(0), this.topY);
    for (let i = 0; i < 4; i++) slot(this.tex.homes[i], this.colX(3 + i), this.topY);
    for (let i = 0; i < 7; i++) slot(this.tex.pile, this.colX(i), this.tabY);

    if (this.mode !== 'intro') this.sync(0);
  }

  /** Сдвиги в столбце i: сжимаются, если столбец не влезает до кнопки. */
  private fans(i: number): { down: number; up: number } {
    const col = this.s.tab[i];
    const h = this.s.hidden[i];
    const u = col.length - h;
    let down = FAN_DOWN;
    let up = FAN_UP;
    const avail = this.tabBottom - this.tabY - CH;
    const need = () => h * down + Math.max(0, u - 1) * up;
    if (need() > avail && u > 1) up = Math.max(5, (avail - h * down) / (u - 1));
    if (need() > avail && h > 0) down = Math.max(2, (avail - Math.max(0, u - 1) * up) / h);
    return { down, up };
  }

  /** Где должна лежать каждая карта по текущему состоянию. */
  private targets(): void {
    const s = this.s;
    s.stock.forEach((id, i) => this.setTarget(id, this.colX(0), this.topY - Math.floor(i / 6), false, i));
    const n = Math.min(3, s.waste.length);
    s.waste.forEach((id, i) => {
      const j = i - (s.waste.length - n);
      this.setTarget(id, this.colX(1) + Math.max(0, j) * 5, this.topY, true, 100 + i);
    });
    for (let f = 0; f < 4; f++)
      for (let r = 1; r <= 13; r++) {
        const id = f * 13 + r - 1;
        if (r <= s.found[f]) this.setTarget(id, this.colX(3 + f), this.topY, true, 200 + f * 20 + r);
      }
    for (let i = 0; i < 7; i++) {
      const { down, up } = this.fans(i);
      let y = this.tabY;
      s.tab[i].forEach((id, k) => {
        const open = k >= s.hidden[i];
        this.setTarget(id, this.colX(i), Math.round(y), open, 300 + i * 30 + k);
        y += open ? up : down;
      });
    }
  }

  private setTarget(id: number, x: number, y: number, up: boolean, z: number): void {
    const c = this.cards[id];
    c.tx = x;
    c.ty = y;
    c.tUp = up;
    c.z = z;
  }

  /** Перевести карты на свои места: с перелётом ms и задержкой по порядку delay(id). */
  private sync(ms = MOVE_MS, delay: (c: Card) => number = () => 0): void {
    this.targets();
    for (const c of this.cards) {
      const cx = c.node.x - CW / 2;
      const cy = c.node.y - CH / 2;
      const moved = Math.abs(cx - c.tx) > 0.5 || Math.abs(cy - c.ty) > 0.5;
      if (ms <= 0) {
        c.mv = undefined;
        c.fl = undefined;
        this.place(c);
        this.setUp(c, c.tUp);
        c.node.zIndex = c.z;
        continue;
      }
      const d = delay(c);
      if (moved) {
        const dist = Math.hypot(cx - c.tx, cy - c.ty);
        c.mv = { x0: cx, y0: cy, t: -d, ms: Math.min(ms * 1.6, ms * (0.7 + dist / 120)), arc: Math.min(10, dist * 0.08) };
        c.node.zIndex = 800 + c.z;
      } else if (!c.mv) c.node.zIndex = c.z;
      if (c.tUp !== c.up && !(c.fl && c.fl.to === c.tUp)) {
        // переворот уже идёт в другую сторону — разворачиваем его сразу, без паузы
        const busy = c.fl && c.fl.t >= 0;
        c.fl = { t: busy ? 0 : -d - (moved ? ms * 0.5 : 0), ms: 220, to: c.tUp };
      } else if (c.tUp === c.up && c.fl && c.fl.to !== c.tUp) {
        c.fl = undefined;
        c.body.scale.x = 1;
        c.body.skew.y = 0;
      }
    }
  }

  private place(c: Card): void {
    c.node.position.set(c.tx + CW / 2, c.ty + CH / 2);
  }

  private setUp(c: Card, up: boolean): void {
    c.up = up;
    c.face.visible = up;
    c.back.visible = !up;
  }

  private makeCard(id: number): Card {
    const node = new Container();
    const body = new Container();
    const shadow = new Sprite(this.tex.shadow);
    shadow.anchor.set(0.5);
    shadow.alpha = 0;
    shadow.position.set(1, 2);
    const back = new Sprite(this.tex.back);
    back.anchor.set(0.5);
    const face = new Sprite(this.tex.faces[id]);
    face.anchor.set(0.5);
    face.visible = false;
    body.addChild(back, face);
    node.addChild(shadow, body);
    this.cardLayer.addChild(node);
    return { id, node, body, back, face, shadow, up: false, tx: 0, ty: 0, tUp: false, z: 0 };
  }

  // ---------- раздача ----------

  private async dealAnim(): Promise<void> {
    this.mode = 'busy';
    // порядок как за столом: по ряду на столбцы слева направо
    const order: number[] = [];
    for (let r = 0; r < 7; r++) for (let c = r; c < 7; c++) order.push(this.s.tab[c][r]);
    const idx = new Map(order.map((id, i) => [id, i]));
    this.targets();
    for (const c of this.cards) {
      // открытая карта столбца переворачивается уже на месте
      if (idx.has(c.id)) c.tUp = false;
    }
    this.sync(260, (c) => (idx.get(c.id) ?? 0) * 55);
    const sounds = order.length;
    for (let i = 0; i < sounds; i++) void this.anim(i * 55 + 20, () => {}).then(() => !this.closed && sfx.cardDeal());
    await this.anim(order.length * 55 + 320, () => {});
    if (this.closed) return;
    sfx.cardFlip();
    this.sync(MOVE_MS, (c) => {
      const col = this.s.tab.findIndex((t) => t[t.length - 1] === c.id);
      return col < 0 ? 0 : col * 50;
    });
    await this.anim(7 * 50 + 250, () => {});
    if (this.closed) return;
    this.mode = 'idle';
    this.renderHud();
  }

  // ---------- ввод ----------

  private toGame(e: PointerEvent): { x: number; y: number } {
    return { x: e.clientX / this.scale, y: e.clientY / this.scale };
  }

  private inRect(p: { x: number; y: number }, x: number, y: number, w = CW, h = CH): boolean {
    return p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;
  }

  /** Что под пальцем: откуда и сколько карт можно взять. */
  private pickAt(p: { x: number; y: number }): { from: Loc; n: number } | 'stock' | null {
    const s = this.s;
    const pad = 2;
    if (this.inRect(p, this.colX(0) - pad, this.topY - 4, CW + pad * 2, CH + 6)) return 'stock';
    if (s.waste.length) {
      const top = this.cards[s.waste[s.waste.length - 1]];
      if (this.inRect(p, top.tx - pad, top.ty - pad, CW + pad * 2, CH + pad * 2)) return { from: { p: 'w' }, n: 1 };
    }
    for (let f = 0; f < 4; f++) if (s.found[f] && this.inRect(p, this.colX(3 + f), this.topY)) return { from: { p: 'f', i: f }, n: 1 };
    for (let i = 0; i < 7; i++) {
      const col = s.tab[i];
      if (!col.length || p.x < this.colX(i) - GAP / 2 || p.x >= this.colX(i) + CW + GAP / 2) continue;
      for (let k = col.length - 1; k >= s.hidden[i]; k--) {
        const c = this.cards[col[k]];
        const h = k === col.length - 1 ? CH + 6 : CH;
        if (p.y >= c.ty && p.y < c.ty + h) return { from: { p: 't', i }, n: col.length - k };
      }
    }
    return null;
  }

  private onDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, .game-msg')) return;
    e.preventDefault();
    if (this.mode !== 'idle' || this.drag) return;
    const p = this.toGame(e);
    const hit = this.pickAt(p);
    if (!hit) return;
    if (hit === 'stock') return this.onStock();
    const ids = this.cardIds(hit.from, hit.n);
    const lead = this.cards[ids[0]];
    this.drag = { from: hit.from, ids, sx: e.clientX, sy: e.clientY, ox: p.x - lead.tx, oy: p.y - lead.ty, started: false, pointer: e.pointerId };
  }

  private cardIds(from: Loc, n: number): number[] {
    const s = this.s;
    if (from.p === 'w') return [s.waste[s.waste.length - 1]];
    if (from.p === 'f') return [from.i * 13 + s.found[from.i] - 1];
    return s.tab[from.i].slice(-n);
  }

  private onMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    if (!d.started) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < DRAG_PX) return;
      d.started = true;
      sfx.cardDeal();
      d.ids.forEach((id, i) => {
        const c = this.cards[id];
        c.mv = undefined;
        c.node.zIndex = 900 + i;
        c.shadow.alpha = 0.35;
      });
    }
    const p = this.toGame(e);
    const lx = p.x - d.ox;
    const ly = p.y - d.oy;
    const lead = this.cards[d.ids[0]];
    const dy = d.ids.length > 1 ? this.cards[d.ids[1]].ty - lead.ty : 0;
    d.ids.forEach((id, i) => {
      const c = this.cards[id];
      c.node.position.set(lx + CW / 2, ly + i * dy + CH / 2 - 2);
      c.node.scale.set(1.06);
      c.shadow.position.set(2, 4);
    });
    const t = this.dropTarget(lx, ly, d);
    if (t) {
      this.hint.visible = true;
      const r = this.targetRect(t);
      this.hint.position.set(r.x - 2, r.y - 2);
    } else this.hint.visible = false;
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    this.drag = null;
    this.hint.visible = false;
    for (const id of d.ids) {
      const c = this.cards[id];
      c.node.scale.set(1);
      c.shadow.alpha = 0;
      c.shadow.position.set(1, 2);
    }
    if (!d.started) return this.autoMove(d.from, d.ids.length);
    const lead = this.cards[d.ids[0]];
    const to = this.dropTarget(lead.node.x - CW / 2, lead.node.y - CH / 2 + 2, d);
    if (to) this.doMove({ k: 'move', from: d.from, to, n: d.ids.length });
    else {
      sfx.nope();
      this.sync(160);
    }
  }

  /** Куда упадут перетаскиваемые карты: легальное место с наибольшим перекрытием. */
  private dropTarget(lx: number, ly: number, d: Drag): Loc | null {
    let best: Loc | null = null;
    let bestA = 0;
    const consider = (to: Loc, x: number, y: number, h: number) => {
      const ox = Math.min(lx + CW, x + CW) - Math.max(lx, x);
      const oy = Math.min(ly + CH, y + h) - Math.max(ly, y);
      if (ox <= 0 || oy <= 0) return;
      const a = ox * oy;
      if (a > bestA && legal(this.s, { k: 'move', from: d.from, to, n: d.ids.length })) {
        best = to;
        bestA = a;
      }
    };
    if (d.ids.length === 1) {
      // в любой домик — масть разложится сама
      const suit = suitOf(d.ids[0]);
      for (let f = 0; f < 4; f++) consider({ p: 'f', i: suit }, this.colX(3 + f), this.topY, CH);
    }
    for (let i = 0; i < 7; i++) {
      const r = this.targetRect({ p: 't', i });
      consider({ p: 't', i }, this.colX(i), this.tabY, r.y + CH - this.tabY + 10);
    }
    return best;
  }

  /** Куда ляжет карта: прямоугольник верхней карты места (или самого места). */
  private targetRect(to: Loc): { x: number; y: number } {
    if (to.p === 'f') return { x: this.colX(3 + to.i), y: this.topY };
    if (to.p === 't') {
      const col = this.s.tab[to.i];
      if (!col.length) return { x: this.colX(to.i), y: this.tabY };
      const top = this.cards[col[col.length - 1]];
      return { x: top.tx, y: top.ty };
    }
    return { x: this.colX(1), y: this.topY };
  }

  /** Тап по карте: сама летит в дом, иначе — в подходящий столбец (ближайший). */
  private autoMove(from: Loc, n: number): void {
    const ids = this.cardIds(from, n);
    const lead = ids[0];
    const s = this.s;
    let to: Loc | null = null;
    if (n === 1 && from.p !== 'f' && fitsHome(s, lead)) to = { p: 'f', i: suitOf(lead) };
    if (!to) {
      const fromCol = from.p === 't' ? from.i : from.p === 'w' ? 1 : 3 + (from as { i: number }).i;
      const order = [0, 1, 2, 3, 4, 5, 6].filter((j) => !(from.p === 't' && from.i === j)).sort((a, b) => Math.abs(a - fromCol) - Math.abs(b - fromCol));
      // сначала на карту, потом король — на пустое место (если он не лежит там же один)
      const onCard = order.find((j) => s.tab[j].length && fitsColumn(s, lead, j));
      const kingBase = from.p === 't' && s.tab[from.i].length === n;
      const empty = kingBase ? undefined : order.find((j) => !s.tab[j].length && fitsColumn(s, lead, j));
      const j = onCard ?? empty;
      if (j !== undefined) to = { p: 't', i: j };
    }
    if (to) this.doMove({ k: 'move', from, to, n });
    else {
      sfx.nope();
      void this.wiggle(ids);
    }
  }

  private onStock(): void {
    if (!this.s.stock.length && !this.s.waste.length) return;
    const recycle = !this.s.stock.length;
    this.push();
    apply(this.s, { k: 'draw' });
    this.moves++;
    if (recycle) {
      sfx.deckRecycle();
      // сброс улетает обратно в колоду веером
      const n = this.s.stock.length;
      this.sync(240, (c) => {
        const i = this.s.stock.indexOf(c.id);
        return i < 0 ? 0 : (n - 1 - i) * 12;
      });
    } else {
      sfx.cardFlip();
      this.sync(MOVE_MS);
    }
    this.afterMove();
  }

  private push(): void {
    this.undo.push(clone(this.s));
    if (this.undo.length > 500) this.undo.shift();
  }

  private doMove(m: Move): void {
    if (!legal(this.s, m)) return;
    const flipsBefore = hiddenCount(this.s);
    this.push();
    apply(this.s, m);
    this.moves++;
    if (m.k === 'move' && m.to.p === 'f') {
      const id = this.s.found[m.to.i] - 1 + m.to.i * 13;
      sfx.cardHome(rankOf(id));
      void this.anim(MOVE_MS, () => {}).then(() => this.homeBurst(m.to as { p: 'f'; i: number }, id));
    } else sfx.cardDeal();
    this.sync(MOVE_MS);
    if (hiddenCount(this.s) < flipsBefore) void this.anim(MOVE_MS + 60, () => {}).then(() => !this.closed && sfx.cardFlip());
    this.afterMove();
  }

  private onUndo(): void {
    if (this.mode !== 'idle' || this.drag || !this.undo.length) return;
    this.s = this.undo.pop()!;
    this.moves = Math.max(0, this.moves - 1);
    sfx.swap();
    this.hideBanner();
    this.sync(MOVE_MS);
    this.renderHud();
  }

  private afterMove(): void {
    this.renderHud(true);
    this.hideBanner();
    if (won(this.s)) {
      void this.win();
      return;
    }
    if (hiddenCount(this.s) === 0) {
      void this.autoFinish();
      return;
    }
    if (!hasUsefulMove(this.s)) this.showBanner('Ходов нет — отмени пару ходов');
  }

  /** Все карты открыты: дальше пасьянс сходится всегда — карты сами летят в дома по старшинству. */
  private async autoFinish(): Promise<void> {
    this.mode = 'busy';
    this.undo = [];
    this.renderHud();
    this.showBanner('Всё открыто — собираю!');
    await this.anim(MOVE_MS + 150, () => {});
    let step = 0;
    while (!won(this.s) && !this.closed) {
      const s = this.s;
      // самая младшая карта, которую уже можно в дом: в столбце она обязательно сверху
      const cands: { id: number; take: () => void }[] = [];
      for (let i = 0; i < 7; i++) {
        const col = s.tab[i];
        if (col.length && fitsHome(s, col[col.length - 1])) cands.push({ id: col[col.length - 1], take: () => col.pop() });
      }
      for (const pile of [s.stock, s.waste])
        pile.forEach((id) => {
          if (fitsHome(s, id)) cands.push({ id, take: () => pile.splice(pile.indexOf(id), 1) });
        });
      if (!cands.length) break;
      cands.sort((a, b) => rankOf(a.id) - rankOf(b.id));
      const c = cands[0];
      c.take();
      s.found[suitOf(c.id)]++;
      sfx.cardHome(rankOf(c.id));
      this.sync(240);
      const f = suitOf(c.id);
      void this.anim(240, () => {}).then(() => this.homeBurst({ p: 'f', i: f }, c.id, 0.5));
      await this.anim(Math.max(55, 110 - step * 2), () => {});
      step++;
    }
    if (this.closed) return;
    await this.anim(300, () => {});
    if (!this.closed) void this.win();
  }

  // ---------- эффекты ----------

  private wiggle(ids: number[]): Promise<void> {
    const cs = ids.map((id) => this.cards[id]);
    return this.anim(
      300,
      (k) => {
        for (const c of cs) c.node.x = c.tx + CW / 2 + Math.sin(k * Math.PI * 5) * 1.6 * (1 - k);
      },
      (t) => t,
    ).then(() => {
      for (const c of cs) c.node.x = c.tx + CW / 2;
    });
  }

  /** Искры и вспышка над домиком, куда легла карта. */
  private homeBurst(to: { p: 'f'; i: number }, id: number, big = 1): void {
    if (this.closed) return;
    const x = this.colX(3 + to.i) + CW / 2;
    const y = this.topY + CH / 2;
    const tint = SUITS[suitOf(id)].tint;
    const king = rankOf(id) === 13;
    const k = king ? 2 : big;
    for (let i = 0; i < 8 * k; i++) {
      const s = new Sprite(this.tex.px);
      s.width = s.height = Math.random() < 0.4 ? 2 : 1;
      s.tint = [0xffffff, 0xffe58a, tint][i % 3];
      const a = Math.random() * Math.PI * 2;
      s.position.set(x + Math.cos(a) * CW * 0.4, y + Math.sin(a) * CH * 0.4);
      this.fxLayer.addChild(s);
      const v = 25 + Math.random() * 45;
      this.fx.push({ s, life: 0, max: 0.45 + Math.random() * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, g: 120, fade: true });
    }
    const g = new Sprite(this.tex.glow);
    g.anchor.set(0.5);
    g.blendMode = 'add';
    g.tint = tint;
    g.position.set(x, y);
    this.fxLayer.addChild(g);
    this.fx.push({ s: g, life: 0, max: 0.4, vx: 0, vy: 0, grow: 1.2, base: 0.6 * k, fade: true });
    const sp = new Sprite(this.tex.sparkle);
    sp.anchor.set(0.5);
    sp.blendMode = 'add';
    sp.position.set(x + (Math.random() - 0.5) * CW * 0.6, y - CH * 0.3);
    this.fxLayer.addChild(sp);
    this.fx.push({ s: sp, life: 0, max: 0.55, vx: 0, vy: -10, base: 1, pulse: true, spin: 2.5 });
  }

  /** Салют: взрыв разноцветных искр в небе. */
  private firework(): void {
    const x = 20 + Math.random() * (this.gw - 40);
    const y = 20 + Math.random() * this.gh * 0.4;
    const cols = [
      [0xff6b6b, 0xffd257],
      [0x7ee0ff, 0xffffff],
      [0x7dff9a, 0xffe58a],
      [0xff9de2, 0xffffff],
      [0xffd257, 0xff8a3a],
    ][Math.floor(Math.random() * 5)];
    const n = 28 + Math.floor(Math.random() * 12);
    for (let i = 0; i < n; i++) {
      const s = new Sprite(this.tex.px);
      s.width = s.height = i % 4 === 0 ? 2 : 1;
      s.tint = cols[i % 2];
      s.position.set(x, y);
      this.fxLayer.addChild(s);
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const v = 35 + Math.random() * 25;
      this.fx.push({ s, life: 0, max: 1.1 + Math.random() * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 30, fade: true, drag: 1.6 });
    }
    const g = new Sprite(this.tex.glow);
    g.anchor.set(0.5);
    g.blendMode = 'add';
    g.tint = cols[0];
    g.position.set(x, y);
    this.fxLayer.addChild(g);
    this.fx.push({ s: g, life: 0, max: 0.5, vx: 0, vy: 0, grow: 1.5, base: 1.2, fade: true });
    sfx.firework();
  }

  private async win(): Promise<void> {
    this.mode = 'over';
    this.hideBanner();
    this.bar.classList.add('hide');
    await this.anim(250, () => {});
    if (this.closed) return;
    sfx.fanfare();
    this.fireworksIn = 0.2;
    // каскад: короли, дамы… прыгают из домиков и скачут по экрану, оставляя след
    let i = 0;
    for (let r = 13; r >= 1; r--)
      for (let f = 0; f < 4; f++) {
        const c = this.cards[f * 13 + r - 1];
        const delay = i++ * 95;
        void this.anim(delay, () => {}).then(() => {
          if (this.closed) return;
          c.node.visible = false;
          const s = new Sprite(this.tex.faces[c.id]);
          s.anchor.set(0.5);
          s.position.set(c.node.x, c.node.y);
          this.bounceLayer.addChild(s);
          const dir = Math.random() < 0.5 ? -1 : 1;
          this.bouncers.push({ s, vx: dir * (30 + Math.random() * 45), vy: -20 - Math.random() * 50, trail: 0, life: 0 });
          if (i % 4 === 0) sfx.cardDeal();
        });
      }
    await this.anim(3600, () => {});
    if (this.closed) return;
    // короли возвращаются в домики — пасьянс собран
    for (let f = 0; f < 4; f++) {
      const c = this.cards[f * 13 + 12];
      void this.anim(f * 120, () => {}).then(() => {
        if (this.closed) return;
        c.node.visible = true;
        c.node.zIndex = 300;
        sfx.cardHome(13);
        this.homeBurst({ p: 'f', i: f }, c.id);
        return this.anim(350, (k) => c.node.scale.set(0.4 + 0.6 * k + 0.15 * Math.sin(Math.PI * k)));
      });
    }
    await this.anim(4 * 120 + 400, () => {});
    if (this.closed) return;
    this.showMessage(
      `Пасьянс сошёлся за ${this.moves} ${plural(this.moves, 'ход', 'хода', 'ходов')}! Все карты дома. Котик поправил монокль: «Мур-р… Изумительно, сударыня»`,
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
    );
  }

  // ---------- кадр ----------

  private update(tk: Ticker): void {
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    this.time += dt;

    for (const tw of [...this.tweens]) {
      tw.t += dt * 1000;
      const k = Math.min(Math.max(tw.t / tw.ms, 0), 1);
      tw.fn(tw.ease(k));
      if (tw.t >= tw.ms) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.resolve();
      }
    }

    // перелёты и перевороты карт
    for (const c of this.cards) {
      if (c.mv) {
        const m = c.mv;
        m.t += dt * 1000;
        if (m.t >= 0) {
          const k = Math.min(m.t / m.ms, 1);
          const e = easeOutCubic(k);
          const lift = Math.sin(Math.PI * k);
          c.node.position.set(m.x0 + (c.tx - m.x0) * e + CW / 2, m.y0 + (c.ty - m.y0) * e - lift * m.arc + CH / 2);
          c.shadow.alpha = 0.3 * lift;
          c.shadow.position.set(1 + 2 * lift, 2 + 4 * lift);
          if (k >= 1) {
            c.mv = undefined;
            c.node.zIndex = c.z;
            c.shadow.alpha = 0;
          }
        }
      }
      if (c.fl) {
        const f = c.fl;
        f.t += dt * 1000;
        if (f.t >= 0) {
          const k = Math.min(f.t / f.ms, 1);
          const e = easeInOut(k);
          c.body.scale.x = Math.max(0.05, Math.abs(Math.cos(Math.PI * e)));
          c.body.skew.y = (e < 0.5 ? -1 : 1) * 0.1 * Math.sin(Math.PI * e);
          if (e >= 0.5 && c.up !== f.to) this.setUp(c, f.to);
          if (k >= 1) {
            c.fl = undefined;
            c.body.scale.x = 1;
            c.body.skew.y = 0;
          }
        }
      }
    }

    // каскад победы: карты скачут, отскакивают от низа, оставляют след
    for (let i = this.bouncers.length - 1; i >= 0; i--) {
      const b = this.bouncers[i];
      b.life += dt;
      b.vy += 260 * dt;
      b.s.x += b.vx * dt;
      b.s.y += b.vy * dt;
      const floor = this.gh - CH / 2 - 2;
      if (b.s.y > floor) {
        b.s.y = floor;
        b.vy = -Math.abs(b.vy) * 0.72;
        if (Math.abs(b.vy) < 40) b.vy = -40 - Math.random() * 30;
      }
      b.trail -= dt;
      if (b.trail <= 0) {
        b.trail = 0.035;
        const t = new Sprite(b.s.texture);
        t.anchor.set(0.5);
        t.position.set(b.s.x, b.s.y);
        this.trailLayer.addChild(t);
        this.fx.push({ s: t, life: 0, max: 0.9, vx: 0, vy: 0, fade: true });
      }
      if (b.s.x < -CW || b.s.x > this.gw + CW) {
        b.s.destroy();
        this.bouncers.splice(i, 1);
      }
    }
    if (this.mode === 'over' && this.fireworksIn > 0) {
      this.fireworksIn -= dt;
      if (this.fireworksIn <= 0) {
        this.firework();
        this.fireworksIn = 0.35 + Math.random() * 0.45;
      }
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      if (f.life < 0) continue;
      const k = f.life / f.max;
      if (f.drag) {
        f.vx *= Math.exp(-f.drag * dt);
        f.vy *= Math.exp(-f.drag * dt);
      }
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

    // изредка блестит туз или король в домике
    this.sparkleIn -= dt;
    if (this.sparkleIn <= 0) {
      this.sparkleIn = 0.6 + Math.random() * 0.8;
      const f = Math.floor(Math.random() * 4);
      if (this.s.found[f] && this.mode !== 'over') {
        const sp = new Sprite(this.tex.sparkle);
        sp.anchor.set(0.5);
        sp.blendMode = 'add';
        sp.scale.set(0);
        sp.tint = Math.random() < 0.5 ? 0xffe58a : SUITS[f].tint;
        sp.position.set(this.colX(3 + f) + 2 + Math.random() * (CW - 4), this.topY + 2 + Math.random() * (CH - 4));
        this.fxLayer.addChild(sp);
        this.fx.push({ s: sp, life: 0, max: 0.7, vx: 0, vy: 0, base: 0.8, pulse: true, spin: 1.5 });
      }
    }

    if (this.hint.visible) this.hint.alpha = 0.7 + 0.3 * Math.sin(this.time * 10);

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

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.hideBanner();
    }
  }

  // ---------- HTML ----------

  private renderHud(bump = false): void {
    this.movesEl.textContent = String(this.moves);
    if (bump) restartAnim(this.movesEl.parentElement!, 'bump');
    this.undoBtn.disabled = !this.undo.length || this.mode === 'over';
  }

  private showBanner(text: string, sec = 4): void {
    this.banner.textContent = text;
    this.banner.classList.add('show');
    this.bannerTimer = sec;
  }

  private hideBanner(): void {
    this.banner.classList.remove('show');
    this.bannerTimer = 0;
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

  /** Для проверки в превью: решить текущую позицию солвером и сыграть решение. */
  async autoSolve(stepMs = 60): Promise<boolean> {
    const sol = solve(this.s, 300_000);
    if (!sol) return false;
    for (const m of expand(this.s, sol)) {
      if (this.closed || this.mode === 'over' || this.mode === 'busy') break;
      if (m.k === 'draw') this.onStock();
      else this.doMove(m);
      await this.anim(stepMs, () => {});
    }
    return true;
  }

  private finish(won: boolean): void {
    if (this.closed) return;
    this.closed = true;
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
