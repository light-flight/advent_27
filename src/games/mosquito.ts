// Мини-игра «Комары»: медвежонок спит, на него летят комары, тап — шлёп. Продержаться до утра.
import { Application, Container, Graphics, Sprite, Texture, type Ticker } from 'pixi.js';
import { artDataUrl, artTexture, canvasTexture, glowTexture, pixelTexture, rng } from '../pixel';
import { Painter } from '../painter';
import { HEART, HEART_EMPTY, PAL } from '../sprites';
import { mosquitoWhine, sfx } from '../sound';
import { el } from '../ui/dom';
import {
  BEAR_PAL_EXTRA,
  BED,
  BUMP,
  bearHead,
  bloodySplat,
  FEET,
  type Face,
  fullMosquito,
  HEAD,
  MOON_ICON,
  MOSQUITO_DOWN,
  MOSQUITO_UP,
  PILLOW,
  QUILT,
  SLIPPERS,
  SPLAT,
  SUN_ICON,
  ZED,
} from './bearArt';

export type MosquitoParams = {
  /** Сколько секунд длится ночь. */
  duration: number;
  /** Сколько укусов медвежонок терпит, не просыпаясь. */
  lives: number;
};

const GP = { ...PAL, ...BEAR_PAL_EXTRA };

/** Радиус тапа в арт-пикселях: палец толстый, комар маленький — игра прощает. */
const TAP_R = 15;
/** Цикл дыхания: вдох (рот закрыт) и храп на выдохе. */
const BREATH = 2.8;
const INHALE = 0.55;

const SLEEP_TALK = [
  'Хр-р-р… мёд… целая бочка мёда…',
  'Мам, ещё пять минуточек… до весны…',
  'Не трожь малину… моя малина…',
  'Ммм… обнимашки…',
  'Шишка… хр-р… вкусная шишка…',
  'Хр-р-р-пс-с-с…',
];
const BITE_TALK = [
  'Ай! Кто тут жужжит?..',
  'М-м-м… щекотно…',
  'Жжж… сам ты жжж…',
  'Кыш… кыш…',
  'Откуда зимой комары?..',
  'Ну дайте поспать!..',
  'Чешется… хр-р…',
];
const FEET_TALK = ['Пятку! Кто укусил пятку?!', 'Ай, щекотно пяточкам!'];
const SWAT_WORDS = ['Шлёп!', 'Хлоп!', 'Бац!', 'Есть!', 'Попался!', 'Тсс!', 'Ага!'];
/** Четыре комара подряд и больше. */
const STREAK_WORDS = ['Гроза комаров!', 'Неудержимая!', 'Не жужжать!'];
const SAVE_WORDS = ['Не трожь мишку!', 'В последний миг!', 'Фух!'];

type Part = 'head' | 'feet' | 'quilt';
type Target = { part: Part; x: number; y: number };
type Bug = {
  s: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: 'fly' | 'drink' | 'leave';
  target: Target;
  speed: number;
  phase: number;
  /** Сколько ещё пить; всего пьёт drink секунд. */
  timer: number;
  drink: number;
  /** Кружит рядом, прежде чем сесть. */
  orbit: number;
  orbited: boolean;
  /** Влетел в форточку: проявляется постепенно. */
  fade: number;
  /** Шустрый: летает в разы быстрее и мечется в разные стороны. */
  fast: boolean;
  /** Ритм полёта: обычный ход, рывок или зависание — и сколько ещё так лететь. */
  pace: 'cruise' | 'dash' | 'hover';
  paceLeft: number;
  /** Скорость то нарастает, то спадает с такой частотой. */
  pulse: number;
  /** Куда сейчас метнулся — поворот от курса на цель, и сколько ещё так лететь. */
  jink: number;
  jinkLeft: number;
  /** Уже залетел в комнату — дальше не даём ему улетать за края. */
  inside: boolean;
};
type Fx = { s: Sprite | Graphics; life: number; max: number; vx: number; vy: number; grow?: number; base?: number };

/** Куда комары садятся, в координатах частей медвежонка. Голова — чаще всего. */
const TARGETS: { t: Target; w: number }[] = [
  { t: { part: 'head', x: 28, y: 24 }, w: 3 }, // нос
  { t: { part: 'head', x: 19, y: 25 }, w: 2 }, // щека
  { t: { part: 'head', x: 36, y: 24 }, w: 2 }, // щека
  { t: { part: 'head', x: 39, y: 13 }, w: 1.5 }, // ухо
  { t: { part: 'head', x: 6, y: 9 }, w: 0.7 }, // кисточка колпака
  { t: { part: 'feet', x: 6, y: 7 }, w: 1.5 },
  { t: { part: 'feet', x: 12, y: 11 }, w: 1.5 },
  { t: { part: 'quilt', x: 17, y: 9 }, w: 1 }, // лапа
  { t: { part: 'quilt', x: 55, y: 12 }, w: 0.8 },
];

export function playMosquito(app: Application, params: MosquitoParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new MosquitoGame(app, params, replay, resolve).start();
  });
}

class MosquitoGame {
  private root: HTMLElement;
  private hud: { hearts: HTMLElement; fill: HTMLElement; moon: HTMLElement; count: HTMLElement };
  private msg: HTMLElement;
  private say: HTMLElement;
  private banner: HTMLElement;

  private world = new Container();
  private room = new Sprite();
  private windowLayer = new Container();
  private sky = new Sprite();
  private dawn = new Graphics();
  private windowSnow: { s: Sprite; vy: number; vx: number }[] = [];
  private windowFrame = new Sprite();
  private candleFlame = new Sprite();
  private candle = new Sprite();
  private glows: { s: Sprite; base: number; phase: number; speed: number }[] = [];
  private garland = new Graphics();
  private bulbs: { s: Sprite; g: Sprite; i: number }[] = [];
  private dim = new Graphics();
  private bear = new Container();
  private parts!: Record<Part, Container>;
  private head = new Sprite();
  private faces!: Record<Face, Texture>;
  private face: Face = 'sleep';
  private feet = new Sprite();
  private quilt = new Sprite();
  private slippers = new Sprite();
  private clock = new Container();
  private clockFace = new Sprite();
  private hands = new Graphics();
  private fxLayer = new Container();
  private bugLayer = new Container();
  private tex!: { up: Texture; down: Texture; fullUp: Texture; fullDown: Texture; splat: Texture; blood: Texture; zed: Texture; bump: Texture };

