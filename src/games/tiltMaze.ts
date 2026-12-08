// Мини-игра «Лабиринт со снежком»: наклоняешь телефон — снежок катится по заснеженному
// лабиринту, собирает звёздочки и докатывается до домика.
import { Application, Container, Graphics, Sprite, Texture, type Ticker } from 'pixi.js';
import { artDataUrl, artTexture, canvasTexture, glowTexture, pixelTexture, rng } from '../pixel';
import { sfx, snowRoll } from '../sound';
import { el } from '../ui/dom';
import {
  CORNER,
  GROUND,
  HOUSE,
  HOUSE_WINDOWS,
  LANTERN,
  MAZE_FIR,
  MAZE_PAL,
  MAZES,
  STAR,
  STAR_EMPTY,
  TILE,
  cornerFlags,
  driftMask,
  fieldCanvas,
  garlandPoints,
  houseArt,
  isSolid,
  mazeCanvas,
  vignetteCanvas,
  type MazeLevel,
} from './tiltMazeArt';

export type TiltMazeParams = {
  /** Какая карта из MAZES (tiltMazeArt.ts). */
  level: MazeLevel;
  /** Сколько звёздочек надо собрать, чтобы домик открылся. Не больше, чем звёздочек на карте. */
  stars: number;
  /** Ограничение по времени в секундах. Нет — играть сколько угодно. */
  time?: number;
};

/** Разгон при наклоне: ускорение = ACC · sin(угла наклона), арт-пикселей/с². */
const ACC = 560;
/** Наклон больше этого не разгоняет сильнее (градусы). */
const MAX_TILT = 35;
/** Мёртвая зона: от дрожи рук снежок не ползёт (градусы). */
const DEAD_TILT = 1.5;
/** Трение о снег: доля скорости, теряемая за секунду (экспонентой). */
const DAMP = 1.4;
const MAX_V = 200;
/** Отскок от сугроба: какая доля скорости возвращается. */
const BOUNCE = 0.42;
/** Пальцем: на сколько CSS-пикселей отвести палец для полного «наклона» и какой это наклон (sin). */
const JOY_RANGE = 56;
const JOY_TILT = 0.45;
/** Снежок налипает: радиус растёт от R0 до R1, пока прокатится GROW арт-пикселей. */
const R0 = 4.5;
const R1 = 6;
const GROW = 2600;
/** Место над лабиринтом под крышу домика. */
const HOUSE_TOP = 36;

type Star = { x: number; y: number; s: Sprite; glow: Sprite; got: boolean; phase: number };
/** Частица: искра, снежная пыль, дым. g — гравитация вниз, grow — как быстро растёт (арт-пикс/с). */
type Fx = { s: Sprite; vx: number; vy: number; life: number; max: number; drag: number; g?: number; grow?: number; fade?: boolean };
type Glow = { s: Sprite; base: number; speed: number; phase: number; flicker: number };

/** Цвета снежка от тени к блику. */
const BALL_SHADES = [0x8ea0d8, 0xb3c2ec, 0xd3ddf6, 0xebf0fd, 0xf8faff, 0xffffff];
/** Свет падает слева сверху и чуть на зрителя. */
const LIGHT = (() => {
  const v = [-0.45, -0.6, 0.66];
  const l = Math.hypot(...v);
  return v.map((x) => x / l) as [number, number, number];
})();

type DOE = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/** replay — повторная игра по уже пройденному дню: награды в конце не будет. */
export function playTiltMaze(app: Application, params: TiltMazeParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new TiltMazeGame(app, params, replay, resolve).start();
  });
}

class TiltMazeGame {
  private root: HTMLElement;
  private hudEl: HTMLElement;
  private hud: { stars: HTMLElement; fill: HTMLElement | null };
  private msg: HTMLElement;
  private banner: HTMLElement;
  private joyEl: HTMLElement;
  private joyKnob: HTMLElement;
  private probe: HTMLElement;

  private world = new Container();
  private field = new Sprite();
  private vignette = new Sprite();
  private maze = new Container();
  private ground = new Sprite();
  private trail = new Sprite();
  private sparkleLayer = new Container();
  /** Всё, что стоит на снегу, сортируется по Y: ёлки, фонари, домик, звёзды, снежок. */
  private objects = new Container();
  private fxLayer = new Container();
  private glowLayer = new Container();
  private snowLayer = new Container();
  private ball = new Container();
  private ballShadow = new Graphics();
  private ballGfx = new Graphics();
  private house = new Container();
  private houseSprite!: Sprite;
  private houseTex!: { closed: Texture; open: Texture };
  private bulbs: { s: Sprite; g: Sprite; color: number }[] = [];
  private windowGlows: Sprite[] = [];
  private doorGlow!: Sprite;
  private glowTex = glowTexture(64);

  private map: readonly string[];
  private cols: number;
  private rows: number;
  private mask: boolean[][];
  private corners: ReturnType<typeof cornerFlags>[][];
  private start0 = { x: 0, y: 0 };
  private door = { x: 0, y: 0 };
  private trailCanvas!: HTMLCanvasElement;
  private trailCtx!: CanvasRenderingContext2D;
  private trailMark!: Uint8Array;
  private trailDirty = false;

  private stars: Star[] = [];
  private glows: Glow[] = [];
  private fx: Fx[] = [];
  private flakes: { s: Sprite; vy: number; sway: number; phase: number }[] = [];
  private sparkles: { s: Sprite; phase: number; speed: number }[] = [];

  private scale = 2;
  private gw = 180;
  private gh = 320;
  private screenW = 0;
  private screenH = 0;
  private camY = 0;
  private fits = true;

