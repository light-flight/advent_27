// Мини-игра «Повтори мелодию»: на ёлке пять колокольчиков, у каждого своя нота.
// Колокольчики играют начало известной мелодии, она повторяет тапами; каждый раунд — на ноту больше.
// Ошиблась — раунд просто повторяется. Три мелодии подряд, от простой к сложной.
import { Application, Container, Graphics, Sprite, Texture, type Ticker } from 'pixi.js';
import { artTexture, glowTexture, pixelTexture } from '../pixel';
import { sfx } from '../sound';
import { el } from '../ui/dom';
import { hillsTexture, skyTexture, SPARKLE, SPARKLE_PAL } from './match3Art';
import {
  BELL_H,
  BELL_WHITE,
  bellArt,
  bellPalette,
  BELLS,
  groundTexture,
  NOTE,
  NOTE2,
  NOTE_PAL,
  STAR_PAL,
  starArt,
  type TreeGeom,
  treeTexture,
} from './melodyArt';

/**
 * Мелодия-уровень.
 * notes — ноты через пробел: «высота:длительность», длительность в долях (1 = четверть при bpm).
 *   Высота — латинская буква, по желанию # или b, и октава: C5 — до второй октавы, A#4 — ля-диез первой.
 *   Разных высот — не больше пяти: каждая станет колокольчиком, слева направо от низкой к высокой.
 * chords — аккомпанемент, когда мелодия собрана: «аккорд:длительность» (C, Am, G7, F#, Em…; «-» — пауза).
 * start — со скольких нот начинается первый раунд (по умолчанию 1).
 */
export type Melody = { title: string; notes: string; bpm: number; chords?: string; start?: number };

/** Готовые мелодии — на них можно ссылаться по имени из days.ts. Вся музыка — общественное достояние. */
export const MELODIES = {
  /**
   * Л. Бекман, «В лесу родилась ёлочка» (1905): «соль ми ми ре ми до соль соль / соль ми ми фа ре соль».
   * Упрощение: последняя «соль» («рос-ЛА») взята октавой ниже, чтобы хватило пяти колокольчиков.
   */
  yolochka: {
    title: 'В лесу родилась ёлочка',
    bpm: 84,
    start: 3,
    notes: 'G4:.5 E5:.5 E5:.5 D5:.5 E5:.5 C5:.5 G4:.5 G4:1  G4:.5 E5:.5 E5:.5 F5:.5 D5:.5 G4:1.5',
    chords: '-:.5 C:6 G7:.5 C:2',
  },
  /** Дж. Пирпонт, Jingle Bells (1857), припев: «Jingle bells, jingle bells, jingle all the way, oh what fun it is to ride». */
  jingleBells: {
    title: 'Jingle Bells',
    bpm: 132,
    start: 6,
    notes: 'E5:.5 E5:.5 E5:1 E5:.5 E5:.5 E5:1 E5:.5 G5:.5 C5:.75 D5:.25 E5:2  F5:.5 F5:.5 F5:.75 F5:.25 F5:.5 E5:.5 E5:1',
    chords: 'C:8 F:2 C:3',
  },
  /**
   * П. И. Чайковский, «Танец Феи Драже» из «Щелкунчика» (1892): хроматический мотив челесты (ми минор),
   * дважды, второй раз с концовкой. Упрощено до пяти соседних нот.
   */
  sugarPlum: {
    title: 'Танец Феи Драже',
    bpm: 112,
    start: 4,
    notes: 'B5:.5 G5:.5 B5:.5 A#5:.5 F#5:.5 A#5:.5 A5:1  B5:.5 G5:.5 B5:.5 A#5:.5 F#5:.5 A#5:.5 A5:.5 G5:.5 F#5:2',
    chords: 'Em:2 F#:1 B7:1 Em:2 F#:1 Em:1 B7:2 Em:2',
  },
} as const satisfies Record<string, Melody>;

export type MelodyName = keyof typeof MELODIES;

export type MelodyParams = {
  /** Уровни по порядку: имя готовой мелодии или своя мелодия целиком. */
  levels: (MelodyName | Melody)[];
};

/** Как назвать следующую мелодию в карточке между уровнями (по её номеру). */
const LEVEL_WORDS = ['короче и медленнее', 'длиннее и быстрее', 'самая хитрая', 'ещё одна'];