  private gw = 180;
  private gh = 320;
  private scale = 2;
  private screenW = 0;
  private screenH = 0;
  private bx = 0;
  private by = 0;
  private win = { x: 0, y: 0, w: 44, h: 36 };

  private bugs: Bug[] = [];
  private fx: Fx[] = [];
  private mode: 'intro' | 'run' | 'lose' | 'morning' | 'done' = 'intro';
  private time = 0;
  private night = 0;
  /** Ночь кончилась: новые комары не прилетают, ждём, пока прихлопнут оставшихся. */
  private dawnBreak = false;
  private lives = 0;
  private bites = 0;
  private kills = 0;
  private spawnIn = 1;
  private lastKill = -10;
  private combo = 0;
  /** Сколько ещё медвежонок ворчит после укуса. */
  private react = 0;
  private jitter = 0;
  private feetWiggle = 0;
  private shake = 0;
  private lastBreath = 0;
  private nextTalk = 6;
  private sayTimer = 0;
  private dawnK = 0;
  private whine = mosquitoWhine();
  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') this.finish(false);
  };
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    private params: MosquitoParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const heartsEl = el('div', 'hearts');
    const fill = el('div', 'progress-fill');
    const moon = el('img', 'progress-bird progress-moon') as HTMLImageElement;
    moon.src = artDataUrl(MOON_ICON, GP, 3);
    const sun = el('img', 'progress-flag progress-sun') as HTMLImageElement;
    sun.src = artDataUrl(SUN_ICON, GP, 3);
    const progress = el('div', 'progress progress-night', [fill, moon, sun]);
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    const bugIcon = el('img') as HTMLImageElement;
    bugIcon.src = artDataUrl(MOSQUITO_UP, GP, 3);
    const count = el('span', '', ['0']);
    this.hud = { hearts: heartsEl, fill, moon, count };
    this.msg = el('div', 'game-msg');
    this.say = el('div', 'bear-say');
    this.banner = el('div', 'game-banner');
    this.root = el('div', 'game game-mosquito', [
      el('div', 'game-hud', [heartsEl, progress, close]),
      el('div', 'swat-count', [bugIcon, count]),
      this.say,
      this.banner,
      this.msg,
    ]);
    document.body.appendChild(this.root);
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      this.swat(e.clientX, e.clientY);
    });
    window.addEventListener('keydown', this.keyHandler);
    if (import.meta.env.DEV) (window as unknown as { __bugs: unknown }).__bugs = this;

    this.tex = {
      up: artTexture(MOSQUITO_UP, GP),
      down: artTexture(MOSQUITO_DOWN, GP),
      fullUp: artTexture(fullMosquito(MOSQUITO_UP), GP),
      fullDown: artTexture(fullMosquito(MOSQUITO_DOWN), GP),
      splat: artTexture(SPLAT, GP),
      blood: artTexture(bloodySplat(SPLAT), GP),
      zed: artTexture(ZED, GP),
      bump: artTexture(BUMP, GP),
    };
    this.faces = {
      sleep: artTexture(bearHead('sleep'), GP),
      snore: artTexture(bearHead('snore'), GP),
      annoyed: artTexture(bearHead('annoyed'), GP),
      awake: artTexture(bearHead('awake'), GP),
      happy: artTexture(bearHead('happy'), GP),
    };

    // окно: небо, снег за стеклом, рассвет, рама со шторками
    const snowBox = new Container();
    const mask = new Graphics();
    snowBox.mask = mask;
    for (let i = 0; i < 14; i++) {
      const s = new Sprite(pixelTexture());
      s.alpha = 0.6 + Math.random() * 0.4;
      snowBox.addChild(s);
      this.windowSnow.push({ s, vy: 6 + Math.random() * 6, vx: Math.random() * 3 - 1.5 });
    }
    this.windowFrame.texture = artTexture(windowArt(), GP);
    this.candle.texture = artTexture(CANDLE, GP);
    this.candle.anchor.set(0.5, 1);
    this.candleFlame.anchor.set(0.5, 1);
    this.windowLayer.addChild(this.sky, this.dawn, snowBox, mask, this.windowFrame, this.candle, this.candleFlame);

    // медвежонок в кровати
    const bed = new Sprite(artTexture(BED, GP));
    const pillow = new Sprite(artTexture(PILLOW, GP));
    pillow.position.set(8, 18);
    const headC = new Container();
    headC.position.set(34 - HEAD.cx, 16 - HEAD.cy);
    this.head.texture = this.faces.sleep;
    headC.addChild(this.head);
    const feetC = new Container();
    // пятки качаются от нижнего края
    feetC.pivot.set(9, 20);
    feetC.position.set(110 + 9, 5 + 20);
    this.feet.texture = artTexture(FEET, GP);
    feetC.addChild(this.feet);
    const quiltC = new Container();
    // одеяло «дышит» от нижнего края
    quiltC.position.set(40, 7 + 36);
    this.quilt.texture = artTexture(QUILT, GP);
    this.quilt.anchor.set(0, 1);
    quiltC.addChild(this.quilt);
    this.parts = { head: headC, feet: feetC, quilt: quiltC };
    this.bear.addChild(bed, pillow, headC, feetC, quiltC);

    this.slippers.texture = artTexture(SLIPPERS, GP);

    this.clockFace.texture = artTexture(clockArt(), GP);
    this.clockFace.anchor.set(10 / 21);
    this.clock.addChild(this.clockFace, this.hands);

    this.world.addChild(this.room, this.windowLayer, this.clock, this.garland, this.bear, this.slippers, this.dim, this.fxLayer, this.bugLayer);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);
    this.layout();
    this.reset();
    this.showMessage(
      `Медвежонок засыпает до весны, а вокруг — комары! Тапай по ним, пока не укусили. ${bitesText(this.params.lives)} — и он проснётся. Продержись до утра!`,
      'Спокойной ночи!',
      () => {
        this.mode = 'run';
      },
    );
  }

  private layout(): void {
    const sw = (this.screenW = this.app.screen.width);
    const sh = (this.screenH = this.app.screen.height);
    // на телефоне сцена во всю ширину — комары крупнее, по ним проще попасть
    this.scale = Math.min(sw / 162, sh / 250);
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    const floorY = Math.round(this.gh * 0.74);
    this.bx = Math.round(this.gw / 2 - 66);
    this.by = floorY - 53;
    this.bear.position.set(this.bx, this.by);
    this.slippers.position.set(this.bx + 14, floorY + 5);

    // окно — посередине стены между гирляндой и кроватью
    const wx = Math.round(this.gw / 2 - 4);
    const wy = Math.max(60, Math.round((60 + this.by) / 2 - 26));
    this.clock.position.set(Math.round(this.gw * 0.2), wy + 18);
    this.win = { x: wx + 13, y: wy + 4, w: 44, h: 36 };
    this.windowLayer.position.set(0, 0);
    this.windowFrame.position.set(wx, wy);
    this.sky.texture = skyTexture(this.win.w, this.win.h);
    this.sky.position.set(this.win.x, this.win.y);
    this.dawn.clear().rect(this.win.x, this.win.y, this.win.w, this.win.h).fill(0xffa878);
    const mask = this.windowLayer.children[3] as Graphics;
    mask.clear().rect(this.win.x, this.win.y, this.win.w, this.win.h).fill(0xffffff);
    for (const f of this.windowSnow) f.s.position.set(this.win.x + Math.random() * this.win.w, this.win.y + Math.random() * this.win.h);
    this.candle.position.set(wx + 22, wy + 41);
    this.candleFlame.position.set(wx + 22, wy + 34);

    this.room.texture = roomTexture(this.gw, this.gh, floorY);
    this.dim.clear().rect(0, 0, this.gw, this.gh).fill(0x0a0618);

    // свечение: свеча, окно, гирлянда
    for (const g of this.glows) g.s.destroy();
    this.glows = [];
    const glowTex = glowTexture(64);
    const glow = (x: number, y: number, w: number, h: number, tint: number, base: number, speed: number) => {
      const s = new Sprite(glowTex);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.tint = tint;
      s.position.set(x, y);
      s.width = w;
      s.height = h;
      this.fxLayer.addChild(s);
      this.glows.push({ s, base, phase: Math.random() * 10, speed });
      return s;
    };
    glow(wx + 22, wy + 32, 130, 130, 0xffa64d, 0.5, 1);
    glow(wx + 22, wy + 32, 22, 26, 0xffd27a, 0.6, 1.6);
    glow(this.win.x + this.win.w / 2, this.win.y + this.win.h / 2, 90, 80, 0x6f8cff, 0.18, 0.3);

    // гирлянда двумя провисающими дугами под HUD
    for (const b of this.bulbs) {
      b.s.destroy();
      b.g.destroy();
    }
    this.bulbs = [];
    const gy = 46;
    const sag = (x: number) => gy + 9 * Math.sin(Math.PI * (((x / (this.gw / 2)) % 1) + 1e-6));
    this.garland.clear();
    this.garland.moveTo(0, sag(0));
    for (let x = 1; x <= this.gw; x++) this.garland.lineTo(x, sag(x));
    this.garland.stroke({ width: 1, color: 0x1a1626 });
    const colors = [0xff6b6b, 0xffd257, 0x7ee0ff, 0x7dff9a, 0xff9de2];
    let i = 0;
    for (let x = 6; x < this.gw; x += 11, i++) {
      const s = new Sprite(pixelTexture());
      s.width = 2;
      s.height = 3;
      s.tint = colors[i % colors.length];
      s.position.set(Math.round(x), Math.round(sag(x)) + 1);
      this.garland.addChild(s);
      const g = new Sprite(glowTex);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.tint = s.tint;
      g.width = g.height = 16;
      g.position.set(x + 1, sag(x) + 3);
      this.fxLayer.addChild(g);
      this.bulbs.push({ s, g, i });
    }
  }

  private reset(): void {
    for (const b of this.bugs) b.s.destroy();
    for (const f of this.fx) f.s.destroy();
    this.bugs = [];
    this.fx = [];
    for (const p of Object.values(this.parts)) for (const c of [...p.children]) if (c.label === 'bump') c.destroy();
    this.lives = this.params.lives;
    this.bites = 0;
    this.kills = 0;
    this.night = 0;
    this.dawnBreak = false;
    this.banner.classList.remove('show');
    this.spawnIn = 1.2;
    this.react = 0;
    this.dawnK = 0;
    this.hud.count.textContent = '0';
    this.say.classList.remove('show');
    this.renderHearts();
  }

  // ---------- комары ----------

  private spawn(p: number): void {
    const r = Math.random();
    let x: number;
    let y: number;
    let fade = 0;
    const low = this.by + 30;
    if (r < 0.2) {
      // влетел в форточку
      x = this.win.x + 6 + Math.random() * (this.win.w - 12);
      y = this.win.y + 6 + Math.random() * (this.win.h - 12);
      fade = 1;
    } else if (r < 0.55) {
      x = -8;
      y = 50 + Math.random() * (low - 50);
    } else if (r < 0.9) {
      x = this.gw + 8;
      y = 50 + Math.random() * (low - 50);
    } else {
      x = 10 + Math.random() * (this.gw - 20);
      y = -8;
    }
    let pick = Math.random() * TARGETS.reduce((s, t) => s + t.w, 0);
    const target = (TARGETS.find((t) => (pick -= t.w) < 0) ?? TARGETS[0]).t;
    const s = new Sprite(this.tex.up);
    // якорь на кончике хоботка — он и касается медвежонка
    s.anchor.set(0.5 / 13, 3.5 / 8);
    this.bugLayer.addChild(s);
    const drink = 1.05 - 0.35 * p;
    // шустрых к утру всё больше
    const fast = Math.random() < 0.12 + 0.3 * p;
    this.bugs.push({
      s,
      x,
      y,
      vx: 0,
      vy: 0,
      state: 'fly',
      target,
      speed: fast ? 46 + Math.random() * 16 : 15 + 14 * p + Math.random() * 9,
      phase: Math.random() * 10,
      timer: drink,
      drink,
      orbit: 0,
      orbited: Math.random() > 0.3 + 0.2 * p,
      fade,
      fast,
      pace: 'cruise',
      paceLeft: 0.5 + Math.random() * 1.5,
      pulse: 1.5 + Math.random() * 2,
      jink: 0,
      jinkLeft: Math.random(),
      inside: false,
    });
  }

  /** Точка на медвежонке в координатах мира (голова дёргается, одеяло дышит). */
  private targetPos(t: Target): { x: number; y: number } {
    const part = this.parts[t.part];
    return this.world.toLocal(part.toGlobal(partLocal(t)));
  }

  private updateBugs(dt: number): void {
    for (let i = this.bugs.length - 1; i >= 0; i--) {
      const b = this.bugs[i];
      const full = b.state === 'leave' || (b.state === 'drink' && b.timer < b.drink * 0.5);
      const flap = Math.floor((this.time + b.phase) * 28) % 2 === 0;
      b.s.texture = full ? (flap ? this.tex.fullUp : this.tex.fullDown) : flap ? this.tex.up : this.tex.down;
      b.fade = Math.max(0, b.fade - dt * 1.5);
      b.s.alpha = 1 - b.fade;

      if (b.state === 'fly') {
        const t = this.targetPos(b.target);
        const dx = t.x - b.x;
        const dy = t.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        // перед посадкой некоторые кружат вокруг — дразнят
        if (!b.orbited && dist < 28) {
          b.orbited = true;
          b.orbit = 0.9 + Math.random() * 0.6;
        }
        this.updatePace(b, dt);
        // мечется: время от времени резко сворачивает с курса, шустрые — круто, хоть назад
        b.jinkLeft -= dt;
        if (b.jinkLeft <= 0) {
          const spread = b.fast ? 2.6 : 1.1;
          b.jink = (Math.random() * 2 - 1) * spread;
          b.jinkLeft = b.fast ? 0.25 + Math.random() * 0.4 : 0.4 + Math.random() * 0.8;
        }
        // у самой цели перестаёт метаться, иначе никогда не сядет
        const turn = b.jink * Math.max(0, Math.min(1, (dist - 14) / 40));
        const nx = (dx / dist) * Math.cos(turn) - (dy / dist) * Math.sin(turn);
        const ny = (dx / dist) * Math.sin(turn) + (dy / dist) * Math.cos(turn);
        let ux: number;
        let uy: number;
        if (b.orbit > 0) {
          b.orbit -= dt;
          ux = -ny * 1.1 + nx * 0.15;
          uy = nx * 1.1 + ny * 0.15;
        } else {
          // зигзаг поперёк пути, у самой цели — ровнее
          const wob = Math.sin(this.time * 5 + b.phase) * Math.min(1, dist / 30) * 0.9;
          ux = nx - ny * wob;
          uy = ny + nx * wob + Math.sin(this.time * 11 + b.phase) * 0.25;
        }
        // залетевший в комнату за края не вылетает: у стенки разворачивается
        if (!b.inside && b.x > 4 && b.x < this.gw - 4 && b.y > 30) b.inside = true;
        if (b.inside) {
          if (b.x < 4) ux = Math.abs(ux);
          if (b.x > this.gw - 4) ux = -Math.abs(ux);
          if (b.y < 30) uy = Math.abs(uy);
          if (b.y > this.gh - 6) uy = -Math.abs(uy);
        }
        const speed = b.speed * this.paceMul(b);
        const k = Math.min(1, dt * (b.fast ? 7 : 4));
        b.vx += (ux * speed - b.vx) * k;
        b.vy += (uy * speed - b.vy) * k;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (Math.abs(b.vx) > 2) b.s.scale.x = b.vx > 0 ? -1 : 1;
        if (dist < 2.5 && b.orbit <= 0) {
          b.state = 'drink';
          // садится хоботком к цели: тело снаружи, а не внутри головы
          if (b.target.part === 'head') b.s.scale.x = b.target.x >= HEAD.cx ? 1 : -1;
          else if (b.target.part === 'feet') b.s.scale.x = 1;
        }
      } else if (b.state === 'drink') {
        const t = this.targetPos(b.target);
        b.x = t.x;
        b.y = t.y + Math.sin(this.time * 30) * 0.3;
        b.timer -= dt;
        if (b.timer <= 0 && this.mode === 'run') this.bite(b);
      } else {
        // улетает, пьяно покачиваясь
        b.vy += Math.sin(this.time * 6 + b.phase) * 30 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < -20 || b.x > this.gw + 20 || b.y < -20) {
          b.s.destroy();
          this.bugs.splice(i, 1);
          continue;
        }
      }
      b.s.position.set(Math.round(b.x), Math.round(b.y));
    }
    const buzzing = this.bugs.filter((b) => b.state === 'fly').length;
    this.whine.set(this.mode === 'run' || this.mode === 'intro' ? buzzing : 0);
  }

  /** Ритм полёта: летит, вдруг делает рывок, потом на миг зависает — и снова. */
  private updatePace(b: Bug, dt: number): void {
    b.paceLeft -= dt;
    if (b.paceLeft > 0) return;
    if (b.pace === 'cruise') {
      b.pace = 'dash';
      b.paceLeft = 0.2 + Math.random() * 0.3;
    } else if (b.pace === 'dash' && Math.random() < 0.6) {
      b.pace = 'hover';
      b.paceLeft = 0.15 + Math.random() * 0.35;
    } else {
      b.pace = 'cruise';
      b.paceLeft = (b.fast ? 0.4 : 0.7) + Math.random() * 1.6;
    }
  }

  /** Множитель скорости: плавно дышит, в рывке — резко быстрее, в зависании — почти стоит. */
  private paceMul(b: Bug): number {
    const wave = 1 + 0.4 * Math.sin(this.time * b.pulse + b.phase);
    if (b.pace === 'dash') return wave * (b.fast ? 1.7 : 2.4);
    if (b.pace === 'hover') return 0.15;
    return wave;
  }

  private shoo(b: Bug, fast = false): void {
    b.state = 'leave';
    const dir = b.x < this.gw / 2 ? -1 : 1;
    b.vx = dir * (fast ? 60 : 22);
    b.vy = fast ? -40 : -14;
  }

  private bite(b: Bug): void {
    this.shoo(b);
    this.lives -= 1;
    this.bites += 1;
    this.renderHearts();
    // шишка остаётся на месте укуса
    const part = this.parts[b.target.part];
    const bump = new Sprite(this.tex.bump);
    bump.label = 'bump';
    bump.anchor.set(0.5);
    bump.position.copyFrom(partLocal(b.target));
    part.addChild(bump);
    this.react = 1.4;
    this.jitter = 0.35;
    if (b.target.part === 'feet') this.feetWiggle = 0.6;
    this.shake = 0.5;
    sfx.bite();
    if (navigator.vibrate) navigator.vibrate(40);
    const t = this.targetPos(b.target);
    this.pop(t.x, t.y - 6, 'Ай!', 'pop-ouch');
    if (this.lives <= 0) {
      this.lose();
      return;
    }
    this.talk(pickOne(b.target.part === 'feet' ? FEET_TALK : BITE_TALK));
  }

  private swat(clientX: number, clientY: number): void {
    if (this.mode !== 'run') return;
    const ax = (clientX - this.world.x) / this.scale;
    const ay = (clientY - this.world.y) / this.scale;
    // комара проверяем по центру тельца, а не по кончику хоботка
    const hit = this.bugs.filter((b) => {
      const c = bugCenter(b);
      return b.fade < 0.6 && Math.hypot(c.x - ax, c.y - ay) <= TAP_R;
    });
    this.ring(ax, ay, hit.length > 0);
    if (!hit.length) {
      sfx.whiff();
      return;
    }
    sfx.slap();
    if (navigator.vibrate) navigator.vibrate(15);
    let saved = false;
    for (const b of hit) {
      saved ||= b.state === 'drink';
      this.splat(b);
    }
    this.kills += hit.length;
    this.hud.count.textContent = String(this.kills);
    this.combo = this.time - this.lastKill < 0.8 ? this.combo + hit.length : hit.length;
    this.lastKill = this.time;
    const word =
      hit.length >= 2
        ? 'Двоих разом!'
        : this.combo === 2
          ? 'Раз-два!'
          : this.combo === 3
            ? 'Хет-трик!'
            : this.combo >= 4
              ? pickOne(STREAK_WORDS)
              : saved
                ? pickOne(SAVE_WORDS)
                : pickOne(SWAT_WORDS);
    this.pop(ax, ay - 8, word, this.combo >= 2 || hit.length >= 2 ? 'pop-combo' : '');
  }

  private splat(b: Bug): void {
    const full = b.state === 'leave' || (b.state === 'drink' && b.timer < b.drink * 0.5);
    const c = bugCenter(b);
    b.s.destroy();
    this.bugs.splice(this.bugs.indexOf(b), 1);
    const s = new Sprite(full ? this.tex.blood : this.tex.splat);
    s.anchor.set(0.5);
    s.rotation = Math.floor(Math.random() * 4) * (Math.PI / 2);
    s.position.set(Math.round(c.x), Math.round(c.y));
    this.fxLayer.addChild(s);
    this.fx.push({ s, life: 0, max: 1.4, vx: 0, vy: 0 });
    // разлетаются крылышки и лапки
    for (let i = 0; i < 6; i++) {
      const p = new Sprite(pixelTexture());
      p.tint = i % 2 ? 0xd6e6ff : 0x2d2840;
      p.position.set(c.x, c.y);
      this.fxLayer.addChild(p);
      const a = Math.random() * Math.PI * 2;
      this.fx.push({ s: p, life: 0, max: 0.5, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 10 });
    }
  }

  /** Кружок там, куда тапнули: золотой — попал, бледный — мимо. */
  private ring(x: number, y: number, hit: boolean): void {
    const g = new Graphics().circle(0, 0, 5).stroke({ width: 1, color: hit ? 0xffd257 : 0xeef3ff, alpha: hit ? 1 : 0.6 });
    g.position.set(x, y);
    this.fxLayer.addChild(g);
    this.fx.push({ s: g, life: 0, max: 0.3, vx: 0, vy: 0, grow: hit ? 2.4 : 1.6, base: 1 });
  }

  /** Всплывающее словечко над точкой в мире. */
  private pop(x: number, y: number, text: string, cls: string): void {
    const node = el('div', `swat-pop ${cls}`, [text]);
    node.style.top = `${this.world.y + y * this.scale}px`;
    this.root.appendChild(node);
    // не вылезать за края экрана
    const half = node.offsetWidth / 2 + 8;
    node.style.left = `${Math.max(half, Math.min(this.screenW - half, this.world.x + x * this.scale))}px`;
    setTimeout(() => node.remove(), 1000);
  }

  /** Медвежонок бормочет во сне — облачко над головой. */
  private talk(text: string): void {
    const t = this.targetPos({ part: 'head', x: 30, y: 4 });
    this.say.textContent = text;
    this.say.style.left = `${this.world.x + t.x * this.scale}px`;
    this.say.style.top = `${this.world.y + t.y * this.scale}px`;
    this.say.classList.remove('show');
    void this.say.offsetWidth;
    this.say.classList.add('show');
    this.sayTimer = 2.4;
  }

  // ---------- ход игры ----------

  private update(tk: Ticker): void {
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    if (this.app.screen.width !== this.screenW || this.app.screen.height !== this.screenH) this.layout();
    this.time += dt;

    if (this.mode === 'run') {
      this.night = Math.min(this.night + dt, this.params.duration);
      const p = this.night / this.params.duration;
      const alive = this.bugs.filter((b) => b.state !== 'leave').length;
      if (!this.dawnBreak) {
        this.spawnIn -= dt;
        // к утру комаров всё больше: прилетают чаще, по двое-трое, и одновременно их больше
        if (this.spawnIn <= 0 && alive < 3 + Math.floor(8 * p)) {
          this.spawn(p);
          if (p > 0.25 && Math.random() < 0.25 + 0.4 * p) this.spawn(p);
          if (p > 0.7 && Math.random() < 0.25) this.spawn(p);
          this.spawnIn = (1.5 - 1.05 * p) * (0.7 + Math.random() * 0.6);
        }
        if (this.night >= this.params.duration) {
          // рассвело: новые не летят, но оставшихся надо добить
          this.dawnBreak = true;
          sfx.chime();
        }
      }
      if (this.dawnBreak) {
        this.banner.textContent = `Утро! Добей комаров: ${alive}`;
        this.banner.classList.toggle('show', alive > 0);
        if (alive === 0) this.morning();
      }
      // бормочет во сне просто так
      this.nextTalk -= dt;
      if (this.nextTalk <= 0 && this.react <= 0 && this.sayTimer <= 0) {
        this.talk(pickOne(SLEEP_TALK));
        this.nextTalk = 8 + Math.random() * 5;
      }
    }
    this.updateBugs(dt);
    this.updateBear(dt);
    this.updateRoom(dt);
    this.updateFx(dt);

    this.sayTimer -= dt;
    if (this.sayTimer <= 0) this.say.classList.remove('show');

    this.shake = Math.max(0, this.shake - dt * 3);
    const sx = this.shake > 0 ? (Math.random() - 0.5) * 3 * this.shake : 0;
    const sy = this.shake > 0 ? (Math.random() - 0.5) * 3 * this.shake : 0;
    this.world.position.set(Math.round(sx * this.scale), Math.round(sy * this.scale));

    const p = Math.min(this.night / this.params.duration, 1);
    this.hud.fill.style.width = `${p * 100}%`;
    this.hud.moon.style.left = `${p * 100}%`;
  }

  private updateBear(dt: number): void {
    this.react = Math.max(0, this.react - dt);
    this.jitter = Math.max(0, this.jitter - dt);
    this.feetWiggle = Math.max(0, this.feetWiggle - dt);

    const phase = (this.time % BREATH) / BREATH;
    let face: Face;
    if (this.mode === 'lose') face = 'awake';
    else if (this.mode === 'morning' || (this.mode === 'done' && this.lives > 0)) face = 'happy';
    else if (this.react > 0) face = 'annoyed';
    else face = phase > INHALE ? 'snore' : 'sleep';
    if (face !== this.face) {
      this.face = face;
      this.head.texture = this.faces[face];
    }
    // на выдохе вылетает «Z» и слышен храп
    if (face === 'snore' && this.lastBreath <= INHALE && phase > INHALE) {
      this.zed();
      sfx.snore();
    }
    this.lastBreath = phase;

    const breath = phase < INHALE ? phase / INHALE : 1 - (phase - INHALE) / (1 - INHALE);
    const calm = face === 'sleep' || face === 'snore' || face === 'happy';
    this.parts.quilt.scale.y = 1 + (calm ? 0.04 : 0.015) * (0.5 - 0.5 * Math.cos(Math.PI * breath));
    const head = this.parts.head;
    head.position.set(34 - HEAD.cx + (this.jitter > 0 ? Math.round(Math.random() * 2 - 1) : 0), 16 - HEAD.cy - (this.mode === 'lose' ? 3 : 0));
    this.parts.feet.rotation = this.feetWiggle > 0 ? Math.sin(this.time * 40) * 0.12 : 0;
  }

  private zed(): void {
    const t = this.targetPos({ part: 'head', x: 33, y: 24 });
    const s = new Sprite(this.tex.zed);
    s.anchor.set(0.5);
    s.tint = 0xcfe0ff;
    s.position.set(t.x + 4, t.y - 8);
    s.scale.set(0.6);
    this.fxLayer.addChild(s);
    this.fx.push({ s, life: 0, max: 2.4, vx: 7, vy: -9, grow: 1.6, base: 0.6 });
  }

  private updateRoom(dt: number): void {
    // снег за окном
    for (const f of this.windowSnow) {
      f.s.y += f.vy * dt;
      f.s.x += (f.vx + Math.sin(this.time + f.vy) * 2) * dt;
      if (f.s.y > this.win.y + this.win.h) {
        f.s.y = this.win.y - 1;
        f.s.x = this.win.x + Math.random() * this.win.w;
      }
    }
    // свеча
    const flick = Math.floor(this.time * 9) % 3;
    this.candleFlame.texture = this.flameTex[flick];
    for (const g of this.glows) g.s.alpha = g.base * (1 + Math.sin(this.time * 7 * g.speed + g.phase) * 0.06 + Math.sin(this.time * 17 * g.speed) * 0.04) * (1 - this.dawnK * 0.5);
    // гирлянда перебегает огоньками
    for (const b of this.bulbs) {
      const on = Math.sin(this.time * 3 - b.i * 0.9) > -0.2;
      b.s.alpha = on ? 1 : 0.35;
      b.g.alpha = on ? 0.55 : 0.1;
    }
    // часы: ночь идёт с 22:00 до 7:00
    const hours = 22 + 9 * Math.min(this.night / this.params.duration, 1);
    this.hands.clear();
    pixelLine(this.hands, (hours % 12) / 12, 4, 0x1a1626);
    pixelLine(this.hands, hours % 1, 6, 0xa8352e);
    this.hands.rect(0, 0, 1, 1).fill(0x1a1626);
    // ночь → утро: комната светлеет, в окне розовеет
    const dawnTo = this.mode === 'morning' || (this.mode === 'done' && this.lives > 0) ? 1 : this.dawnBreak && this.mode === 'run' ? 0.45 : 0;
    this.dawnK += Math.max(-dt, Math.min(dt / 2, dawnTo - this.dawnK));
    this.dawn.alpha = this.dawnK * 0.85;
    this.dim.alpha = 0.22 * (1 - this.dawnK);
  }

  private flameTex = [FLAME_A, FLAME_B, FLAME_C].map((f) => artTexture(f, GP));

  private updateFx(dt: number): void {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      const k = f.life / f.max;
      f.s.x += f.vx * dt;
      f.s.y += f.vy * dt;
      if (f.grow && f.base) f.s.scale.set(f.base + (f.grow - f.base) * k);
      f.s.alpha = k > 0.6 ? (1 - k) / 0.4 : 1;
      if (f.life >= f.max) {
        f.s.destroy();
        this.fx.splice(i, 1);
      }
    }
  }

  private morning(): void {
    this.mode = 'morning';
    this.banner.classList.remove('show');
    for (const b of this.bugs) this.shoo(b, true);
    this.whine.set(0);
    this.say.classList.remove('show');
    sfx.fanfare();
    setTimeout(() => {
      if (this.mode !== 'morning') return;
      this.mode = 'done';
      const result =
        this.bites === 0
          ? 'Ни одного укуса!'
          : `Комаров прихлопнуто: ${this.kills}. Укусов: ${this.bites}, но он даже не проснулся.`;
      this.showMessage(`Доброе утро! Медвежонок сладко проспал всю ночь. ${result}`, this.replay ? 'Готово' : 'Забрать награду', () => this.finish(true));
    }, 2200);
  }

  private lose(): void {
    this.mode = 'lose';
    this.banner.classList.remove('show');
    for (const b of this.bugs) if (b.state !== 'leave') this.shoo(b, true);
    this.whine.set(0);
    this.shake = 1;
    this.talk('Всё! Я проснулся! И всё чешется!');
    setTimeout(() => sfx.lose(), 300);
    setTimeout(() => {
      this.showMessage('Ой-ой! Медвежонка искусали, и он проснулся. Сидит, чешется и ворчит. Уложим его ещё разок?', 'Ещё разок', () => {
        this.reset();
        this.mode = 'run';
      });
    }, 1200);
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
    this.say.classList.remove('show');
    this.sayTimer = 0;
    this.msg.replaceChildren(el('div', 'pixel-card', [el('p', '', [text]), btn]));
    this.msg.classList.add('show');
  }

  private finish(won: boolean): void {
    if (this.root.classList.contains('closing')) return;
    this.whine.stop();
    window.removeEventListener('keydown', this.keyHandler);
    this.root.classList.add('closing');
    setTimeout(() => {
      this.app.ticker.remove(this.tick);
      this.world.destroy({ children: true });
      this.root.remove();
      this.done(won);
    }, 250);
  }
}

