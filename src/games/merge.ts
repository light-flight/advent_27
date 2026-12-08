// Мини-игра «Снежная банка»: над стеклянной банкой ведёшь пальцем и отпускаешь предмет — он падает
// по-настоящему (круглые тела, гравитация, трение). Два одинаковых при встрече слипаются в следующий:
// снежинка → снежок → варежка → ёлочный шар → колокольчик → подарок → ёлка → снеговик.
// Слепила снеговика — победа. Предметы торчат над краем банки дольше пары секунд — банка переполнилась.
import { Application, Container, Sprite, Texture, type Ticker } from 'pixi.js';
import { easeOutBack, easeOutCubic } from '../anim';
import { artDataUrl, artTexture, glowTexture, pixelTexture } from '../pixel';
import { sfx } from '../sound';
import { el } from '../ui/dom';
import { SPARKLE, SPARKLE_PAL } from './match3Art';
import {
  BULB,
  BULB_PAL,
  dashTexture,
  ITEMS,
  itemRows,
  itemShadowTexture,
  itemSize,
  itemTexture,
  JAR,
  jarBackTexture,
  jarFrontTexture,
  plaqueTexture,
  ringTexture,
  roomTexture,
  SILL,
  type RoomGeo,
} from './mergeArt';
import { Jar, MAX_LEVEL, RADII, randomDrop, type Ball } from './mergePhysics';

export type MergeParams = {
  /**
   * Внутренняя ширина и высота банки в арт-пикселях. По умолчанию 100×146: в симуляции
   * (scripts/merge-sim.ts) снеговика собирают 9 из 10 аккуратных игроков и 7 из 10 кидающих наугад,
   * в среднем за полторы-две минуты. Банка поменьше — сложнее.
   */
  width?: number;
  height?: number;
};

type Item = {
  ball: Ball;
  node: Container;
  spr: Sprite;
  flash: Sprite;
  halo?: Sprite;
  /** Наклон и его скорость (пружинка), сплющивание от удара и его скорость. */
  tilt: number;
  tiltV: number;
  sq: number;
  sqV: number;
  /** Выскакивание после слияния: 0 → 1. */
  pop: number;
  lastHit: number;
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

type Bulb = { s: Sprite; glow: Sprite; phase: number; tint: number };

/** Радиус значков цепочки на табличке и шаг между ними. */
const ICON_R = 5.5;
const ICON_STEP = 13;
const PLAQUE_H = 17;
/** Высота над краем банки, откуда бросаем: чтобы влез самый крупный выпадающий предмет. */
const DROP_ZONE = JAR.LIP + 5 + 2 * RADII[3];
/** Пауза перед следующим предметом, с. */
const COOLDOWN = 0.42;
const BULB_TINTS = [0xff5a64, 0xffd257, 0x5bf08a, 0x6cc8ff, 0xff8fd0];

export function playMerge(app: Application, params: MergeParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new MergeGame(app, params, replay, resolve).start();
  });
}

class MergeGame {
  private root: HTMLElement;
  private nextImg: HTMLImageElement;
  private banner: HTMLElement;
  private msg: HTMLElement;
  private safeProbe: HTMLElement;

  private world = new Container();
  private roomBack = new Sprite();
  private roomFront = new Sprite();
  private outside = new Container();
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private snow: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private garland = new Container();
  private bulbs: Bulb[] = [];
  private warm = new Sprite();
  private shadow = new Sprite();
  private jarC = new Container();
  private jarBack = new Sprite();
  private jarFront = new Sprite();
  private itemLayer = new Container();
  private dash = new Sprite();
  private aimLayer = new Container();
  private guide: Sprite[] = [];
  private held = new Sprite();
  private heldGlow = new Sprite();
  private fxLayer = new Container();
  private plaque = new Sprite();
  private chain: { s: Sprite; seen: boolean }[] = [];
  private goalStar = new Sprite();

  private tex!: {
    items: Texture[];
    white: Texture[];
    icons: Texture[];
    shadows: Texture[];
    ring: Texture;
    sparkle: Texture;
    glow: Texture;
    px: Texture;
    bulb: Texture;
  };

  private W: number;
  private H: number;
  private jar: Jar;
  private items = new Map<number, Item>();
  private fx: Fx[] = [];
  private tweens: { t: number; ms: number; fn: (k: number) => void; ease: (t: number) => number; resolve: () => void }[] = [];

