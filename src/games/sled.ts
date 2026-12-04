// Мини-игра «Санки»: снегирь едет с горки, тап — прыжок через препятствия.
import { Application, Container, Graphics, Sprite, Texture, TilingSprite, type Ticker } from 'pixi.js';
import { artDataUrl, artTexture, canvasTexture, pixelTexture, rng } from '../pixel';
import { CROW_DOWN, CROW_UP, FIR, FLAG, HARE, HEART, HEART_EMPTY, PAL, ROCK, SLED, SNEGIR_SITTING, SNOWBALL, SNOWMAN, STUMP } from '../sprites';
import { sfx, sledHiss } from '../sound';
import { el } from '../ui/dom';

export type SledParams = { length: number; lives: number };

const SLOPE = 0.32;
const ANGLE = Math.atan(SLOPE);
const PLAYER_X = 44;
const GRAVITY = 380;
/** Короткий тап — низкий прыжок (~17 арт-пикселей): хватает на пенёк и камень. */
const JUMP_V = 114;
/**
 * Если палец держат дольше HOLD_FROM, снегирь «зависает» на подъёме до HOLD_TO
 * и прыгает почти вдвое выше (~35) — так берётся большой снеговик.
 * Обычный тап короче HOLD_FROM, поэтому даёт низкий прыжок.
 */
const HOLD_FROM = 0.08;
const HOLD_TO = 0.3;
/**
 * Скорость растёт от старта к финишу почти втрое. Разгон резкий с первых секунд
 * и до самого флажка не прекращается.
 */
const SPEED_START = 76;
const SPEED_END = 195;
const speedAt = (progress: number) => SPEED_START + (SPEED_END - SPEED_START) * Math.min(Math.max(progress, 0), 1) ** 0.9;

/** Высота снегиря с санками — для столкновений с тем, что висит над склоном. */
const PLAYER_H = 14;
/** Ворона летит на такой высоте: на земле снегирь проезжает под ней, прыжок — врезается. */
const CROW_ALT = 21;
const CROW_SPEED = 30;
/**
 * Снежный ком катится вниз по склону впереди снегиря, медленнее его, — снегирь его догоняет.
 * Пока катится, на него налипает снег: растёт от BALL_START до своего размера — от BALL_MIN
 * до ballMax. Маленький перепрыгивается тапом, большой — только долгим нажатием.
 * В начале трассы снегирь догоняет ком медленно и долго над ним висит, поэтому крупные комы —
 * ближе к финишу.
 */
const BALL_ROLL = 12;
const BALL_START = 0.5;
const BALL_MIN = 0.9;
const ballMax = (progress: number) => 1.2 + 0.6 * progress;
/** Размер спрайта кома в арт-пикселях при масштабе 1. */
const BALL_SIZE = 10;
/**
 * Заяц: прыжок на HARE_JUMP вверх и HARE_HOP вверх по склону (навстречу снегирю)
 * за HARE_AIR секунд, потом сидит до конца периода.
 */
const HARE_PERIOD = 1;
const HARE_AIR = 0.55;
const HARE_JUMP = 24;
const HARE_HOP = 14;
/**
 * Ширина обрыва — столько секунд пути на скорости в этом месте. Низкий прыжок длится ~0,58 с,
 * высокий ~0,93 с: тапом не перелететь, долгим нажатием — с запасом.
 */
const CLIFF_TIME = 0.72;
/** Сколько снегирь летит вниз, прежде чем выбраться на другой стороне обрыва. */
const CLIFF_FALL = 0.55;

type Kind = 'stump' | 'rock' | 'snowman' | 'ball' | 'crow' | 'hare' | 'cliff';
type Obstacle = {
  kind: Kind;
  /** Мировая позиция центра. */
  x: number;
  w: number;
  h: number;
  /** На какой высоте над склоном низ препятствия (заяц и ворона — в воздухе). */
  alt: number;
  s: Sprite;
  hit: boolean;
  /** Скорость навстречу снегирю (у кома отрицательная — катится от него); движется, когда появилось на экране. */
  move: number;
  active: boolean;
  /** Сдвиг по времени, чтобы зайцы прыгали и вороны махали не в такт. */
  phase: number;
  /** Ком растёт, пока катится от from к to: масштаб от s0 до s1. */
  grow?: { from: number; to: number; s0: number; s1: number };
  fly?: { vx: number; vy: number; y: number };
};
type Decor = { x: number; s: Sprite; depth: number };
/** Пятнышко на снегу трассы: едет вместе со склоном, часть мерцает блёстками. */
type Speck = { x: number; depth: number; s: Sprite; twinkle: boolean; phase: number };

/** Палитра игры: общая + тень на снегу. */
const GAME_PAL = { ...PAL, v: '#7f93cc' };
/** Ёлка стоит в сугробике с тенью — не висит в воздухе. */
const FIR_ON_SNOW = [...FIR, '....wwTtTww....', '..wwwwwwwwwww..', '.vvvvvvvvvvvvv.'];
/** Тень под санками: остаётся на снегу, когда снегирь прыгает. */
const SHADOW = ['...vvvvvvvv...', 'vvvvvvvvvvvvvv', '...vvvvvvvv...'];
/** Огонёк фейерверка. У ракеты есть rocket: на высоте burstY она рассыпается искрами. */
type Spark = { s: Sprite; vx: number; vy: number; life: number; max: number; fall: number; rocket?: { burstY: number; color: number } };