/** Стрелка часов пикселями: доля оборота от 12 часов и длина. */
function pixelLine(g: Graphics, turn: number, len: number, color: number): void {
  const a = turn * Math.PI * 2;
  for (let i = 1; i <= len; i++) g.rect(Math.round(Math.sin(a) * i), Math.round(-Math.cos(a) * i), 1, 1);
  g.fill(color);
}

/** Круглые часы на стене, центр — (10, 10). */
function clockArt(): string[] {
  const p = new Painter(21, 21);
  p.ellipse(10.5, 10.5, 10, 10, 'Y').ellipse(10.5, 10.5, 9, 9, 'y').ellipse(10.5, 10.5, 7.6, 7.6, 'w');
  p.dots([[10, 4], [10, 16], [4, 10], [16, 10]], 'k');
  p.dots([[13, 5], [15, 7], [15, 13], [13, 15], [7, 15], [5, 13], [5, 7], [7, 5]], 'W');
  return p.outline().rows();
}

/** Середина тельца: спрайт стоит кончиком хоботка, тело тянется в сторону scale.x. */
function bugCenter(b: Bug): { x: number; y: number } {
  return { x: b.x + 6 * b.s.scale.x, y: b.y + 1 };
}

/** Точка цели в координатах её части: одеяло стоит нижним краем (якорь снизу), высота текстуры — 36. */
function partLocal(t: Target): { x: number; y: number } {
  return t.part === 'quilt' ? { x: t.x, y: t.y - 36 } : { x: t.x, y: t.y };
}

