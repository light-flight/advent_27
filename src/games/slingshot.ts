// Мини-игра «Рогатка»: снеговики-хулиганы стащили у Зайчика морковки и приделали себе вместо носов.
// Оттягиваешь рогатку пальцем (пунктир показывает полёт), отпускаешь — снежок летит, крепости из снега,
// льда и дерева рушатся по-настоящему (matter.js, см. slingshotPhysics.ts). Снеговик упал или его
// пришибло — рассыпается, морковка подлетает и прыгает к Зайчику в корзинку. Три уровня, снежков мало:
// кончились, а снеговики стоят — уровень заново. В конце Зайчик собирает все морковки.
import { Application, Container, Sprite, Texture, type Ticker } from 'pixi.js';
import { easeInOut, easeOutBack, easeOutCubic } from '../anim';
import type { SlingshotParams } from '../days';
import { artDataUrl, artTexture, glowTexture, pixelTexture, subTexture } from '../pixel';
import { RESIDENT_PAL_EXTRA, RESIDENT_PORTRAITS } from '../residentsArt';
import { sfx } from '../sound';
import { PAL } from '../sprites';
import { el } from '../ui/dom';
import { BEAR_PAL_EXTRA } from './bearArt';
import { SPARKLE, SPARKLE_PAL } from './match3Art';
import {
  BALL,
  BASKET_ART,
  basketTexture,
  blockTexture,
  BUNNY_ART,
  bunnyTexture,
  CARROT,
  CHUNK,
  firRows,
  fieldGroundTexture,
  hatTexture,
  SHARD,
  SHARD_PAL,
  SL_PAL,
  SLING_ART,
  slingTexture,
  SNOWMAN_ART,
  snowmanTexture,
  type BunnyPose,
} from './slingshotArt';
import { FIELD_W, GRAVITY, LEVELS, POCKET, PS, PULL_MAX, SLING, SlingWorld, launchVelocity, trajectoryAt, type LevelDef, type Piece, type SimEvent } from './slingshotPhysics';
import { auroraTexture, crossStarTexture, discTexture, hillsTexture, mountainsTexture, puffTexture, skyTexture, SKY_NIGHT } from './voiceSleighArt';

/** Сколько экранных пикселей протянуть пальцем до полного натяжения: длинный жест — точнее прицел. */
const DRAG_FULL = 120;
/** Снег под полем: сколько арт-пикселей земли минимум видно ниже линии, на которой всё стоит. */
const GROUND_MIN = 30;
/** Сколько неба над землёй нужно минимум: дуга снежка и крепость. */
const SKY_MIN = 160;
/** На какой доле высоты экрана земля: ниже — снежный передний план, там удобно тянуть пальцем. */
const GROUND_AT = 0.63;
const BUNNY_X = 14;
const BASKET_X = 64;
const PILE_X = 49;
const BAND_DARK = 0x5a1622;
const BAND_LIGHT = 0x9a2f3c;

/** Реплики Зайчика по ходу игры: тараторит и хорохорится. */
const SAY = {
  start: ['Ну всё, держитесь, сугробы!', 'Ледяной домик? Пф‑ф! Щас растопим!', 'Крепость, значит? Видали мы крепости!'],
  hit: ['Минус один!', 'Бац! Морковка моя!', 'Получи, сугроб!', 'Рассыпался! Ха-ха!', 'Не будешь тырить морковки!', 'Вот так-то, носатый!'],
  double: ['Двоих разом! Видала?!', 'Опа, оптом!'],
  crash: ['Во бабахнуло!', 'Ух, щепки летят!', 'Дзынь! Красота!'],
  miss: ['Мимо… Это я пристреливался!', 'Ветер! Это всё ветер!', 'Ничё-ничё, щас как дам!', 'Эх! Чуть-чуть не хватило!'],
  last: ['Последний снежок! Не подведи!'],
  clear: ['Чисто! Морковки мои!', 'Есть! Всех уложили!'],
};

type View = { p: Piece; s: Sprite; crack: number; flash: number; wob: number; seed: number; hurt: boolean };

type Fx = {
  s: Sprite;
  life: number;
  max: number;
  vx: number;
  vy: number;
  g?: number;
  spin?: number;
  fade?: boolean;
  grow?: number;
  base?: number;
  pulse?: boolean;
  drag?: number;
  /** Не уходить под землю: прыгает по снегу и ложится. */
  floor?: boolean;
};

export function playSlingshot(app: Application, params: SlingshotParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new SlingshotGame(app, params, replay, resolve).start();
  });
}

class SlingshotGame {
  private root: HTMLElement;
  private stepEl: HTMLElement;
  private titleEl: HTMLElement;
  private ballsEl: HTMLElement;
  private banner: HTMLElement;
  private msg: HTMLElement;
  private say: HTMLElement;
  private hint: HTMLElement;
  private safeProbe: HTMLElement;

  private world = new Container();
  private bg = new Container();
  private sky = new Sprite();
  private moon = new Sprite();
  private moonGlow = new Sprite();
  private mountains = new Sprite();
  private hills = new Sprite();
  private aurora: { s: Sprite; phase: number }[] = [];
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private field = new Container();
  private ground = new Sprite();
  private firs = new Container();
  private trail = new Container();
  private bunny = new Sprite();
  private slingBack = new Sprite();
  private slingFront = new Sprite();
  private bandBack = new Container();
  private bandFront = new Container();
  private pocketBall = new Sprite();
  private pieceLayer = new Container();
  private pile = new Container();
  private basketBack = new Sprite();
  private basketFront = new Sprite();
  private basketCarrots = new Container();
  private bouquet = new Container();
  private aimLayer = new Container();
  private dots: Sprite[] = [];
  private dotShadows: Sprite[] = [];
  private fxLayer = new Container();
  private front = new Container();
  private snow: { s: Sprite; vy: number; vx: number; phase: number }[] = [];

  private tex!: {
    px: Texture;
    glow: Texture;
    sparkle: Texture;
    puff: Texture;
    ball: Texture;
    carrot: Texture;
    chunk: Texture;
    shard: Texture;
    hats: Texture[];
  };

  private levels: LevelDef[];
  private extraBalls: number;
  private li = 0;
  private sim!: SlingWorld;
  private views = new Map<number, View>();
  private fx: Fx[] = [];
  private tweens: { t: number; ms: number; fn: (k: number) => void; ease: (t: number) => number; resolve: () => void }[] = [];

  private scale = 2;
  private gw = 0;
  private gh = 0;
  private mode: 'intro' | 'aim' | 'flying' | 'busy' | 'over' | 'win' = 'intro';
  private closed = false;
  private time = 0;
  private shake = 0;

  /** Снежков истрачено на уровне, снежок в кармашке, морковки: всего и сколько было до уровня. */
  private used = 0;
  private loaded = false;
  private carrots = 0;
  private carrotsBefore = 0;
  private carrotsFlying = 0;
  private killsThisShot = 0;
  private breaksThisShot = 0;

  private aiming = false;
  private downX = 0;
  private downY = 0;
  private pull = { x: 0, y: 0 };
  /** Кармашек: где он сейчас и его скорость (пружинит после выстрела). */
  private pocket = { x: SLING.x, y: SLING.y, vx: 0, vy: 0 };
  private lastPullSound = 0;
  private everShot = false;
  private trailIn = 0;