/** Игра рисуется в том же Pixi-приложении, что и дом (второе приложение в Pixi v8 ломает первое при destroy). */
/** replay — повторный заезд по уже пройденному дню: награды в конце не будет. */
export function playSled(app: Application, params: SledParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new SledGame(app, params, replay, resolve).start();
  });
}

class SledGame {
  private root: HTMLElement;
  private hud: { hearts: HTMLElement; fill: HTMLElement; bird: HTMLElement };
  private msg: HTMLElement;

  private world = new Container();
  private bgSprite = new Sprite();
  private hills!: TilingSprite;
  private slope = new Sprite();
  private decorLayer = new Container();
  /** Всё, что лежит на снегу трассы: пятнышки, след полозьев, тень. */
  private ground = new Container();
  private trail = new Graphics();
  private shadow!: Sprite;
  private specks: Speck[] = [];
  /** След полозьев: отрезки трассы (в мировых координатах), где санки ехали по снегу. */
  private tracks: [number, number][] = [];
  private trackStart: number | null = null;
  private obstacleLayer = new Container();
  private player = new Container();
  private snow: { s: Sprite; vx: number; vy: number }[] = [];
  /** Фейерверки за холмами: ракеты, их хвосты и искры. */
  private fireworks = new Container();
  private sparks: Spark[] = [];
  private nextRocket = 0.8;
  private flag!: Sprite;
  private tex!: { stump: Texture; rock: Texture; snowman: Texture; ball: Texture; hare: Texture; crow: Texture[] };

  private gw = 180;
  private gh = 320;
  private scale = 2;
  private screenW = 0;
  private screenH = 0;

