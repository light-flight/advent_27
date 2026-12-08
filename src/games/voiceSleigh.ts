// Мини-игра «Сани Деда Мороза»: сани летят вправо, громкость голоса тянет их вверх,
// тишина — опускаются. Облетаем тучи с сосульками, ёлки, печные трубы и ворон.
// По ходу полёта день сменяется закатом, ночью со звёздами и северным сиянием.
// Лицо с фронтальной камеры — в окошке в углу; полёт записывается в видео вместе с лицом и голосом.
import { Application, Container, Graphics, Sprite, Texture, TilingSprite, UPDATE_PRIORITY, type Ticker } from 'pixi.js';
import { artDataUrl, artTexture, glowTexture, pixelTexture, rng } from '../pixel';
import { CROW_DOWN, CROW_UP, HEART, HEART_EMPTY, PAL } from '../sprites';
import { sfx } from '../sound';
import { el, toast } from '../ui/dom';
import {
  auroraTexture,
  BULB_COLORS,
  CAM_FRAME,
  camFrameCanvas,
  cloudArt,
  cloudBandTexture,
  crossStarTexture,
  discTexture,
  firArt,
  GROUND_H,
  groundTexture,
  hillsTexture,
  houseArt,
  mountainsTexture,
  puffTexture,
  REINDEER,
  SKY_DAY,
  SKY_NIGHT,
  SKY_SUNSET,
  skyTexture,
  SLEIGH,
  SLEIGH_ICON,
  STAR_ICON,
  villageTextures,
  VS_PAL,
} from './voiceSleighArt';
import { canRecord, GameRecorder, requestMedia, saveVideo, stopMedia, VoiceMeter, type FaceRect, type Media } from './voiceSleighMedia';

/** duration — сколько секунд лететь; lives — сколько столкновений сани выдержат. */
export type VoiceSleighParams = { duration: number; lives: number };

/** Сила тяжести и тяга при полной громкости, арт-пикселей/с². Висеть ровно — тяга GRAVITY/LIFT. */
const GRAVITY = 135;
const LIFT = 330;
const HOVER = GRAVITY / LIFT;
const MAX_UP = 105;
const MAX_DOWN = 115;
/** Скорость полёта растёт к финишу. */
const SPEED_START = 44;
const SPEED_END = 60;
/** Просвет между тучей и ёлкой/трубой: к финишу уже. */
const GAP_START = 128;
const GAP_END = 94;
/** Секунд между «воротами»: к финишу чаще. */
const GATE_START = 2.6;
const GATE_END = 2.0;
const CROW_SPEED = 22;
const CALIBRATE_TIME = 1.2;

/** Хитбоксы саней и оленя относительно центра саней (с запасом — игра прощает). */
const PLAYER_BOXES = [
  { x: -12, y: -2, w: 25, h: 11 },
  { x: -2, y: -10, w: 7, h: 8 },
  { x: 17, y: -6, w: 13, h: 11 },
];

type Shape = { t: 'rect'; x: number; y: number; w: number; h: number } | { t: 'tri'; a: [number, number]; b: [number, number]; c: [number, number] };
type Kind = 'cloud' | 'fir' | 'house' | 'crow';
type Obstacle = {
  kind: Kind;
  /** Мировая позиция левого края. */
  x: number;
  y: number;
  w: number;
  c: Container;
  base: Sprite;
  lit?: Sprite;
  glows: { s: Sprite; phase: number }[];
  shapes: Shape[];
  smoke?: { x: number; y: number; t: number };
  hit: boolean;
  /** Ворона летит навстречу, когда показалась. */
  vx: number;
  active: boolean;
  phase: number;
  owned: Texture[];
};
type Particle = {
  s: Sprite;
  vx: number;
  vy: number;
  life: number;
  max: number;
  /** Едет вместе с миром (дым, искры, снег от удара). */
  world: boolean;
  grow?: number;
  alpha: number;
  meteor?: boolean;
};
type Mode = 'intro' | 'asking' | 'calibrate' | 'ready' | 'run' | 'crash' | 'finish' | 'done';
type Button = { label: string; primary?: boolean; keepOpen?: boolean; onClick: (btn: HTMLButtonElement) => void };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function mix(c1: number, c2: number, t: number): number {
  const r = Math.round(lerp((c1 >> 16) & 255, (c2 >> 16) & 255, t));
  const g = Math.round(lerp((c1 >> 8) & 255, (c2 >> 8) & 255, t));
  const b = Math.round(lerp(c1 & 255, c2 & 255, t));
  return (r << 16) | (g << 8) | b;
}
/** Цвет по времени суток: день → закат → ночь. */
const todColor = (day: number, sunset: number, night: number, k: { sunset: number; night: number }) => mix(mix(day, sunset, k.sunset), night, k.night);

/** Игра рисуется в том же Pixi-приложении, что и дом. replay — повтор пройденного дня: награды не будет. */
export function playVoiceSleigh(app: Application, params: VoiceSleighParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new VoiceSleighGame(app, params, replay, resolve).start();
  });
}

class VoiceSleighGame {
  private root: HTMLElement;
  private hud: { hearts: HTMLElement; fill: HTMLElement; icon: HTMLElement; top: HTMLElement };
  private msg: HTMLElement;
  private banner: HTMLElement;
  private cam: { root: HTMLElement; frame: HTMLImageElement; meter: HTMLElement; mark: HTMLElement; rec: HTMLElement };
  private frameCanvas = camFrameCanvas();

  private world = new Container();
  private sky: { day: Sprite; sunset: Sprite; night: Sprite } = { day: new Sprite(), sunset: new Sprite(), night: new Sprite() };
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private starLayer = new Container();
  private sun = new Sprite();
  private sunGlow = new Sprite();
  private moon = new Sprite();
  private moonGlow = new Sprite();
  private aurora = new Container();
  private auroraCols: { s: Sprite; curtain: number; x: number }[] = [];
  private mountains!: TilingSprite;
  private hills!: TilingSprite;
  private village!: TilingSprite;
  private villageLit!: TilingSprite;
  private obstacleLayer = new Container();
  private cloudBand!: TilingSprite;
  private backFx = new Container();
  private player = new Container();
  private sleigh = new Sprite();
  private deer = new Sprite();
  private reins = new Graphics();
  private frontFx = new Container();
  private ground!: TilingSprite;
  private snowLayer = new Container();
  private snow: { s: Sprite; vx: number; vy: number }[] = [];
  private tex!: { deer: Texture[]; crow: Texture[]; glow: Texture; puff: Texture; aurora: Texture };