/** «Три укуса», «Пять укусов» — сколько медвежонок стерпит. */
function bitesText(n: number): string {
  const words = ['Один укус', 'Два укуса', 'Три укуса', 'Четыре укуса', 'Пять укусов', 'Шесть укусов', 'Семь укусов'];
  return words[n - 1] ?? `${n} укусов`;
}

function pickOne<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

const CANDLE = ['.k.', 'wwW', 'wwW', 'ewW', 'wwW', 'wwW', 'yyyy', 'YYYY'].map((r) => r.padEnd(4, '.'));
const FLAME_A = ['.G.', 'GoG', 'GoG', '.G.'];
const FLAME_B = ['G..', 'GG.', 'GoG', '.G.'];
const FLAME_C = ['.G.', '.GG', 'GoG', '.G.'];

/** Окно с рамой, крестовиной, шторками и подоконником. 70×48, стекло — 44×36 с отступом (13, 4). */
function windowArt(): string[] {
  const p = new Painter(70, 48);
  const gx = 13;
  const gy = 4;
  // рама
  p.rect(gx - 3, gy - 3, 50, 42, 'Y').rect(gx - 2, gy - 2, 48, 40, 'y');
  p.rect(gx, gy, 44, 36, '.');
  p.rect(gx + 21, gy, 2, 36, 'y').rect(gx, gy + 17, 44, 2, 'y');
  // подоконник
  p.rect(gx - 6, gy + 37, 56, 3, 'y').rect(gx - 6, gy + 40, 56, 1, 'Y');
  // шторки, подвязанные на середине
  const curtain = (x0: number, dir: 1 | -1) => {
    for (let y = 0; y < 40; y++) {
      const tie = 24;
      const width = y < tie ? 9 - Math.round((y / tie) * 5) : 4 + Math.round(((y - tie) / 16) * 6);
      for (let i = 0; i < width; i++) {
        const x = x0 + dir * i;
        p.set(x, y, (i + (y >> 2)) % 4 === 0 ? 'R' : 'r');
      }
      if (y === tie || y === tie + 1) for (let i = 0; i < 5; i++) p.set(x0 + dir * i, y, 'G');
    }
  };
  curtain(gx - 4, 1);
  curtain(gx + 47, -1);
  // карниз
  p.rect(gx - 8, 0, 60, 2, 'Y').ellipse(gx - 8, 1, 1.6, 1.6, 'G').ellipse(gx + 52, 1, 1.6, 1.6, 'G');
  return p.outline().rows();
}