  // снежок
  private bx = 0;
  private by = 0;
  private vx = 0;
  private vy = 0;
  private r = R0;
  private rolled = 0;
  private lastStamp = { x: -99, y: -99 };
  /** Точки-комочки на поверхности снежка (единичная сфера) — по ним видно, как он крутится. */
  private clumps: [number, number, number][] = [];

  // управление
  private tiltOn = false;
  private gotTilt = false;
  private base: { x: number; y: number } | null = null;
  private tiltRaw = { x: 0, y: 0 };
  private tilt = { x: 0, y: 0 };
  private joy: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  private keys = new Set<string>();

  private collected = 0;
  private timeLeft = 0;
  private time = 0;
  private shake = 0;
  private bumpCooldown = 0;
  private lockedCooldown = 0;
  private bannerTimer = 0;
  private smokeTimer = 0;
  private winT = 0;
  private mode: 'intro' | 'play' | 'win' | 'lost' | 'done' = 'intro';
  private roll = snowRoll();

  private tick = (tk: Ticker) => this.update(tk);
  private onOrient = (e: DeviceOrientationEvent) => this.orient(e);
  private keyDown = (e: KeyboardEvent) => {
    if (e.code === 'Escape') return this.finish(false);
    if (e.code.startsWith('Arrow')) {
      e.preventDefault();
      this.keys.add(e.code);
    }
  };
  private keyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private pointerMove = (e: PointerEvent) => {
    if (!this.joy || e.pointerId !== this.joy.id) return;
    this.joy.x = e.clientX;
    this.joy.y = e.clientY;
    this.renderJoy();
  };
  private pointerUp = (e: PointerEvent) => {
    if (!this.joy || e.pointerId !== this.joy.id) return;
    this.joy = null;
    this.joyEl.classList.remove('show');
  };

  constructor(
    private app: Application,
    private params: TiltMazeParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    this.map = MAZES[params.level];
    this.cols = this.map[0].length;
    this.rows = this.map.length;
    this.mask = driftMask(this.map);
    this.corners = this.map.map((row, cy) => [...row].map((_, cx) => cornerFlags(this.map, cx, cy)));

    const starsEl = el('div', 'maze-stars');
    let fill: HTMLElement | null = null;
    const hudItems: HTMLElement[] = [starsEl];
    if (params.time) {
      fill = el('div', 'progress-fill');
      hudItems.push(el('div', 'progress maze-time', [fill]));
    } else hudItems.push(el('div', 'maze-spacer'));
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    hudItems.push(close);
    this.hudEl = el('div', 'game-hud', hudItems);
    this.hud = { stars: starsEl, fill };
    this.msg = el('div', 'game-msg');
    this.banner = el('div', 'game-banner');
    this.joyKnob = el('div', 'maze-joy-knob');
    this.joyEl = el('div', 'maze-joy', [this.joyKnob]);
    this.probe = el('div', 'maze-safe-probe');
    this.root = el('div', 'game game-maze', [this.hudEl, this.joyEl, this.banner, this.msg, this.probe]);
    document.body.appendChild(this.root);
  }