  private pose: BunnyPose = 'idle';
  private poseUntil = 0;
  private blinkIn = 2;
  private bunnyX = BUNNY_X;
  private bunnyHop = 0;
  private sayTimer = 0;
  private soundAt: Record<string, number> = {};
  private bannerTimer = 0;

  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') this.finish(false);
  };
  private resizeHandler = () => this.layout();
  private moveHandler = (e: PointerEvent) => this.onMove(e);
  private upHandler = () => this.onUp();
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    params: SlingshotParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const n = Math.max(1, Math.min(LEVELS.length, Math.round(params.levels ?? LEVELS.length)));
    this.levels = LEVELS.slice(0, n);
    this.extraBalls = Math.max(0, Math.round(params.extraBalls ?? 0));
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    const face = el('img', 'sl-face');
    face.src = artDataUrl(RESIDENT_PORTRAITS.bunny, { ...PAL, ...BEAR_PAL_EXTRA, ...RESIDENT_PAL_EXTRA }, 4);
    this.stepEl = el('span', 'sl-step');
    this.titleEl = el('b', 'sl-title');
    this.ballsEl = el('div', 'sl-balls');
    this.banner = el('div', 'game-banner');
    this.msg = el('div', 'game-msg');
    this.say = el('div', 'sl-say');
    this.hint = el('div', 'sl-hint', [el('span', 'sl-hint-arrow', ['↙']), el('span', '', ['Тяни пальцем назад — и отпускай!'])]);
    this.safeProbe = el('div', 'mg-safe');
    this.root = el('div', 'game game-sling', [
      el('div', 'game-hud', [face, el('div', 'sl-level', [this.stepEl, this.titleEl]), el('div', 'm3-spacer'), this.ballsEl, close]),
      this.say,
      this.hint,
      this.banner,
      this.msg,
      this.safeProbe,
    ]);
    document.body.appendChild(this.root);
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', this.moveHandler);
    window.addEventListener('pointerup', this.upHandler);
    window.addEventListener('pointercancel', this.upHandler);
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __sling: unknown }).__sling = this;

    this.tex = {
      px: pixelTexture(),
      glow: glowTexture(64),
      sparkle: artTexture(SPARKLE, SPARKLE_PAL),
      puff: puffTexture(),
      ball: artTexture(BALL, SL_PAL),
      carrot: artTexture(CARROT, SL_PAL),
      chunk: artTexture(CHUNK, SL_PAL),
      shard: artTexture(SHARD, SHARD_PAL),
      hats: [0, 1, 2, 3].map((h) => hatTexture(h)),
    };

    // небо: луна, сияние, звёзды, горы, холмы
    this.moon.texture = discTexture(8, { body: '#fff3cf', rim: '#e7d49c', spots: '#eadba8' });
    this.moon.anchor.set(0.5);
    this.moonGlow.texture = this.tex.glow;
    this.moonGlow.anchor.set(0.5);
    this.moonGlow.blendMode = 'add';
    this.moonGlow.tint = 0xfff0c0;
    this.moonGlow.alpha = 0.35;
    const aur = auroraTexture();
    for (let i = 0; i < 48; i++) {
      const s = new Sprite(aur);
      s.anchor.set(0.5, 1);
      s.blendMode = 'add';
      this.aurora.push({ s, phase: i * 0.32 });
    }
    const cross = crossStarTexture();
    for (let i = 0; i < 46; i++) {
      const s = new Sprite(i < 7 ? cross : this.tex.px);
      s.anchor.set(0.5);
      if (i >= 7) s.alpha = 0.6;
      this.stars.push({ s, phase: Math.random() * 10, speed: 0.5 + Math.random() * 1.6 });
    }
    this.mountains.texture = mountainsTexture();
    this.mountains.anchor.set(0.5, 1);
    this.mountains.tint = 0x8d96c8;
    this.hills.texture = hillsTexture();
    this.hills.anchor.set(0.5, 1);
    this.hills.tint = 0xb4bfe6;
    this.bg.addChild(this.sky, this.moonGlow, this.moon, ...this.aurora.map((a) => a.s), ...this.stars.map((s) => s.s), this.mountains, this.hills);

    // поле: ёлочки сзади, земля, рогатка, Зайчик, корзинка, кучка снежков
    for (const [x, h] of [
      [66, 22],
      [72, 15],
      [160, 26],
      [152, 17],
      [-10, 20],
      [172, 14],
    ] as const) {
      const s = new Sprite(artTexture(firRows(h), SL_PAL));
      s.anchor.set(0.5, 1);
      s.position.set(x, 1);
      s.tint = 0x9aa6d8;
      this.firs.addChild(s);
    }
    this.slingBack.texture = slingTexture('back');
    this.slingFront.texture = slingTexture('front');
    for (const s of [this.slingBack, this.slingFront]) s.position.set(SLING.x - 8, -SLING_ART.baseY);
    this.bunny.anchor.set(0.5, 1);
    this.pocketBall.texture = this.tex.ball;
    this.pocketBall.anchor.set(0.5);
    this.pocketBall.visible = false;
    this.basketBack.texture = basketTexture('back');
    this.basketFront.texture = basketTexture('front');
    for (const s of [this.basketBack, this.basketFront]) s.position.set(BASKET_X - BASKET_ART.w / 2, -BASKET_ART.h + 1);
    for (let i = 0; i < 90; i++) {
      const sh = new Sprite(this.tex.px);
      sh.anchor.set(0.5);
      sh.tint = 0x1a1a40;
      sh.visible = false;
      const d = new Sprite(this.tex.px);
      d.anchor.set(0.5);
      d.visible = false;
      this.aimLayer.addChild(sh, d);
      this.dots.push(d);
      this.dotShadows.push(sh);
    }
    this.field.addChild(
      this.firs,
      this.ground,
      this.trail,
      this.pile,
      this.basketBack,
      this.basketCarrots,
      this.basketFront,
      this.bunny,
      this.bouquet,
      this.slingBack,
      this.bandBack,
      this.pieceLayer,
      this.pocketBall,
      this.bandFront,
      this.slingFront,
      this.aimLayer,
      this.fxLayer,
    );

    for (let i = 0; i < 60; i++) {
      const s = new Sprite(this.tex.px);
      const big = Math.random() < 0.25;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.85 : 0.45 + Math.random() * 0.4;
      this.front.addChild(s);
      this.snow.push({ s, vy: big ? 16 + Math.random() * 8 : 8 + Math.random() * 7, vx: Math.random() * 6 - 3, phase: Math.random() * 10 });
    }

    this.world.addChild(this.bg, this.field, this.front);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);

    this.layout();
    this.buildLevel(0, false);
    this.updateHud();
    this.setPose('idle');
    const total = this.totalCarrots();
    this.showMessage(
      `Зайчик: «Эй-эй, слушай сюда! Снеговики-хулиганы стащили мои морковки — ${total} штук! — и приделали себе вместо носов. Во наглость! Ну всё, держитесь, сугробы!» ` +
        'Оттяни рогатку пальцем — пунктир покажет, куда полетит снежок. Отпусти — и бац! Сбей всех снеговиков, а снежков мало — береги.',
      'Огонь!',
      () => void this.beginLevel(),
    );
  }

  private totalCarrots(): number {
    return this.levels.reduce((n, l) => n + l.snowmen.length, 0);
  }

  private get level(): LevelDef {
    return this.levels[this.li];
  }

  private get balls(): number {
    return this.level.balls + this.extraBalls;
  }

  // ---------- уровни ----------

  /** Собрать уровень: физика, спрайты, кучка снежков. pop — постройка «выскакивает» из снега. */
  private buildLevel(li: number, pop: boolean): void {
    this.li = li;
    for (const v of this.views.values()) v.s.destroy();
    this.views.clear();
    this.trail.removeChildren().forEach((c) => c.destroy());
    this.sim = new SlingWorld(this.level);
    this.used = 0;
    this.loaded = false;
    this.pocketBall.visible = false;
    let i = 0;
    const list = [...this.sim.pieces].sort((a, b) => b.body.position.y - a.body.position.y);
    for (const p of list) {
      const v = this.addView(p);
      if (pop) {
        const s = v.s;
        s.scale.set(0);
        const idx = i;
        void this.anim(60 + idx * 55, () => {}).then(() => {
          if (this.closed) return;
          this.puffs(p.body.position.x / PS, p.body.position.y / PS + p.h / 2, 2, 0.6);
          if (idx % 2 === 0) sfx.crunch(0.25);
          return this.anim(260, (k) => s.scale.set(easeOutBack(k)), (t) => t);
        });
      }
      i++;
    }
    this.buildPile();
    this.updateHud();
  }

  private addView(p: Piece): View {
    const s = new Sprite();
    const seed = p.id * 13 + this.li * 101;
    const v: View = { p, s, crack: 0, flash: 0, wob: 0, seed, hurt: false };
    if (p.kind === 'snowman') {
      s.texture = snowmanTexture(p.hat);
      s.anchor.set((SNOWMAN_ART.bodyX + p.w / 2) / SNOWMAN_ART.w, (SNOWMAN_ART.bodyY + p.h / 2) / SNOWMAN_ART.h);
    } else if (p.kind === 'ball') {
      s.texture = this.tex.ball;
      s.anchor.set(0.5);
    } else {
      s.texture = blockTexture(p.m as 'snow', p.w, p.h, 0, seed);
      s.anchor.set(0.5);
    }
    this.pieceLayer.addChild(s);
    this.views.set(p.id, v);
    this.syncView(v);
    return v;
  }

  private syncView(v: View): void {
    const b = v.p.body;
    v.s.position.set(b.position.x / PS, b.position.y / PS);
    v.s.rotation = b.angle + Math.sin(this.time * 40) * v.wob * 0.08;
    v.s.tint = v.flash > 0 ? 0xffd0d0 : 0xffffff;
  }

  private async beginLevel(): Promise<void> {
    this.root.classList.remove('mg-end');
    this.mode = 'busy';
    this.updateHud();
    this.showBanner(`Уровень ${this.li + 1}: ${this.level.title}`, 1500);
    this.speak(SAY.start[Math.min(this.li, SAY.start.length - 1)], 2200);
    this.setPose('cheer', 0.9);
    await this.loadBall();
  }

  /** Снежок из кучки прыгает в кармашек. */
  private async loadBall(): Promise<void> {
    const left = this.balls - this.used;
    if (left <= 0) return;
    const top = this.pile.children[this.pile.children.length - 1] as Sprite | undefined;
    const fromX = top ? top.x : PILE_X;
    const fromY = top ? top.y : -4;
    top?.destroy();
    this.pocketBall.visible = true;
    sfx.crunch(0.2);
    await this.anim(330, (k) => {
      this.pocketBall.position.set(fromX + (this.pocket.x - fromX) * k, fromY + (this.pocket.y - fromY) * k - Math.sin(k * Math.PI) * 16);
      this.pocketBall.rotation = k * 4;
    }, easeInOut);
    if (this.closed) return;
    this.loaded = true;
    this.pocketBall.rotation = 0;
    this.mode = 'aim';
    if (!this.everShot) this.hint.classList.add('show');
    if (left === 1 && this.balls > 1) this.speak(SAY.last[0], 1800);
  }

  private buildPile(): void {
    this.pile.removeChildren().forEach((c) => c.destroy());
    const n = this.balls - this.used - (this.loaded ? 1 : 0);
    // пирамидка: снизу по 3, выше по 2 и 1
    const spots: [number, number][] = [];
    for (let row = 0, left = n; left > 0; row++) {
      const inRow = Math.min(left, Math.max(1, 3 - row));
      for (let k = 0; k < inRow; k++) spots.push([PILE_X + (k - (inRow - 1) / 2) * 6.5, -3.5 - row * 5.5]);
      left -= inRow;
    }
    for (const [x, y] of spots) {
      const s = new Sprite(this.tex.ball);
      s.anchor.set(0.5);
      s.position.set(Math.round(x), Math.round(y));
      this.pile.addChild(s);
    }
  }

  // ---------- ввод ----------

  private onDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, .game-msg')) return;
    e.preventDefault();
    if (this.mode !== 'aim' || !this.loaded) return;
    this.aiming = true;
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.pull = { x: 0, y: 0 };
    this.setPose('aim');
  }

  private onMove(e: PointerEvent): void {
    if (!this.aiming) return;
    let x = ((e.clientX - this.downX) / DRAG_FULL) * PULL_MAX;
    let y = ((e.clientY - this.downY) / DRAG_FULL) * PULL_MAX;
    const len = Math.hypot(x, y);
    if (len > PULL_MAX) {
      x *= PULL_MAX / len;
      y *= PULL_MAX / len;
    }
    const before = Math.hypot(this.pull.x, this.pull.y);
    this.pull = { x, y };
    const now = Math.hypot(x, y);
    if (Math.abs(now - before) > 0.5 && this.time - this.lastPullSound > 0.07 && now > before) {
      this.lastPullSound = this.time;
      sfx.slingPull(now / PULL_MAX);
    }
  }

  private onUp(): void {
    if (!this.aiming) return;
    this.aiming = false;
    const len = Math.hypot(this.pull.x, this.pull.y);
    if (len < 4 || this.mode !== 'aim') {
      // передумала — кармашек отпружинивает назад
      this.pull = { x: 0, y: 0 };
      this.setPose('idle');
      return;
    }
    this.fire();
  }

  /** Выстрел из текущего натяжения. */
  private fire(): void {
    const { vx, vy } = launchVelocity(this.pull.x, this.pull.y);
    const from = { x: SLING.x + this.pull.x * POCKET, y: SLING.y + this.pull.y * POCKET };
    const k = Math.hypot(this.pull.x, this.pull.y) / PULL_MAX;
    const ball = this.sim.launch(vx, vy, from);
    this.addView(ball);
    this.used++;
    this.loaded = false;
    this.pocketBall.visible = false;
    // кармашек летит вперёд и пружинит
    this.pocket.vx = -this.pull.x * POCKET * 30;
    this.pocket.vy = -this.pull.y * POCKET * 30;
    this.pocket.x = from.x;
    this.pocket.y = from.y;
    this.pull = { x: 0, y: 0 };
    this.mode = 'flying';
    this.everShot = true;
    this.hint.classList.remove('show');
    this.killsThisShot = 0;
    this.breaksThisShot = 0;
    this.trail.removeChildren().forEach((c) => c.destroy());
    this.trailIn = 0;
    for (const d of this.dots) d.visible = false;
    for (const d of this.dotShadows) d.visible = false;
    sfx.slingShot(k);
    this.shake = Math.max(this.shake, 0.6 * k);
    this.setPose('cheer', 0.5);
    this.updateHud();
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

    if (this.mode !== 'intro') {
      const events = this.sim.step(dt);
      for (const e of events) this.onEvent(e);
    }
    for (const v of this.views.values()) {
      if (v.flash > 0) v.flash -= dt;
      if (v.wob > 0) v.wob = Math.max(0, v.wob - dt * 3);
      this.syncView(v);
    }
    this.drawSling(dt);
    this.drawAim();
    this.drawTrail(dt);
    this.drawBunny(dt);
    this.drawScenery(dt);
    this.updateFx(dt);

    if (this.mode === 'flying' && !this.sim.ball && this.carrotsFlying === 0 && (this.sim.quietFor > 0.45 || this.sim.sinceShot > 12)) void this.resolveShot();

    if (this.shake > 0.02) {
      this.shake *= Math.pow(0.004, dt);
      this.world.position.set(Math.round((Math.random() * 2 - 1) * this.shake) * this.scale, Math.round((Math.random() * 2 - 1) * this.shake) * this.scale);
    } else if (this.world.x || this.world.y) this.world.position.set(0, 0);
  }

  private onEvent(e: SimEvent): void {
    if (e.k === 'impact') this.onImpact(e.p, e.x, e.y, e.power, e.other);
    else if (e.k === 'break') this.onBreak(e.p);
    else if (e.k === 'snowman') this.onSnowman(e.p);
    else this.onBallGone(e.p);
  }

  private soundOk(key: string, gap: number): boolean {
    if (this.time - (this.soundAt[key] ?? -1) < gap) return false;
    this.soundAt[key] = this.time;
    return true;
  }

  private onImpact(p: Piece, x: number, y: number, power: number, other: Piece | null): void {
    const v = this.views.get(p.id);
    if (p.kind === 'ball') {
      if (power > 0.1) {
        this.puffs(x, y, 2 + Math.round(power * 4), 0.5 + power * 0.6);
        this.pixels(x, y, 4 + Math.round(power * 8), [0xffffff, 0xdfe7fb], 60 + power * 80);
        if (this.soundOk('ball', 0.08)) sfx.crunch(Math.min(1, power * 1.2));
        this.shake = Math.max(this.shake, power * 1.6);
      }
      return;
    }
    if (!v) return;
    if (p.kind === 'snowman') {
      if (power > 0.08) {
        v.wob = Math.min(1, v.wob + power * 2);
        v.flash = 0.12;
        if (!v.hurt && p.hp < p.maxHp - 0.05) {
          v.hurt = true;
          v.s.texture = snowmanTexture(p.hat, true);
        }
        if (this.soundOk('snowman', 0.1)) sfx.crunch(power * 0.8);
      }
      return;
    }
    // блок: трещины по прочности, звук по материалу
    const k = p.hp / p.maxHp;
    const crack = k < 0.4 ? 2 : k < 0.8 ? 1 : 0;
    if (crack !== v.crack && crack > v.crack) {
      v.crack = crack;
      v.s.texture = blockTexture(p.m as 'snow', p.w, p.h, crack, v.seed);
      v.flash = 0.08;
    }
    if (power < 0.07 || (other && other.kind === 'ball' && power < 0.1)) return;
    if (p.m === 'ice') {
      if (this.soundOk('ice', 0.05)) sfx.iceHit(power);
      if (power > 0.25) this.shards(x, y, 2 + Math.round(power * 3), 0, 0);
    } else if (p.m === 'wood') {
      if (this.soundOk('wood', 0.06)) sfx.woodHit(power);
      if (power > 0.3) this.splinters(x, y, 1 + Math.round(power * 3), 0, 0);
    } else if (p.m === 'snow') {
      if (this.soundOk('snow', 0.07)) sfx.crunch(power * 0.7);
      if (power > 0.2) this.puffs(x, y, 1 + Math.round(power * 2), 0.5);
    }
  }

  private onBreak(p: Piece): void {
    const v = this.views.get(p.id);
    this.views.delete(p.id);
    if (!v) return;
    this.breaksThisShot++;
    const x = p.body.position.x / PS;
    const y = p.body.position.y / PS;
    const bv = p.body.velocity;
    const vx = (bv.x * 120) / PS;
    const vy = (bv.y * 120) / PS;
    // блок раскалывается на куски своей же текстуры
    this.fragments(v.s, p.w, p.h, vx, vy, p.m === 'ice' ? 3 : 2);
    v.s.destroy();
    const size = Math.sqrt(p.w * p.h) / 8;
    if (p.m === 'ice') {
      this.shards(x, y, Math.round(8 + size * 6), vx, vy);
      for (let i = 0; i < 3; i++) this.spark(x + rnd(-p.w, p.w) / 2, y + rnd(-p.h, p.h) / 2, i % 2 ? 0xffffff : 0x9fe0ff, 0.6, -i * 0.05);
      if (this.soundOk('iceBreak', 0.07)) sfx.iceBreak();
    } else if (p.m === 'wood') {
      this.splinters(x, y, Math.round(6 + size * 4), vx, vy);
      if (this.soundOk('woodBreak', 0.08)) sfx.woodBreak();
    } else {
      this.puffs(x, y, Math.round(4 + size * 3), 0.9);
      this.pixels(x, y, Math.round(8 + size * 6), [0xffffff, 0xe9effd, 0xc3cfec], 70);
      if (this.soundOk('snowBreak', 0.07)) sfx.snowBreak();
    }
    this.shake = Math.max(this.shake, 0.9 + size * 0.4);
  }

  private onSnowman(p: Piece): void {
    const v = this.views.get(p.id);
    this.views.delete(p.id);
    if (!v) return;
    this.killsThisShot++;
    const b = p.body;
    const x = b.position.x / PS;
    const y = b.position.y / PS;
    const vx = (b.velocity.x * 120) / PS;
    const vy = (b.velocity.y * 120) / PS;
    // снеговик рассыпается на три кома
    const tex = v.s.texture;
    const { w, bodyY } = SNOWMAN_ART;
    const cuts: [number, number][] = [
      [0, bodyY + 6],
      [bodyY + 6, bodyY + 11],
      [bodyY + 11, SNOWMAN_ART.h],
    ];
    cuts.forEach(([y0, y1], i) => {
      const s = new Sprite(subTexture(tex, 0, y0, w, y1 - y0));
      s.anchor.set(0.5);
      const ly = (y0 + y1) / 2 - (SNOWMAN_ART.bodyY + p.h / 2);
      const c = Math.cos(b.angle);
      const sn = Math.sin(b.angle);
      s.position.set(x - ly * sn, y + ly * c);
      s.rotation = b.angle;
      this.fxLayer.addChild(s);
      this.fx.push({ s, life: 0, max: 0.9, vx: vx * 0.5 + rnd(-40, 40) + (i - 1) * 20, vy: vy * 0.3 - 60 - (2 - i) * 30, g: GRAVITY, spin: rnd(-6, 6), fade: true, floor: true, base: 1 });
    });
    v.s.destroy();
    this.puffs(x, y, 7, 1.1);
    this.pixels(x, y, 18, [0xffffff, 0xeef3ff, 0xb9c6e6], 90);
    for (let i = 0; i < 3; i++) {
      const c = new Sprite(this.tex.chunk);
      c.anchor.set(0.5);
      c.position.set(x + rnd(-4, 4), y + rnd(-6, 6));
      this.fxLayer.addChild(c);
      this.fx.push({ s: c, life: 0, max: 1.2, vx: rnd(-70, 70), vy: rnd(-120, -50), g: GRAVITY, spin: rnd(-8, 8), fade: true, floor: true });
    }
    // шапка слетает
    const hat = new Sprite(this.tex.hats[p.hat]);
    hat.anchor.set(0.5, 0.8);
    hat.position.set(x, y - 9);
    this.fxLayer.addChild(hat);
    this.fx.push({ s: hat, life: 0, max: 1.6, vx: rnd(-30, 30) + vx * 0.3, vy: -150, g: GRAVITY, spin: rnd(-9, 9), fade: true, floor: true });
    sfx.snowmanPop();
    this.shake = Math.max(this.shake, 2.2);
    void this.flyCarrot(x - 4, y - 6);
    // Зайчик радуется
    this.setPose('cheer', 1.4);
    this.bunnyHop = 1;
    const left = this.sim.snowmenLeft;
    if (left > 0) this.speak(this.killsThisShot >= 2 ? pick(SAY.double) : pick(SAY.hit), 1600);
  }

  private onBallGone(p: Piece): void {
    const v = this.views.get(p.id);
    this.views.delete(p.id);
    if (!v) return;
    const x = p.body.position.x / PS;
    const y = p.body.position.y / PS;
    v.s.destroy();
    if (x > -10 && x < FIELD_W + 10 && y < 8) {
      this.puffs(x, y, 3, 0.6);
      this.pixels(x, y, 6, [0xffffff, 0xdfe7fb], 50);
    }
  }

  /** Выстрел отыгран: дальше следующий снежок, следующий уровень или переигровка. */
  private async resolveShot(): Promise<void> {
    this.mode = 'busy';
    if (this.sim.snowmenLeft === 0) {
      await this.levelCleared();
      return;
    }
    if (this.killsThisShot === 0) {
      if (this.breaksThisShot >= 2) this.speak(pick(SAY.crash), 1500);
      else this.speak(pick(SAY.miss), 1700);
      if (this.breaksThisShot === 0) this.setPose('sad', 1);
    }
    if (this.used >= this.balls) {
      await this.lose();
      return;
    }
    await this.anim(200, () => {});
    if (this.closed) return;
    await this.loadBall();
  }

  private async levelCleared(): Promise<void> {
    this.mode = 'busy';
    this.root.classList.add('mg-end');
    this.carrotsBefore = this.carrots;
    sfx.goal();
    this.setPose('cheer', 2);
    this.bunnyHop = 1;
    this.speak(pick(SAY.clear), 1800);
    this.showBanner('Чисто!', 1600);
    await this.anim(1700, () => {});
    if (this.closed) return;
    if (this.li >= this.levels.length - 1) {
      await this.win();
      return;
    }
    const next = this.li + 1;
    const lines = [
      `Зайчик: «Видала? Видала?! ${this.carrots} ${plural(this.carrots, 'морковка', 'морковки', 'морковок')} дома! А эти, гляди, ледяной домик себе построили… Думают, спрятались. Ха!»`,
      `Зайчик: «${this.carrots} ${plural(this.carrots, 'морковка', 'морковки', 'морковок')}! Я ж говорил — гроза сугробов! Остались самые наглые — засели в крепости. Ну, держитесь!»`,
    ];
    this.showMessage(lines[Math.min(this.li, lines.length - 1)], next === this.levels.length - 1 ? 'На штурм!' : 'Дальше!', () => {
      this.buildLevel(next, true);
      void this.anim(500, () => {}).then(() => {
        if (!this.closed) void this.beginLevel();
      });
    }, true);
  }

  private async lose(): Promise<void> {
    this.mode = 'over';
    this.root.classList.add('mg-end');
    sfx.lose();
    this.setPose('sad', 99);
    this.showBanner('Снежки кончились!', 1500);
    // уцелевшие снеговики дразнятся: подпрыгивают
    const left = [...this.views.values()].filter((v) => v.p.kind === 'snowman');
    for (const v of left) v.wob = 1;
    await this.anim(1600, () => {
      for (const v of left) if (Math.random() < 0.05) v.wob = 1;
    });
    if (this.closed) return;
    this.showMessage('Зайчик: «Снежки кончились, а эти стоят и ухмыляются… Ну ничё! Щас слеплю новых — и по новой!»', 'Ещё раз', () => {
      // морковки этой попытки снеговики утащили обратно
      this.carrots = this.carrotsBefore;
      this.layoutBasket();
      this.setPose('idle');
      this.buildLevel(this.li, true);
      void this.anim(500, () => {}).then(() => {
        if (!this.closed) void this.beginLevel();
      });
    }, true);
  }

  /** Финал: Зайчик выпрыгивает на поляну, морковки из корзинки летят к нему в охапку. */
  private async win(): Promise<void> {
    this.mode = 'win';
    this.root.classList.add('mg-end');
    this.hideBanner();
    // три прыжка к середине поляны
    const x0 = this.bunnyX;
    const x1 = 86;
    for (let h = 0; h < 3; h++) {
      const a = x0 + ((x1 - x0) * h) / 3;
      const bx = x0 + ((x1 - x0) * (h + 1)) / 3;
      sfx.jump();
      await this.anim(300, (k) => {
        this.bunnyX = a + (bx - a) * k;
        this.bunny.y = -Math.sin(k * Math.PI) * 12;
      }, (t) => t);
      if (this.closed) return;
      this.puffs(this.bunnyX, 0, 2, 0.5);
    }
    this.bunny.y = 0;
    this.setPose('cheer', 99);
    // морковки по одной — веером над головой
    const n = this.basketCarrots.children.length;
    const kids = [...this.basketCarrots.children] as Sprite[];
    await Promise.all(
      kids.map((c, i) =>
        this.anim(i * 140, () => {}).then(async () => {
          if (this.closed) return;
          const from = { x: BASKET_X - BASKET_ART.w / 2 + c.x, y: -BASKET_ART.h + 1 + c.y };
          c.destroy();
          const s = new Sprite(this.tex.carrot);
          s.anchor.set(0, 0.5);
          this.bouquet.addChild(s);
          const ang = -Math.PI / 2 + (n > 1 ? (i / (n - 1) - 0.5) * 1.9 : 0);
          const to = { x: x1 + Math.cos(ang) * 2, y: -19 };
          sfx.carrotIn(i);
          await this.anim(420, (k) => {
            s.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k - Math.sin(k * Math.PI) * 30);
            s.rotation = ang + (1 - k) * 6;
          }, easeInOut);
          if (this.closed) return;
          // кончиком в лапах, ботвой наружу: веер
          s.rotation = ang;
          s.position.set(to.x, to.y);
          this.spark(to.x + Math.cos(ang) * 10, to.y + Math.sin(ang) * 10, 0xffd257, 0.7);
        }),
      ),
    );
    if (this.closed) return;
    sfx.fanfare();
    this.showBanner('Все морковки дома!');
    this.shake = 1.5;
    // салют из искр и конфетти
    for (let i = 0; i < 40; i++) {
      const s = new Sprite(i % 4 === 0 ? this.tex.sparkle : this.tex.px);
      s.anchor.set(0.5);
      if (i % 4 === 0) s.blendMode = 'add';
      else s.width = s.height = 2;
      s.tint = [0xffd257, 0xff5a64, 0x6cc8ff, 0x8af07c, 0xff8fd0][i % 5];
      s.position.set(x1 + rnd(-6, 6), -24);
      s.visible = false;
      this.fxLayer.addChild(s);
      const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05);
      const sp = rnd(70, 170);
      this.fx.push({ s, life: -i * 0.02, max: 1.6 + Math.random(), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 160, spin: rnd(-6, 6), fade: true, drag: 1.2 });
    }
    for (let h = 0; h < 3; h++) {
      await this.anim(380, (k) => (this.bunny.y = -Math.sin(k * Math.PI) * 7), (t) => t);
      if (this.closed) return;
    }
    await this.anim(500, () => {});
    if (this.closed) return;
    this.hideBanner();
    const total = this.totalCarrots();
    this.showMessage(
      `Зайчик: «Все ${total} ${plural(total, 'морковка', 'морковки', 'морковок')} дома! Хрум-хрум! Ты меткая — прям как я! Ну… почти как я. Ладно-ладно, даже лучше!»`,
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
      true,
    );
  }

  // ---------- морковки ----------

  /** Морковка подлетает над рассыпавшимся снеговиком и прыгает в корзинку. */
  private async flyCarrot(x: number, y: number): Promise<void> {
    this.carrotsFlying++;
    const s = new Sprite(this.tex.carrot);
    s.anchor.set(0.5);
    s.position.set(x, y);
    this.fxLayer.addChild(s);
    const glow = new Sprite(this.tex.glow);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = 0xffa040;
    glow.width = glow.height = 18;
    glow.alpha = 0;
    this.fxLayer.addChildAt(glow, 0);
    // подлёт вверх с вращением
    const upY = Math.max(y - 34, -150);
    await this.anim(520, (k) => {
      s.position.set(x, y + (upY - y) * k);
      s.rotation = k * Math.PI * 3;
      glow.position.copyFrom(s.position);
      glow.alpha = 0.6 * k;
    });
    if (this.closed) return;
    this.spark(x, upY, 0xffd257, 0.9);
    const slot = this.carrotSlot(this.carrots);
    const tx = BASKET_X - BASKET_ART.w / 2 + slot.x;
    const ty = -BASKET_ART.h + 1 + slot.y;
    let trailIn = 0;
    await this.anim(
      620,
      (k) => {
        const px = x + (tx - x) * k;
        const py = upY + (ty - upY) * k - Math.sin(k * Math.PI) * 40;
        s.position.set(px, py);
        s.rotation = Math.PI * 3 + (slot.r + Math.PI * 2 - Math.PI * 3) * k;
        glow.position.copyFrom(s.position);
        trailIn -= 1 / 60;
        if (trailIn <= 0) {
          trailIn = 0.04;
          this.pixels(px, py, 1, [0xffd257, 0xff9a3c], 10);
        }
      },
      easeInOut,
    );
    s.destroy();
    glow.destroy();
    this.carrotsFlying--;
    if (this.closed) return;
    this.carrots++;
    this.layoutBasket(true);
    sfx.carrotIn(this.carrots - 1);
    this.spark(tx, ty, 0xffd257, 0.8);
  }

  /** Где в корзинке стоит морковка номер i: торчат ботвой вверх, веером. */
  private carrotSlot(i: number): { x: number; y: number; r: number } {
    const row = i < 5 ? 0 : 1;
    const k = row === 0 ? i : i - 5;
    const inRow = row === 0 ? 5 : 4;
    const x = BASKET_ART.w / 2 + (k - (inRow - 1) / 2) * 2.6;
    return { x, y: row === 0 ? 3 : 1, r: -Math.PI / 2 + (k - (inRow - 1) / 2) * 0.24 + (row ? 0.12 : 0) };
  }

  private layoutBasket(bounce = false): void {
    const kids = this.basketCarrots.children.length;
    for (let i = kids; i < this.carrots; i++) {
      const s = new Sprite(this.tex.carrot);
      s.anchor.set(0.25, 0.5);
      this.basketCarrots.addChild(s);
    }
    while (this.basketCarrots.children.length > this.carrots) this.basketCarrots.children[this.basketCarrots.children.length - 1].destroy();
    this.basketCarrots.position.set(BASKET_X - BASKET_ART.w / 2, -BASKET_ART.h + 1);
    (this.basketCarrots.children as Sprite[]).forEach((s, i) => {
      const slot = this.carrotSlot(i);
      s.position.set(slot.x, slot.y);
      s.rotation = slot.r;
    });
    if (bounce) {
      const parts = [this.basketBack, this.basketFront, this.basketCarrots];
      const ys = parts.map((p) => p.y);
      void this.anim(260, (k) => parts.forEach((p, i) => (p.y = ys[i] + Math.sin(k * Math.PI) * 1.5)), (t) => t).then(() => parts.forEach((p, i) => (p.y = ys[i])));
    }
  }

  // ---------- рисование ----------

  private drawSling(dt: number): void {
    // кармашек: при прицеливании — за пальцем, иначе пружинит к центру
    if (this.aiming) {
      this.pocket.x = SLING.x + this.pull.x * POCKET;
      this.pocket.y = SLING.y + this.pull.y * POCKET;
      this.pocket.vx = this.pocket.vy = 0;
    } else {
      const kx = SLING.x - this.pocket.x;
      const ky = SLING.y - this.pocket.y;
      this.pocket.vx += (kx * 900 - this.pocket.vx * 14) * dt;
      this.pocket.vy += (ky * 900 - this.pocket.vy * 14) * dt;
      this.pocket.x += this.pocket.vx * dt;
      this.pocket.y += this.pocket.vy * dt;
    }
    if (this.loaded && this.pocketBall.visible) {
      this.pocketBall.position.set(Math.round(this.pocket.x), Math.round(this.pocket.y));
      this.pocketBall.rotation = this.aiming ? Math.atan2(this.pull.y, this.pull.x) : 0;
    }
    const [tb, tf] = [SLING_ART.tips[1], SLING_ART.tips[0]];
    const ox = SLING.x - 8;
    const oy = -SLING_ART.baseY;
    this.band(this.bandBack, ox + tb[0], oy + tb[1], this.pocket.x + 2.5, this.pocket.y);
    this.band(this.bandFront, ox + tf[0], oy + tf[1], this.pocket.x - 2.5, this.pocket.y);
  }

  /** Резинка: двойная пиксельная линия от рога к кармашку. */
  private band(layer: Container, x0: number, y0: number, x1: number, y1: number): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    while (layer.children.length < (n + 1) * 2) {
      const s = new Sprite(this.tex.px);
      layer.addChild(s);
    }
    const kids = layer.children as Sprite[];
    let i = 0;
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / n);
      const y = Math.round(y0 + ((y1 - y0) * k) / n);
      const a = kids[i++];
      a.visible = true;
      a.position.set(x, y);
      a.tint = BAND_LIGHT;
      const b = kids[i++];
      b.visible = true;
      b.position.set(x, y + 1);
      b.tint = BAND_DARK;
    }
    for (; i < kids.length; i++) kids[i].visible = false;
  }

  /** Пунктир траектории: от кармашка до первого препятствия или земли. */
  private drawAim(): void {
    const len = Math.hypot(this.pull.x, this.pull.y);
    if (!this.aiming || len < 4) {
      for (const d of this.dots) d.visible = false;
      for (const d of this.dotShadows) d.visible = false;
      return;
    }
    const { vx, vy } = launchVelocity(this.pull.x, this.pull.y);
    const from = { x: SLING.x + this.pull.x * POCKET, y: SLING.y + this.pull.y * POCKET };
    const solids = this.sim.pieces.filter((p) => p.kind !== 'ball');
    const hit = (x: number, y: number) =>
      solids.some((p) => {
        const b = p.body.bounds;
        return x > b.min.x / PS - 2 && x < b.max.x / PS + 2 && y > b.min.y / PS - 2 && y < b.max.y / PS + 2;
      });
    const step = 0.05;
    const shift = (this.time * 1.6) % 1;
    let i = 0;
    let end = false;
    for (let t = step * (0.6 + shift); t < 3 && i < this.dots.length && !end; t += step) {
      const p = trajectoryAt(vx, vy, t, from);
      if (p.y > -1 || p.x > FIELD_W + 20 || p.x < -20) break;
      if (hit(p.x, p.y)) end = true;
      const sh = this.dotShadows[i];
      const d = this.dots[i++];
      d.visible = sh.visible = true;
      d.position.set(Math.round(p.x), Math.round(p.y));
      sh.position.copyFrom(d.position);
      d.width = d.height = 2;
      sh.width = sh.height = 4;
      d.alpha = Math.max(0.4, 1 - t * 0.22);
      sh.alpha = d.alpha * 0.5;
      d.tint = end ? 0xffd257 : 0xffffff;
    }
    for (; i < this.dots.length; i++) this.dots[i].visible = this.dotShadows[i].visible = false;
  }

  /** След прошлого выстрела: серые точки, чтобы было с чем сравнить прицел. */
  private drawTrail(dt: number): void {
    const ball = this.sim.ball;
    if (!ball || this.sim.sinceShot > 4) return;
    this.trailIn -= dt;
    if (this.trailIn > 0) return;
    this.trailIn = 0.035;
    const s = new Sprite(this.tex.px);
    s.anchor.set(0.5);
    s.width = s.height = this.trail.children.length % 2 ? 1 : 2;
    s.alpha = 0.4;
    s.tint = 0xc6d3f0;
    s.position.set(Math.round(ball.body.position.x / PS), Math.round(ball.body.position.y / PS));
    this.trail.addChild(s);
  }

  private setPose(pose: BunnyPose, sec = 0): void {
    this.pose = pose;
    this.poseUntil = sec ? this.time + sec : 0;
  }

  private drawBunny(dt: number): void {
    if (this.poseUntil && this.time > this.poseUntil) {
      this.poseUntil = 0;
      this.pose = this.aiming ? 'aim' : 'idle';
    }
    this.blinkIn -= dt;
    const blink = this.blinkIn < 0.12 && this.pose !== 'sad';
    if (this.blinkIn < 0) this.blinkIn = 1.5 + Math.random() * 3;
    this.bunny.texture = bunnyTexture(this.pose, blink);
    if (this.bunnyHop > 0) {
      this.bunnyHop = Math.max(0, this.bunnyHop - dt * 2.2);
      this.bunny.y = -Math.abs(Math.sin(this.bunnyHop * Math.PI * 2)) * 5;
    } else if (this.mode !== 'win') this.bunny.y = 0;
    const breathe = this.pose === 'idle' ? Math.round(Math.sin(this.time * 2.4) * 0.5 + 0.5) * 0.03 : 0;
    this.bunny.scale.set(1, 1 + breathe);
    this.bunny.x = Math.round(this.bunnyX);
    this.placeSay();
  }

  private drawScenery(dt: number): void {
    for (const st of this.stars) st.s.alpha = 0.25 + Math.max(0, Math.sin(this.time * st.speed + st.phase)) * 0.75;
    for (const a of this.aurora) {
      a.s.alpha = 0.16 + 0.12 * Math.sin(this.time * 0.9 + a.phase) + 0.05 * Math.sin(this.time * 2.3 + a.phase * 2);
      a.s.scale.y = (this.auroraH / 64) * (0.85 + 0.15 * Math.sin(this.time * 0.7 + a.phase * 0.5));
    }
    this.moonGlow.alpha = 0.3 + 0.04 * Math.sin(this.time * 1.3);
    for (const f of this.snow) {
      f.s.y += f.vy * dt;
      f.s.x += (f.vx + Math.sin(this.time * 0.8 + f.phase) * 4) * dt;
      if (f.s.y > this.gh) {
        f.s.y = -2;
        f.s.x = Math.random() * this.gw;
      }
      if (f.s.x < -2) f.s.x = this.gw;
      if (f.s.x > this.gw + 2) f.s.x = 0;
    }
  }

  private updateFx(dt: number): void {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      if (f.life < 0) continue;
      f.s.visible = true;
      const k = f.life / f.max;
      if (f.g) f.vy += f.g * dt;
      if (f.drag) {
        f.vx *= Math.exp(-f.drag * dt);
        f.vy *= Math.exp(-f.drag * dt);
      }
      f.s.x += f.vx * dt;
      f.s.y += f.vy * dt;
      if (f.floor && f.s.y > -1) {
        f.s.y = -1;
        f.vy *= -0.3;
        f.vx *= 0.6;
        if (f.spin) f.spin *= 0.5;
      }
      if (f.pulse) f.s.scale.set((f.base ?? 1) * (0.15 + 0.85 * Math.sin(Math.PI * Math.min(k, 1))));
      else if (f.grow !== undefined) f.s.scale.set((f.base ?? 1) * (1 + f.grow * k));
      if (f.spin) f.s.rotation += f.spin * dt;
      if (f.fade) f.s.alpha = Math.max(0, 1 - k * k);
      if (k >= 1) {
        f.s.destroy();
        this.fx.splice(i, 1);
      }
    }
  }

  // ---------- эффекты ----------

  private room(): boolean {
    return this.fx.length < 420;
  }

  private puffs(x: number, y: number, n: number, size: number): void {
    for (let i = 0; i < n && this.room(); i++) {
      const s = new Sprite(this.tex.puff);
      s.anchor.set(0.5);
      s.tint = i % 3 === 0 ? 0xdfe7fb : 0xffffff;
      s.alpha = 0.9;
      s.position.set(x + rnd(-3, 3), y + rnd(-3, 3));
      this.fxLayer.addChild(s);
      const a = Math.random() * Math.PI * 2;
      const sp = rnd(10, 35) * size;
      this.fx.push({ s, life: 0, max: 0.5 + Math.random() * 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10, base: 0.6 * size + 0.3, grow: 1.4, fade: true, drag: 3 });
    }
  }

  private pixels(x: number, y: number, n: number, tints: number[], speed: number): void {
    for (let i = 0; i < n && this.room(); i++) {
      const s = new Sprite(this.tex.px);
      s.anchor.set(0.5);
      s.width = s.height = Math.random() < 0.3 ? 2 : 1;
      s.tint = tints[i % tints.length];
      s.position.set(x, y);
      this.fxLayer.addChild(s);
      const a = Math.random() * Math.PI * 2;
      const sp = rnd(0.3, 1) * speed;
      this.fx.push({ s, life: 0, max: 0.4 + Math.random() * 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - speed * 0.4, g: GRAVITY * 0.8, fade: true });
    }
  }

  private shards(x: number, y: number, n: number, vx: number, vy: number): void {
    for (let i = 0; i < n && this.room(); i++) {
      const s = new Sprite(this.tex.shard);
      s.anchor.set(0.5);
      s.position.set(x + rnd(-3, 3), y + rnd(-3, 3));
      s.rotation = Math.random() * 6;
      s.scale.set(Math.random() < 0.4 ? 1 : 0.7);
      this.fxLayer.addChild(s);
      const a = Math.random() * Math.PI * 2;
      const sp = rnd(40, 130);
      this.fx.push({ s, life: 0, max: 0.7 + Math.random() * 0.6, vx: vx * 0.4 + Math.cos(a) * sp, vy: vy * 0.4 + Math.sin(a) * sp - 50, g: GRAVITY, spin: rnd(-14, 14), fade: true, floor: true });
    }
  }

  private splinters(x: number, y: number, n: number, vx: number, vy: number): void {
    for (let i = 0; i < n && this.room(); i++) {
      const s = new Sprite(this.tex.px);
      s.anchor.set(0.5);
      s.width = 1;
      s.height = 2 + Math.floor(Math.random() * 3);
      s.tint = [0xb87a40, 0x9a6030, 0xd49a5a][i % 3];
      s.position.set(x + rnd(-3, 3), y + rnd(-2, 2));
      s.rotation = Math.random() * 6;
      this.fxLayer.addChild(s);
      const a = Math.random() * Math.PI * 2;
      const sp = rnd(40, 110);
      this.fx.push({ s, life: 0, max: 0.8 + Math.random() * 0.5, vx: vx * 0.4 + Math.cos(a) * sp, vy: vy * 0.4 + Math.sin(a) * sp - 40, g: GRAVITY, spin: rnd(-12, 12), fade: true, floor: true });
    }
  }

  /** Разломанный блок: куски его текстуры разлетаются и тают. */
  private fragments(src: Sprite, w: number, h: number, vx: number, vy: number, parts: number): void {
    const horiz = w >= h;
    const n = Math.max(2, Math.min(parts, Math.floor((horiz ? w : h) / 4)));
    const c = Math.cos(src.rotation);
    const sn = Math.sin(src.rotation);
    for (let i = 0; i < n && this.room(); i++) {
      const fx = horiz ? Math.floor((w * i) / n) : 0;
      const fy = horiz ? 0 : Math.floor((h * i) / n);
      const fw = horiz ? Math.floor((w * (i + 1)) / n) - fx : w;
      const fh = horiz ? h : Math.floor((h * (i + 1)) / n) - fy;
      const s = new Sprite(subTexture(src.texture, fx, fy, fw, fh));
      s.anchor.set(0.5);
      const lx = fx + fw / 2 - w / 2;
      const ly = fy + fh / 2 - h / 2;
      s.position.set(src.x + lx * c - ly * sn, src.y + lx * sn + ly * c);
      s.rotation = src.rotation;
      this.fxLayer.addChild(s);
      const out = i - (n - 1) / 2;
      this.fx.push({ s, life: 0, max: 0.7 + Math.random() * 0.3, vx: vx * 0.5 + out * 35 * (horiz ? c : -sn) + rnd(-15, 15), vy: vy * 0.5 - 40 + rnd(-20, 10), g: GRAVITY, spin: rnd(-5, 5) + out * 2, fade: true, floor: true });
    }
  }

  private spark(x: number, y: number, tint: number, base = 1, delay = 0): void {
    const s = new Sprite(this.tex.sparkle);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.tint = tint;
    s.position.set(Math.round(x), Math.round(y));
    s.scale.set(0);
    s.visible = delay >= 0;
    this.fxLayer.addChild(s);
    this.fx.push({ s, life: delay, max: 0.7, vx: 0, vy: -6, base, pulse: true, spin: 2 });
  }

  // ---------- интерфейс ----------

  private updateHud(): void {
    this.stepEl.textContent = this.levels.length > 1 ? `Уровень ${this.li + 1} из ${this.levels.length}` : 'Рогатка';
    this.titleEl.textContent = this.level.title;
    const n = this.balls;
    while (this.ballsEl.children.length < n) {
      const img = el('img', 'sl-ball');
      img.src = ballUrl();
      this.ballsEl.appendChild(img);
    }
    while (this.ballsEl.children.length > n) this.ballsEl.lastElementChild!.remove();
    [...this.ballsEl.children].forEach((img, i) => img.classList.toggle('used', i >= n - this.used));
  }

  private speak(text: string, ms: number): void {
    this.say.textContent = text;
    this.say.classList.remove('show');
    void this.say.offsetWidth;
    this.say.classList.add('show');
    clearTimeout(this.sayTimer);
    this.sayTimer = window.setTimeout(() => this.say.classList.remove('show'), ms);
    this.placeSay();
  }

  private placeSay(): void {
    const x = (this.field.x + this.bunnyX + 2) * this.scale;
    const y = (this.field.y + this.bunny.y - BUNNY_ART.h - 1) * this.scale;
    this.say.style.left = `${Math.round(x)}px`;
    this.say.style.top = `${Math.round(y)}px`;
  }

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

  /** low — карточка внизу без затемнения, чтобы было видно Зайчика. */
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

  // ---------- раскладка ----------

  private auroraH = 50;

  private layout(): void {
    if (this.closed) return;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const hudBottom = this.root.querySelector('.game-hud')!.getBoundingClientRect().bottom + 6;
    const safeB = this.safeProbe.getBoundingClientRect().height;
    this.scale = Math.min(sw / FIELD_W, (sh - hudBottom - safeB) / (SKY_MIN + GROUND_MIN));
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);
    const hudArt = hudBottom / this.scale;
    const groundY = Math.round(Math.max(hudArt + SKY_MIN, Math.min(this.gh * GROUND_AT, this.gh - safeB / this.scale - GROUND_MIN)));
    const ox = Math.round((this.gw - FIELD_W) / 2);
    this.field.position.set(ox, groundY);

    setTex(this.sky, skyTexture(SKY_NIGHT, this.gw, this.gh, groundY));
    setTex(this.ground, fieldGroundTexture(this.gw + 8, this.gh - groundY + 8, ox + 4));
    this.ground.position.set(-ox - 4, -6);
    this.hint.style.top = `${Math.round((groundY + (this.gh - groundY) * 0.45) * this.scale)}px`;
    this.moon.position.set(this.gw - 30, Math.max(hudBottom / this.scale + 22, groundY * 0.22));
    this.moonGlow.position.copyFrom(this.moon.position);
    this.moonGlow.width = this.moonGlow.height = 70;
    // сияние волной через всё небо
    this.auroraH = Math.max(30, groundY * 0.22);
    this.aurora.forEach((a, i) => {
      const u = i / (this.aurora.length - 1);
      a.s.width = this.gw / this.aurora.length + 1;
      a.s.position.set(u * this.gw, groundY * 0.42 + Math.sin(u * Math.PI * 2.2 + 0.6) * groundY * 0.07);
    });
    for (const st of this.stars) st.s.position.set(Math.random() * this.gw, 4 + Math.random() * groundY * 0.55);
    this.mountains.position.set(this.gw / 2, groundY - 18);
    this.hills.position.set(this.gw / 2, groundY + 4);
    this.hills.width = Math.max(192, this.gw + 4);
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);
    this.layoutBasket();
    this.placeSay();
    this.banner.style.top = `${Math.round(hudBottom + 8)}px`;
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
    clearTimeout(this.sayTimer);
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

  /** Выстрел под углом a (градусы вверх от горизонта) с силой p (0..1). window.__sling.shoot(40, 0.9) */
  shoot(a: number, p: number): void {
    if (this.mode !== 'aim' || !this.loaded) return;
    const r = (a * Math.PI) / 180;
    this.pull = { x: -Math.cos(r) * PULL_MAX * p, y: Math.sin(r) * PULL_MAX * p };
    this.fire();
  }

  /** Показать прицел, как будто палец тянет рогатку (для скриншота). */
  aim(a: number, p: number): void {
    const r = (a * Math.PI) / 180;
    this.aiming = true;
    this.setPose('aim');
    this.pull = { x: -Math.cos(r) * PULL_MAX * p, y: Math.sin(r) * PULL_MAX * p };
  }
}

let ballDataUrl = '';
function ballUrl(): string {
  if (!ballDataUrl) ballDataUrl = artDataUrl(BALL, SL_PAL, 4);
  return ballDataUrl;
}

/** Поменять текстуру спрайта, освободив старую (она у каждого спрайта своя). */
function setTex(s: Sprite, t: Texture): void {
  const old = s.texture;
  s.texture = t;
  if (old && old !== Texture.EMPTY && old !== Texture.WHITE) old.destroy(true);
}

function rnd(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