function skyTexture(w: number, h: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const bands = ['#081030', '#0c1640', '#121f50', '#1a2b62', '#26397a'];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const f = (y / h) * bands.length;
      const i = Math.min(Math.floor(f), bands.length - 1);
      const next = i + 1 < bands.length && f - i > 0.6 && (x + y) % 2 === 0;
      ctx.fillStyle = next ? bands[i + 1] : bands[i];
      ctx.fillRect(x, y, 1, 1);
    }
  const rand = rng(11);
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = rand() > 0.6 ? '#ffffff' : '#7d8ac0';
    ctx.fillRect(Math.floor(rand() * w), Math.floor(rand() * h * 0.7), 1, 1);
  }
  // месяц
  ctx.fillStyle = '#f6efcf';
  for (let y = -4; y <= 4; y++)
    for (let x = -4; x <= 4; x++) if (x * x + y * y <= 17 && (x - 2) ** 2 + (y + 1) ** 2 > 10) ctx.fillRect(9 + x, 9 + y, 1, 1);
  // сугробы на улице
  ctx.fillStyle = '#c9d6f6';
  for (let x = 0; x < w; x++) {
    const top = h - 4 - Math.round(2 * Math.sin(x * 0.25) + Math.sin(x * 0.6));
    ctx.fillRect(x, top, 1, h - top);
  }
  return canvasTexture(c);
}