type Note = { bell: number; beats: number };
type Chord = { beats: number; bass: number; pad: number[] } | { beats: number; bass: null; pad: [] };
type Level = { title: string; bpm: number; start: number; seq: Note[]; bells: number[]; chords: Chord[] };

type Bell = {
  node: Container;
  body: Sprite;
  flash: Sprite;
  glow: Sprite;
  x: number;
  y: number;
  ang: number;
  vel: number;
  light: number;
  /** Дрожь после ошибки. */
  shake: number;
  freq: number;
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
  sway?: number;
  pulse?: boolean;
};
type Bulb = { s: Sprite; g: Sprite; i: number; row: number };

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** «A#4» → MIDI-номер (C4 = 60). */
function midiOf(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name.trim());
  if (!m) throw new Error(`Мелодия: не понимаю ноту «${name}»`);
  return PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function parseLevel(src: Melody): Level {
  const raw = src.notes
    .trim()
    .split(/\s+/)
    .map((tok) => {
      const [name, len] = tok.split(':');
      return { midi: midiOf(name), beats: len ? Number(len) : 1 };
    });
  let pitches = [...new Set(raw.map((n) => n.midi))].sort((a, b) => a - b);
  if (pitches.length > BELLS.length) {
    console.error(`«${src.title}»: ${pitches.length} разных нот, а колокольчиков ${BELLS.length} — лишние сыграют соседние колокольчики`);
    pitches = pitches.slice(0, BELLS.length);
  }
  const nearest = (midi: number) => pitches.reduce((best, p, i) => (Math.abs(p - midi) < Math.abs(pitches[best] - midi) ? i : best), 0);
  const seq = raw.map((n) => ({ bell: nearest(n.midi), beats: n.beats }));
  const chords: Chord[] = (src.chords ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => {
      const [name, len] = tok.split(':');
      const beats = len ? Number(len) : 1;
      const m = /^([A-G])([#b]?)(m?)(7?)$/.exec(name);
      if (!m) return { beats, bass: null, pad: [] };
      const root = PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
      const steps = [0, m[3] ? 3 : 4, 7, ...(m[4] ? [10] : [])];
      // бас — в малой октаве, аккорд — в первой, без скачков вверх-вниз
      return { beats, bass: 48 + ((root + 12) % 12), pad: steps.map((s) => 60 + ((root + s + 12) % 12)) };
    });
  return { title: src.title, bpm: src.bpm, start: Math.max(1, Math.min(src.start ?? 1, seq.length)), seq, bells: pitches.map(hz), chords };
}

export function playMelody(app: Application, params: MelodyParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new MelodyGame(app, params, replay, resolve).start();
  });
}

class MelodyGame {
  private root: HTMLElement;
  private stepEl: HTMLElement;
  private titleEl: HTMLElement;
  private dotsEl: HTMLElement;
  private countEl: HTMLElement;
  private dots: HTMLElement[] = [];
  private msg: HTMLElement;
  private banner: HTMLElement;

  private world = new Container();
  private sky = new Sprite();
  private moonGlow = new Sprite();
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private hills = new Sprite();
  private snowBack: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private snowFront: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private treeNode = new Container();
  private tree = new Sprite();
  private treeGlow = new Sprite();
  private garland = new Graphics();
  private tinsel = new Graphics();
  private bulbLayer = new Container();
  private bellLayer = new Container();
  private star = new Sprite();
  private starGlow = new Sprite();
  private starRays = new Graphics();
  private fxLayer = new Container();
  private ground = new Sprite();
  private dim = new Graphics();

  private tex!: { bell: Texture[]; white: Texture; star: Texture; sparkle: Texture; glow: Texture; px: Texture; note: Texture; note2: Texture };
  private geom!: TreeGeom;
  private bells: Bell[] = [];
  private bulbs: Bulb[] = [];
  private fx: Fx[] = [];

  private levels: Level[];
  private li = 0;
  /** Длина текущего раунда и сколько нот она уже повторила в нём. */
  private n = 1;
  private pos = 0;
  /** Сколько нот уже собрано (последний раунд, который она повторила целиком). */
  private got = 0;