  private scale = 3;
  private gw = 0;
  private gh = 0;
  private mode: 'intro' | 'play' | 'over' | 'win' = 'intro';
  private closed = false;
  private time = 0;
  /** Текущий предмет в руке, следующий, сколько уже брошено. */
  private cur = 0;
  private next = 0;
  private drops = 0;
  private aimX = 0;
  private aiming = false;
  /** Предмет в руке готов к броску (после паузы). */
  private ready = false;
  private readyIn = 0;
  private heldPop = 1;
  private best = 0;
  private shake = 0;
  private warnIn = 0;
  private landSoundAt = 0;
  private sparkleIn = 0.3;
  private botOn = false;
  private botIn = 0;

  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') this.finish(false);
  };
  private resizeHandler = () => this.layout();
  private moveHandler = (e: PointerEvent) => {
    if (this.aiming || e.pointerType === 'mouse') this.setAim(e.clientX);
  };
  private upHandler = () => {
    if (!this.aiming) return;
    this.aiming = false;
    this.release();
  };
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    params: MergeParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    this.W = Math.round(clamp(params.width ?? 100, 70, 140));
    this.H = Math.round(clamp(params.height ?? 146, 100, 200));
    this.jar = new Jar({ W: this.W, H: this.H });
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    this.nextImg = document.createElement('img');
    this.nextImg.alt = '';
    const nextBox = el('div', 'mg-next', [el('span', 'mg-next-label', ['Дальше']), el('div', 'mg-next-slot', [this.nextImg])]);
    this.banner = el('div', 'game-banner');
    this.msg = el('div', 'game-msg');
    this.safeProbe = el('div', 'mg-safe');
    this.root = el('div', 'game game-merge', [el('div', 'game-hud', [nextBox, el('div', 'm3-spacer'), close]), this.banner, this.msg, this.safeProbe]);
    document.body.appendChild(this.root);
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', this.moveHandler);
    window.addEventListener('pointerup', this.upHandler);
    window.addEventListener('pointercancel', this.upHandler);
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __merge: unknown }).__merge = this;

    this.tex = {
      items: ITEMS.map((_, i) => itemTexture(i, RADII[i])),
      white: ITEMS.map((_, i) => itemTexture(i, RADII[i], true)),
      icons: ITEMS.map((_, i) => itemTexture(i, ICON_R)),
      shadows: ITEMS.map((_, i) => itemShadowTexture(i, ICON_R)),
      ring: ringTexture(16),
      sparkle: artTexture(SPARKLE, SPARKLE_PAL),
      glow: glowTexture(64),
      px: pixelTexture(),
      bulb: artTexture(BULB, BULB_PAL),
    };

    // за окном: звёзды и снегопад
    for (let i = 0; i < 10; i++) {
      const s = new Sprite(this.tex.sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.scale.set(0.3 + Math.random() * 0.3);
      this.outside.addChild(s);
      this.stars.push({ s, phase: Math.random() * 10, speed: 0.6 + Math.random() * 1.4 });
    }
    for (let i = 0; i < 46; i++) {
      const s = new Sprite(this.tex.px);
      const big = Math.random() < 0.25;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.9 : 0.5 + Math.random() * 0.4;
      this.outside.addChild(s);
      this.snow.push({ s, vy: big ? 13 + Math.random() * 6 : 7 + Math.random() * 6, vx: Math.random() * 4 - 2, phase: Math.random() * 10 });
    }

    this.warm.texture = this.tex.glow;
    this.warm.anchor.set(0.5);
    this.warm.blendMode = 'add';
    this.warm.tint = 0xffb060;
    this.shadow.texture = this.tex.glow;
    this.shadow.anchor.set(0.5);
    this.shadow.tint = 0x000000;
    this.shadow.alpha = 0.55;

    setTex(this.jarBack, jarBackTexture(this.W, this.H));
    setTex(this.jarFront, jarFrontTexture(this.W, this.H));
    this.jarBack.position.set(-JAR.M - JAR.T, -JAR.M - JAR.LIP);
    this.jarFront.position.copyFrom(this.jarBack.position);
    setTex(this.dash, dashTexture(this.W));
    this.dash.alpha = 0.25;

    for (let i = 0; i < 40; i++) {
      const d = new Sprite(this.tex.px);
      d.anchor.set(0.5);
      d.visible = false;
      this.aimLayer.addChild(d);
      this.guide.push(d);
    }
    this.heldGlow.texture = this.tex.glow;
    this.heldGlow.anchor.set(0.5);
    this.heldGlow.blendMode = 'add';
    this.heldGlow.alpha = 0;
    this.held.anchor.set(0.5);
    this.held.visible = false;
    this.aimLayer.addChild(this.heldGlow, this.held);

    this.jarC.addChild(this.jarBack, this.itemLayer, this.dash, this.jarFront, this.aimLayer, this.fxLayer);

    // цепочка предметов на табличке
    ITEMS.forEach((_, i) => {
      const s = new Sprite(this.tex.shadows[i]);
      s.anchor.set(0.5);
      this.plaque.addChild(s);
      this.chain.push({ s, seen: false });
    });
    this.goalStar.texture = this.tex.sparkle;
    this.goalStar.anchor.set(0.5);
    this.goalStar.tint = 0xffe58a;
    this.plaque.addChild(this.goalStar);

    this.world.addChild(this.roomBack, this.outside, this.roomFront, this.garland, this.warm, this.shadow, this.jarC, this.plaque);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);

    this.layout();
    this.cur = randomDrop(Math.random, 0);
    this.next = randomDrop(Math.random, 1);
    this.aimX = this.W / 2;
    this.see(0);
    this.updateNext();
    this.showMessage(
      'Гном: «Эх, молодёжь… Банка волшебная, только не разбей!» Собери в банке снеговика! Веди пальцем над банкой и отпусти — предмет упадёт. Два одинаковых при встрече слипаются в следующий: ' +
        'снежинка → снежок → варежка → шар → колокольчик → подарок → ёлка → снеговик. Только не переполни банку!',
      'Начать!',
      () => {
        this.mode = 'play';
        this.showHeld();
      },
    );
  }

  // ---------- ввод ----------

  private toJarX(clientX: number): number {
    return clientX / this.scale - this.jarC.x;
  }

  private setAim(clientX: number): void {
    if (this.mode !== 'play') return;
    const r = RADII[this.cur];
    this.aimX = clamp(this.toJarX(clientX), r, this.W - r);
  }

  private onDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, .game-msg')) return;
    e.preventDefault();
    if (this.mode !== 'play') return;
    this.aiming = true;
    this.setAim(e.clientX);
  }

  /** Отпустить предмет из руки. */
  private release(): void {
    if (this.mode !== 'play' || !this.ready) return;
    const lvl = this.cur;
    const ball = this.jar.drop(lvl, this.aimX, this.heldY(lvl));
    // чуть подтолкнуть вниз, чтобы не висел
    ball.py -= 0.4;
    this.addItem(ball);
    this.drops++;
    this.ready = false;
    this.held.visible = false;
    this.heldGlow.alpha = 0;
    for (const d of this.guide) d.visible = false;
    sfx.jarDrop();
    this.cur = this.next;
    this.next = randomDrop(Math.random, this.drops + 1);
    this.readyIn = COOLDOWN;
  }

  private heldY(lvl: number): number {
    return -JAR.LIP - 3 - RADII[lvl];
  }

  private showHeld(): void {
    this.ready = true;
    this.held.texture = this.tex.items[this.cur];
    this.held.visible = true;
    this.heldPop = 0;
    const r = RADII[this.cur];
    this.aimX = clamp(this.aimX, r, this.W - r);
    this.updateNext();
  }

  private updateNext(): void {
    const lvl = this.next;
    this.nextImg.src = itemDataUrl(lvl);
    // чуть мельче, чем в банке: слот в шапке фиксированный, крупный шар выступает за него
    this.nextImg.style.width = `${Math.round(itemSize(RADII[lvl]) * this.scale * 0.72)}px`;
    this.nextImg.title = ITEMS[lvl].name;
    this.nextImg.classList.remove('pop');
    void this.nextImg.offsetWidth;
    this.nextImg.classList.add('pop');
  }

  // ---------- предметы ----------

  private addItem(ball: Ball, pop = 1): Item {
    const node = new Container();
    const spr = new Sprite(this.tex.items[ball.lvl]);
    spr.anchor.set(0.5);
    const flash = new Sprite(this.tex.white[ball.lvl]);
    flash.anchor.set(0.5);
    flash.alpha = 0;
    let halo: Sprite | undefined;
    if (ball.lvl === MAX_LEVEL) {
      halo = new Sprite(this.tex.glow);
      halo.anchor.set(0.5);
      halo.blendMode = 'add';
      halo.tint = 0xfff0c0;
      halo.width = halo.height = RADII[ball.lvl] * 4.4;
      halo.alpha = 0;
      node.addChild(halo);
    }
    node.addChild(spr, flash);
    node.position.set(ball.x, ball.y);
    this.itemLayer.addChild(node);
    const it: Item = { ball, node, spr, flash, halo, tilt: 0, tiltV: 0, sq: 0, sqV: 0, pop, lastHit: 0 };
    this.items.set(ball.id, it);
    return it;
  }

  private removeItem(ball: Ball, toX: number, toY: number): void {
    const it = this.items.get(ball.id);
    if (!it) return;
    this.items.delete(ball.id);
    const { node } = it;
    const x0 = node.x;
    const y0 = node.y;
    // втягивается в точку слияния
    void this.anim(
      90,
      (k) => {
        node.position.set(x0 + (toX - x0) * k, y0 + (toY - y0) * k);
        node.scale.set(1 - 0.35 * k);
        it.flash.alpha = k;
      },
      (k) => k,
    ).then(() => node.destroy({ children: true }));
  }

  /** Отметить предмет на табличке: впервые — силуэт становится цветным, с искрами и надписью. */
  private see(lvl: number): void {
    const c = this.chain[lvl];
    if (c.seen) return;
    c.seen = true;
    c.s.texture = this.tex.icons[lvl];
    if (lvl === 0) return;
    void this.anim(420, (k) => c.s.scale.set(1 + 0.8 * Math.sin(Math.PI * k)), easeOutCubic);
    for (let i = 0; i < 4; i++) this.spark(this.plaque.x + c.s.x + rnd(-6, 6), this.plaque.y + c.s.y + rnd(-6, 6), ITEMS[lvl].tint, 0.7, -i * 0.06, this.world);
    if (lvl >= 2 && lvl < MAX_LEVEL) this.showBanner(`Новое: ${ITEMS[lvl].name.toLowerCase()}!`, 1600);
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

    if (this.mode === 'play' || this.mode === 'win') this.physics(dt);
    this.drawItems(dt);
    this.drawAim(dt);
    this.drawRoom(dt);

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

    // тряска от крупных слияний
    if (this.shake > 0.01) {
      this.shake *= Math.pow(0.002, dt);
      this.world.position.set(Math.round(rnd(-1, 1) * this.shake) * this.scale, Math.round(rnd(-1, 1) * this.shake) * this.scale);
    } else if (this.world.x || this.world.y) this.world.position.set(0, 0);
  }

  private physics(dt: number): void {
    if (import.meta.env.DEV && this.botOn) this.botStep(dt);
    if (this.mode === 'play' && !this.ready) {
      this.readyIn -= dt;
      if (this.readyIn <= 0) this.showHeld();
    }
    const events = this.jar.step(dt);
    for (const e of events) this.merged(e.a, e.b, e.into);

    // удары: звук и сплющивание
    for (const it of this.items.values()) {
      const b = it.ball;
      if (b.hit < 0.5) continue;
      const v = Math.min(1, b.hit / 2.2);
      it.sqV -= v * 9;
      if (this.time - it.lastHit > 0.18 && this.time - this.landSoundAt > 0.06) {
        it.lastHit = this.landSoundAt = this.time;
        sfx.jarLand(b.lvl / MAX_LEVEL, v);
      }
    }

    if (this.mode !== 'play') return;
    const danger = this.jar.danger();
    if (danger > 0.2) {
      this.warnIn -= dt;
      if (this.warnIn <= 0) {
        sfx.jarWarn();
        this.warnIn = 0.55 - danger * 0.35;
      }
    } else this.warnIn = 0;
    if (danger >= 1) void this.lose();
  }

  private merged(a: Ball, b: Ball, into: Ball): void {
    this.removeItem(a, into.x, into.y);
    this.removeItem(b, into.x, into.y);
    const it = this.addItem(into, 0);
    it.flash.alpha = 1;
    const lvl = into.lvl;
    this.best = Math.max(this.best, lvl);
    sfx.jarMerge(lvl);
    this.burst(into.x, into.y, lvl);
    this.see(lvl);
    if (lvl === MAX_LEVEL && this.mode === 'play') void this.win(it);
  }

  /** Вспышка слияния: кольцо, свечение, разлёт пикселей цветов предмета, искры, тряска. */
  private burst(x: number, y: number, lvl: number): void {
    const def = ITEMS[lvl];
    const r = RADII[lvl];
    const ring = new Sprite(this.tex.ring);
    ring.anchor.set(0.5);
    ring.blendMode = 'add';
    ring.tint = def.tint;
    ring.position.set(x, y);
    this.fxLayer.addChild(ring);
    this.fx.push({ s: ring, life: 0, max: 0.38, vx: 0, vy: 0, base: r / 16, grow: 1.1, fade: true });
    const glow = new Sprite(this.tex.glow);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = def.tint;
    glow.position.set(x, y);
    this.fxLayer.addChild(glow);
    this.fx.push({ s: glow, life: 0, max: 0.35, vx: 0, vy: 0, base: (r * 4) / 64, grow: 0.4, fade: true });
    const n = 10 + lvl * 4;
    for (let i = 0; i < n; i++) {
      const s = new Sprite(this.tex.px);
      s.anchor.set(0.5);
      const big = Math.random() < 0.3;
      s.width = s.height = big ? 2 : 1;
      s.tint = Math.random() < 0.25 ? 0xffffff : Math.random() < 0.5 ? def.tint : def.tint2;
      const a = Math.random() * Math.PI * 2;
      const sp = (40 + Math.random() * 70) * (1 + lvl * 0.12);
      s.position.set(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6);
      this.fxLayer.addChild(s);
      this.fx.push({ s, life: 0, max: 0.45 + Math.random() * 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, g: 220, fade: true });
    }
    for (let i = 0; i < 2 + Math.floor(lvl / 2); i++) this.spark(x + rnd(-r, r) * 0.8, y + rnd(-r, r) * 0.8, i % 2 ? 0xffffff : def.tint, 0.6 + lvl * 0.08, -i * 0.05);
    if (lvl >= 4) this.shake = Math.max(this.shake, 0.8 + (lvl - 4) * 0.6);
  }

  private drawItems(dt: number): void {
    const danger = this.mode === 'play' ? this.jar.danger() : 0;
    for (const it of this.items.values()) {
      const b = it.ball;
      const R = RADII[b.lvl];
      it.node.position.set(b.x, b.y);
      // скорость в px/с: по ней наклон (или вращение у круглых)
      const vx = (b.x - b.px) * 240;
      if (b.lvl <= 1) {
        if (b.touching) it.spr.rotation += ((vx * dt) / R) * 0.9;
      } else {
        const target = b.touching ? clamp(vx / 260, -0.28, 0.28) : clamp(vx / 500, -0.12, 0.12);
        it.tiltV += ((target - it.tilt) * 140 - it.tiltV * 12) * dt;
        it.tilt += it.tiltV * dt;
        it.node.rotation = it.tilt;
      }
      // сплющивание пружинкой
      it.sqV += (-it.sq * 260 - it.sqV * 14) * dt;
      it.sq = clamp(it.sq + it.sqV * dt, -0.22, 0.22);
      if (it.pop < 1) it.pop = Math.min(1, it.pop + dt / 0.32);
      const pop = it.pop < 1 ? 0.55 + 0.45 * easeOutBack(it.pop) : 1;
      const grow = b.r / R;
      const s = pop * Math.max(grow, 0.55);
      it.spr.scale.set(s * (1 - it.sq * 0.6), s * (1 + it.sq));
      it.spr.y = (-it.sq * R) / 2;
      it.flash.scale.copyFrom(it.spr.scale);
      it.flash.rotation = it.spr.rotation;
      it.flash.y = it.spr.y;
      if (it.flash.alpha > 0) it.flash.alpha = Math.max(0, it.flash.alpha - dt * 4);
      // торчит над краем — мигает красным
      it.spr.tint = danger > 0 && b.above > 0 && Math.sin(this.time * 18) > 0 ? 0xff9a9a : 0xffffff;
      if (it.halo) {
        it.halo.alpha = Math.min(0.55, it.halo.alpha + dt * 0.8) * (0.85 + 0.15 * Math.sin(this.time * 3));
        it.halo.rotation = -it.node.rotation;
      }
    }
    // пунктир края: спокойный — белёсый, тревога — красный и пульсирует
    if (danger > 0) {
      this.dash.tint = 0xff5a64;
      this.dash.alpha = 0.45 + 0.5 * Math.abs(Math.sin(this.time * (6 + danger * 10)));
    } else {
      this.dash.tint = 0xffffff;
      this.dash.alpha = 0.22 + 0.06 * Math.sin(this.time * 2);
    }
  }

  /** Предмет в руке и пунктир, куда он упадёт. */
  private drawAim(dt: number): void {
    const show = this.mode === 'play' && this.ready;
    if (!show) {
      this.held.visible = false;
      for (const d of this.guide) d.visible = false;
      return;
    }
    const lvl = this.cur;
    const r = RADII[lvl];
    const hy = this.heldY(lvl);
    // плавно догоняет палец
    const hx = this.held.visible ? this.held.x + (this.aimX - this.held.x) * Math.min(1, dt * 30) : this.aimX;
    this.held.visible = true;
    if (this.heldPop < 1) this.heldPop = Math.min(1, this.heldPop + dt / 0.25);
    this.held.scale.set(0.3 + 0.7 * easeOutBack(this.heldPop));
    this.held.position.set(Math.round(hx), Math.round(hy + Math.sin(this.time * 3) * 0.8));
    this.held.rotation = Math.sin(this.time * 2.2) * 0.05;
    this.heldGlow.position.copyFrom(this.held.position);
    this.heldGlow.width = this.heldGlow.height = r * 4;
    this.heldGlow.tint = ITEMS[lvl].tint;
    this.heldGlow.alpha = 0.16 + 0.05 * Math.sin(this.time * 4);
    const land = this.jar.landing(hx, r);
    const y0 = hy + r + 3;
    const y1 = land.y + r - 1;
    let i = 0;
    const off = (this.time * 14) % 5;
    for (let y = y0 + off; y < y1 && i < this.guide.length; y += 5) {
      const d = this.guide[i++];
      d.visible = true;
      d.position.set(Math.round(hx), Math.round(y));
      d.height = 2;
      d.alpha = 0.6 * Math.min(1, (y1 - y) / 10);
      d.tint = land.on && land.on.lvl === lvl ? 0xffe58a : 0xffffff;
    }
    for (; i < this.guide.length; i++) this.guide[i].visible = false;
  }

  private drawRoom(dt: number): void {
    // огоньки гирлянды бегут волной
    for (const b of this.bulbs) {
      const on = 0.55 + 0.45 * Math.sin(this.time * 2.4 - b.phase);
      b.s.alpha = 0.55 + 0.45 * on;
      b.glow.alpha = 0.32 * on * on;
    }
    this.warm.alpha = 0.16 + 0.03 * Math.sin(this.time * 1.7) + 0.015 * Math.sin(this.time * 5.3);
    for (const f of this.snow) {
      f.s.y += f.vy * dt;
      f.s.x += (f.vx + Math.sin(this.time * 0.8 + f.phase) * 3) * dt;
      if (f.s.y > this.geo.sillY) {
        f.s.y = this.geo.win.y;
        f.s.x = this.geo.win.x + Math.random() * this.geo.win.w;
      }
      if (f.s.x < this.geo.win.x) f.s.x = this.geo.win.x + this.geo.win.w;
      if (f.s.x > this.geo.win.x + this.geo.win.w) f.s.x = this.geo.win.x;
    }
    for (const st of this.stars) st.s.alpha = Math.max(0, Math.sin(this.time * st.speed + st.phase)) * 0.9;
    this.goalStar.alpha = 0.5 + 0.5 * Math.sin(this.time * 3);
    this.goalStar.rotation += dt;

    this.sparkleIn -= dt;
    if (this.sparkleIn <= 0) {
      this.sparkleIn = 0.35 + Math.random() * 0.5;
      // искорка на случайном предмете в банке
      const list = [...this.items.values()];
      if (list.length) {
        const it = list[Math.floor(Math.random() * list.length)];
        const R = RADII[it.ball.lvl];
        this.spark(it.ball.x - R * 0.4 + rnd(-1, 1), it.ball.y - R * 0.45 + rnd(-1, 1), 0xffffff, 0.45);
      }
    }
  }

  // ---------- конец игры ----------

  private async win(it: Item): Promise<void> {
    this.mode = 'win';
    this.root.classList.add('mg-end');
    this.aiming = false;
    this.ready = false;
    this.botOn = false;
    this.hideBanner();
    await this.anim(350, () => {});
    if (this.closed) return;
    sfx.fanfare();
    this.showBanner('Снеговик готов!');
    // снегопад из снежинок и искр над банкой
    for (let i = 0; i < 46; i++) {
      const s = new Sprite(i % 3 ? this.tex.icons[0] : this.tex.sparkle);
      s.anchor.set(0.5);
      if (i % 3 === 0) {
        s.blendMode = 'add';
        s.tint = [0xffe58a, 0xff8fd0, 0x6cc8ff][i % 3 === 0 ? (i / 3) % 3 : 0];
      }
      s.position.set(rnd(0, this.W), -JAR.LIP - rnd(10, 60));
      s.visible = false;
      this.fxLayer.addChild(s);
      this.fx.push({ s, life: -i * 0.04, max: 2.2, vx: rnd(-12, 12), vy: rnd(10, 40), g: 30, spin: rnd(-3, 3), fade: true, base: 1 });
    }
    for (let i = 0; i < 14; i++) this.spark(it.ball.x + rnd(-1, 1) * 30, it.ball.y + rnd(-1, 1) * 30, i % 2 ? 0xffffff : 0xffe58a, 1.1, -i * 0.07);
    await this.anim(2400, () => {});
    if (this.closed) return;
    this.hideBanner();
    this.showMessage(
      `Снеговик слеплен! Гном хмыкнул: «Хм… недурно. Почти как у меня». Бросков: ${this.drops}.`,
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
      true,
    );
  }

  private async lose(): Promise<void> {
    this.mode = 'over';
    this.root.classList.add('mg-end');
    this.aiming = false;
    this.ready = false;
    this.botOn = false;
    sfx.lose();
    this.showBanner('Банка переполнилась!');
    // всё в банке мигает
    await this.anim(1300, (k) => {
      for (const it of this.items.values()) it.spr.tint = Math.sin(k * Math.PI * 7) > 0 ? 0xff9a9a : 0xffffff;
    });
    if (this.closed) return;
    this.hideBanner();
    const name = ITEMS[this.best].acc;
    this.showMessage(
      this.best >= 2 ? `Ой, банка переполнилась! Зато ты уже собрала ${name}. Гном ворчит: «Эх, торопыга… Ещё раз, по науке!»` : 'Ой, банка переполнилась! Гном ворчит: «Эх, торопыга… Ещё раз, по науке!»',
      'Ещё раз',
      () => void this.restart(),
    );
  }

  /** Вытряхнуть банку: предметы лопаются по одному сверху вниз — и всё сначала. */
  private async restart(): Promise<void> {
    const list = [...this.items.values()].sort((a, b) => a.ball.y - b.ball.y);
    const step = Math.min(70, 900 / Math.max(1, list.length));
    await Promise.all(
      list.map((it, i) =>
        this.anim(i * step, () => {}).then(() => {
          if (this.closed) return;
          if (i % 2 === 0) sfx.poof();
          this.burst(it.ball.x, it.ball.y, it.ball.lvl === MAX_LEVEL ? 0 : Math.min(it.ball.lvl, 3));
          this.items.delete(it.ball.id);
          it.node.destroy({ children: true });
        }),
      ),
    );
    if (this.closed) return;
    this.shake = 0;
    this.jar.balls = [];
    this.items.clear();
    this.drops = 0;
    this.best = 0;
    this.cur = randomDrop(Math.random, 0);
    this.next = randomDrop(Math.random, 1);
    this.mode = 'play';
    this.root.classList.remove('mg-end');
    this.showHeld();
  }

  // ---------- раскладка ----------

  private geo: RoomGeo = { win: { x: 0, y: 0, w: 0, h: 0 }, sillY: 0, transomY: 0 };

  private layout(): void {
    if (this.closed) return;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const hudBottom = this.root.querySelector('.game-hud')!.getBoundingClientRect().bottom + 4;
    const safeB = this.safeProbe.getBoundingClientRect().height;
    const needH = DROP_ZONE + this.H + JAR.BASE + SILL + 4 + PLAQUE_H + 4;
    const needW = this.W + 2 * JAR.T + 12;
    this.scale = Math.min(sw / needW, (sh - hudBottom - safeB - 4) / needH);
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    const plaqueY = Math.round(this.gh - safeB / this.scale - 4 - PLAQUE_H);
    const sillY = plaqueY - 4 - SILL;
    const floor = sillY - JAR.BASE;
    const top = floor - this.H;
    const jx = Math.round((this.gw - this.W) / 2);
    this.jarC.position.set(jx, top);

    const hudArt = hudBottom / this.scale;
    const winY = Math.max(1, Math.round(Math.min(hudArt - 6, top - DROP_ZONE - 8)));
    const transomY = Math.round(winY + Math.max(12, (top - JAR.LIP - winY) * 0.42));
    this.geo = { win: { x: 2, y: winY, w: this.gw - 4, h: sillY - winY }, sillY, transomY };
    setTex(this.roomBack, roomTexture(this.gw, this.gh, this.geo, 'back'));
    setTex(this.roomFront, roomTexture(this.gw, this.gh, this.geo, 'front'));
    const g = this.geo.win;
    for (const st of this.stars) st.s.position.set(g.x + 6 + Math.random() * (g.w - 12), g.y + 6 + Math.random() * (g.h * 0.4));
    for (const f of this.snow) f.s.position.set(g.x + Math.random() * g.w, g.y + Math.random() * g.h);

    this.warm.position.set(this.gw / 2, sillY);
    this.warm.width = this.gw * 1.6;
    this.warm.height = 90;
    this.shadow.position.set(this.gw / 2, sillY + 1);
    this.shadow.width = this.W + 30;
    this.shadow.height = 8;

    this.buildGarland(g.x + 5, g.y + 5, g.w - 10);

    const pw = ITEMS.length * ICON_STEP + 6;
    setTex(this.plaque, plaqueTexture(pw, PLAQUE_H));
    this.plaque.position.set(Math.round((this.gw - pw) / 2), plaqueY);
    this.chain.forEach((c, i) => c.s.position.set(3 + ICON_STEP / 2 + i * ICON_STEP, PLAQUE_H / 2));
    this.goalStar.position.set(3 + ICON_STEP / 2 + MAX_LEVEL * ICON_STEP + 5, 3);

    this.banner.style.bottom = `${(this.gh - plaqueY + 6) * this.scale}px`;
    this.updateNext();
  }

  /** Гирлянда: провод провисает дугами между гвоздиками, на нём лампочки. */
  private buildGarland(x0: number, y0: number, w: number): void {
    for (const b of this.bulbs) {
      b.s.destroy();
      b.glow.destroy();
    }
    this.bulbs = [];
    this.garland.removeChildren().forEach((c) => c.destroy());
    const arcs = 3;
    const span = w / arcs;
    const sag = (x: number) => {
      const u = ((x - x0) % span) / span;
      return y0 + Math.sin(u * Math.PI) * 5;
    };
    for (let x = x0; x <= x0 + w; x++) {
      const d = new Sprite(this.tex.px);
      d.tint = 0x1d2a1d;
      d.position.set(Math.round(x), Math.round(sag(x)));
      this.garland.addChild(d);
    }
    let i = 0;
    for (let x = x0 + 4; x < x0 + w - 2; x += 7) {
      const tint = BULB_TINTS[i % BULB_TINTS.length];
      const glow = new Sprite(this.tex.glow);
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.tint = tint;
      glow.width = glow.height = 16;
      const s = new Sprite(this.tex.bulb);
      s.anchor.set(0.5, 0);
      s.tint = tint;
      const y = Math.round(sag(x));
      s.position.set(Math.round(x), y);
      glow.position.set(Math.round(x), y + 3);
      this.garland.addChild(glow, s);
      this.bulbs.push({ s, glow, phase: i * 0.9, tint });
      i++;
    }
  }

  // ---------- мелочи ----------

  private spark(x: number, y: number, tint: number, base = 1, delay = 0, layer?: Container): void {
    const s = new Sprite(this.tex.sparkle);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.tint = tint;
    s.position.set(Math.round(x), Math.round(y));
    s.scale.set(0);
    s.visible = delay >= 0;
    (layer ?? this.fxLayer).addChild(s);
    this.fx.push({ s, life: delay, max: 0.7, vx: 0, vy: -6, base, pulse: true, spin: 2 });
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

  /** low — карточка внизу без затемнения, чтобы было видно снеговика. */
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
      this.done(won);
    }, 250);
  }

  // ---------- для проверки в превью (только dev) ----------

  /** Автоигрок: кидает к такому же предмету, иначе пониже. window.__merge.bot(true) */
  bot(on = true): void {
    this.botOn = on;
  }

  private botStep(dt: number): void {
    if (this.mode !== 'play' || !this.ready) return;
    this.botIn -= dt;
    if (this.botIn > 0) return;
    this.botIn = 0.25;
    const lvl = this.cur;
    const r = RADII[lvl];
    let best = this.W / 2;
    let bestScore = -Infinity;
    for (let i = 0; i <= 24; i++) {
      const x = r + ((this.W - 2 * r) * i) / 24;
      const { y, on } = this.jar.landing(x, r);
      let score = y;
      if (on && on.lvl === lvl) score += 1000;
      else if (on && on.lvl < lvl) score -= 12 * (lvl - on.lvl);
      if (score > bestScore) {
        bestScore = score;
        best = x;
      }
    }
    this.aimX = best;
    this.held.x = best;
    this.release();
  }

  /** Бросить предмет уровня lvl в точку x банки (для проверки слияний). */
  spawn(lvl: number, x: number): void {
    this.addItem(this.jar.drop(lvl, x, this.heldY(lvl)));
  }
}

const dataUrls = new Map<number, string>();
function itemDataUrl(lvl: number): string {
  let u = dataUrls.get(lvl);
  if (!u) {
    u = artDataUrl(itemRows(lvl, RADII[lvl]), ITEMS[lvl].pal, 4);
    dataUrls.set(lvl, u);
  }
  return u;
}

/** Поменять текстуру спрайта, освободив старую (она у каждого спрайта своя). */
function setTex(s: Sprite, t: Texture): void {
  const old = s.texture;
  s.texture = t;
  if (old && old !== Texture.EMPTY && old !== Texture.WHITE) old.destroy(true);
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function rnd(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