/** Стены в досках, плинтус, пол и коврик. */
function roomTexture(w: number, h: number, floorY: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  };
  const rand = rng(3);
  const planks = ['#5a3d58', '#523751', '#5e4160'];
  for (let y = 0; y < floorY; y++)
    for (let x = 0; x < w; x++) {
      const plank = Math.floor(x / 12);
      let col = planks[plank % 3];
      if (x % 12 === 0) col = '#3a2640';
      // сверху темнее — свет от свечи туда не достаёт
      else if (y < 40 && (x + y) % 2 === 0 && y < 40 - plank % 3) col = '#47304a';
      else if (y < 20 && (x + y) % 2 === 0) col = '#47304a';
      px(x, y, col);
    }
  // сучки на досках
  for (let i = 0; i < (w * floorY) / 900; i++) {
    const x = Math.floor(rand() * w);
    const y = Math.floor(rand() * floorY);
    if (x % 12 < 3 || x % 12 > 9) continue;
    px(x, y, '#3f2a44');
    px(x + 1, y, '#3f2a44');
  }
  // панель снизу стены и плинтус
  for (let y = floorY - 30; y < floorY; y++) for (let x = 0; x < w; x++) px(x, y, (x + y) % 2 === 0 ? '#4a3148' : '#4e344c');
  for (let x = 0; x < w; x++) {
    px(x, floorY - 31, '#8a5328');
    px(x, floorY - 30, '#c8843f');
    px(x, floorY - 29, '#8a5328');
    for (let y = floorY - 4; y < floorY; y++) px(x, y, y === floorY - 4 ? '#c8843f' : '#8a5328');
  }
  // пол — доски вдоль
  for (let y = floorY; y < h; y++) {
    const row = Math.floor((y - floorY) / 5);
    for (let x = 0; x < w; x++) {
      let col = row % 2 ? '#6a4530' : '#62402c';
      if ((y - floorY) % 5 === 0) col = '#3f2618';
      else if ((x + row * 23) % 47 === 0) col = '#3f2618';
      px(x, y, col);
    }
  }
  // коврик перед кроватью
  const cx = w / 2;
  const cy = floorY + 16;
  for (let y = cy - 9; y <= cy + 9; y++)
    for (let x = Math.floor(cx - 70); x <= cx + 70; x++) {
      const d = ((x + 0.5 - cx) / 70) ** 2 + ((y + 0.5 - cy) / 9) ** 2;
      if (d > 1) continue;
      px(x, y, d > 0.8 ? '#8f2f2a' : d > 0.62 ? ((x + y) % 4 < 2 ? '#efe0b8' : '#c4473d') : d > 0.3 ? '#c4473d' : '#dd9f3d');
    }
  return canvasTexture(c);
}