  private phase: 'intro' | 'tune' | 'listen' | 'input' | 'wrong' | 'perform' | 'between' | 'over' = 'intro';
  private closed = false;
  private time = 0;
  private scale = 3;
  private gw = 0;
  private gh = 0;
  /** Когда звезда вспыхнула в последний раз, и бегущие огни гирлянды (0 — обычное мерцание). */
  private starFlash = -10;
  private chase = 0;
  private timers: { t: number; fn: () => void }[] = [];

  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') this.finish(false);
  };
  private resizeHandler = () => this.layout();
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    params: MelodyParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const list = params.levels.length ? params.levels : (['yolochka', 'jingleBells', 'sugarPlum'] as const);
    this.levels = list.map((l) => parseLevel(typeof l === 'string' ? MELODIES[l] : l));

    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    this.stepEl = el('span', 'mel-step');
    this.titleEl = el('b', 'mel-title');
    const level = el('div', 'mel-level', [this.stepEl, this.titleEl]);
    this.dotsEl = el('div', 'mel-dots');
    this.countEl = el('div', 'mel-count');
    const progress = el('div', 'mel-progress', [this.dotsEl, this.countEl]);
    this.msg = el('div', 'game-msg');
    this.banner = el('div', 'game-banner');
    this.root = el('div', 'game game-melody', [el('div', 'game-hud', [level, el('div', 'm3-spacer'), close]), progress, this.banner, this.msg]);
    document.body.appendChild(this.root);
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __mel: unknown }).__mel = this;

    const bell = bellArt();
    this.tex = {
      bell: BELLS.map((_, i) => artTexture(bell, bellPalette(i))),
      white: artTexture(bell, BELL_WHITE),
      star: artTexture(starArt(), STAR_PAL),
      sparkle: artTexture(SPARKLE, SPARKLE_PAL),
      glow: glowTexture(64),
      px: pixelTexture(),
      note: artTexture(NOTE, NOTE_PAL),
      note2: artTexture(NOTE2, NOTE_PAL),
    };

    // ночь: небо, луна, звёзды, дальние холмы и снег за ёлкой
    for (const g of [this.moonGlow, this.treeGlow, this.starGlow]) {
      g.texture = this.tex.glow;
      g.anchor.set(0.5);
      g.blendMode = 'add';
    }
    this.moonGlow.tint = 0xfff2c0;
    this.moonGlow.alpha = 0.35;
    this.moonGlow.width = this.moonGlow.height = 70;
    this.treeGlow.tint = 0xffd27a;
    this.treeGlow.alpha = 0.16;
    this.starGlow.tint = 0xffe27a;
    const starLayer = new Container();
    for (let i = 0; i < 20; i++) {
      const s = new Sprite(this.tex.sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.scale.set(0.3 + Math.random() * 0.3);
      starLayer.addChild(s);
      this.stars.push({ s, phase: Math.random() * 10, speed: 0.6 + Math.random() * 1.4 });
    }
    const back = new Container();
    const front = new Container();
    for (let i = 0; i < 80; i++) {
      const s = new Sprite(this.tex.px);
      const big = i < 22;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.9 : 0.45 + Math.random() * 0.35;
      (big ? front : back).addChild(s);
      (big ? this.snowFront : this.snowBack).push({ s, vy: big ? 13 + Math.random() * 6 : 6 + Math.random() * 5, vx: Math.random() * 4 - 2, phase: Math.random() * 10 });
    }

    this.star.texture = this.tex.star;
    this.star.anchor.set(0.5);
    this.starRays.blendMode = 'add';
    this.treeNode.addChild(this.treeGlow, this.tree, this.garland, this.bulbLayer, this.tinsel, this.bellLayer, this.starRays, this.starGlow, this.star, this.fxLayer);
    this.world.addChild(this.sky, this.moonGlow, starLayer, this.hills, back, this.treeNode, this.ground, front, this.dim);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);

    this.makeBells();
    this.setLevel(0);
    this.layout();
    this.showMessage(
      'Сова: «Тишина в зале! Маэстро, прошу — с первой ноты!» На ёлке висят волшебные колокольчики — и у каждого своя нота! Они сыграют начало новогодней мелодии, а ты повтори, нажимая на колокольчики. Каждый раз нот будет на одну больше. Ошибёшься — не беда, сыграют ещё раз. Собери три мелодии!',
      'Начать!',
      () => this.beginLevel(),
    );
  }

  private get level(): Level {
    return this.levels[this.li];
  }

  // ---------- раскладка ----------

  private layout(): void {
    if (this.closed) return;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    // целый масштаб — пиксели ровные; на телефоне выходит ×3
    this.scale = Math.max(2, Math.floor(Math.min(sw / 124, sh / 250)));
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    const top = this.root.querySelector('.mel-progress')!.getBoundingClientRect().bottom / this.scale;
    const groundH = 44;
    const groundY = this.gh - groundH;
    // ёлка: от звезды под шапкой до сугроба
    const treeTop = Math.round(top + 14);
    const treeH = Math.max(120, groundY + 6 - treeTop);
    const treeW = Math.min(this.gw - 4, Math.round(treeH * 0.66));
    const { tex, geom } = treeTexture(treeW, treeH);
    if (this.tree.texture !== Texture.EMPTY) this.tree.texture.destroy(true);
    this.tree.texture = tex;
    this.geom = geom;
    this.treeNode.position.set(Math.round((this.gw - treeW) / 2), treeTop);
    this.treeGlow.position.set(geom.cx, treeH * 0.55);
    this.treeGlow.width = treeW * 1.6;
    this.treeGlow.height = treeH * 1.3;

    const moonX = this.gw - 20;
    const moonY = Math.round(top + 26);
    this.sky.texture = skyTexture(this.gw, this.gh, moonX, moonY);
    this.moonGlow.position.set(moonX, moonY);
    const hillsH = Math.round(this.gh * 0.42);
    this.hills.texture = hillsTexture(this.gw, hillsH);
    this.hills.position.set(0, groundY + 10 - hillsH);
    this.ground.texture = groundTexture(this.gw, groundH, this.gw / 2);
    this.ground.position.set(0, groundY);
    for (const st of this.stars) st.s.position.set(Math.random() * this.gw, top + Math.random() * this.gh * 0.4);
    for (const f of [...this.snowBack, ...this.snowFront]) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);
    this.dim.clear().rect(0, 0, this.gw, this.gh).fill(0x050820);
    this.dim.alpha = 0;

    this.star.position.set(geom.cx, geom.top - 4);
    this.starGlow.position.copyFrom(this.star.position);
    this.starRays.position.copyFrom(this.star.position);

    this.placeGarlands();
    this.placeBells();
  }

  /** Гирлянды-огоньки: провисают дугами поперёк ёлки на трёх ярусах. */
  private placeGarlands(): void {
    const g = this.geom;
    const CH = g.crownBottom - g.top;
    for (const b of this.bulbs) {
      b.s.destroy();
      b.g.destroy();
    }
    this.bulbs = [];
    this.garland.clear();
    const colors = [0xff6b6b, 0xffd257, 0x7ee0ff, 0x7dff9a, 0xff9de2];
    let i = 0;
    [0.27, 0.47, 0.9].forEach((f, row) => {
      const y0 = g.top + CH * f;
      const hw = g.half(y0) + 1;
      const x0 = g.cx - hw;
      const arcs = row === 0 ? 1 : 2;
      const span = (hw * 2) / arcs;
      // дуга ещё и чуть наклонена — гирлянда как будто обвивает ёлку
      const sag = (x: number) => y0 + 4 * Math.sin(Math.PI * (((x - x0) / span) % 1)) + ((x - g.cx) / hw) * 3;
      this.garland.moveTo(x0, sag(x0));
      for (let x = x0 + 1; x <= x0 + hw * 2; x++) this.garland.lineTo(x, sag(x));
      for (let x = x0 + 3; x < x0 + hw * 2 - 1; x += 7, i++) {
        const s = new Sprite(this.tex.px);
        s.width = 2;
        s.height = 2;
        s.tint = colors[i % colors.length];
        s.position.set(Math.round(x), Math.round(sag(x)) + 1);
        const gl = new Sprite(this.tex.glow);
        gl.anchor.set(0.5);
        gl.blendMode = 'add';
        gl.tint = s.tint;
        gl.width = gl.height = 12;
        gl.position.set(Math.round(x) + 1, Math.round(sag(x)) + 2);
        this.bulbLayer.addChild(s, gl);
        this.bulbs.push({ s, g: gl, i, row });
      }
    });
    this.garland.stroke({ width: 1, color: 0x10261a });
  }

  private makeBells(): void {
    for (let i = 0; i < BELLS.length; i++) {
      const node = new Container();
      const glow = new Sprite(this.tex.glow);
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.tint = BELLS[i].tint;
      glow.position.set(0, BELL_H * 0.55);
      const body = new Sprite(this.tex.bell[i]);
      // подвешен за крючок сверху — качается вокруг него
      body.anchor.set(7.5 / 15, 0);
      const flash = new Sprite(this.tex.white);
      flash.anchor.set(7.5 / 15, 0);
      flash.alpha = 0;
      flash.blendMode = 'add';
      node.addChild(glow, body, flash);
      this.bellLayer.addChild(node);
      this.bells.push({ node, body, flash, glow, x: 0, y: 0, ang: 0, vel: 0, light: 0, shake: 0, freq: 0 });
    }
  }

  /** Колокольчики висят на золотой мишуре дугой по нижней части ёлки: по краям ниже, где ёлка шире. */
  private placeBells(): void {
    const g = this.geom;
    const count = this.level.bells.length;
    const y0 = g.top + (g.crownBottom - g.top) * 0.66;
    const sp = Math.min(21, (g.half(y0) * 2 + 10) / Math.max(1, count - 1));
    this.bells.forEach((b, i) => {
      b.node.visible = i < count;
      if (i >= count) return;
      const k = i - (count - 1) / 2;
      b.x = Math.round(g.cx + k * sp);
      b.y = Math.round(y0 + k * k * 1.6);
      b.node.position.set(b.x, b.y);
    });
    // мишура: провисает между крючками и уходит за края ёлки
    const pts = this.bells.slice(0, count).map((b) => ({ x: b.x, y: b.y + 1 }));
    const first = pts[0];
    // концы мишуры поднимаются к краям ёлки и уходят за неё
    const endY = first.y - 9;
    const path = [{ x: g.cx - g.half(endY) + 3, y: endY }, ...pts, { x: g.cx + g.half(endY) - 3, y: endY }];
    this.tinsel.clear();
    for (const [w, color, dy] of [
      [3, 0x5a3a08, 0],
      [1, 0xffe27a, -0.5],
    ] as const) {
      this.tinsel.moveTo(path[0].x, path[0].y + dy);
      for (let j = 1; j < path.length; j++) {
        const a = path[j - 1];
        const b = path[j];
        for (let s = 1; s <= 8; s++) {
          const t = s / 8;
          this.tinsel.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + Math.sin(Math.PI * t) * 3 + dy);
        }
      }
      this.tinsel.stroke({ width: w, color });
    }
  }

  // ---------- ход игры ----------

  private setLevel(i: number): void {
    this.li = i;
    const L = this.level;
    this.bells.forEach((b, j) => (b.freq = L.bells[j] ?? 0));
    this.n = L.start;
    this.got = 0;
    this.pos = 0;
    this.stepEl.textContent = `Мелодия ${i + 1} из ${this.levels.length}`;
    this.titleEl.textContent = `«${L.title}»`;
    this.dots = L.seq.map(() => el('i', 'mel-dot'));
    this.dotsEl.replaceChildren(...this.dots);
    this.renderDots();
    if (this.geom) this.placeBells();
  }

  /** Начало уровня: колокольчики «настраиваются» — звенят снизу вверх, потом первый раунд. */
  private async beginLevel(): Promise<void> {
    this.phase = 'tune';
    this.setBanner('Динь-дилинь…');
    await this.sleep(0.5);
    const count = this.level.bells.length;
    for (let i = 0; i < count; i++) {
      this.ring(i, 0.7);
      await this.sleep(0.2);
    }
    await this.sleep(0.9);
    this.listen();
  }

  /** Колокольчики играют первые n нот. */
  private async listen(): Promise<void> {
    if (this.closed) return;
    this.phase = 'listen';
    this.pos = 0;
    this.renderDots();
    this.setBanner('Слушай…');
    const L = this.level;
    const beat = 60 / L.bpm;
    for (let k = 0; k < this.n; k++) {
      const note = L.seq[k];
      this.ring(note.bell);
      if (k === this.n - 1) this.pop(this.dots[k], 'new');
      // при разучивании совсем короткие ноты чуть растягиваем, чтобы глаз успел
      await this.sleep(k === this.n - 1 ? 0.35 : Math.max(note.beats * beat, 0.22));
      if (this.closed) return;
    }
    await this.sleep(0.35);
    this.phase = 'input';
    this.setBanner('Твоя очередь!');
  }

  private onDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, .game-msg')) return;
    e.preventDefault();
    const b = this.bellAt(e.clientX, e.clientY);
    if (b < 0) return;
    if (this.phase !== 'input') {
      // во время прослушивания колокольчик только чуть качнётся, без звука
      if (this.phase === 'listen' || this.phase === 'tune') this.bells[b].vel += 1.5;
      return;
    }
    this.press(b);
  }

  /** Нажали колокольчик b (отдельно от пальца — чтобы проверять игру и в превью). */
  press(b: number): void {
    if (this.phase !== 'input') return;
    const want = this.level.seq[this.pos].bell;
    if (b !== want) return void this.miss(b);
    this.ring(b);
    this.pop(this.dots[this.pos], 'hit');
    this.pos++;
    if (this.pos < this.n) return;
    void this.roundDone();
  }

  private async miss(b: number): Promise<void> {
    this.phase = 'wrong';
    this.ring(b, 0.45);
    sfx.bellMiss();
    for (const bl of this.bells) bl.shake = 0.4;
    this.bells[b].shake = 0.7;
    this.pos = 0;
    this.renderDots();
    this.setBanner('Ой, не тот! Слушай ещё раз');
    this.root.classList.add('mel-wrong');
    await this.sleep(1.4);
    this.root.classList.remove('mel-wrong');
    this.listen();
  }

  private async roundDone(): Promise<void> {
    this.phase = 'listen';
    this.got = this.n;
    this.renderDots();
    const L = this.level;
    if (this.n >= L.seq.length) return this.perform();
    this.setBanner(this.n === L.start ? 'Верно!' : ['Верно!', 'Здорово!', 'Отлично!', 'Так держать!'][this.n % 4]);
    this.sparkleBurst(this.star.x, this.star.y, 4);
    this.starFlash = this.time;
    await this.sleep(0.85);
    this.n++;
    this.listen();
  }

  /** Мелодия собрана: колокольчики играют её целиком в настоящем ритме, с басом и аккордами, ёлка сияет. */
  private async perform(): Promise<void> {
    this.phase = 'perform';
    this.setBanner('Мелодия собрана!');
    await this.sleep(0.7);
    if (this.closed) return;
    const L = this.level;
    const beat = 60 / L.bpm;
    this.chase = 1;
    this.dots.forEach((d) => d.classList.add('done'));
    // мелодия
    let t = 0;
    L.seq.forEach((note, k) => {
      this.after(t, () => {
        this.ring(note.bell, 1, true);
        const d = this.dots[k];
        d.style.setProperty('--c', `#${BELLS[note.bell].tint.toString(16).padStart(6, '0')}`);
        this.pop(d, 'lit');
      });
      t += note.beats * beat;
    });
    const melodyEnd = t;
    // аккомпанемент: бас «умпа» на каждую долю, аккорд тянется
    let ct = 0;
    for (const ch of L.chords) {
      if (ch.bass !== null) {
        const bass = ch.bass;
        const pad = ch.pad;
        this.after(ct, () => sfx.pad(pad.map(hz), Math.max(0.5, ch.beats * beat + 0.3)));
        for (let b = 0; b < ch.beats; b++) {
          const at = ct + b * beat;
          this.after(at, () => sfx.pluck(hz(b % 2 ? bass + 7 : bass), b ? 0.7 : 1));
        }
      }
      ct += ch.beats * beat;
    }
    await this.sleep(Math.max(melodyEnd, ct) + 0.3);
    if (this.closed) return;
    this.chase = 0;
    this.starFlash = this.time;
    this.sparkleBurst(this.star.x, this.star.y, 14);
    for (const b of this.bells.slice(0, L.bells.length)) this.sparkleBurst(b.x, b.y + 10, 3);
    sfx.goal();
    await this.sleep(1.1);
    if (this.closed) return;
    if (this.li + 1 < this.levels.length) {
      this.phase = 'between';
      this.setBanner('');
      const next = this.levels[this.li + 1];
      const word = LEVEL_WORDS[Math.min(this.li + 1, LEVEL_WORDS.length - 1)];
      this.showMessage(`«${L.title}» — собрана! Следующая мелодия: «${next.title}». Она ${word}.`, 'Дальше!', () => {
        this.setLevel(this.li + 1);
        void this.beginLevel();
      });
    } else void this.win();
  }

  private async win(): Promise<void> {
    this.phase = 'over';
    this.setBanner('');
    // финал: огоньки по спирали, звезда вспыхивает, колокольчики звенят волной
    sfx.treeMagic(2, 2.2);
    this.chase = 2;
    const count = this.level.bells.length;
    for (let i = 0; i < 10; i++)
      this.after(i * 0.2, () => {
        const b = this.bells[i % count];
        b.light = 1;
        b.vel += i % 2 ? 5 : -5;
        this.sparkleBurst(b.x, b.y + 10, 2);
      });
    this.after(2.2, () => {
      this.starFlash = this.time;
      this.sparkleBurst(this.star.x, this.star.y, 24);
      // салют искр над ёлкой
      for (let i = 0; i < 4; i++) this.after(i * 0.25, () => this.sparkleBurst(this.geom.cx + (Math.random() - 0.5) * this.geom.w, this.geom.top + Math.random() * 40, 10));
    });
    await this.sleep(3.6);
    if (this.closed) return;
    this.chase = 0;
    this.showMessage(
      `Браво! Все ${this.levels.length} ${plural(this.levels.length, 'мелодия собрана', 'мелодии собраны', 'мелодий собрано')} — Сова утирает слезу: «Браво! Брависсимо! Публика рыдает!»`,
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
    );
  }

  // ---------- колокольчики и эффекты ----------

  /** Колокольчик звенит: звук, качается, вспыхивает, от него улетает нотка. */
  private ring(i: number, v = 1, perform = false): void {
    const b = this.bells[i];
    if (!b?.freq) return;
    sfx.handbell(b.freq, v);
    b.light = Math.max(b.light, v);
    b.vel += (i % 2 ? 1 : -1) * (1.8 + 2 * v);
    if (v < 0.6) return;
    const n = new Sprite(Math.random() < 0.5 ? this.tex.note : this.tex.note2);
    n.anchor.set(0.5);
    n.tint = BELLS[i].tint;
    n.position.set(b.x + (Math.random() - 0.5) * 6, b.y + 4);
    this.fxLayer.addChild(n);
    this.fx.push({ s: n, life: 0, max: 1.1, vx: (Math.random() - 0.5) * 10, vy: -26, fade: true, sway: 14 });
    this.sparkleBurst(b.x, b.y + 11, perform ? 3 : 2, BELLS[i].tint);
    if (perform) this.starFlash = Math.max(this.starFlash, this.time - 0.25);
  }

  /** Искорки разлетаются из точки (координаты ёлки). */
  private sparkleBurst(x: number, y: number, count: number, tint = 0xffffff): void {
    for (let i = 0; i < count; i++) {
      const s = new Sprite(this.tex.sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.tint = i % 2 ? tint : 0xffffff;
      s.position.set(x, y);
      this.fxLayer.addChild(s);
      const a = Math.random() * Math.PI * 2;
      const v = 14 + Math.random() * 26;
      this.fx.push({ s, life: 0, max: 0.6 + Math.random() * 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, g: 20, base: 0.5 + Math.random() * 0.4, pulse: true, spin: 2 });
    }
  }

  private bellAt(cx: number, cy: number): number {
    const x = cx / this.scale - this.treeNode.x;
    const y = cy / this.scale - this.treeNode.y;
    let best = -1;
    let bd = 15;
    this.bells.forEach((b, i) => {
      if (!b.node.visible) return;
      const d = Math.hypot(x - b.x, y - (b.y + BELL_H / 2));
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  // ---------- кадр ----------

  private update(tk: Ticker): void {
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    this.time += dt;

    for (const tm of [...this.timers])
      if (this.time >= tm.t) {
        this.timers.splice(this.timers.indexOf(tm), 1);
        tm.fn();
      }

    // колокольчики: маятник вокруг крючка, лёгкий ветерок, вспышка гаснет
    this.bells.forEach((b, i) => {
      const wind = Math.sin(this.time * 1.3 + i * 1.7) * 0.035;
      b.vel += (-38 * (b.ang - wind) - 2.6 * b.vel) * dt;
      b.ang += b.vel * dt;
      b.ang = Math.max(-0.7, Math.min(0.7, b.ang));
      let jitter = 0;
      if (b.shake > 0) {
        b.shake -= dt;
        jitter = Math.sin(this.time * 70) * 0.9 * Math.min(1, b.shake * 3);
      }
      b.node.rotation = b.ang;
      b.node.x = b.x + jitter;
      b.light = Math.max(0, b.light - dt * 1.6);
      b.flash.alpha = b.light * 0.55;
      b.glow.alpha = 0.18 + 0.05 * Math.sin(this.time * 2 + i) + b.light * 0.9;
      b.glow.width = b.glow.height = 30 + b.light * 26;
      b.body.tint = b.shake > 0.2 && this.phase === 'wrong' ? 0xffb0b0 : 0xffffff;
    });

    // звезда мерцает, при вспышке — лучи
    const sf = Math.max(0, 1 - (this.time - this.starFlash) / 0.9);
    const breathe = 0.5 + 0.5 * Math.sin(this.time * 2.2);
    this.star.scale.set(1 + sf * 0.35);
    this.starGlow.alpha = 0.45 + breathe * 0.15 + sf * 0.5;
    this.starGlow.width = this.starGlow.height = 34 + breathe * 6 + sf * 40;
    this.starRays.clear();
    const rays = 0.25 + sf * 0.75;
    for (let k = 0; k < 8; k++) {
      const a = this.time * 0.4 + (k * Math.PI) / 4;
      const len = (k % 2 ? 9 : 15) * (0.7 + sf * 1.2);
      this.starRays.moveTo(0, 0).lineTo(Math.cos(a) * len, Math.sin(a) * len);
    }
    this.starRays.stroke({ width: 1, color: 0xfff0b0, alpha: rays * 0.6 });

    // огоньки гирлянды: мерцают; при концерте — бегут волной, в финале — горят все
    for (const bl of this.bulbs) {
      let on: boolean;
      if (this.chase === 1) on = Math.sin(this.time * 9 - bl.i * 0.8) > 0;
      else if (this.chase === 2) on = true;
      else on = Math.sin(this.time * 1.8 - bl.i * 0.9 + bl.row) > -0.35;
      bl.s.alpha = on ? 1 : 0.4;
      bl.g.alpha = on ? 0.5 + 0.2 * Math.sin(this.time * 5 + bl.i) + (this.chase ? 0.2 : 0) : 0.08;
    }
    this.treeGlow.alpha = 0.14 + (this.chase ? 0.1 : 0) + 0.04 * Math.sin(this.time * 1.5) + sf * 0.08;

    // искры и нотки
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      const k = f.life / f.max;
      if (f.g) f.vy += f.g * dt;
      f.s.x += (f.vx + (f.sway ? Math.sin(f.life * 6) * f.sway : 0)) * dt;
      f.s.y += f.vy * dt;
      if (f.pulse) f.s.scale.set((f.base ?? 1) * (0.2 + 0.8 * Math.sin(Math.PI * k)));
      else if (f.grow !== undefined) f.s.scale.set((f.base ?? 1) * (1 + f.grow * k));
      if (f.spin) f.s.rotation += f.spin * dt;
      if (f.fade) f.s.alpha = 1 - k * k;
      if (k >= 1) {
        f.s.destroy();
        this.fx.splice(i, 1);
      }
    }

    // снег: дальний мельче и медленнее, ближний — крупными хлопьями поверх ёлки
    for (const f of [...this.snowBack, ...this.snowFront]) {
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
  }

  // ---------- HTML ----------

  private renderDots(): void {
    const L = this.level;
    this.dots.forEach((d, k) => {
      d.className = 'mel-dot';
      d.style.removeProperty('--c');
      if (k < this.got) d.classList.add('got');
      if (k < this.n && this.phase !== 'intro') d.classList.add('round');
    });
    this.countEl.textContent = `Собрано ${this.got} из ${L.seq.length}`;
  }

  private pop(d: HTMLElement | undefined, cls: string): void {
    if (!d) return;
    d.classList.remove(cls);
    void d.offsetWidth;
    d.classList.add(cls);
  }

  private setBanner(text: string): void {
    this.banner.textContent = text;
    this.banner.classList.toggle('show', !!text);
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

  /** Таймеры на часах игры: закрыли игру — всё просто останавливается. */
  private after(sec: number, fn: () => void): void {
    this.timers.push({ t: this.time + sec, fn });
  }

  private sleep(sec: number): Promise<void> {
    return new Promise((resolve) => this.after(sec, resolve));
  }

  private finish(won: boolean): void {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('resize', this.resizeHandler);
    this.root.classList.add('closing');
    setTimeout(() => {
      this.app.ticker.remove(this.tick);
      this.timers = [];
      this.world.destroy({ children: true });
      this.root.remove();
      this.done(won);
    }, 250);
  }
}

/** 1 мелодия, 2 мелодии, 5 мелодий. */
function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