  private gw = 180;
  private gh = 320;
  private scale = 2;
  private screenW = 0;
  private screenH = 0;
  private px = 64;
  private groundY = 300;
  private minY = 24;

  private mode: Mode = 'intro';
  private obstacles: Obstacle[] = [];
  private particles: Particle[] = [];
  private d = 0;
  private runStart = 0;
  private totalDist = 0;
  private nextGate = 0;
  private lastCenter = 0;
  private py = 150;
  private vy = 0;
  private speed = 0;
  private time = 0;
  private clock = 0;
  private lives = 0;
  private invuln = 0;
  private shake = 0;
  private held = false;
  private sparkT = 0;
  private jingleT = 0;
  private meteorT = 5;
  private finishT = 0;
  private crashT = 0;
  private rand = rng(1);
  private seed = 1;

  private media: Media | null = null;
  private voice: VoiceMeter | null = null;
  private calibT = 0;
  private recorder: GameRecorder | null = null;
  private video: Promise<Blob | null> | null = null;
  private closed = false;
  /** Окошко с лицом становится прозрачным, когда сани пролетают под ним. */
  private camAlpha = 1;

  private keyDown = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (!e.repeat) this.press(true);
    }
    if (e.code === 'Escape') this.finish(false);
  };
  private keyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') this.held = false;
  };
  private release = () => {
    this.held = false;
  };
  private tick = (tk: Ticker) => this.update(tk);
  /** После отрисовки Pixi — кадр в запись. */
  private recordTick = () => this.recorder?.draw(performance.now());

  constructor(
    private app: Application,
    private params: VoiceSleighParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const heartsEl = el('div', 'hearts');
    const fill = el('div', 'progress-fill');
    const icon = el('img', 'progress-bird vs-progress-sleigh') as HTMLImageElement;
    icon.src = artDataUrl(SLEIGH_ICON, VS_PAL, 3);
    const star = el('img', 'progress-flag vs-progress-star') as HTMLImageElement;
    star.src = artDataUrl(STAR_ICON, VS_PAL, 3);
    const progress = el('div', 'progress', [fill, icon, star]);
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    const top = el('div', 'game-hud', [heartsEl, progress, close]);
    this.hud = { hearts: heartsEl, fill, icon, top };
    this.msg = el('div', 'game-msg');
    this.banner = el('div', 'game-banner');

    const frame = el('img', 'vs-frame') as HTMLImageElement;
    frame.src = this.frameCanvas.toDataURL();
    const mark = el('div', 'vs-meter-mark');
    const meterFill = el('div', 'vs-meter-fill');
    const meter = el('div', 'vs-meter', [meterFill, mark]);
    const rec = el('div', 'vs-rec', ['REC']);
    const camRoot = el('div', 'vs-cam', [frame, rec, meter]);
    this.cam = { root: camRoot, frame, meter: meterFill, mark, rec };

    this.root = el('div', 'game game-voice', [top, camRoot, this.banner, this.msg]);
    document.body.appendChild(this.root);
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      this.press();
    });
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('pointerup', this.release);
    window.addEventListener('pointercancel', this.release);
    // для отладки в dev-сборке: window.__vs
    if (import.meta.env.DEV) (window as unknown as { __vs: unknown }).__vs = this;

    this.tex = {
      deer: REINDEER.map((r) => artTexture(r, VS_PAL)),
      crow: [artTexture(withRim(CROW_UP), PAL), artTexture(withRim(CROW_DOWN), PAL)],
      glow: glowTexture(),
      puff: puffTexture(),
      aurora: auroraTexture(),
    };

    this.mountains = new TilingSprite({ texture: mountainsTexture(), width: 10, height: 96 });
    this.hills = new TilingSprite({ texture: hillsTexture(), width: 10, height: 70 });
    const village = villageTextures();
    this.village = new TilingSprite({ texture: village.base, width: 10, height: 48 });
    this.villageLit = new TilingSprite({ texture: village.lit, width: 10, height: 48 });
    this.ground = new TilingSprite({ texture: groundTexture(), width: 10, height: GROUND_H + 4 });
    this.cloudBand = new TilingSprite({ texture: cloudBandTexture(), width: 10, height: 30 });

    this.sun.texture = discTexture(9, { body: '#fff7d6', rim: '#ffe08a' });
    this.moon.texture = discTexture(8, { body: '#f6efcf', rim: '#ddd2a8', spots: '#e2d6ad' });
    for (const s of [this.sun, this.moon]) s.anchor.set(0.5);
    for (const g of [this.sunGlow, this.moonGlow]) {
      g.texture = this.tex.glow;
      g.anchor.set(0.5);
      g.blendMode = 'add';
    }
    this.aurora.blendMode = 'add';

    this.world.addChild(
      this.sky.day,
      this.sky.sunset,
      this.sky.night,
      this.starLayer,
      this.aurora,
      this.sunGlow,
      this.sun,
      this.moonGlow,
      this.moon,
      this.mountains,
      this.hills,
      this.village,
      this.villageLit,
      this.backFx,
      this.obstacleLayer,
      this.cloudBand,
      this.player,
      this.frontFx,
      this.ground,
      this.snowLayer,
    );
    this.villageLit.blendMode = 'add';

    this.sleigh.texture = artTexture(SLEIGH, VS_PAL);
    this.sleigh.anchor.set(0.5);
    this.sleigh.y = 0;
    this.deer.texture = this.tex.deer[0];
    this.player.addChild(this.reins, this.deer, this.sleigh);

    const crossStar = crossStarTexture();
    for (let i = 0; i < 90; i++) {
      const big = i < 8;
      const s = new Sprite(big ? crossStar : pixelTexture());
      if (big) s.anchor.set(0.5);
      s.tint = Math.random() < 0.3 ? 0xbfd0ff : 0xffffff;
      this.starLayer.addChild(s);
      this.stars.push({ s, phase: Math.random() * 10, speed: 1 + Math.random() * 3 });
    }
    for (let curtain = 0; curtain < 2; curtain++)
      for (let i = 0; i < 160; i++) {
        const s = new Sprite(this.tex.aurora);
        s.width = 2;
        s.tint = curtain ? 0xc8b4ff : 0xffffff;
        this.aurora.addChild(s);
        this.auroraCols.push({ s, curtain, x: i * 2 });
      }
    for (let i = 0; i < 90; i++) {
      const s = new Sprite(pixelTexture());
      const big = Math.random() < 0.25;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.95 : 0.65;
      this.snowLayer.addChild(s);
      this.snow.push({ s, vx: -(big ? 20 : 10) - Math.random() * 8, vy: (big ? 24 : 13) + Math.random() * 8 });
    }

    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);
    this.app.ticker.add(this.recordTick, undefined, UPDATE_PRIORITY.UTILITY);
    this.layout();
    this.reset();
    this.intro();
  }

  // ---------- сценарий ----------

  private intro(): void {
    const hasMedia = !!navigator.mediaDevices?.getUserMedia;
    const text = hasMedia
      ? 'Дед Мороз: «Хо-хо-хо!.. Ох, батюшки, опаздываю!» Его сани летят от твоего голоса: кричи «Хо-хо-хо!» — чем громче, тем выше. Замолчишь — снижаются. Включим камеру и микрофон — я запишу полёт с твоим лицом.'
      : 'Дед Мороз: «Хо-хо-хо!.. Ох, батюшки, опаздываю!» Держи палец на экране — сани взлетают, отпустишь — снижаются. Облетай тучи, ёлки, трубы и ворон.';
    this.showMessage(text, [
      {
        label: hasMedia ? 'Включить камеру' : 'Полетели!',
        primary: true,
        onClick: () => (hasMedia ? this.askMedia() : this.ready()),
      },
    ]);
  }

  /** Тап по кнопке: AudioContext и getUserMedia — синхронно в жесте, иначе iOS не разрешит. */
  private askMedia(): void {
    this.mode = 'asking';
    let actx: AudioContext | null = null;
    try {
      actx = new AudioContext();
      void actx.resume();
    } catch {
      actx = null;
    }
    this.showBanner('Разреши камеру и микрофон…');
    void requestMedia().then((media) => {
      if (this.closed) {
        stopMedia(media);
        void actx?.close();
        return;
      }
      this.media = media;
      if (media?.audio && actx) {
        this.voice = new VoiceMeter(actx);
        this.voice.attach(media.audio);
      } else void actx?.close();
      if (media?.video) {
        media.video.className = 'vs-video';
        this.cam.root.prepend(media.video);
        this.cam.root.classList.add('show');
      }
      this.cam.root.classList.toggle('with-meter', !!this.voice);
      if (this.voice) {
        this.mode = 'calibrate';
        this.calibT = 0;
        this.showBanner('Тсс… секунду тишины');
      } else {
        this.hideBanner();
        toast(media ? 'Микрофона нет — управляем пальцем' : 'Без микрофона — управляем пальцем');
        this.ready();
      }
    });
  }

  private ready(): void {
    this.mode = 'ready';
    const text = this.voice
      ? 'Микрофон слушает! Покричи — шкала у окошка растёт. Обычный голос держит сани ровно, громкий — поднимает. Облетай тучи, ёлки, трубы и ворон!'
      : 'Держи палец на экране — сани взлетают, отпустишь — снижаются. Облетай тучи, ёлки, трубы и ворон!';
    this.showMessage(text, [{ label: 'Полетели!', primary: true, onClick: () => this.run() }]);
  }

  private run(): void {
    this.reset();
    this.mode = 'run';
    this.hideBanner();
    if (!this.voice) {
      this.showBanner('Держи палец — сани вверх');
      setTimeout(() => this.mode === 'run' && this.hideBanner(), 2500);
    }
    this.startRecording();
  }

  private startRecording(): void {
    this.video = null;
    if (!canRecord()) return;
    this.recorder = new GameRecorder(this.app.canvas, () => ({ w: this.app.screen.width, h: this.app.screen.height }), () => this.faceRect(), this.media?.audio ?? null);
    if (!this.recorder.start()) this.recorder = null;
    this.cam.rec.classList.toggle('on', !!this.recorder);
  }

  /** Остановить запись; delay — дописать ещё немного (сани улетают за край). */
  private stopRecording(delay = 0): void {
    const rec = this.recorder;
    if (!rec) return;
    this.video = new Promise<void>((r) => setTimeout(r, delay)).then(() => {
      this.cam.rec.classList.remove('on');
      return rec.stop();
    });
  }

  private faceRect(): FaceRect | null {
    const v = this.media?.video;
    if (!v || !this.cam.root.classList.contains('show')) return null;
    const frame = this.cam.frame.getBoundingClientRect();
    const { w, h, hole } = CAM_FRAME;
    const kx = frame.width / w;
    const ky = frame.height / h;
    const holeRect = new DOMRect(frame.x + hole.x * kx, frame.y + hole.y * ky, hole.w * kx, hole.h * ky);
    return { video: v, hole: holeRect, frame, frameImg: this.frameCanvas, alpha: this.camAlpha };
  }

  /** fromKey — пробел на компьютере работает всегда; тап по экрану — только без микрофона. */
  private press(fromKey = false): void {
    if (this.mode !== 'run') return;
    if (this.voice && !fromKey) return;
    this.held = true;
    // без микрофона палец — тяга; короткий тап тоже чуть подкидывает
    if (!this.voice) this.vy = Math.min(this.vy, -70);
  }

  // ---------- раскладка и сброс ----------

  private layout(): void {
    const sw = (this.screenW = this.app.screen.width);
    const sh = (this.screenH = this.app.screen.height);
    this.scale = Math.min(sw / 180, sh / 300);
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);
    this.px = Math.round(this.gw * 0.3);
    this.groundY = this.gh - GROUND_H;
    const hudBottom = this.hud.top.getBoundingClientRect().bottom;
    this.minY = Math.ceil((hudBottom + 6) / this.scale);

    const horizon = this.groundY - 30;
    this.sky.day.texture = skyTexture(SKY_DAY, this.gw, this.gh, horizon);
    this.sky.sunset.texture = skyTexture(SKY_SUNSET, this.gw, this.gh, horizon);
    this.sky.night.texture = skyTexture(SKY_NIGHT, this.gw, this.gh, horizon);
    for (const t of [this.mountains, this.hills, this.village, this.villageLit, this.ground, this.cloudBand]) t.width = this.gw;
    this.cloudBand.y = Math.min(0, this.minY - 4 - 30);
    this.mountains.y = this.groundY - 28 - 96;
    this.hills.y = this.groundY - 6 - 70;
    this.village.y = this.villageLit.y = this.groundY + 6 - 48;
    this.ground.y = this.groundY - 4;
    for (const st of this.stars) st.s.position.set(Math.floor(Math.random() * this.gw), Math.floor(Math.random() * (this.groundY - 70)));
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);
  }

  private reset(): void {
    for (const o of this.obstacles) this.removeObstacle(o);
    for (const p of this.particles) p.s.destroy();
    this.obstacles = [];
    this.particles = [];
    this.seed = Math.floor(Math.random() * 1e9);
    this.rand = rng(this.seed);
    this.runStart = this.d;
    this.totalDist = (this.params.duration * (SPEED_START + SPEED_END)) / 2;
    this.nextGate = this.d + this.gw + 50;
    this.py = this.lastCenter = (this.minY + this.groundY) / 2;
    this.vy = 0;
    this.time = 0;
    this.lives = this.params.lives;
    this.invuln = 0;
    this.finishT = 0;
    this.crashT = 0;
    this.held = false;
    this.player.rotation = 0;
    this.player.alpha = 1;
    this.renderHearts();
  }

  // ---------- препятствия ----------

  private spawnGates(): void {
    while (this.nextGate - this.d < this.gw + 40) {
      const x = this.nextGate;
      const meet = x - this.px - this.runStart;
      const p = clamp(meet / this.totalDist);
      // последние полторы секунды — чистое небо до финиша
      if (meet > this.totalDist - SPEED_END * 1.8) {
        this.nextGate = Infinity;
        return;
      }
      const speed = lerp(SPEED_START, SPEED_END, p);
      const spacing = speed * lerp(GATE_START, GATE_END, p) * (0.9 + this.rand() * 0.25);
      this.addGate(x, p);
      // ворона — между воротами, на пути саней
      if (p > 0.15 && this.rand() < 0.35 + 0.3 * p) {
        const next = this.lastCenter + (this.rand() - 0.5) * 50;
        this.addCrow(x + spacing * 0.55, clamp(next, this.minY + 16, this.groundY - 26), speed);
      }
      this.nextGate += spacing;
    }
  }

  private addGate(x: number, p: number): void {
    const gap = lerp(GAP_START, GAP_END, p);
    const lo = this.minY + gap / 2 + 4;
    const hi = this.groundY - gap / 2 - 6;
    const maxDelta = lerp(60, 100, p);
    const center = clamp(this.lastCenter + (this.rand() * 2 - 1) * maxDelta, lo, hi);
    this.lastCenter = center;
    const gapTop = center - gap / 2;
    const gapBot = center + gap / 2;
    const r = this.rand();
    const hasTop = r > 0.14 && gapTop > 26;
    const hasBot = r < 0.86 && this.groundY - gapBot > 28;
    if (hasTop) this.addCloud(x, gapTop);
    if (hasBot) {
      const h = Math.round(this.groundY + 6 - gapBot);
      if (h >= 40 && this.rand() < 0.45) this.addHouse(x, gapBot, h);
      else this.addFir(x, gapBot, h);
    }
  }

  private makeObstacle(kind: Kind, x: number, y: number, tex: Texture, w: number, extra: Partial<Obstacle> = {}): Obstacle {
    const c = new Container();
    const base = new Sprite(tex);
    c.addChild(base);
    this.obstacleLayer.addChild(c);
    const o: Obstacle = { kind, x, y, w, c, base, glows: [], shapes: [], hit: false, vx: 0, active: false, phase: this.rand() * 10, owned: [tex], ...extra };
    this.obstacles.push(o);
    return o;
  }

  private addCloud(x: number, gapTop: number): void {
    const w = 40 + Math.floor(this.rand() * 12);
    const bottom = Math.round(gapTop - 4);
    const top = -8;
    const bodyH = bottom - top;
    const tex = artTexture(cloudArt(w, bodyH, Math.floor(this.rand() * 1e9)), VS_PAL);
    const o = this.makeObstacle('cloud', x - (w - 40) / 2, top, tex, w);
    // кверху туча уже; сосульки кончиками прощаем — хитбокс до кромки тучи
    const narrow = w * 0.62;
    o.shapes.push({ t: 'rect', x: (w - narrow) / 2 + 2, y: 0, w: narrow - 4, h: bodyH });
    o.shapes.push({ t: 'rect', x: 3, y: Math.max(0, bodyH - 16), w: w - 6, h: 17 });
  }

  private addFir(x: number, gapBot: number, h: number): void {
    const art = firArt(h, Math.floor(this.rand() * 1e9));
    const tex = artTexture(art.rows, VS_PAL);
    const o = this.makeObstacle('fir', x, Math.round(gapBot), tex, art.w);
    const cx = art.w / 2;
    // ёлка — треугольник, ниже, где ярусы перестают расширяться, — столбик
    const yMax = Math.min(h, (art.w / 2 - 4.5) / 0.32 + 4);
    o.shapes.push({ t: 'tri', a: [cx, art.star ? 3 : 2], b: [0, yMax], c: [art.w, yMax] });
    if (yMax < h) o.shapes.push({ t: 'rect', x: 1, y: yMax, w: art.w - 2, h: h - yMax });
    for (const [bx, by, col] of art.bulbs) {
      const g = new Sprite(this.tex.glow);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.tint = BULB_COLORS[col];
      g.width = g.height = 9;
      g.position.set(bx + 0.5, by + 0.5);
      o.c.addChild(g);
      o.glows.push({ s: g, phase: this.rand() * 10 });
    }
    if (art.star) {
      const g = new Sprite(this.tex.glow);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.tint = 0xffd257;
      g.width = g.height = 18;
      g.position.set(Math.floor(cx) + 0.5, 1.5);
      o.c.addChild(g);
      o.glows.push({ s: g, phase: -1 });
    }
  }

  private addHouse(x: number, gapBot: number, h: number): void {
    const art = houseArt(h, Math.floor(this.rand() * 1e9));
    const tex = artTexture(art.rows, VS_PAL);
    const litTex = artTexture(art.lit, VS_PAL);
    // горка шире домика: сдвигаем, чтобы домик стоял там же, где были бы «ворота»
    const o = this.makeObstacle('house', x - art.ox, Math.round(gapBot), tex, art.w);
    o.lit = new Sprite(litTex);
    o.c.addChild(o.lit);
    o.owned.push(litTex);
    const { ox, houseW: hw, houseH } = art;
    const eaves = art.roofY + 15;
    o.shapes.push({ t: 'rect', x: art.chimney.x, y: 1, w: art.chimney.w, h: eaves });
    o.shapes.push({ t: 'tri', a: [ox + hw / 2, art.roofY + 1], b: [ox + 1, eaves + 1], c: [ox + hw - 1, eaves + 1] });
    o.shapes.push({ t: 'rect', x: ox + 4, y: eaves, w: hw - 8, h: houseH - eaves });
    if (h > houseH) {
      // горка: середина и скаты
      o.shapes.push({ t: 'rect', x: ox + 1, y: houseH - 2, w: hw - 2, h: h - houseH + 2 });
      o.shapes.push({ t: 'tri', a: [ox + 1, houseH], b: [ox + 1, h], c: [2, h] });
      o.shapes.push({ t: 'tri', a: [ox + hw - 1, houseH], b: [ox + hw - 1, h], c: [art.w - 2, h] });
    }
    o.smoke = { x: art.chimney.x + art.chimney.w / 2, y: -1, t: 0 };
    for (const [wx, wy] of art.windows) {
      const g = new Sprite(this.tex.glow);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.tint = 0xffb84a;
      g.width = g.height = 26;
      g.position.set(wx + 4, wy + 4);
      o.c.addChild(g);
      o.glows.push({ s: g, phase: this.rand() * 10 });
    }
  }

  private addCrow(meet: number, y: number, speed: number): void {
    // ворона летит навстречу, как только показалась, — ставим дальше точки встречи
    const ahead = this.gw + 16 - this.px;
    const x = meet + (ahead * CROW_SPEED) / (speed + CROW_SPEED);
    const o = this.makeObstacle('crow', x, y, this.tex.crow[0], 15, { vx: CROW_SPEED });
    o.owned = [];
    o.base.scale.set(1);
    o.shapes.push({ t: 'rect', x: 3, y: 3, w: 9, h: 5 });
  }

  private removeObstacle(o: Obstacle): void {
    o.c.destroy({ children: true });
    for (const t of o.owned) t.destroy(true);
  }

  // ---------- кадр ----------

  private update(tk: Ticker): void {
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    if (this.app.screen.width !== this.screenW || this.app.screen.height !== this.screenH) this.layout();
    this.clock += dt;

    if (this.voice) {
      this.voice.update(dt, this.mode === 'calibrate');
      if (this.mode === 'calibrate') {
        this.calibT += dt;
        if (this.calibT >= CALIBRATE_TIME) {
          this.voice.finishCalibration();
          this.hideBanner();
          this.ready();
        }
      }
      this.cam.meter.style.height = `${Math.round(this.voice.lift * 100)}%`;
      this.cam.meter.classList.toggle('up', this.voice.lift > HOVER);
    }

    if (this.mode === 'run' || this.mode === 'finish' || this.mode === 'crash') this.step(dt);
    else {
      // до старта сани висят и покачиваются, мир медленно плывёт
      this.speed = 18;
      this.d += this.speed * dt;
      this.py = (this.minY + this.groundY) / 2 + Math.sin(this.clock * 2) * 3;
      this.player.rotation = Math.sin(this.clock * 2 + 1) * 0.03;
    }
    this.shake = Math.max(0, this.shake - dt * 3);
    this.render(dt);
  }

  private step(dt: number): void {
    const p = clamp(this.time / this.params.duration);
    if (this.mode === 'run') {
      this.time += dt;
      this.speed = lerp(SPEED_START, SPEED_END, p);
      this.spawnGates();
    } else if (this.mode === 'finish') this.speed = lerp(this.speed, 30, dt);
    else this.speed = Math.max(0, this.speed - 40 * dt);
    this.d += this.speed * dt;
    this.invuln = Math.max(0, this.invuln - dt);

    // тяга: голос или палец
    let lift = 0;
    if (this.mode === 'run') {
      if (this.voice) lift = this.voice.lift;
      if (this.held) lift = Math.max(lift, 1);
    }
    if (this.mode === 'finish') {
      // финиш: сани взмывают и улетают вправо-вверх
      this.finishT += dt;
      this.vy = lerp(this.vy, -70, dt * 2);
      this.px += (40 + this.finishT * 60) * dt;
    } else if (this.mode === 'crash') {
      this.vy = Math.min(this.vy + GRAVITY * 1.5 * dt, MAX_DOWN * 1.3);
      this.player.rotation += dt * 6;
    } else {
      this.vy += (GRAVITY - LIFT * lift) * dt;
      this.vy -= this.vy * 0.7 * dt;
      this.vy = clamp(this.vy, -MAX_UP, MAX_DOWN);
    }
    this.py += this.vy * dt;

    // потолок под HUD и снег внизу: снег мягкий, сани скользят по нему без урона
    if (this.mode !== 'finish') {
      if (this.py - 11 < this.minY) {
        this.py = this.minY + 11;
        this.vy = Math.max(this.vy, 0);
      }
      const floor = this.groundY - 8;
      if (this.py > floor) {
        this.py = floor;
        if (this.vy > 30 && this.mode === 'run') this.burst(this.px, this.groundY - 2, 6, 0xffffff, 30);
        this.vy = Math.min(0, -this.vy * 0.15);
        if (this.mode === 'run' && Math.random() < dt * 20) this.spawn(this.px - 10 + Math.random() * 20, this.groundY - 2, -10 - Math.random() * 20, -15 - Math.random() * 20, 0.5, 0xffffff, true, 1);
      }
    }

    // бубенцы звенят в такт полёту, громче при подъёме
    this.jingleT -= dt;
    if (this.mode === 'run' && this.jingleT <= 0) {
      this.jingleT = 0.42 + Math.random() * 0.12;
      sfx.jingle(clamp(-this.vy / MAX_UP + 0.3));
    }

    this.moveObstacles(dt);

    if (this.mode === 'run' && this.time >= this.params.duration) {
      this.mode = 'finish';
      sfx.fanfare();
      this.burst(this.px, this.py, 30, 0xffe08a, 60);
    }
    if (this.mode === 'finish' && this.finishT > 1.8 && !this.msg.classList.contains('show')) {
      this.mode = 'done';
      this.stopRecording(600);
      this.endMessage(true);
    }
    if (this.mode === 'crash') {
      this.crashT += dt;
      if (this.py > this.groundY - 6) {
        this.py = this.groundY - 6;
        this.vy = 0;
      }
      if (this.crashT > 1.1 && !this.msg.classList.contains('show')) {
        this.stopRecording();
        this.endMessage(false);
      }
    }
  }

  private moveObstacles(dt: number): void {
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      const sx = o.x - this.d;
      if (o.vx && !o.active && sx < this.gw + 16) {
        o.active = true;
        if (this.mode === 'run') sfx.caw();
      }
      if (o.active) o.x -= o.vx * dt;
      if (sx + o.w < -40) {
        this.removeObstacle(o);
        this.obstacles.splice(i, 1);
        continue;
      }
      // дым из трубы
      if (o.smoke && sx > -20 && sx < this.gw + 20) {
        o.smoke.t -= dt;
        if (o.smoke.t <= 0) {
          o.smoke.t = 0.09 + Math.random() * 0.06;
          const pt = this.spawn(sx + o.smoke.x + (Math.random() - 0.5) * 3, o.y + o.smoke.y, -6 - Math.random() * 6, -14 - Math.random() * 8, 2.2 + Math.random(), 0xe8ecf6, true, 0.75, this.tex.puff);
          pt.grow = 1.2;
          pt.s.scale.set(0.5);
          this.backFx.addChild(pt.s);
        }
      }
      if (o.hit || this.invuln > 0 || this.mode !== 'run') continue;
      if (this.collides(o, sx)) this.onHit(o, sx);
    }
  }

  private collides(o: Obstacle, sx: number): boolean {
    for (const b of PLAYER_BOXES) {
      const bx = this.px + b.x;
      const by = this.py + b.y;
      for (const sh of o.shapes) {
        if (sh.t === 'rect') {
          const rx = sx + sh.x;
          const ry = o.y + sh.y + (o.kind === 'crow' ? Math.sin((this.clock + o.phase) * 6) : 0);
          if (bx < rx + sh.w && bx + b.w > rx && by < ry + sh.h && by + b.h > ry) return true;
        } else {
          const pts: [number, number][] = [
            [bx, by],
            [bx + b.w, by],
            [bx, by + b.h],
            [bx + b.w, by + b.h],
            [bx + b.w / 2, by + b.h],
            [bx + b.w / 2, by],
          ];
          const a: [number, number] = [sx + sh.a[0], o.y + sh.a[1]];
          const bb: [number, number] = [sx + sh.b[0], o.y + sh.b[1]];
          const c: [number, number] = [sx + sh.c[0], o.y + sh.c[1]];
          if (pts.some((pt) => inTri(pt, a, bb, c))) return true;
          if (a[0] >= bx && a[0] <= bx + b.w && a[1] >= by && a[1] <= by + b.h) return true;
        }
      }
    }
    return false;
  }

  private onHit(o: Obstacle, sx: number): void {
    o.hit = true;
    this.lives -= 1;
    this.invuln = 1.6;
    this.shake = 1;
    this.renderHearts();
    if (navigator.vibrate) navigator.vibrate(60);
    const below = o.kind === 'fir' || o.kind === 'house';
    const above = o.kind === 'cloud';
    // сани отбрасывает от препятствия
    if (below) this.vy = -70;
    else if (above) this.vy = 60;
    if (o.kind === 'crow') {
      sfx.hit();
      sfx.caw();
      this.burst(sx + 6, o.y + 4, 10, 0x1a1626, 40);
      o.c.visible = false;
    } else {
      sfx.poof();
      this.burst(this.px + 6, this.py + (below ? 8 : -8), 16, 0xffffff, 45);
    }
    if (this.lives <= 0) {
      this.mode = 'crash';
      this.crashT = 0;
      setTimeout(() => sfx.lose(), 400);
    }
  }

  // ---------- отрисовка ----------

  private render(dt: number): void {
    const p = clamp(this.time / this.params.duration);
    const k = { sunset: smooth(0.16, 0.34, p), night: smooth(0.42, 0.6, p) };
    const auroraK = smooth(0.7, 0.86, p);
    const lit = clamp(k.sunset * 0.35 + k.night);

    this.sky.sunset.alpha = k.sunset;
    this.sky.night.alpha = k.night;

    // солнце садится за горы, краснея; луна поднимается
    const horizon = this.mountains.y + 70;
    const sunT = smooth(0.08, 0.5, p);
    this.sun.position.set(Math.round(this.gw * 0.74), Math.round(lerp(this.gh * 0.17, horizon + 6, sunT)));
    this.sun.tint = mix(mix(0xffffff, 0xffb070, k.sunset), 0xff6a4a, smooth(0.3, 0.48, p));
    this.sunGlow.position.copyFrom(this.sun.position);
    this.sunGlow.width = this.sunGlow.height = 70;
    this.sunGlow.tint = mix(0xfff3c0, 0xff8a50, k.sunset);
    this.sunGlow.alpha = 0.55 * (1 - k.night);
    this.sun.alpha = 1 - smooth(0.46, 0.52, p);
    const moonT = smooth(0.45, 0.7, p);
    this.moon.position.set(Math.round(this.gw * 0.22), Math.round(lerp(horizon + 10, this.gh * 0.13, moonT)));
    this.moon.alpha = k.night;
    this.moonGlow.position.copyFrom(this.moon.position);
    this.moonGlow.width = this.moonGlow.height = 56;
    this.moonGlow.tint = 0xb8c8ff;
    this.moonGlow.alpha = 0.35 * k.night;

    for (const st of this.stars) st.s.alpha = k.night * (0.45 + 0.55 * Math.max(0, Math.sin(this.clock * st.speed + st.phase)));

    this.aurora.visible = auroraK > 0;
    if (this.aurora.visible) {
      this.aurora.alpha = auroraK;
      const t = this.clock;
      for (const col of this.auroraCols) {
        if (col.x > this.gw + 2) {
          col.s.visible = false;
          continue;
        }
        col.s.visible = true;
        const x = col.x;
        const c = col.curtain * 2.3;
        const base = this.gh * (0.3 + col.curtain * 0.07) + 12 * Math.sin(x * 0.03 + t * 0.35 + c) + 5 * Math.sin(x * 0.085 - t * 0.6 + c);
        const height = 48 + 26 * Math.sin(x * 0.021 + t * 0.22 + c * 1.7);
        const wave = 0.5 + 0.5 * Math.sin(x * 0.055 + t * 0.8 + c) * Math.sin(x * 0.017 - t * 0.3);
        col.s.position.set(x, Math.round(base - height));
        col.s.height = Math.round(height);
        col.s.alpha = (0.15 + 0.85 * wave * wave) * (col.curtain ? 0.6 : 1);
      }
    }

    // параллакс
    const sd = this.d;
    this.mountains.tilePosition.x = Math.round(-sd * 0.08);
    this.hills.tilePosition.x = Math.round(-sd * 0.22);
    this.village.tilePosition.x = this.villageLit.tilePosition.x = Math.round(-sd * 0.45);
    this.ground.tilePosition.x = Math.round(-sd);
    this.mountains.tint = todColor(0xffffff, 0xe39ab8, 0x34427a, k);
    this.hills.tint = todColor(0xffffff, 0xf2b0bf, 0x45548f, k);
    this.village.tint = todColor(0xffffff, 0xffc0bf, 0x5664a0, k);
    this.villageLit.alpha = lit * (0.85 + 0.15 * Math.sin(this.clock * 3));
    this.ground.tint = todColor(0xffffff, 0xffdcd4, 0x8f9ed6, k);

    const cloudTint = todColor(0xffffff, 0xffcfc6, 0x8391c8, k);
    this.cloudBand.tint = cloudTint;
    this.cloudBand.tilePosition.x = Math.round(-sd);
    const solidTint = todColor(0xffffff, 0xffd9c9, 0x8795cd, k);
    for (const o of this.obstacles) {
      const sx = o.x - this.d;
      o.c.visible = !(o.kind === 'crow' && o.hit) && sx > -60 && sx < this.gw + 60;
      if (!o.c.visible) continue;
      let y = o.y;
      if (o.kind === 'crow') {
        o.base.texture = this.tex.crow[Math.floor((this.clock + o.phase) * 8) % 2];
        o.base.tint = todColor(0xffffff, 0xffe0e0, 0xb0b8e0, k);
        y += Math.sin((this.clock + o.phase) * 6);
      } else o.base.tint = o.kind === 'cloud' ? cloudTint : solidTint;
      o.c.position.set(Math.round(sx), Math.round(y));
      if (o.lit) o.lit.alpha = lit;
      for (const g of o.glows) {
        const tw = g.phase < 0 ? 0.8 + 0.2 * Math.sin(this.clock * 4) : 0.65 + 0.35 * Math.sin(this.clock * 3 + g.phase);
        g.s.alpha = lit * tw * (o.kind === 'house' ? 0.55 : 0.9);
      }
    }

    // сани и олень
    const gallop = Math.floor(this.clock * 9) % 2;
    this.deer.texture = this.tex.deer[gallop];
    const bob = Math.round(Math.sin(this.clock * 9) * 0.8);
    this.deer.position.set(14, -9 + bob);
    this.drawReins(bob);
    if (this.mode === 'run' || this.mode === 'ready' || this.mode === 'intro' || this.mode === 'asking' || this.mode === 'calibrate')
      this.player.rotation = this.mode === 'run' ? clamp(this.vy / 400, -0.22, 0.22) : this.player.rotation;
    const sx = this.shake > 0 ? (Math.random() - 0.5) * 4 * this.shake : 0;
    const sy = this.shake > 0 ? (Math.random() - 0.5) * 4 * this.shake : 0;
    this.world.position.set(sx * this.scale, sy * this.scale);
    this.player.position.set(Math.round(this.px), Math.round(this.py));
    this.player.alpha = this.invuln > 0 && this.mode === 'run' && Math.floor(this.clock * 14) % 2 === 0 ? 0.35 : 1;
    const playerTint = todColor(0xffffff, 0xfff0ea, 0xd2daf8, k);
    this.sleigh.tint = this.deer.tint = playerTint;

    // волшебная пыльца за санями
    this.sparkT -= dt;
    if (this.sparkT <= 0 && this.mode !== 'crash') {
      this.sparkT = 0.03;
      const colors = [0xffe08a, 0xffffff, 0xffc0f0, 0xa8e8ff];
      const pt = this.spawn(this.px - 15 + Math.random() * 4, this.py + 3 + Math.random() * 8, -12 - Math.random() * 10, 4 + Math.random() * 10, 0.6 + Math.random() * 0.5, colors[Math.floor(Math.random() * 4)], true, 1);
      this.backFx.addChild(pt.s);
    }
    // падающие звёзды ночью
    this.meteorT -= dt;
    if (this.meteorT <= 0) {
      this.meteorT = 3 + Math.random() * 5;
      if (k.night > 0.7) {
        const m = this.spawn(this.gw * (0.4 + Math.random() * 0.6), 8 + Math.random() * this.gh * 0.25, -110 - Math.random() * 40, 45 + Math.random() * 20, 0.7, 0xffffff, false, 1);
        m.meteor = true;
        this.starLayer.addChild(m.s);
      }
    }

    this.updateParticles(dt);

    // снег сдувает назад: чем быстрее летим, тем сильнее
    const wind = 0.5 + this.speed / 40;
    for (const f of this.snow) {
      f.s.x += f.vx * wind * dt;
      f.s.y += f.vy * dt;
      if (f.s.x < -2) f.s.x = this.gw + 2;
      if (f.s.y > this.gh + 2) {
        f.s.y = -2;
        f.s.x = Math.random() * (this.gw + 30);
      }
    }

    // сани под окошком с лицом — окошко становится прозрачным
    if (this.cam.root.classList.contains('show')) {
      const r = this.cam.root.getBoundingClientRect();
      const k = this.scale;
      const over = this.px + 32 > r.left / k && this.px - 17 < (r.right + 18) / k && this.py + 12 > r.top / k && this.py - 13 < r.bottom / k;
      const target = over && this.mode !== 'done' ? 0.3 : 1;
      this.camAlpha += (target - this.camAlpha) * Math.min(1, dt * 8);
      this.cam.root.style.opacity = this.camAlpha.toFixed(2);
    }

    this.hud.fill.style.width = `${p * 100}%`;
    this.hud.icon.style.left = `${p * 100}%`;
  }

  /** Вожжи: от рукавицы Деда Мороза к упряжи оленя, с провисом. */
  private drawReins(bob: number): void {
    const a = { x: 9, y: -2 };
    const b = { x: 14 + 11, y: -9 + 9 + bob };
    this.reins.clear();
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = Math.round(lerp(a.x, b.x, t));
      const y = Math.round(lerp(a.y, b.y, t) + Math.sin(Math.PI * t) * 2.5);
      this.reins.rect(x, y, 1, 1);
    }
    this.reins.fill(0x3a2418);
  }

  private spawn(x: number, y: number, vx: number, vy: number, life: number, color: number, world: boolean, alpha: number, tex: Texture = pixelTexture()): Particle {
    const s = new Sprite(tex);
    s.anchor.set(0.5);
    s.tint = color;
    s.position.set(x, y);
    s.alpha = alpha;
    this.frontFx.addChild(s);
    const pt: Particle = { s, vx, vy, life: 0, max: life, world, alpha };
    this.particles.push(pt);
    return pt;
  }

  private burst(x: number, y: number, n: number, color: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const pt = this.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.5 + Math.random() * 0.5, color, true, 1);
      if (Math.random() < 0.3) pt.s.scale.set(2);
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      pt.s.x += (pt.vx - (pt.world ? this.speed : 0)) * dt;
      pt.s.y += pt.vy * dt;
      if (pt.grow) pt.s.scale.set(pt.s.scale.x + pt.grow * dt);
      const left = 1 - pt.life / pt.max;
      pt.s.alpha = pt.alpha * Math.min(1, left * 1.6);
      if (pt.meteor && pt.life < pt.max * 0.8) {
        const tail = this.spawn(pt.s.x, pt.s.y, 0, 0, 0.35, 0xbfd0ff, false, 0.8);
        this.starLayer.addChild(tail.s);
      }
      if (pt.life >= pt.max) {
        pt.s.destroy();
        this.particles.splice(i, 1);
      }
    }
  }

  // ---------- интерфейс ----------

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

  private showBanner(text: string): void {
    this.banner.textContent = text;
    this.banner.classList.add('show');
  }

  private hideBanner(): void {
    this.banner.classList.remove('show');
  }

  private showMessage(text: string, buttons: Button[]): HTMLButtonElement[] {
    const btns = buttons.map((b) => {
      const btn = el('button', b.primary ? 'btn' : 'btn btn-ghost', [b.label]);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!b.keepOpen) this.msg.classList.remove('show');
        b.onClick(btn);
      });
      return btn;
    });
    this.msg.replaceChildren(el('div', 'pixel-card', [el('p', '', [text]), el('div', 'vs-buttons', btns)]));
    this.msg.classList.add('show');
    return btns;
  }

  private endMessage(won: boolean): void {
    const buttons: Button[] = [];
    if (won) buttons.push({ label: this.replay ? 'Готово' : 'Забрать награду', primary: true, onClick: () => this.finish(true) });
    else
      buttons.push({
        label: 'Ещё разок',
        primary: true,
        onClick: () => {
          this.px = Math.round(this.gw * 0.3);
          this.run();
        },
      });
    const video = this.video;
    if (video) buttons.push({ label: 'Готовлю видео…', keepOpen: true, onClick: () => {} });
    const text = won ? 'Хо-хо-хо! Успели! Все подарки доставлены вовремя. Спасибо, внученька, без тебя бы не долетел!' : 'Ой! Сани зацепились, подарки посыпались в сугроб. Попробуем ещё?';
    const btns = this.showMessage(text, buttons);
    const saveBtn = video ? btns[btns.length - 1] : null;
    if (!saveBtn || !video) return;
    saveBtn.disabled = true;
    void video.then((blob) => {
      if (!blob || !saveBtn.isConnected) {
        saveBtn.remove();
        return;
      }
      saveBtn.disabled = false;
      saveBtn.textContent = 'Сохранить видео';
      const name = `sani-deda-moroza.${this.recorder?.extension ?? 'mp4'}`;
      saveBtn.onclick = (e) => {
        e.stopPropagation();
        void saveVideo(blob, name);
      };
    });
  }

  private finish(won: boolean): void {
    if (this.closed) return;
    this.closed = true;
    this.mode = 'done';
    void this.recorder?.stop();
    stopMedia(this.media);
    this.voice?.close();
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('pointerup', this.release);
    window.removeEventListener('pointercancel', this.release);
    this.root.classList.add('closing');
    setTimeout(() => {
      this.app.ticker.remove(this.tick);
      this.app.ticker.remove(this.recordTick);
      for (const o of this.obstacles) for (const t of o.owned) t.destroy(true);
      this.world.destroy({ children: true });
      this.root.remove();
      this.done(won);
    }, 250);
  }
}

/** Ворона чёрная — ночью на тёмном небе её не видно. Светлый ободок, будто подсвечена луной и снегом. */
function withRim(rows: string[]): string[] {
  const w = rows[0].length + 2;
  const g = [Array(w).fill('.'), ...rows.map((r) => ['.', ...r.split(''), '.']), Array(w).fill('.')];
  const out = g.map((r) => [...r]);
  for (let y = 0; y < g.length; y++)
    for (let x = 0; x < w; x++) {
      if (g[y][x] !== '.') continue;
      const near = [g[y - 1]?.[x], g[y + 1]?.[x], g[y][x - 1], g[y][x + 1]].some((c) => c && c !== '.');
      if (near) out[y][x] = 'l';
    }
  return out.map((r) => r.join(''));
}

function inTri(p: [number, number], a: [number, number], b: [number, number], c: [number, number]): boolean {
  const s = (p1: [number, number], p2: [number, number], p3: [number, number]) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
  const d1 = s(p, a, b);
  const d2 = s(p, b, c);
  const d3 = s(p, c, a);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