  private obstacles: Obstacle[] = [];
  private decor: Decor[] = [];
  private d = 0;
  private jy = 0;
  private vy = 0;
  private grounded = true;
  /** Палец (или пробел) всё ещё зажат — для высокого прыжка. */
  private held = false;
  private jumpTime = 0;
  /** Сколько ещё падать в обрыв (0 — не падает) и где выбраться. */
  private fall = 0;
  private fallTo = 0;
  private coyote = 0;
  private buffer = 0;
  private lives = 0;
  private invuln = 0;
  private shake = 0;
  private time = 0;
  private mode: 'intro' | 'run' | 'crash' | 'finish' | 'done' = 'intro';
  private finishTimer = 0;
  private speed = 0;
  /** Шорох полозьев. */
  private hiss = sledHiss();
  /** В этом прыжке уже прозвучал «высокий» хвост. */
  private highSound = false;
  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (!e.repeat) this.jump();
    }
  };
  private keyUpHandler = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') this.held = false;
  };
  private release = () => {
    this.held = false;
  };

  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    private params: SledParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const heartsEl = el('div', 'hearts');
    const fill = el('div', 'progress-fill');
    const bird = el('img', 'progress-bird') as HTMLImageElement;
    bird.src = artDataUrl(SNEGIR_SITTING, PAL, 3);
    const flagImg = el('img', 'progress-flag') as HTMLImageElement;
    flagImg.src = artDataUrl(FLAG.slice(0, 8), PAL, 3);
    const progress = el('div', 'progress', [fill, bird, flagImg]);
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    this.hud = { hearts: heartsEl, fill, bird };
    this.msg = el('div', 'game-msg');
    this.root = el('div', 'game', [el('div', 'game-hud', [heartsEl, progress, close]), this.msg]);
    document.body.appendChild(this.root);
  }

  start(): void {
    // канвас под этим div'ом, поэтому тапы ловим на самом оверлее
    this.root.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      this.jump();
    });
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('keyup', this.keyUpHandler);
    window.addEventListener('pointerup', this.release);
    window.addEventListener('pointercancel', this.release);
    // для отладки в dev-сборке: window.__sled
    if (import.meta.env.DEV) (window as unknown as { __sled: unknown }).__sled = this;

    this.app.stage.addChild(this.world);
    this.hills = new TilingSprite({ texture: hillsTexture(), width: 10, height: 150 });
    this.world.addChild(this.bgSprite, this.fireworks, this.hills, this.slope, this.ground, this.decorLayer, this.obstacleLayer, this.player);
    this.shadow = new Sprite(artTexture(SHADOW, GAME_PAL));
    this.shadow.anchor.set(0.5, 0.5);
    this.ground.addChild(this.trail, this.shadow);
    for (let i = 0; i < 60; i++) {
      const s = new Sprite(pixelTexture());
      const twinkle = Math.random() < 0.35;
      s.tint = twinkle || Math.random() < 0.5 ? 0xffffff : 0xb4c4ec;
      this.ground.addChild(s);
      // гуще у кромки трассы, реже внизу
      this.specks.push({ x: Math.random() * 400, depth: 3 + Math.random() ** 2 * 120, s, twinkle, phase: Math.random() * 10 });
    }

    const sled = new Sprite(artTexture(SLED, PAL));
    sled.anchor.set(0.5, 1);
    const bird = new Sprite(artTexture(SNEGIR_SITTING, PAL));
    bird.anchor.set(0.5, 1);
    bird.position.set(1, -2);
    this.player.addChild(bird, sled);

    this.tex = {
      stump: artTexture(STUMP, PAL),
      rock: artTexture(ROCK, PAL),
      snowman: artTexture(SNOWMAN, PAL),
      ball: artTexture(SNOWBALL, PAL),
      hare: artTexture(HARE, PAL),
      crow: [artTexture(CROW_UP, PAL), artTexture(CROW_DOWN, PAL)],
    };

    this.flag = new Sprite(artTexture(FLAG, PAL));
    this.flag.anchor.set(0, 1);
    this.decorLayer.addChild(this.flag);

    const snowLayer = new Container();
    this.world.addChild(snowLayer);
    for (let i = 0; i < 70; i++) {
      const s = new Sprite(pixelTexture());
      const big = Math.random() < 0.25;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.95 : 0.6;
      snowLayer.addChild(s);
      this.snow.push({ s, vx: -(big ? 30 : 15) - Math.random() * 10, vy: (big ? 22 : 12) + Math.random() * 8 });
    }

    this.app.ticker.add(this.tick);
    this.layout();
    this.reset();
    this.showMessage('Тапай — снегирь подпрыгнет. Перед снеговиком зажми палец подольше — прыгнет выше! Доедь до флажка.', 'Старт!', () => {
      this.mode = 'run';
    });
  }

  private layout(): void {
    const sw = (this.screenW = this.app.screen.width);
    const sh = (this.screenH = this.app.screen.height);
    this.scale = Math.min(sw / 180, sh / 260);
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    this.bgSprite.texture = skyTexture(this.gw, this.gh);
    this.slope.texture = slopeTexture(this.gw, this.gh, (x) => this.lineY(x));
    this.hills.width = this.gw;
    this.hills.y = Math.round(this.lineY(0) - 70);
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);
  }

  /** Y линии склона на экране (в арт-пикселях), по ступенькам — для рисования склона. */
  private lineY(sx: number): number {
    return Math.round(this.gh * 0.52 + (sx - PLAYER_X) * SLOPE);
  }

  /**
   * Точная линия склона, без округления, — для того, что едет по склону.
   * С округлённой линией X менялся плавно, а Y прыгал ступенькой на целый арт-пиксель,
   * и ёлки дёргались «то влево, то вверх».
   */
  private lineYExact(sx: number): number {
    return this.gh * 0.52 + (sx - PLAYER_X) * SLOPE;
  }

  private reset(): void {
    // у обрыва своя текстура под его ширину — удаляем вместе со спрайтом
    for (const o of this.obstacles) o.s.destroy({ texture: o.kind === 'cliff', textureSource: o.kind === 'cliff' });
    for (const d of this.decor) d.s.destroy();
    this.obstacles = [];
    this.decor = [];
    this.d = 0;
    this.jy = 0;
    this.vy = 0;
    this.fall = 0;
    this.grounded = true;
    this.tracks = [];
    this.trackStart = null;
    this.lives = this.params.lives;
    this.invuln = 0;
    this.time = 0;
    this.finishTimer = 0;

    const rand = rng(Math.floor(Math.random() * 1e9));
    // from — с какой части трассы препятствие начинает встречаться: сначала простые, потом хитрые
    const specs: { kind: Kind; weight: number; from: number }[] = [
      { kind: 'stump', weight: 1.5, from: 0 },
      { kind: 'rock', weight: 1.5, from: 0 },
      { kind: 'snowman', weight: 2, from: 0.1 },
      { kind: 'ball', weight: 1.5, from: 0.1 },
      { kind: 'hare', weight: 1.5, from: 0.15 },
      { kind: 'crow', weight: 1.5, from: 0.2 },
      { kind: 'cliff', weight: 1.5, from: 0.3 },
    ];
    let x = 260;
    let count = 0;
    let last: Kind | null = null;
    // во второй половине трассы обрывов всегда хотя бы два: к середине — первый, к 80% — второй
    let lateCliffs = 0;
    while (x < this.params.length - 120) {
      const progress = x / this.params.length;
      // первые два — пенёк или камень, чтобы освоиться; одно и то же два раза подряд не ставим
      const pool = specs.filter((sp) => (count < 2 ? sp.from === 0 : progress >= sp.from) && sp.kind !== last);
      let r = rand() * pool.reduce((sum, sp) => sum + sp.weight, 0);
      const owed = (progress >= 0.55 && lateCliffs < 1) || (progress >= 0.8 && lateCliffs < 2);
      const kind: Kind = owed && last !== 'cliff' ? 'cliff' : (pool.find((sp) => (r -= sp.weight) < 0) ?? pool[0]).kind;
      if (kind === 'cliff' && progress >= 0.5) lateCliffs += 1;
      // x — где снегирь встретит препятствие; ширина обрыва нужна, чтобы отмерить следующее от его края
      const width = this.addObstacle(kind, x, rand);
      last = kind;
      count += 1;
      // расстояние считаем во времени, а не в пикселях: на разгоне препятствия не слипаются,
      // а к финишу идут чуть чаще (1,55–2,35 с на старте, 1,25–1,85 с у финиша)
      x += width + speedAt(progress) * (1.55 - 0.3 * progress + rand() * (0.8 - 0.2 * progress));
    }
    const firTex = artTexture(FIR_ON_SNOW, GAME_PAL);
    for (let fx = -40; fx < this.params.length + 400; fx += 30 + rand() * 60) {
      const s = new Sprite(firTex);
      s.anchor.set(0.5, 1);
      // глубже 18 дальний склон может кончиться — ёлка повиснет над его кромкой
      const depth = 4 + rand() * 14;
      s.scale.set(0.7 + rand() * 0.6);
      s.alpha = 0.95;
      this.decorLayer.addChildAt(s, 0);
      this.decor.push({ x: fx, s, depth });
    }
    this.renderHearts();
  }

  /**
   * Ставит препятствие так, чтобы снегирь встретил его в точке meet. Ворона летит навстречу —
   * её ставим дальше; ком катится от снегиря — его ближе. Пока снегирь доедет, они окажутся в meet.
   * Возвращает длину препятствия по трассе (у обрыва — его ширина).
   */
  private addObstacle(kind: Kind, meet: number, rand: () => number): number {
    const speed = speedAt(meet / this.params.length);
    const make = (tex: Texture, w: number, h: number, extra: Partial<Obstacle> = {}): Obstacle => {
      const s = new Sprite(tex);
      s.anchor.set(0.5, 1);
      this.obstacleLayer.addChild(s);
      const o: Obstacle = { kind, x: meet, w, h, alt: 0, s, hit: false, move: 0, active: false, phase: rand() * HARE_PERIOD, ...extra };
      if (o.move) {
        // начинает двигаться, когда показывается на экране: на этом расстоянии впереди снегиря
        const ahead = this.gw + 16 - PLAYER_X;
        o.x = meet + (ahead * o.move) / (speed + o.move);
      }
      this.obstacles.push(o);
      return o;
    };
    switch (kind) {
      case 'stump':
        make(this.tex.stump, 12, 9);
        return 0;
      case 'rock': {
        // камень лежит на склоне, а не стоит горизонтально
        const o = make(this.tex.rock, 14, 8);
        o.s.rotation = ANGLE;
        return 0;
      }
      case 'snowman':
        make(this.tex.snowman, 14, 23);
        return 0;
      case 'ball': {
        // move отрицательный: ком катится в ту же сторону, что и снегирь, только медленнее
        const o = make(this.tex.ball, BALL_SIZE, BALL_SIZE, { move: -BALL_ROLL });
        o.s.anchor.set(0.5, 0.5);
        const max = ballMax(meet / this.params.length);
        o.grow = { from: o.x, to: meet, s0: BALL_START, s1: BALL_MIN + rand() * (max - BALL_MIN) };
        this.setBallScale(o, BALL_START);
        return 0;
      }
      case 'hare': {
        // скачет навстречу, как только показался на экране, — ставим чуть дальше
        const o = make(this.tex.hare, 10, 10);
        const v = HARE_HOP / HARE_PERIOD;
        o.x = meet + ((this.gw + 16 - PLAYER_X) * v) / (speed + v);
        return 0;
      }
      case 'crow': {
        const o = make(this.tex.crow[0], 12, 6, { alt: CROW_ALT, move: CROW_SPEED });
        o.s.anchor.set(0.5, 0.5);
        return 0;
      }
      case 'cliff': {
        const w = Math.round(speed * CLIFF_TIME);
        const o = make(cliffTexture(w, this.gh), w, 0, { x: meet + w / 2 });
        o.s.anchor.set(0, 0);
        return w;
      }
    }
  }

  private setBallScale(o: Obstacle, k: number): void {
    o.s.scale.set(k);
    o.w = o.h = BALL_SIZE * k;
  }

  private jump(): void {
    if (this.mode !== 'run') return;
    this.buffer = 0.14;
    this.held = true;
  }

  private update(tk: Ticker): void {
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    if (this.app.screen.width !== this.screenW || this.app.screen.height !== this.screenH) this.layout();
    this.time += dt;

    if (this.mode === 'run' || this.mode === 'finish') this.step(dt);
    // тряска гаснет в любом режиме: после проигрыша step() уже не идёт, а фон трясло бесконечно
    this.shake = Math.max(0, this.shake - dt * 3);
    const onSnow = (this.mode === 'run' || this.mode === 'finish') && this.grounded && this.fall <= 0 && this.speed > 0;
    this.hiss.set(onSnow ? 1 : 0, this.speed / SPEED_END);

    // отрисовка
    const playerScreen = PLAYER_X;
    const toScreen = (wx: number) => playerScreen + (wx - this.d);

    for (const o of this.obstacles) {
      const sx = toScreen(o.x);
      o.s.visible = sx > -30 - o.w / 2 && sx < this.gw + 30 + o.w / 2;
      if (!o.s.visible) continue;
      const lift = o.alt + (o.fly ? o.fly.y : 0);
      if (o.kind === 'cliff') {
        const left = sx - o.w / 2;
        o.s.position.set(left, this.lineYExact(left));
      } else if (o.kind === 'ball') {
        o.s.position.set(sx, this.lineYExact(sx) + 2 - o.h / 2 - lift);
      } else if (o.kind === 'crow') {
        o.s.texture = this.tex.crow[Math.floor((this.time + o.phase) * 8) % 2];
        o.s.position.set(sx, this.lineYExact(sx) + 3 - lift - o.h / 2 + Math.sin((this.time + o.phase) * 6));
      } else {
        o.s.position.set(sx, this.lineYExact(sx) + 3 - lift);
      }
    }
    for (const dcr of this.decor) {
      const sx = toScreen(dcr.x);
      dcr.s.visible = sx > -30 && sx < this.gw + 30;
      if (dcr.s.visible) dcr.s.position.set(sx, this.lineYExact(sx) - dcr.depth + 3);
    }
    const fx = toScreen(this.params.length);
    this.flag.position.set(fx, this.lineYExact(fx) + 2);
    this.hills.tilePosition.x = -this.d * 0.12;

    this.renderGround(toScreen);

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * 4 * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * 4 * this.shake : 0;
    this.world.position.set(shakeX * this.scale, shakeY * this.scale);

    const py = this.lineY(playerScreen) + 1 - this.jy;
    this.player.position.set(playerScreen, py);
    this.player.rotation = this.grounded ? ANGLE : ANGLE - Math.max(-0.35, Math.min(0.35, this.vy / 500));
    this.player.alpha = this.invuln > 0 && Math.floor(this.time * 14) % 2 === 0 ? 0.3 : 1;
    if (this.mode === 'crash') this.player.rotation += dt * 10;

    this.updateFireworks(dt);

    // снег сдувает назад — ощущение скорости
    const wind = this.mode === 'run' ? 1 + this.speed / 60 : 0.4;
    for (const f of this.snow) {
      f.s.x += f.vx * wind * dt;
      f.s.y += f.vy * dt;
      if (f.s.x < -2) f.s.x = this.gw + 2;
      if (f.s.y > this.gh + 2) {
        f.s.y = -2;
        f.s.x = Math.random() * (this.gw + 40);
      }
    }

    const p = Math.min(this.d / this.params.length, 1);
    this.hud.fill.style.width = `${p * 100}%`;
    this.hud.bird.style.left = `${p * 100}%`;
  }

  /** Детали на снегу трассы: пятнышки и блёстки, след полозьев, тень под санками. */
  private renderGround(toScreen: (wx: number) => number): void {
    // пятнышки едут вместе со склоном; ушедшие за левый край появляются справа
    const span = this.gw + 4;
    for (const sp of this.specks) {
      let sx = toScreen(sp.x);
      if (sx < -2 || sx > this.gw + 2) {
        sx = ((((sx + 2) % span) + span) % span) - 2;
        sp.x = sx + this.d - PLAYER_X;
      }
      sp.s.position.set(sx, this.lineYExact(sx) + sp.depth);
      sp.s.alpha = sp.twinkle ? Math.max(0, Math.sin(this.time * 2.5 + sp.phase)) ** 6 : 0.75;
    }

    // две бороздки от полозьев позади санок
    const tracked = (wx: number) => (this.trackStart !== null && wx >= this.trackStart) || this.tracks.some((t) => wx >= t[0] && wx <= t[1]);
    this.trail.clear();
    for (let sx = 0; sx < PLAYER_X - 8; sx++) {
      if (!tracked(this.d - (PLAYER_X - sx))) continue;
      const y = Math.round(this.lineYExact(sx));
      this.trail.rect(sx, y + 1, 1, 1).rect(sx, y + 3, 1, 1);
    }
    this.trail.fill(0x9fb0dd);

    // тень остаётся на снегу и сжимается, когда снегирь взлетает; над обрывом её нет
    const overCliff = this.obstacles.some((o) => o.kind === 'cliff' && Math.abs(o.x - this.d) < o.w / 2);
    this.shadow.visible = !overCliff && this.fall <= 0 && this.mode !== 'crash';
    const k = Math.max(0, Math.min(1, this.jy / 50));
    this.shadow.position.set(PLAYER_X + 1, this.lineYExact(PLAYER_X) + 1);
    this.shadow.rotation = ANGLE;
    this.shadow.scale.set(1 - k * 0.5, 1);
    this.shadow.alpha = 0.8 * (1 - k * 0.6);
  }

  /** Время от времени из-за холмов взлетает ракета и рассыпается искрами. */
  private updateFireworks(dt: number): void {
    const spark = (x: number, y: number, color: number, vx: number, vy: number, max: number, fall: number) => {
      const s = new Sprite(pixelTexture());
      s.tint = color;
      s.position.set(x, y);
      this.fireworks.addChild(s);
      const p: Spark = { s, vx, vy, life: 0, max, fall };
      this.sparks.push(p);
      return p;
    };

    this.nextRocket -= dt;
    if (this.nextRocket <= 0) {
      this.nextRocket = 0.9 + Math.random() * 1.8;
      const colors = [0xff6b6b, 0xffd257, 0x7ee0ff, 0xb48cff, 0x7dff9a, 0xff9de2];
      const top = 14;
      const bottom = Math.max(top + 10, this.hills.y - 6);
      const rocket = spark(10 + Math.random() * (this.gw - 20), this.hills.y + 40, 0xfff3c4, Math.random() * 8 - 4, -(85 + Math.random() * 25), 5, 0);
      rocket.rocket = { burstY: top + Math.random() * (bottom - top), color: colors[Math.floor(Math.random() * colors.length)] };
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.life += dt;
      p.vy += p.fall * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      if (p.rocket) {
        // хвост из тёплых огоньков
        spark(p.s.x, p.s.y + 1, 0xffb347, 0, 0, 0.25, 0).s.alpha = 0.7;
        if (p.s.y > p.rocket.burstY) continue;
        // пышный шар: внешнее кольцо плюс искры внутри, часть искр крупнее
        const n = 34 + Math.floor(Math.random() * 14);
        const speed = 26 + Math.random() * 14;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + Math.random() * 0.3;
          const v = speed * (k % 3 === 0 ? 0.3 + Math.random() * 0.5 : 0.8 + Math.random() * 0.2);
          const sp = spark(p.s.x, p.s.y, p.rocket.color, Math.cos(a) * v, Math.sin(a) * v, 1 + Math.random() * 0.6, 26);
          if (Math.random() < 0.3) sp.s.scale.set(2);
        }
        spark(p.s.x, p.s.y, 0xffffff, 0, 0, 0.12, 0); // вспышка в центре
        p.life = p.max;
      } else {
        // гаснут к концу и под конец мерцают
        const left = 1 - p.life / p.max;
        p.s.alpha = left < 0.35 ? (Math.random() < 0.5 ? left * 2 : 0) : Math.min(1, left * 1.3);
      }
      if (p.life >= p.max) {
        p.s.destroy();
        this.sparks.splice(i, 1);
      }
    }
  }

  private step(dt: number): void {
    const progress = this.d / this.params.length;
    this.speed = this.mode === 'finish' ? Math.max(0, this.speed - 140 * dt) : speedAt(progress);
    this.d += this.speed * dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.buffer = Math.max(0, this.buffer - dt);
    this.coyote = this.grounded ? 0.1 : Math.max(0, this.coyote - dt);

    if (this.buffer > 0 && (this.grounded || this.coyote > 0) && this.mode === 'run') {
      this.vy = JUMP_V;
      sfx.jump();
      this.highSound = false;
      this.jumpTime = 0;
      this.grounded = false;
      this.coyote = 0;
      this.buffer = 0;
    }
    if (this.fall > 0) {
      // падение в обрыв: просто вниз, без прыжков
      this.fall -= dt;
      this.vy -= GRAVITY * dt;
      this.jy += this.vy * dt;
      if (this.fall <= 0) {
        this.d = Math.max(this.d, this.fallTo);
        this.jy = 0;
        this.vy = 0;
        this.grounded = true;
      }
    } else if (!this.grounded) {
      this.jumpTime += dt;
      // палец держат — на подъёме гравитация не тянет вниз, снегирь взлетает выше
      const floating = this.held && this.vy > 0 && this.jumpTime >= HOLD_FROM && this.jumpTime < HOLD_TO;
      if (!floating) this.vy -= GRAVITY * dt;
      else if (!this.highSound && this.jumpTime > HOLD_FROM + 0.05) {
        this.highSound = true;
        sfx.jumpHigh();
      }
      this.jy += this.vy * dt;
      if (this.jy <= 0) {
        this.jy = 0;
        this.vy = 0;
        this.grounded = true;
      }
    }

    // след полозьев: пишем, пока санки на снегу
    const onSnow = this.grounded && this.fall <= 0;
    if (onSnow && this.trackStart === null) this.trackStart = this.d;
    if (!onSnow && this.trackStart !== null) {
      this.tracks.push([this.trackStart, this.d]);
      this.trackStart = null;
    }
    this.tracks = this.tracks.filter((t) => t[1] > this.d - PLAYER_X - 4);

    // столкновения (хитбоксы чуть меньше картинки — игра прощает)
    for (const o of this.obstacles) {
      if (o.fly) {
        o.fly.vy -= GRAVITY * dt;
        o.fly.y += o.fly.vy * dt;
        o.x += o.fly.vx * dt;
        o.s.rotation += dt * 8;
        if (o.fly.y < -40) o.s.visible = false;
        continue;
      }
      // ком и ворона начинают двигаться, как только показались на экране
      if (o.move && !o.active && o.x - this.d < this.gw + 16 - PLAYER_X) o.active = true;
      if (o.active) {
        o.x -= o.move * dt;
        if (o.grow) {
          // налипает снег: чем дальше прокатился, тем больше
          const g = o.grow;
          const k = g.s0 + (g.s1 - g.s0) * Math.min(Math.max((o.x - g.from) / (g.to - g.from), 0), 1);
          this.setBallScale(o, k);
          o.s.rotation += (-o.move * dt) / (o.h / 2);
        }
      }
      if (o.kind === 'hare') {
        const t = (this.time + o.phase) % HARE_PERIOD;
        const air = t < HARE_AIR;
        o.alt = air ? HARE_JUMP * Math.sin((Math.PI * t) / HARE_AIR) : 0;
        if (air && o.x - this.d < this.gw + 16 - PLAYER_X) o.x -= (HARE_HOP / HARE_AIR) * dt;
      }
      if (o.hit || this.invuln > 0) continue;
      if (o.kind === 'cliff') {
        // в обрыв падает тот, кто коснулся его санками, а не перелетел
        if (this.grounded && Math.abs(o.x - this.d) < o.w / 2 - 2) this.onHit(o);
        continue;
      }
      const overlap = Math.abs(o.x - this.d) < o.w / 2 + 3;
      // по высоте пересекаются: снегирь не выше препятствия и не целиком под ним
      if (overlap && this.jy < o.alt + o.h - 3 && this.jy + PLAYER_H - 3 > o.alt) this.onHit(o);
    }

    if (this.mode === 'run' && this.d >= this.params.length + 10) {
      this.mode = 'finish';
      sfx.fanfare();
    }
    if (this.mode === 'finish' && this.speed <= 0) {
      this.finishTimer += dt;
      if (this.finishTimer > 0.3 && this.mode === 'finish') {
        this.mode = 'done';
        this.showMessage('Ура, доехали! Снегирь в восторге 🎉', this.replay ? 'Готово' : 'Забрать награду', () => this.finish(true));
      }
    }
  }

  private onHit(o: Obstacle): void {
    o.hit = true;
    if (o.kind === 'cliff') {
      // снегирь летит вниз, а потом выбирается на другой стороне обрыва
      this.fall = CLIFF_FALL;
      this.fallTo = o.x + o.w / 2 + 4;
      this.vy = -20;
      this.grounded = false;
      this.coyote = 0;
      this.buffer = 0;
    } else {
      o.fly = o.kind === 'crow' ? { vx: 30, vy: 150, y: 0 } : { vx: 60, vy: 120, y: 0 };
    }
    this.lives -= 1;
    this.shake = 1;
    this.invuln = 1.3;
    this.renderHearts();
    if (navigator.vibrate) navigator.vibrate(60);
    if (o.kind === 'cliff') sfx.fall();
    else sfx.hit();
    if (this.lives <= 0) {
      this.mode = 'crash';
      setTimeout(() => sfx.lose(), o.kind === 'cliff' ? 800 : 350);
      this.showMessage('Ой! Снегирь кувыркнулся в сугроб. Попробуем ещё?', 'Ещё разок', () => {
        this.player.rotation = ANGLE;
        this.reset();
        this.mode = 'run';
      });
    }
  }

  private renderHearts(): void {
    const full = artDataUrl(HEART, PAL, 4);
    const empty = artDataUrl(HEART_EMPTY, PAL, 4);
    this.hud.hearts.replaceChildren(
      ...Array.from({ length: this.params.lives }, (_, i) => {
        const img = document.createElement('img');
        img.src = i < this.lives ? full : empty;
        return img;
      }),
    );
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

  private finish(won: boolean): void {
    this.hiss.stop();
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
    window.removeEventListener('pointerup', this.release);
    window.removeEventListener('pointercancel', this.release);
    this.root.classList.add('closing');
    setTimeout(() => {
      this.app.ticker.remove(this.tick);
      this.world.destroy({ children: true });
      this.root.remove();
      this.done(won);
    }, 250);
  }
}