  start(): void {
    // канвас под этим div'ом: палец ловим на оверлее — это запасное управление «джойстиком»
    this.root.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button, .game-msg.show')) return;
      e.preventDefault();
      this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
      this.renderJoy();
      this.joyEl.classList.add('show');
    });
    window.addEventListener('pointermove', this.pointerMove);
    window.addEventListener('pointerup', this.pointerUp);
    window.addEventListener('pointercancel', this.pointerUp);
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    if (import.meta.env.DEV) (window as unknown as { __maze: unknown }).__maze = this;

    this.app.stage.addChild(this.world);
    this.objects.sortableChildren = true;
    this.maze.addChild(this.ground, this.trail, this.sparkleLayer, this.objects, this.fxLayer, this.glowLayer);
    this.world.addChild(this.field, this.maze, this.snowLayer, this.vignette);

    this.ground.texture = canvasTexture(mazeCanvas(this.map, rng(27)));
    this.trailCanvas = document.createElement('canvas');
    this.trailCanvas.width = this.cols * TILE;
    this.trailCanvas.height = this.rows * TILE;
    this.trailCtx = this.trailCanvas.getContext('2d')!;
    this.trailMark = new Uint8Array(this.cols * TILE * this.rows * TILE);
    this.trail.texture = canvasTexture(this.trailCanvas);

    this.buildObjects();

    this.ball.addChild(this.ballShadow, this.ballGfx);
    this.objects.addChild(this.ball);
    const rand = rng(11);
    for (let i = 0; i < 16; i++) {
      // равномерно по сфере (спираль Фибоначчи)
      const y = 1 - ((i + 0.5) / 16) * 2;
      const k = Math.sqrt(1 - y * y);
      const a = i * 2.39996 + rand() * 0.3;
      this.clumps.push([Math.cos(a) * k, y, Math.sin(a) * k]);
    }

    for (let i = 0; i < 70; i++) {
      const s = new Sprite(pixelTexture());
      const big = Math.random() < 0.25;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.9 : 0.55;
      this.snowLayer.addChild(s);
      this.flakes.push({ s, vy: (big ? 22 : 11) + Math.random() * 8, sway: big ? 6 : 3, phase: Math.random() * 10 });
    }

    this.app.ticker.add(this.tick);
    this.layout();
    this.reset();
    const need = this.params.stars;
    this.showMessage(
      `Снеговик: «Мой нос-снежок укатился… Я не тороплю, но без носа как-то неловко». Наклоняй телефон — снежок покатится. Собери ${need} ${plural(need, 'звёздочку', 'звёздочки', 'звёздочек')} и докати его до домика! Можно и пальцем: веди по экрану.`,
      'Поехали!',
      () => {
        this.enableTilt();
        this.mode = 'play';
      },
    );
  }

  /** Ёлки, фонари, домик и звёзды — по карте. */
  private buildObjects(): void {
    const firTex = artTexture(MAZE_FIR, MAZE_PAL);
    const lanternTex = artTexture(LANTERN, MAZE_PAL);
    const starTex = artTexture(STAR, MAZE_PAL);
    this.houseTex = { closed: artTexture(houseArt(false), MAZE_PAL), open: artTexture(houseArt(true), MAZE_PAL) };
    const rand = rng(5);
    this.map.forEach((row, cy) =>
      [...row].forEach((ch, cx) => {
        const x = cx * TILE + TILE / 2;
        const bottom = (cy + 1) * TILE;
        if (ch === 'T') {
          const s = new Sprite(firTex);
          s.anchor.set(0.5, 1);
          s.position.set(x, bottom);
          s.zIndex = bottom;
          this.objects.addChild(s);
        } else if (ch === 'L') {
          const s = new Sprite(lanternTex);
          s.anchor.set(0.5, 1);
          s.position.set(x, bottom - 1);
          s.zIndex = bottom;
          this.objects.addChild(s);
          // тёплое пятно света на снегу и яркий огонёк в стекле
          this.addGlow(x, bottom - 12, 120, 0xff9a3c, 0.38, 1.3, 0.1, false);
          this.addGlow(x, bottom - 16, 60, 0xffa64d, 0.3, 1.3, 0.1);
          this.addGlow(x, bottom - 17, 22, 0xffe7a0, 0.9, 2.1, 0.2);
        } else if (ch === 'S') {
          this.start0 = { x, y: cy * TILE + TILE / 2 };
        } else if (ch === 'H') {
          this.door = { x, y: cy * TILE + TILE / 2 };
          this.buildHouse(x, cy * TILE + 1);
        } else if (ch === '*') {
          const s = new Sprite(starTex);
          s.anchor.set(0.5);
          const glow = this.addGlow(x, cy * TILE + TILE / 2, 34, 0xffd257, 0.5, 2.4, 0.15).s;
          this.objects.addChild(s);
          this.stars.push({ x, y: cy * TILE + TILE / 2, s, glow, got: false, phase: rand() * 10 });
        }
      }),
    );
    // блёстки на тропинках: мерцают в лунном свете
    for (let i = 0; i < 40; i++) {
      let x = 0;
      let y = 0;
      for (let k = 0; k < 30; k++) {
        x = Math.floor(rand() * this.cols * TILE);
        y = Math.floor(rand() * this.rows * TILE);
        if (!this.mask[y][x] || rand() < 0.3) break;
      }
      const s = new Sprite(pixelTexture());
      s.position.set(x, y);
      this.sparkleLayer.addChild(s);
      this.sparkles.push({ s, phase: rand() * 10, speed: 1.5 + rand() * 2 });
    }
  }

  /** Домик стоит над дверью: doorX — середина клетки H, bottom — верх этой клетки. */
  private buildHouse(doorX: number, bottom: number): void {
    this.houseSprite = new Sprite(this.houseTex.closed);
    this.house.addChild(this.houseSprite);
    this.house.position.set(doorX - HOUSE.doorX, bottom - HOUSE.h);
    this.house.zIndex = bottom;
    this.objects.addChild(this.house);
    for (const w of HOUSE_WINDOWS) {
      const p = this.toMaze(w.x, w.y);
      this.addGlow(p.x, p.y + 6, 70, 0xff9a3c, 0.3, 0.9, 0.12, false);
      this.addGlow(p.x, p.y, 40, 0xffa64d, 0.35, 0.9, 0.18);
      this.windowGlows.push(this.addGlow(p.x, p.y, 16, 0xffe7a0, 0.7, 1.7, 0.2).s);
    }
    const d = this.toMaze(HOUSE.doorX, HOUSE.doorY);
    this.doorGlow = this.addGlow(d.x, d.y, 40, 0xffc46b, 0, 3, 0).s;
    const colors = [0xff6b6b, 0xffd257, 0x7ee0ff, 0x7dff9a, 0xff9de2];
    garlandPoints(this.params.stars).forEach((p, i) => {
      const s = new Sprite(pixelTexture());
      s.width = s.height = 2;
      s.position.set(p.x - 1, p.y);
      this.house.addChild(s);
      const color = colors[i % colors.length];
      const q = this.toMaze(p.x, p.y + 1);
      const g = this.addGlow(q.x, q.y, 14, color, 0, 3, 0).s;
      this.bulbs.push({ s, g, color });
    });
  }

  private toMaze(hx: number, hy: number): { x: number; y: number } {
    return { x: this.house.x + hx, y: this.house.y + hy };
  }

  /** Свечение. add — светит «сквозь» (огоньки); без него — тёплый тон ложится на снег и не выгорает в белый. */
  private addGlow(x: number, y: number, size: number, tint: number, base: number, speed: number, flicker: number, add = true): Glow {
    const s = new Sprite(this.glowTex);
    s.anchor.set(0.5);
    if (add) s.blendMode = 'add';
    s.tint = tint;
    s.width = s.height = size;
    s.position.set(x, y);
    s.alpha = base;
    this.glowLayer.addChild(s);
    const g = { s, base, speed, phase: Math.random() * 10, flicker };
    this.glows.push(g);
    return g;
  }

  private layout(): void {
    const sw = (this.screenW = this.app.screen.width);
    const sh = (this.screenH = this.app.screen.height);
    const W = this.cols * TILE;
    const H = this.rows * TILE;
    const top = this.hudEl.getBoundingClientRect().bottom + 6;
    const bottom = this.probe.getBoundingClientRect().height + 10;
    const availH = Math.max(100, sh - top - bottom);
    this.scale = Math.min(sw / (W + 8), availH / (H + HOUSE_TOP));
    // на очень низком экране лабиринт не влезет целиком — тогда камера едет за снежком
    const minScale = Math.min(sw / (W + 8), 1.6);
    this.fits = this.scale >= minScale;
    if (!this.fits) this.scale = minScale;
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    this.field.texture?.destroy(true);
    this.field.texture = canvasTexture(fieldCanvas(this.gw, this.gh, rng(3)));
    this.vignette.texture?.destroy(true);
    this.vignette.texture = new Texture({ source: canvasTexture(vignetteCanvas(this.gw / 2, this.gh / 2)).source });
    this.vignette.texture.source.scaleMode = 'linear';
    this.vignette.width = this.gw;
    this.vignette.height = this.gh;

    const topArt = top / this.scale;
    const availArt = availH / this.scale;
    this.maze.x = Math.round((this.gw - W) / 2);
    this.camY = Math.round(topArt + HOUSE_TOP + Math.max(0, (availArt - H - HOUSE_TOP) / 2));
    this.maze.y = this.camY;
    for (const f of this.flakes) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);
  }

  private reset(): void {
    this.bx = this.start0.x;
    this.by = this.start0.y;
    this.vx = this.vy = 0;
    this.r = R0;
    this.rolled = 0;
    this.lastStamp = { x: -99, y: -99 };
    this.collected = 0;
    this.timeLeft = this.params.time ?? 0;
    this.winT = 0;
    this.ball.visible = true;
    this.ball.scale.set(1);
    this.ball.alpha = 1;
    this.base = null;
    for (const st of this.stars) {
      st.got = false;
      st.s.visible = true;
      st.s.scale.set(1);
      st.glow.visible = true;
    }
    for (const b of this.bulbs) {
      // незажжённая лампочка — тёмное стёклышко, его видно на снегу крыши
      b.s.tint = 0x5a5070;
      b.g.alpha = 0;
    }
    this.houseSprite.texture = this.houseTex.closed;
    this.doorGlow.alpha = 0;
    this.trailCtx.clearRect(0, 0, this.trailCanvas.width, this.trailCanvas.height);
    this.trailMark.fill(0);
    this.trail.texture.source.update();
    this.renderStars();
  }

  // ---------- управление ----------

  /** iPhone спрашивает разрешение на датчик наклона — только по тапу, поэтому зовём из кнопки «Поехали!». */
  private enableTilt(): void {
    if (this.tiltOn) {
      this.base = null;
      return;
    }
    const D = (window as unknown as { DeviceOrientationEvent?: DOE }).DeviceOrientationEvent;
    if (!D) return this.noTilt();
    const listen = () => {
      this.tiltOn = true;
      window.addEventListener('deviceorientation', this.onOrient);
      // датчика может не быть (компьютер) — события тогда не приходят
      setTimeout(() => {
        if (!this.gotTilt && this.mode !== 'done') this.noTilt();
      }, 1500);
    };
    if (typeof D.requestPermission === 'function') {
      D.requestPermission()
        .then((res) => (res === 'granted' ? listen() : this.noTilt()))
        .catch(() => this.noTilt());
    } else listen();
  }

  private noTilt(): void {
    if (this.mode === 'done') return;
    this.showBanner('Веди пальцем по экрану — снежок покатится', 4);
  }

  private orient(e: DeviceOrientationEvent): void {
    if (e.beta === null || e.gamma === null) return;
    this.gotTilt = true;
    // экран может быть повёрнут — переводим наклон в оси экрана
    const angle = screen.orientation?.angle ?? Number((window as unknown as { orientation?: number }).orientation ?? 0);
    let x = e.gamma;
    let y = e.beta;
    if (angle === 90) [x, y] = [e.beta, -e.gamma];
    else if (angle === 270 || angle === -90) [x, y] = [-e.beta, e.gamma];
    else if (angle === 180) [x, y] = [-e.gamma, -e.beta];
    // «ровно» — как она держала телефон, когда нажала «Поехали!»
    if (!this.base) this.base = { x, y };
    this.tiltRaw = { x: x - this.base.x, y: y - this.base.y };
  }

  /** Ускорение от наклона, пальца или стрелок. */
  private input(dt: number): { ax: number; ay: number } {
    if (this.joy) {
      const dx = this.joy.x - this.joy.ox;
      const dy = this.joy.y - this.joy.oy;
      const len = Math.hypot(dx, dy);
      if (len < 4) return { ax: 0, ay: 0 };
      const k = (Math.min(len, JOY_RANGE) / JOY_RANGE) * JOY_TILT * ACC;
      return { ax: (dx / len) * k, ay: (dy / len) * k };
    }
    if (this.keys.size) {
      const kx = (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0);
      const ky = (this.keys.has('ArrowDown') ? 1 : 0) - (this.keys.has('ArrowUp') ? 1 : 0);
      const l = Math.hypot(kx, ky) || 1;
      return { ax: (kx / l) * JOY_TILT * ACC, ay: (ky / l) * JOY_TILT * ACC };
    }
    // сглаживаем дрожь датчика
    const k = Math.min(1, dt * 14);
    this.tilt.x += (this.tiltRaw.x - this.tilt.x) * k;
    this.tilt.y += (this.tiltRaw.y - this.tilt.y) * k;
    const axis = (deg: number) => {
      if (Math.abs(deg) < DEAD_TILT) return 0;
      const d = Math.max(-MAX_TILT, Math.min(MAX_TILT, deg - Math.sign(deg) * DEAD_TILT));
      return Math.sin((d * Math.PI) / 180) * ACC;
    };
    return { ax: axis(this.tilt.x), ay: axis(this.tilt.y) };
  }

  private renderJoy(): void {
    if (!this.joy) return;
    const dx = this.joy.x - this.joy.ox;
    const dy = this.joy.y - this.joy.oy;
    const len = Math.hypot(dx, dy);
    const k = len > JOY_RANGE ? JOY_RANGE / len : 1;
    this.joyEl.style.left = `${this.joy.ox}px`;
    this.joyEl.style.top = `${this.joy.oy}px`;
    this.joyKnob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }

  // ---------- кадр ----------

  private update(tk: Ticker): void {
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    if (this.app.screen.width !== this.screenW || this.app.screen.height !== this.screenH) this.layout();
    this.time += dt;
    this.bumpCooldown -= dt;
    this.lockedCooldown -= dt;
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.banner.classList.remove('show');
    }

    if (this.mode === 'play') this.step(dt);
    else if (this.mode === 'win') this.stepWin(dt);
    const speed = Math.hypot(this.vx, this.vy);
    this.roll.set(this.mode === 'play' ? speed / MAX_V : 0);

    this.renderBall();
    this.renderWorld(dt);
  }

  private step(dt: number): void {
    const { ax, ay } = this.input(dt);
    this.vx += ax * dt;
    this.vy += ay * dt;
    const f = Math.exp(-DAMP * dt);
    this.vx *= f;
    this.vy *= f;
    let speed = Math.hypot(this.vx, this.vy);
    if (speed > MAX_V) {
      this.vx *= MAX_V / speed;
      this.vy *= MAX_V / speed;
      speed = MAX_V;
    }
    // мелкими шажками, чтобы на скорости не проскочить сквозь сугроб
    const n = Math.max(1, Math.ceil((speed * dt) / 1.5));
    let impact = 0;
    let hit: { x: number; y: number; nx: number; ny: number } | null = null;
    for (let i = 0; i < n; i++) {
      const px = this.bx;
      const py = this.by;
      this.bx += (this.vx * dt) / n;
      this.by += (this.vy * dt) / n;
      const c = this.collide();
      if (c && c.impact > impact) {
        impact = c.impact;
        hit = c;
      }
      const ds = Math.hypot(this.bx - px, this.by - py);
      this.rollBall(this.bx - px, this.by - py, ds);
      this.stampTrack();
    }
    if (hit && impact > 28 && this.bumpCooldown <= 0) {
      const k = Math.min(1, impact / 150);
      sfx.crunch(k);
      this.bumpCooldown = 0.09;
      this.puff(hit.x, hit.y, hit.nx, hit.ny, 3 + Math.round(k * 7));
      if (k > 0.6) this.shake = Math.max(this.shake, k * 0.5);
      if (k > 0.5 && navigator.vibrate) navigator.vibrate(15);
    }
    this.r = R0 + (R1 - R0) * Math.min(1, this.rolled / GROW);

    // звёздочки
    for (const st of this.stars) {
      if (st.got || Math.hypot(st.x - this.bx, st.y - this.by) > this.r + 5) continue;
      this.collectStar(st);
    }

    // дверь домика
    if (Math.hypot(this.door.x - this.bx, this.door.y - this.by) < 7) {
      if (this.collected >= this.params.stars) {
        this.mode = 'win';
        this.winT = 0;
        this.houseSprite.texture = this.houseTex.open;
        sfx.fanfare();
        this.banner.classList.remove('show');
      } else if (this.lockedCooldown <= 0) {
        const left = this.params.stars - this.collected;
        sfx.locked();
        this.lockedCooldown = 2.5;
        this.showBanner(`Домик закрыт: нужно ещё ${left} ${plural(left, 'звёздочка', 'звёздочки', 'звёздочек')}`, 2.5);
      }
    }

    if (this.params.time) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.hud.fill) this.hud.fill.style.width = `${(this.timeLeft / this.params.time) * 100}%`;
      if (this.timeLeft <= 0) {
        this.mode = 'lost';
        this.vx = this.vy = 0;
        sfx.lose();
        this.showMessage('Снежок устал катиться… Снеговик не сердится: «Спешить некуда. Попробуем ещё?»', 'Ещё разок', () => {
          this.reset();
          this.enableTilt();
          this.mode = 'play';
        });
      }
    }
  }

  /**
   * Столкновение с сугробами: каждая клетка-сугроб — квадрат, у которого открытые углы скруглены
   * (так же, как нарисовано). Выталкиваем снежок наружу и отражаем скорость с потерей.
   */
  private collide(): { impact: number; x: number; y: number; nx: number; ny: number } | null {
    let best: { impact: number; x: number; y: number; nx: number; ny: number } | null = null;
    for (let pass = 0; pass < 2; pass++) {
      const r = this.r;
      const cx0 = Math.floor((this.bx - r) / TILE);
      const cx1 = Math.floor((this.bx + r) / TILE);
      const cy0 = Math.floor((this.by - r) / TILE);
      const cy1 = Math.floor((this.by + r) / TILE);
      for (let cy = cy0; cy <= cy1; cy++)
        for (let cx = cx0; cx <= cx1; cx++) {
          if (!this.solid(cx, cy)) continue;
          const x0 = cx * TILE;
          const y0 = cy * TILE;
          const x1 = x0 + TILE;
          const y1 = y0 + TILE;
          let qx = Math.max(x0, Math.min(x1, this.bx));
          let qy = Math.max(y0, Math.min(y1, this.by));
          let inside = false;
          const f = this.corners[cy]?.[cx];
          const arc = (ccx: number, ccy: number) => {
            const dx = this.bx - ccx;
            const dy = this.by - ccy;
            const l = Math.hypot(dx, dy);
            if (l <= CORNER) inside = true;
            else {
              qx = ccx + (dx / l) * CORNER;
              qy = ccy + (dy / l) * CORNER;
            }
          };
          if (f) {
            if (f.tl && this.bx < x0 + CORNER && this.by < y0 + CORNER) arc(x0 + CORNER, y0 + CORNER);
            else if (f.tr && this.bx > x1 - CORNER && this.by < y0 + CORNER) arc(x1 - CORNER, y0 + CORNER);
            else if (f.bl && this.bx < x0 + CORNER && this.by > y1 - CORNER) arc(x0 + CORNER, y1 - CORNER);
            else if (f.br && this.bx > x1 - CORNER && this.by > y1 - CORNER) arc(x1 - CORNER, y1 - CORNER);
          }
          let dx = this.bx - qx;
          let dy = this.by - qy;
          let d = Math.hypot(dx, dy);
          if (!inside && d >= r) continue;
          let nx: number;
          let ny: number;
          let pen: number;
          if (inside || d < 1e-4) {
            // центр внутри сугроба (почти не бывает) — выталкиваем к ближайшей открытой стороне
            const sides = [
              { nx: -1, ny: 0, p: this.bx - x0, ok: !this.solid(cx - 1, cy) },
              { nx: 1, ny: 0, p: x1 - this.bx, ok: !this.solid(cx + 1, cy) },
              { nx: 0, ny: -1, p: this.by - y0, ok: !this.solid(cx, cy - 1) },
              { nx: 0, ny: 1, p: y1 - this.by, ok: !this.solid(cx, cy + 1) },
            ].filter((s) => s.ok);
            if (!sides.length) continue;
            const s = sides.reduce((a, b) => (b.p < a.p ? b : a));
            nx = s.nx;
            ny = s.ny;
            pen = s.p + r;
            dx = nx;
            dy = ny;
            d = 0;
          } else {
            nx = dx / d;
            ny = dy / d;
            pen = r - d;
          }
          this.bx += nx * pen;
          this.by += ny * pen;
          const vn = this.vx * nx + this.vy * ny;
          if (vn < 0) {
            this.vx -= (1 + BOUNCE) * vn * nx;
            this.vy -= (1 + BOUNCE) * vn * ny;
            // о сугроб снежок ещё и притормаживает вдоль стенки
            const vt = this.vx * -ny + this.vy * nx;
            this.vx -= vt * 0.05 * -ny;
            this.vy -= vt * 0.05 * nx;
            if (!best || -vn > best.impact) best = { impact: -vn, x: this.bx - nx * r, y: this.by - ny * r, nx, ny };
          }
        }
    }
    return best;
  }

  private solid(cx: number, cy: number): boolean {
    return cy < 0 || cy >= this.rows || cx < 0 || cx >= this.cols || isSolid(this.map[cy][cx]);
  }

  /** Снежок катится: комочки на поверхности поворачиваются вокруг оси поперёк движения. */
  private rollBall(dx: number, dy: number, ds: number): void {
    if (ds < 1e-4) return;
    this.rolled += ds;
    const ux = dx / ds;
    const uy = dy / ds;
    // ось вращения: z × u — верх снежка уходит вперёд по движению
    const ax = -uy;
    const ay = ux;
    const th = ds / this.r;
    const c = Math.cos(th);
    const s = Math.sin(th);
    for (const p of this.clumps) {
      const [x, y, z] = p;
      const dot = ax * x + ay * y;
      // формула Родрига для оси (ax, ay, 0)
      const cx = ay * z;
      const cy = -ax * z;
      const cz = ax * y - ay * x;
      p[0] = x * c + cx * s + ax * dot * (1 - c);
      p[1] = y * c + cy * s + ay * dot * (1 - c);
      p[2] = z * c + cz * s;
    }
  }

  /** Примятый след на снегу под снежком. */
  private stampTrack(): void {
    if (Math.hypot(this.bx - this.lastStamp.x, this.by - this.lastStamp.y) < 0.8) return;
    this.lastStamp = { x: this.bx, y: this.by };
    const W = this.trailCanvas.width;
    const H = this.trailCanvas.height;
    const tr = this.r * 0.62;
    const R = Math.ceil(tr + 1);
    const cx = this.bx;
    const cy = this.by + this.r * 0.2;
    for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++)
      for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
        if (x < 0 || y < 0 || x >= W || y >= H || this.mask[y][x]) continue;
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const i = y * W + x;
        const want = d <= tr ? 2 : d <= tr + 1 ? 1 : 0;
        if (want <= this.trailMark[i]) continue;
        this.trailMark[i] = want;
        this.trailCtx.fillStyle = want === 2 ? GROUND.track : GROUND.trackEdge;
        this.trailCtx.fillRect(x, y, 1, 1);
        this.trailDirty = true;
      }
  }

  private collectStar(st: Star): void {
    st.got = true;
    st.s.visible = false;
    st.glow.visible = false;
    this.collected += 1;
    sfx.starChime(this.collected - 1);
    if (navigator.vibrate) navigator.vibrate(20);
    // искры и вспышка
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const v = 30 + Math.random() * 40;
      this.spawn(st.x, st.y, Math.cos(a) * v, Math.sin(a) * v, i % 3 === 0 ? 0xffffff : 0xffd257, 0.5 + Math.random() * 0.3, 3, i % 4 === 0 ? 2 : 1);
    }
    const flash = new Sprite(this.glowTex);
    flash.anchor.set(0.5);
    flash.blendMode = 'add';
    flash.tint = 0xffd257;
    flash.width = flash.height = 60;
    flash.position.set(st.x, st.y);
    this.glowLayer.addChild(flash);
    this.fx.push({ s: flash, vx: 0, vy: 0, life: 0, max: 0.45, drag: 0, grow: -60, fade: true });

    if (this.collected <= this.bulbs.length) {
      const b = this.bulbs[this.collected - 1];
      b.s.tint = b.color;
      b.g.alpha = 0.9;
    }
    this.renderStars();
    if (this.collected === this.params.stars) this.showBanner('Все звёздочки! Кати снежок к домику', 3);
  }

  private stepWin(dt: number): void {
    this.winT += dt;
    // снежок закатывается в дверь и исчезает в тёплом свете
    const k = Math.min(1, this.winT / 0.7);
    this.bx += (this.door.x - this.bx) * Math.min(1, dt * 8);
    this.by += (this.door.y - 7 - this.by) * Math.min(1, dt * 6);
    this.vx = this.vy = 0;
    this.ball.scale.set(1 - k * 0.8);
    this.ball.alpha = 1 - k;
    this.doorGlow.alpha = Math.min(1, this.winT * 2) * (0.8 + Math.sin(this.time * 6) * 0.1);
    if (this.winT > 0.6 && this.winT - dt <= 0.6) {
      const cols = [0xffd257, 0xff6b6b, 0x7ee0ff, 0x7dff9a, 0xff9de2, 0xffffff];
      for (let i = 0; i < 40; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
        const v = 40 + Math.random() * 60;
        this.spawn(this.door.x, this.door.y - 14, Math.cos(a) * v, Math.sin(a) * v, cols[i % cols.length], 0.9 + Math.random() * 0.5, 1.6, Math.random() < 0.3 ? 2 : 1, 50);
      }
      sfx.bell();
    }
    if (this.winT > 1.6) {
      this.mode = 'done';
      this.showMessage('Ура! Нос на месте — Снеговик снова при носе и улыбается 🎉', this.replay ? 'Готово' : 'Забрать награду', () => this.finish(true));
    }
  }

  private spawn(x: number, y: number, vx: number, vy: number, tint: number, max: number, drag: number, size = 1, gravity = 0): void {
    const s = new Sprite(pixelTexture());
    s.tint = tint;
    s.width = s.height = size;
    s.position.set(x, y);
    this.fxLayer.addChild(s);
    this.fx.push({ s, vx, vy, life: 0, max, drag, g: gravity });
  }

  /** Облачко снега от удара о сугроб. */
  private puff(x: number, y: number, nx: number, ny: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.atan2(ny, nx) + (Math.random() - 0.5) * 2.2;
      const v = 15 + Math.random() * 30;
      this.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v, Math.random() < 0.5 ? 0xffffff : 0xdfe7fb, 0.35 + Math.random() * 0.25, 5, Math.random() < 0.3 ? 2 : 1);
    }
  }

  // ---------- отрисовка ----------

  /** Снежок рисуется попиксельно: шар со светом слева сверху, комочки на поверхности крутятся. */
  private renderBall(): void {
    const r = this.r;
    this.ball.position.set(Math.round(this.bx), Math.round(this.by));
    this.ball.zIndex = this.by + r;
    const R = Math.ceil(r);
    // тень под снежком на снегу
    this.ballShadow.clear();
    const srx = r * 1.05;
    const sry = r * 0.55;
    for (let y = -Math.ceil(sry); y < Math.ceil(sry); y++)
      for (let x = -Math.ceil(srx); x < Math.ceil(srx); x++)
        if (((x + 0.5) / srx) ** 2 + ((y + 0.5) / sry) ** 2 <= 1) this.ballShadow.rect(x + 1, y + Math.round(r * 0.75), 1, 1);
    this.ballShadow.fill({ color: 0x2e3c76, alpha: 0.45 });

    const shade = new Map<string, number>();
    for (let y = -R; y < R; y++)
      for (let x = -R; x < R; x++) {
        const nx = (x + 0.5) / r;
        const ny = (y + 0.5) / r;
        const q = nx * nx + ny * ny;
        if (q > 1) continue;
        const nz = Math.sqrt(1 - q);
        const l = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
        let i = l > 0.92 ? 5 : l > 0.7 ? 4 : l > 0.42 ? 3 : l > 0.12 ? 2 : l > -0.2 ? 1 : 0;
        // край снизу справа — самый тёмный, чтобы шар не сливался со снегом
        if (q > 0.72 && l < 0.3) i = Math.min(i, 1);
        shade.set(`${x},${y}`, i);
      }
    // комочки снега на поверхности: чуть темнее (или ярче на свету)
    for (const [px, py, pz] of this.clumps) {
      if (pz < 0.2) continue;
      const key = `${Math.floor(px * r * 0.95)},${Math.floor(py * r * 0.95)}`;
      const i = shade.get(key);
      if (i === undefined) continue;
      shade.set(key, i >= 4 ? 3 : Math.max(0, i - 1));
    }
    this.ballGfx.clear();
    const byShade: [number, number][][] = BALL_SHADES.map(() => []);
    for (const [key, i] of shade) {
      const [x, y] = key.split(',').map(Number);
      byShade[i].push([x, y]);
    }
    byShade.forEach((pts, i) => {
      if (!pts.length) return;
      for (const [x, y] of pts) this.ballGfx.rect(x, y, 1, 1);
      this.ballGfx.fill(BALL_SHADES[i]);
    });
  }

  private renderWorld(dt: number): void {
    // звёздочки покачиваются и мерцают
    for (const st of this.stars) {
      if (st.got) continue;
      const bob = Math.round(Math.sin(this.time * 2.6 + st.phase) * 1.2);
      st.s.position.set(st.x, st.y - 1 + bob);
      st.s.zIndex = st.y + 4;
      const tw = Math.sin(this.time * 5 + st.phase);
      st.s.scale.set(tw > 0.93 ? 1.12 : 1);
    }
    for (const g of this.glows) {
      if (!g.base) continue;
      g.s.alpha = g.base * (1 + Math.sin(this.time * g.speed + g.phase) * g.flicker + (Math.random() - 0.5) * g.flicker * 0.6);
    }
    for (const sp of this.sparkles) sp.s.alpha = Math.max(0, Math.sin(this.time * sp.speed + sp.phase)) ** 8;
    // гирлянда на домике мигает по очереди
    this.bulbs.forEach((b, i) => {
      if (b.g.alpha === 0) return;
      const on = Math.sin(this.time * 3 + i * 1.3) > -0.4;
      b.s.tint = on ? b.color : 0x5a5070;
      b.g.alpha = on ? 0.85 : 0.25;
    });
    if (this.mode === 'play' && this.collected >= this.params.stars) this.doorGlow.alpha = 0.35 + Math.sin(this.time * 4) * 0.2;

    // дым из трубы
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.22 + Math.random() * 0.15;
      const p = this.toMaze(HOUSE.chimney.x, HOUSE.chimney.y);
      const s = new Sprite(pixelTexture());
      s.tint = 0xc9d6f6;
      s.width = s.height = 2;
      s.alpha = 0.55;
      s.position.set(p.x + Math.random() * 3 - 2, p.y);
      this.fxLayer.addChild(s);
      this.fx.push({ s, vx: 3 + Math.random() * 3, vy: -9 - Math.random() * 4, life: 0, max: 2.2, drag: 0, grow: 1.2, fade: true });
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const p = this.fx[i];
      p.life += dt;
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr;
      p.vy *= dr;
      if (p.g) p.vy += p.g * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      const left = 1 - p.life / p.max;
      if (p.grow) {
        const sz = Math.max(0, p.s.width + p.grow * dt);
        p.s.width = p.s.height = sz;
      }
      if (p.fade) p.s.alpha = Math.max(0, left) * (p.s.blendMode === 'add' ? 0.9 : 0.55);
      else p.s.alpha = left < 0.3 ? (Math.random() < 0.5 ? left * 3 : 0) : 1;
      if (p.life >= p.max) {
        p.s.destroy();
        this.fx.splice(i, 1);
      }
    }

    // падающий снег
    for (const f of this.flakes) {
      f.s.y += f.vy * dt;
      f.s.x += Math.sin(this.time * 1.3 + f.phase) * f.sway * dt;
      if (f.s.y > this.gh + 2) {
        f.s.y = -2;
        f.s.x = Math.random() * this.gw;
      }
    }

    if (this.trailDirty) {
      this.trail.texture.source.update();
      this.trailDirty = false;
    }

    // камера: если лабиринт не влез, едем за снежком по вертикали
    if (!this.fits) {
      const H = this.rows * TILE;
      const want = this.gh / 2 - this.by;
      const minY = this.gh - H - 8;
      const maxY = HOUSE_TOP + 70 / this.scale;
      const target = Math.max(minY, Math.min(maxY, want));
      this.camY += (target - this.camY) * Math.min(1, dt * 5);
      this.maze.y = Math.round(this.camY);
    }
    this.shake = Math.max(0, this.shake - dt * 4);
    const sx = this.shake > 0 ? (Math.random() - 0.5) * 3 * this.shake : 0;
    const sy = this.shake > 0 ? (Math.random() - 0.5) * 3 * this.shake : 0;
    this.world.position.set(Math.round(sx * this.scale), Math.round(sy * this.scale));
  }

  private renderStars(): void {
    const full = artDataUrl(STAR, MAZE_PAL, 3);
    const empty = artDataUrl(STAR_EMPTY, MAZE_PAL, 3);
    this.hud.stars.replaceChildren(
      ...Array.from({ length: this.params.stars }, (_, i) => {
        const img = document.createElement('img');
        img.src = i < this.collected ? full : empty;
        if (i === this.collected - 1) img.className = 'got';
        return img;
      }),
    );
  }

  private showBanner(text: string, seconds: number): void {
    this.banner.textContent = text;
    // баннер не закрывает снежок: снежок внизу — баннер сверху, и наоборот
    this.banner.classList.toggle('at-top', this.by > (this.rows * TILE) / 2);
    this.banner.classList.add('show');
    this.bannerTimer = seconds;
  }

  private showMessage(text: string, button: string, onClick: () => void): void {
    const btn = el('button', 'btn', [button]);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.msg.classList.remove('show');
      onClick();
    });
    this.joy = null;
    this.joyEl.classList.remove('show');
    this.msg.replaceChildren(el('div', 'pixel-card', [el('p', '', [text]), btn]));
    this.msg.classList.add('show');
  }

  private finish(won: boolean): void {
    if (this.root.classList.contains('closing')) return;
    this.mode = 'done';
    this.roll.stop();
    window.removeEventListener('deviceorientation', this.onOrient);
    window.removeEventListener('pointermove', this.pointerMove);
    window.removeEventListener('pointerup', this.pointerUp);
    window.removeEventListener('pointercancel', this.pointerUp);
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    this.root.classList.add('closing');
    setTimeout(() => {
      this.app.ticker.remove(this.tick);
      // большие текстуры этой игры — свои, их удаляем; общий белый пиксель не трогаем
      for (const s of [this.ground, this.trail, this.field, this.vignette]) s.texture.destroy(true);
      this.glowTex.destroy(true);
      this.world.destroy({ children: true });
      this.root.remove();
      this.done(won);
    }, 250);
  }
}

/** Склонение: 1 звёздочка, 2 звёздочки, 5 звёздочек. */
function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