function skyTexture(w: number, h: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const bands = ['#050820', '#081030', '#0c1640', '#121f50', '#1a2b62'];
  for (let y = 0; y < h; y++) {
    const f = Math.min((y / (h * 0.6)) * bands.length, bands.length - 1);
    const i = Math.floor(f);
    for (let x = 0; x < w; x++) {
      const next = i + 1 < bands.length && f - i > 0.6 && (x + y) % 2 === 0;
      ctx.fillStyle = next ? bands[i + 1] : bands[i];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const rand = rng(5);
  for (let i = 0; i < (w * h) / 300; i++) {
    ctx.fillStyle = rand() > 0.7 ? '#ffffff' : '#7d8ac0';
    ctx.fillRect(Math.floor(rand() * w), Math.floor(rand() * h * 0.6), 1, 1);
  }
  // луна
  ctx.fillStyle = '#f6efcf';
  const mx = w - 34;
  const my = 62;
  for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) if (x * x + y * y <= 68) ctx.fillRect(mx + x, my + y, 1, 1);
  ctx.fillStyle = '#e2d6ad';
  ctx.fillRect(mx + 2, my - 3, 3, 3);
  ctx.fillRect(mx - 4, my + 2, 2, 2);
  return canvasTexture(c);
}

function hillsTexture(): Texture {
  const w = 160;
  const h = 150;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const ridge = (x: number) => Math.round(26 + Math.sin((x / w) * Math.PI * 2) * 10 + Math.sin((x / w) * Math.PI * 6) * 4);
  for (let x = 0; x < w; x++) {
    const top = ridge(x);
    for (let y = top; y < h; y++) {
      ctx.fillStyle = y - top < 2 ? '#8da0d6' : (x + y) % 2 === 0 && y - top < 6 ? '#5f73ae' : '#3f5190';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // далёкий лес по гребню: тёмные силуэты ёлок разной высоты, иногда рощицами
  const rand = rng(7);
  for (let x = 3; x < w - 3; x += 3 + Math.floor(rand() * 7)) {
    const th = 4 + Math.floor(rand() * 5);
    const base = ridge(x) + 2;
    for (let r = 0; r < th; r++) {
      const half = Math.floor(r * 0.45);
      ctx.fillStyle = r === 0 ? '#3b4c86' : '#2a3870';
      ctx.fillRect(x - half, base - th + r, half * 2 + 1, 1);
    }
  }
  return canvasTexture(c);
}

function slopeTexture(w: number, h: number, lineY: (x: number) => number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < w; x++) {
    const line = lineY(x);
    // дальняя часть склона над трассой, с неровной кромкой
    const back = line - 30 - Math.round(Math.sin(x * 0.05) * 3 + Math.sin(x * 0.13) * 2);
    for (let y = Math.max(0, back); y < line; y++) {
      ctx.fillStyle = y === back ? '#dfe7fb' : y < back + 3 ? '#b9c6e6' : (x + y) % 2 === 0 && line - y < 4 ? '#c9d6f6' : '#a9b9e4';
      ctx.fillRect(x, y, 1, 1);
    }
    const top = line;
    for (let y = Math.max(0, top); y < h; y++) {
      const depth = y - top;
      let col = '#cfdaf5';
      if (depth === 0) col = '#ffffff';
      else if (depth < 3) col = '#eef3ff';
      else if (depth > 40) col = (x + y) % 2 === 0 ? '#a9b9e4' : '#b8c7ef';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvasTexture(c);
}

/**
 * Обрыв поперёк трассы: склон обрывается, внизу темнота до самого низа экрана.
 * По краям — слоистые скальные стенки с уступами, сверху нависают снежные карнизы с сосульками,
 * в глубине — дымка, которая густеет в темноту. Верх идёт по наклону трассы.
 */
function cliffTexture(w: number, gh: number): Texture {
  const rand = rng(w * 7919 + 13);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.ceil(w * SLOPE) + gh;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  };
  const topAt = (x: number) => Math.round(x * SLOPE);
  // неровная толщина стенок: скала то выпирает, то уходит вглубь
  const wallL = (d: number) => 3 + Math.round(1.3 * Math.sin(d * 0.33 + 1) + 0.8 * Math.sin(d * 0.9));
  const wallR = (d: number) => 3 + Math.round(1.3 * Math.sin(d * 0.29 + 4) + 0.8 * Math.sin(d * 1.1 + 2));
  const rock = ['#3a3550', '#463f60', '#2f2a45'];
  const abyss = ['#2b3870', '#212c5e', '#1a2350', '#141b40', '#0e1433', '#0a0f28', '#070a1f'];

  for (let x = 0; x < w; x++) {
    const top = topAt(x);
    for (let y = top; y < c.height; y++) {
      const d = y - top;
      const left = x < wallL(d);
      const right = x > w - 1 - wallR(d);
      let col: string;
      if (left || right) {
        // слои породы, у кромки — снежная шапка, по внутреннему краю — тень
        col = d < 2 ? '#ffffff' : d < 4 ? '#dfe7fb' : rock[Math.floor((d + (right ? 2 : 0)) / 4) % 3];
        const inner = left ? x === wallL(d) - 1 : x === w - wallR(d);
        if (d >= 4 && inner) col = '#221e33';
      } else {
        // дымка сверху густеет в темноту, переходы — шахматкой
        const f = d / 9;
        const i = Math.min(Math.floor(f), abyss.length - 1);
        const next = i + 1 < abyss.length && f - i > 0.5 && (x + y) % 2 === 0;
        col = abyss[next ? i + 1 : i];
      }
      px(x, y, col);
    }
  }

  // снег на уступах стенок: там, где скала выпирает сильнее, чем строкой выше
  for (let d = 8; d < 70; d++) {
    if (wallL(d) > wallL(d - 1) && rand() < 0.7) for (let x = wallL(d - 1) - 1; x < wallL(d); x++) px(x, topAt(x) + d, '#dfe7fb');
    if (wallR(d) > wallR(d - 1) && rand() < 0.7) for (let x = w - wallR(d); x <= w - wallR(d - 1); x++) px(x, topAt(x) + d, '#dfe7fb');
  }

  // снежные карнизы нависают над обрывом, под ними сосульки
  const cornice = (x0: number, dir: number) => {
    for (let i = 0; i < 4; i++) {
      const x = x0 + dir * i;
      const t = topAt(x);
      const depth = 3 - i;
      for (let k = 0; k < depth; k++) px(x, t + k, k === depth - 1 ? '#dfe7fb' : '#ffffff');
    }
    for (let i = 0; i < 5; i++) {
      if (rand() < 0.35) continue;
      const x = x0 + dir * i;
      const len = 2 + Math.floor(rand() * 5);
      const t = topAt(x) + Math.max(1, 3 - i);
      for (let k = 0; k < len; k++) px(x, t + k, k === 0 ? '#eaf6ff' : k === len - 1 ? '#d6eeff' : '#a8d4f5');
    }
  };
  cornice(wallL(0), 1);
  cornice(w - 1 - wallR(0), -1);

  // светлые пылинки дымки у входа в обрыв
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < w / 4; i++) {
    const x = 5 + Math.floor(rand() * (w - 10));
    px(x, topAt(x) + 4 + Math.floor(rand() * 18), '#9fb3ea');
  }
  ctx.globalAlpha = 1;
  return canvasTexture(c);
}
