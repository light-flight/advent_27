// Мини-игра «Гирлянды»: Олень запутался рогами в гирляндах. На поле пары лампочек одного цвета —
// пальцем тянешь провод от лампочки к лампочке по клеткам. Провода не пересекаются: протянешь поверх
// чужого — тот обрежется (а если вернёшь палец назад, пока не отпустила, — восстановится). Уровень пройден,
// когда все пары соединены и занята каждая клетка. Уровни заданы в days.ts и проверены солвером
// (node scripts/garlands.ts check): решение у каждого есть и оно единственное.
import { Application, Container, Sprite, Texture, type Ticker } from 'pixi.js';
import { easeInOut, easeOutBack, easeOutCubic } from '../anim';
import type { GarlandsParams } from '../days';
import { BEAR_PAL_EXTRA } from './bearArt';
import { artDataUrl, artTexture, canvasTexture, glowTexture, pixelTexture } from '../pixel';
import { RESIDENT_PAL_EXTRA, RESIDENT_PORTRAITS } from '../residentsArt';
import { sfx } from '../sound';
import { PAL } from '../sprites';
import { el } from '../ui/dom';
import { boardGeo, boardTexture, CELL, drawWires, endBulbTexture, ringTexture, smallBulbTexture, type BoardGeo } from './garlandsArt';
import { GARLAND_COLORS, parsePuzzle, type Puzzle } from './garlandsSolver';
import { hillsTexture, skyTexture, SPARKLE, SPARKLE_PAL } from './match3Art';

/** Запасной уровень, если в days.ts уровень записан с ошибкой. */
const FALLBACK = ['...GB', 'G....', 'Y.R..', '..YRB', '..P.P'];
/** Что распутываем на каждом уровне. */
const TITLES = ['Левый рог', 'Правый рог', 'Макушка'];

const DEER_PAL = { ...PAL, ...BEAR_PAL_EXTRA, ...RESIDENT_PAL_EXTRA };
/** Лампочки в рогах оленя на портрете (x, y, цвет) — по паре на каждый распутанный уровень. */
const DEER_BULBS: [number, number, number][][] = [
  [
    [2, 3, 0xff4d4d],
    [5, 4, 0xffd257],
  ],
  [
    [14, 4, 0xff4d4d],
    [16, 2, 0xffd257],
  ],
  [
    [8, 5, 0x9fd6ff],
    [11, 5, 0x8af07c],
  ],
];

type Pair = {
  hex: string;
  num: number;
  ends: [number, number];
  /** Провод: от одного из концов (того, откуда начали тянуть). */
  path: number[];
  done: boolean;
  /** Когда зажглась (время игры); −1 — не горит. */
  litAt: number;
  on: Texture;
  off: Texture;
  end: Texture;
  endSprites: Sprite[];
  endGlows: Sprite[];
};

type Bulb = { node: Container; base: Sprite; lit: Sprite; glow: Sprite; color: number; idx: number; pop: number };

type Fx = { s: Sprite; life: number; max: number; vx: number; vy: number; base: number; spin: number };

export function playGarlands(app: Application, params: GarlandsParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new GarlandsGame(app, params, replay, resolve).start();
  });
}

class GarlandsGame {
  private root: HTMLElement;
  private stepEl: HTMLElement;
  private titleEl: HTMLElement;
  private pairsEl: HTMLElement;
  private fillEl: HTMLElement;
  private banner: HTMLElement;
  private msg: HTMLElement;

  private world = new Container();
  private sky = new Sprite();
  private moonGlow = new Sprite();
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private hills = new Sprite();
  private snow: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private boardGlow = new Sprite();
  private board = new Container();
  private frame = new Sprite();
  private wires = new Sprite();
  private wireCanvas = document.createElement('canvas');
  private wireTex: Texture | null = null;
  private bulbLayer = new Container();
  private endLayer = new Container();
  private rings: Sprite[] = [];
  private finger = new Sprite();
  private fxLayer = new Container();
  private deer = new Container();
  private deerSprite = new Sprite();
  private deerGlows: { s: Sprite; level: number; k: number }[] = [];

  private tex!: { glow: Texture; px: Texture; sparkle: Texture; ring: Texture };

  private levels: Puzzle[];
  private li = 0;
  private p!: Puzzle;
  private geo!: BoardGeo;
  private pairs: Pair[] = [];
  private bulbs: Bulb[] = [];
  /** Чья лампочка-конец стоит в клетке (индекс пары) или −1. */
  private endOwner: Int8Array = new Int8Array(0);
  /** Чей провод лежит в клетке и каким он там по счёту. */
  private owner: Int8Array = new Int8Array(0);
  private ownerIdx: Int16Array = new Int16Array(0);

  private drag: { c: number; snapshot: number[][]; pointer: number } | null = null;
  private fx: Fx[] = [];
  private tweens: { t: number; ms: number; fn: (k: number) => void; ease: (t: number) => number; resolve: () => void }[] = [];

  private scale = 2;
  private gw = 0;
  private gh = 0;
  private mode: 'intro' | 'idle' | 'busy' | 'over' = 'intro';
  /** Уровень пройден: вся гирлянда сияет (0…1). */
  private shine = 0;
  private closed = false;
  private time = 0;
  private sparkleIn = 0.3;
  private bannerTimer = 0;
  /** Сколько уровней распутано — столько пар лампочек горит в рогах оленя. */
  private solved = 0;
  private deerHop = 0;
  private deerBaseY = 0;

  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Escape') this.finish(false);
  };
  private resizeHandler = () => this.layout();
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    params: GarlandsParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const list = params.levels?.length ? params.levels : [FALLBACK];
    this.levels = list.map((rows, i) => {
      const p = parsePuzzle(rows);
      if (typeof p !== 'string') return p;
      console.error(`Гирлянды, уровень ${i + 1}: ${p}`);
      return parsePuzzle(FALLBACK) as Puzzle;
    });
    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    const face = el('img', 'gl-face');
    face.src = artDataUrl(RESIDENT_PORTRAITS.deer, DEER_PAL, 4);
    this.stepEl = el('span', 'gl-step');
    this.titleEl = el('b', 'gl-title');
    this.pairsEl = el('span');
    this.fillEl = el('span');
    const level = el('div', 'gl-level', [this.stepEl, this.titleEl]);
    const stats = el('div', 'gl-stats', [this.pairsEl, this.fillEl]);
    this.banner = el('div', 'game-banner');
    this.msg = el('div', 'game-msg');
    this.root = el('div', 'game game-garlands', [el('div', 'game-hud', [face, level, el('div', 'm3-spacer'), stats, close]), this.banner, this.msg]);
    document.body.appendChild(this.root);
  }

  start(): void {
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    this.root.addEventListener('pointermove', (e) => this.onMove(e));
    this.root.addEventListener('pointerup', (e) => this.onUp(e));
    this.root.addEventListener('pointercancel', (e) => this.onUp(e));
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __garlands: unknown }).__garlands = this;

    this.tex = { glow: glowTexture(64), px: pixelTexture(), sparkle: artTexture(SPARKLE, SPARKLE_PAL), ring: ringTexture() };

    // ночь: небо, луна, звёзды, холмы, снегопад
    this.moonGlow.texture = this.tex.glow;
    this.moonGlow.anchor.set(0.5);
    this.moonGlow.blendMode = 'add';
    this.moonGlow.tint = 0xfff2c0;
    this.moonGlow.alpha = 0.35;
    this.moonGlow.width = this.moonGlow.height = 70;
    const starLayer = new Container();
    for (let i = 0; i < 20; i++) {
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
    this.boardGlow.texture = this.tex.glow;
    this.boardGlow.anchor.set(0.5);
    this.boardGlow.blendMode = 'add';
    this.boardGlow.tint = 0xffc98a;

    this.wires.texture = Texture.EMPTY;
    this.finger.texture = this.tex.glow;
    this.finger.anchor.set(0.5);
    this.finger.blendMode = 'add';
    this.finger.width = this.finger.height = CELL * 2.4;
    this.finger.visible = false;
    for (let i = 0; i < 2; i++) {
      const r = new Sprite(this.tex.ring);
      r.anchor.set(0.5);
      r.visible = false;
      this.rings.push(r);
    }

    // олень внизу: в рогах гирлянда, с каждым распутанным уровнем загорается пара лампочек
    this.deerSprite.texture = artTexture(RESIDENT_PORTRAITS.deer, DEER_PAL);
    this.deerSprite.anchor.set(0.5, 1);
    this.deer.addChild(this.deerSprite);
    DEER_BULBS.forEach((group, level) =>
      group.forEach(([x, y, tint]) => {
        const s = new Sprite(this.tex.glow);
        s.anchor.set(0.5);
        s.blendMode = 'add';
        s.tint = tint;
        s.width = s.height = 7;
        s.position.set(x + 0.5 - 9, y + 0.5 - 18);
        s.alpha = 0;
        this.deer.addChild(s);
        this.deerGlows.push({ s, level, k: this.deerGlows.length });
      }),
    );

    this.board.addChild(this.frame, this.wires, this.bulbLayer, this.endLayer, ...this.rings, this.finger, this.fxLayer);
    this.world.addChild(this.sky, this.moonGlow, starLayer, this.hills, this.deer, this.boardGlow, snowLayer, this.board);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);

    this.build();
    this.layout();
    const n = this.levels.length;
    this.showMessage(
      `Олень: «Кхм! Пред тобою — гордость северных просторов. Слегка… запутавшаяся в гирляндах. ` +
        `Веди провод пальцем от лампочки к лампочке того же цвета. Провода не пересекаются, и — прошу! — ни одной пустой клетки` +
        (n > 1 ? `. Распутать предстоит ${n} ${plural(n, 'гирлянду', 'гирлянды', 'гирлянд')}.»` : '.»'),
      'Распутаем!',
      () => void this.runLevel(),
    );
  }

  // ---------- уровень ----------

  private build(): void {
    for (const pr of this.pairs) {
      pr.on.destroy(true);
      pr.off.destroy(true);
      pr.end.destroy(true);
    }
    this.bulbLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.endLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    for (const f of this.fx) f.s.destroy();
    this.fx = [];
    this.drag = null;
    this.shine = 0;
    this.p = this.levels[this.li];
    const p = this.p;
    const n = p.w * p.h;
    this.geo = boardGeo(p.w, p.h);
    setTex(this.frame, boardTexture(this.geo));
    this.wireTex?.destroy(true);
    this.wireCanvas = document.createElement('canvas');
    this.wireCanvas.width = p.w * CELL;
    this.wireCanvas.height = p.h * CELL;
    this.wireTex = canvasTexture(this.wireCanvas);
    this.wires.texture = this.wireTex;
    this.wires.position.set(this.geo.ox, this.geo.oy);

    this.endOwner = new Int8Array(n).fill(-1);
    this.owner = new Int8Array(n).fill(-1);
    this.ownerIdx = new Int16Array(n);
    this.pairs = p.letters.map((letter, c) => {
      const hex = GARLAND_COLORS[letter].hex;
      const pr: Pair = {
        hex,
        num: parseInt(hex.slice(1), 16),
        ends: p.ends[c],
        path: [],
        done: false,
        litAt: -1,
        on: smallBulbTexture(hex, true),
        off: smallBulbTexture(hex, false),
        end: endBulbTexture(hex),
        endSprites: [],
        endGlows: [],
      };
      for (const cell of pr.ends) {
        this.endOwner[cell] = c;
        const { x, y } = this.center(cell);
        const glow = new Sprite(this.tex.glow);
        glow.anchor.set(0.5);
        glow.blendMode = 'add';
        glow.tint = pr.num;
        glow.width = glow.height = CELL * 2.2;
        glow.position.set(x, y + 1);
        glow.alpha = 0;
        const s = new Sprite(pr.end);
        s.anchor.set(0.5);
        s.position.set(x, y);
        s.scale.set(0);
        this.endLayer.addChild(glow, s);
        pr.endSprites.push(s);
        pr.endGlows.push(glow);
      }
      return pr;
    });

    this.bulbs = [];
    for (let i = 0; i < n; i++) {
      const node = new Container();
      const { x, y } = this.center(i);
      node.position.set(x, y - 1);
      const glow = new Sprite(this.tex.glow);
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.position.set(0, 5);
      glow.alpha = 0;
      const base = new Sprite(Texture.EMPTY);
      base.anchor.set(0.5, 1 / 11);
      const lit = new Sprite(Texture.EMPTY);
      lit.anchor.set(0.5, 1 / 11);
      lit.alpha = 0;
      node.addChild(glow, base, lit);
      node.visible = false;
      this.bulbLayer.addChild(node);
      this.bulbs.push({ node, base, lit, glow, color: -1, idx: 0, pop: 1 });
    }

    const total = this.levels.length;
    this.stepEl.textContent = total > 1 ? `Гирлянда ${this.li + 1} из ${total}` : 'Гирлянда';
    this.titleEl.textContent = TITLES[this.li] ?? `Узел ${this.li + 1}`;
    this.refresh();
  }

  /** Центр клетки в координатах доски: между 8-м и 9-м пикселем. */
  private center(cell: number): { x: number; y: number } {
    return { x: this.geo.ox + (cell % this.p.w) * CELL + 9, y: this.geo.oy + Math.floor(cell / this.p.w) * CELL + 9 };
  }

  /** Лампочки-концы выскакивают по очереди. */
  private async runLevel(): Promise<void> {
    this.mode = 'busy';
    const all = this.pairs.flatMap((pr) => pr.endSprites.map((s, k) => ({ s, g: pr.endGlows[k], cell: pr.ends[k] })));
    all.sort((a, b) => (a.cell % this.p.w) + Math.floor(a.cell / this.p.w) - ((b.cell % this.p.w) + Math.floor(b.cell / this.p.w)));
    this.showBanner(TITLES[this.li] ?? `Узел ${this.li + 1}`);
    await Promise.all(
      all.map((e, i) =>
        this.anim(i * 70, () => {}).then(() => {
          if (this.closed) return;
          if (i % 2 === 0) sfx.wireStep(i / 2);
          const { x, y } = this.center(e.cell);
          this.spark(x, y, 0xffffff, 0.7);
          return this.anim(
            320,
            (k) => {
              e.s.scale.set(Math.max(0, k));
              e.g.alpha = 0.35 * k;
            },
            easeOutBack,
          );
        }),
      ),
    );
    if (this.closed) return;
    await this.anim(500, () => {});
    if (this.closed) return;
    this.hideBanner();
    this.mode = 'idle';
  }

  // ---------- ввод ----------

  private cellXY(clientX: number, clientY: number): { x: number; y: number } {
    const lx = clientX / this.scale - this.board.x - this.geo.ox;
    const ly = clientY / this.scale - this.board.y - this.geo.oy;
    return { x: Math.floor(lx / CELL), y: Math.floor(ly / CELL) };
  }

  private onDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button, .game-msg')) return;
    e.preventDefault();
    if (this.mode !== 'idle' || this.drag) return;
    const { x, y } = this.cellXY(e.clientX, e.clientY);
    if (x < 0 || y < 0 || x >= this.p.w || y >= this.p.h) return;
    const cell = y * this.p.w + x;
    let c = this.endOwner[cell];
    if (c >= 0) {
      // за лампочку-конец: провод этого цвета начинается заново отсюда
      this.pairs[c].path = [cell];
    } else {
      c = this.owner[cell];
      if (c < 0) return;
      // за середину провода: продолжаем тянуть с этого места
      const path = this.pairs[c].path;
      path.length = path.indexOf(cell) + 1;
    }
    try {
      this.root.setPointerCapture(e.pointerId);
    } catch {
      // указатель уже отпущен — не страшно, события всё равно придут на root
    }
    this.drag = { c, snapshot: this.pairs.map((pr) => [...pr.path]), pointer: e.pointerId };
    sfx.plugPick();
    this.finger.tint = this.pairs[c].num;
    this.placeFinger(e);
    this.finger.visible = true;
    this.refresh();
  }

  private onMove(e: PointerEvent): void {
    if (!this.drag || e.pointerId !== this.drag.pointer || this.mode !== 'idle') return;
    this.placeFinger(e);
    const t = this.cellXY(e.clientX, e.clientY);
    const tx = Math.max(0, Math.min(this.p.w - 1, t.x));
    const ty = Math.max(0, Math.min(this.p.h - 1, t.y));
    const pr = this.pairs[this.drag.c];
    const before = this.pairs.map((q) => q.path.length);
    let moved = false;
    // палец мог проскочить несколько клеток — идём к нему по шагу
    for (let guard = 0; guard < 40; guard++) {
      const head = pr.path[pr.path.length - 1];
      const hx = head % this.p.w;
      const hy = Math.floor(head / this.p.w);
      const dx = tx - hx;
      const dy = ty - hy;
      if (!dx && !dy) break;
      const first = Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
      const second = first[0] ? [0, Math.sign(dy)] : [Math.sign(dx), 0];
      if (this.step(hy * this.p.w + hx + first[1] * this.p.w + first[0])) moved = true;
      else if ((second[0] || second[1]) && this.step(hy * this.p.w + hx + second[1] * this.p.w + second[0])) moved = true;
      else break;
    }
    if (!moved) return;
    // чужие провода: берём как были до начала протяжки и обрезаем там, где по ним прошёл наш
    const mine = new Set(pr.path);
    this.pairs.forEach((q, d) => {
      if (d === this.drag!.c) return;
      const snap = this.drag!.snapshot[d];
      const cut = snap.findIndex((cell) => mine.has(cell));
      q.path = cut < 0 ? [...snap] : snap.slice(0, cut);
    });
    const len = pr.path.length;
    if (len > before[this.drag.c]) sfx.wireStep(len);
    else if (len < before[this.drag.c]) sfx.wireStep(len, true);
    if (this.pairs.some((q, d) => d !== this.drag!.c && q.path.length < before[d])) sfx.wireCut();
    this.refresh();
  }

  private onUp(e: PointerEvent): void {
    if (!this.drag || e.pointerId !== this.drag.pointer) return;
    this.drag = null;
    this.finger.visible = false;
    this.refresh();
    if (this.mode !== 'idle') return;
    const covered = this.pairs.reduce((s, q) => s + q.path.length, 0);
    if (this.pairs.every((q) => q.done)) {
      if (covered === this.p.w * this.p.h) void this.complete();
      else {
        sfx.nope();
        this.showBanner('Ни одной пустой клетки!', 2.2);
        // пустые клетки трижды подмигивают искорками
        for (let i = 0; i < this.owner.length; i++) {
          if (this.owner[i] >= 0 || this.endOwner[i] >= 0) continue;
          const { x, y } = this.center(i);
          for (let k = 0; k < 3; k++) this.spark(x, y, 0xffffff, 1.1, -k * 0.4, 0);
        }
      }
    }
  }

  /** Протянуть провод активного цвета в соседнюю клетку. */
  private step(n: number): boolean {
    const pr = this.pairs[this.drag!.c];
    const P = pr.path;
    // назад по своему проводу — сматываем
    if (P.length >= 2 && P[P.length - 2] === n) {
      P.pop();
      return true;
    }
    const own = P.indexOf(n);
    if (own >= 0) {
      P.length = own + 1;
      return true;
    }
    if (this.isDone(pr)) return false;
    const end = this.endOwner[n];
    if (end >= 0 && end !== this.drag!.c) return false;
    P.push(n);
    return true;
  }

  private isDone(pr: Pair): boolean {
    const P = pr.path;
    if (P.length < 2) return false;
    const other = P[0] === pr.ends[0] ? pr.ends[1] : pr.ends[0];
    return P[P.length - 1] === other;
  }

  private placeFinger(e: PointerEvent): void {
    this.finger.position.set(e.clientX / this.scale - this.board.x, e.clientY / this.scale - this.board.y);
  }

  // ---------- состояние → картинка ----------

  /** Пересчитать, кто где лежит, перерисовать провода, зажечь/погасить гирлянды, обновить счётчики. */
  private refresh(): void {
    this.owner.fill(-1);
    this.pairs.forEach((pr, c) => {
      pr.path.forEach((cell, k) => {
        this.owner[cell] = c;
        this.ownerIdx[cell] = k;
      });
      const done = this.isDone(pr);
      if (done && !pr.done) this.lightUp(c);
      if (!done && pr.done) {
        pr.litAt = -1;
        sfx.garlandOff();
      }
      pr.done = done;
    });

    // лампочки на проводе (кроме концов)
    this.bulbs.forEach((b, i) => {
      const c = this.endOwner[i] >= 0 ? -1 : this.owner[i];
      b.idx = this.ownerIdx[i];
      if (c === b.color) return;
      b.color = c;
      b.node.visible = c >= 0;
      if (c < 0) return;
      const pr = this.pairs[c];
      b.base.texture = pr.off;
      b.lit.texture = pr.on;
      b.glow.tint = pr.num;
      b.pop = 0;
    });

    if (this.wireTex) {
      const active = this.drag?.c;
      drawWires(
        this.wireCanvas.getContext('2d')!,
        this.p.w,
        this.p.h,
        this.pairs.map((pr, c) => ({ hex: pr.hex, path: pr.path, bright: c === active || pr.done })),
      );
      this.wireTex.source.update();
    }

    // кольца вокруг концов того цвета, что тянем
    this.rings.forEach((r, k) => {
      r.visible = !!this.drag;
      if (!this.drag) return;
      const pr = this.pairs[this.drag.c];
      const { x, y } = this.center(pr.ends[k]);
      r.position.set(x, y);
      r.tint = pr.num;
    });

    const n = this.pairs.length;
    const doneCount = this.pairs.filter((q) => q.done).length;
    let covered = 0;
    for (let i = 0; i < this.owner.length; i++) if (this.owner[i] >= 0 || this.endOwner[i] >= 0) covered++;
    const pct = Math.round((covered / (this.p.w * this.p.h)) * 100);
    this.pairsEl.textContent = `Горят ${doneCount} из ${n}`;
    this.fillEl.textContent = `Клеток ${pct}%`;
  }

  /** Гирлянда замкнулась: лампочки загораются волной от начала к концу. */
  private lightUp(c: number): void {
    const pr = this.pairs[c];
    pr.litAt = this.time;
    sfx.garlandOn(c);
    this.deerHop = 1;
    pr.path.forEach((cell, k) => {
      const { x, y } = this.center(cell);
      this.spark(x, y + 3, k % 2 ? pr.num : 0xffffff, 0.6, -k * 0.045);
    });
  }

  // ---------- победа ----------

  /** Все пары горят, все клетки заняты: вся гирлянда сияет. */
  private async complete(): Promise<void> {
    this.mode = 'busy';
    this.hideBanner();
    await this.anim(350, () => {});
    if (this.closed) return;
    sfx.garlandsShine();
    this.solved = this.li + 1;
    this.deerHop = 1.6;
    // волна света по диагоналям
    const w = this.p.w;
    for (let i = 0; i < w * this.p.h; i++) {
      const { x, y } = this.center(i);
      const c = this.owner[i];
      this.spark(x, y + 2, Math.random() < 0.35 ? 0xffffff : this.pairs[Math.max(0, c)].num, 1, -((i % w) + Math.floor(i / w)) * 0.05, -10);
    }
    await this.anim(900, (k) => (this.shine = k), easeInOut);
    if (this.closed) return;
    await this.anim(1400, () => {});
    if (this.closed) return;

    const last = this.li === this.levels.length - 1;
    const title = TITLES[this.li] ?? 'Этот узел';
    if (!last) {
      const next = TITLES[this.li + 1];
      const text =
        this.li === 0
          ? `Олень: «${title} свободен! Сияет — истинно северное великолепие. А вот ${next ? next.toLowerCase() : 'дальше'}… *вздыхает* Продолжим?»`
          : `Олень: «${title} сияет! Остался последний узел${next ? ` — ${next.toLowerCase()}` : ''}. Самый запутанный, как назло.»`;
      this.showMessage(text, 'Дальше!', () => void this.nextLevel(), true);
      return;
    }
    this.mode = 'over';
    sfx.fanfare();
    for (let i = 0; i < 26; i++) {
      const cell = Math.floor(Math.random() * w * this.p.h);
      const { x, y } = this.center(cell);
      this.spark(x, y, i % 3 ? this.pairs[Math.max(0, this.owner[cell])].num : 0xffe58a, 1.4, -i * 0.04, -14);
    }
    await this.anim(700, () => {});
    if (this.closed) return;
    this.showMessage(
      'Олень: «Свободен! Все гирлянды горят, рога сияют, как северное сияние. Благодарю, о славная!.. И — никому ни слова, договорились?»',
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
      true,
    );
  }

  private async nextLevel(): Promise<void> {
    this.mode = 'busy';
    await this.anim(
      420,
      (k) => {
        this.board.alpha = 1 - k;
        this.board.y = this.boardY + 10 * k;
      },
      easeInOut,
    );
    if (this.closed) return;
    this.li++;
    this.build();
    this.layout();
    this.board.alpha = 0;
    await this.anim(380, (k) => (this.board.alpha = k));
    if (this.closed) return;
    await this.runLevel();
  }

  // ---------- раскладка ----------

  private boardY = 0;

  private layout(): void {
    if (this.closed) return;
    const g = this.geo;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const top = this.root.querySelector('.game-hud')!.getBoundingClientRect().bottom + 12;
    const bottom = 20;
    // снизу оставляем место оленю — если экран позволяет
    const deerH = 40;
    this.scale = Math.min(sw / (g.W + 8), (sh - top - bottom) / g.H);
    const withDeer = (sh - top - bottom) / this.scale - g.H >= deerH;
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);

    const bx = Math.round((this.gw - g.W) / 2);
    const freeTop = top / this.scale;
    const freeH = this.gh - freeTop - bottom / this.scale - (withDeer ? deerH : 0);
    const by = Math.round(freeTop + Math.max(0, (freeH - g.H) * 0.4));
    this.board.position.set(bx, by);
    this.boardY = by;

    const moonX = this.gw - 22;
    const moonY = Math.max(14, Math.round(top / this.scale) + 4);
    setTex(this.sky, skyTexture(this.gw, this.gh, moonX, moonY));
    this.moonGlow.position.set(moonX, moonY);
    const hillsH = Math.max(40, Math.round(this.gh - by - g.H * 0.6));
    setTex(this.hills, hillsTexture(this.gw, hillsH));
    this.hills.position.set(0, this.gh - hillsH);
    for (const st of this.stars) st.s.position.set(Math.random() * this.gw, Math.random() * this.gh * 0.55);
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);

    this.boardGlow.position.set(bx + g.W / 2, by + g.H / 2);
    this.boardGlow.width = g.W * 2.2;
    this.boardGlow.height = g.H * 1.8;

    this.deer.visible = withDeer;
    const ds = Math.max(1, Math.min(2, Math.floor((this.gh - by - g.H - 8) / 20)));
    this.deer.scale.set(ds);
    this.deerBaseY = Math.round(Math.min(this.gh - 6, by + g.H + 8 + 18 * ds));
    this.deer.position.set(Math.round(this.gw / 2), this.deerBaseY);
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

    const t = this.time;
    const shine = this.shine;
    const w = this.p.w;
    // лампочки на проводах: не горят, горят волной после замыкания, мигают бегущим огнём; на победе — сияют все
    for (let i = 0; i < this.bulbs.length; i++) {
      const b = this.bulbs[i];
      if (b.color < 0) continue;
      if (b.pop < 1) {
        b.pop = Math.min(1, b.pop + dt / 0.2);
        b.node.scale.set(easeOutBack(b.pop));
      }
      const pr = this.pairs[b.color];
      const on = pr.litAt >= 0 ? Math.max(0, Math.min(1, (t - pr.litAt - b.idx * 0.045) / 0.12)) : 0;
      const flash = pr.litAt >= 0 ? Math.max(0, 1 - (t - pr.litAt - b.idx * 0.045) / 0.35) * on : 0;
      // бегущий огонь: лампочка горит всегда, а по гирлянде бегут волны яркости
      const chase = Math.max(0, Math.sin(t * 3.2 - b.idx * 1.25));
      const wave = 0.5 + 0.5 * Math.sin(t * 6 - ((i % w) + Math.floor(i / w)) * 0.8);
      const lvl = chase * (1 - shine) + wave * shine;
      b.lit.alpha = on * (0.82 + 0.18 * lvl);
      b.glow.alpha = on * (0.22 + 0.4 * lvl + 0.12 * shine) + flash * 0.4;
      b.glow.width = b.glow.height = CELL * (1.5 + 0.3 * shine + 0.8 * flash);
    }
    // лампочки-концы светятся всегда, замкнутые — ярче и в такт гирлянде
    this.pairs.forEach((pr) => {
      const lit = pr.litAt >= 0;
      pr.endGlows.forEach((g, k) => {
        const idx = k === 0 ? 0 : pr.path.length;
        const base = lit ? 0.45 + 0.25 * Math.max(0, Math.sin(t * 3.2 - idx * 1.25)) : 0.22 + 0.08 * Math.sin(t * 2 + pr.num);
        g.alpha = (base + 0.35 * shine) * Math.min(1, pr.endSprites[k].scale.x);
        g.width = g.height = CELL * (2.2 + 0.6 * shine);
      });
    });
    // кольца на концах активного цвета дышат
    for (const r of this.rings) {
      r.alpha = 0.55 + 0.35 * Math.sin(t * 8);
      r.scale.set(1.05 + 0.05 * Math.sin(t * 8));
    }
    if (this.finger.visible) this.finger.alpha = 0.32 + 0.06 * Math.sin(t * 10);

    // свет от доски
    this.boardGlow.alpha = 0.1 + 0.25 * shine + 0.03 * Math.sin(t * 1.7);

    // олень: дышит, подпрыгивает от радости, лампочки в рогах горят по числу распутанных уровней
    this.deerHop = Math.max(0, this.deerHop - dt * 2.5);
    const hop = Math.round(Math.abs(Math.sin(this.deerHop * Math.PI * 2)) * this.deerHop * 4);
    this.deer.y = this.deerBaseY - hop * this.deer.scale.y;
    for (const d of this.deerGlows) d.s.alpha = d.level < this.solved ? 0.55 + 0.4 * Math.max(0, Math.sin(t * 3 - d.k * 1.3)) : 0;

    this.sparkleIn -= dt;
    if (this.sparkleIn <= 0) {
      this.sparkleIn = shine ? 0.07 + Math.random() * 0.08 : 0.35 + Math.random() * 0.5;
      this.twinkle();
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      if (f.life < 0) continue;
      f.s.visible = true;
      const k = f.life / f.max;
      f.s.x += f.vx * dt;
      f.s.y += f.vy * dt;
      f.s.scale.set(f.base * (0.15 + 0.85 * Math.sin(Math.PI * Math.min(k, 1))));
      f.s.rotation += f.spin * dt;
      if (k >= 1) {
        f.s.destroy();
        this.fx.splice(i, 1);
      }
    }

    for (const f of this.snow) {
      f.s.y += f.vy * dt;
      f.s.x += (f.vx + Math.sin(t * 0.8 + f.phase) * 3) * dt;
      if (f.s.y > this.gh) {
        f.s.y = -2;
        f.s.x = Math.random() * this.gw;
      }
      if (f.s.x < -2) f.s.x = this.gw;
      if (f.s.x > this.gw + 2) f.s.x = 0;
    }
    for (const st of this.stars) st.s.alpha = Math.max(0, Math.sin(t * st.speed + st.phase)) * 0.9;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.hideBanner();
    }
  }

  /** Искорка на горящей лампочке: изредка, а когда сияет всё — часто. */
  private twinkle(): void {
    const lit = this.bulbs.map((b, i) => ({ b, i })).filter(({ b }) => b.color >= 0 && this.pairs[b.color].litAt >= 0);
    const ends = this.pairs.flatMap((pr) => (pr.litAt >= 0 ? pr.ends : []));
    const cells = [...lit.map(({ i }) => i), ...ends];
    if (!cells.length) return;
    const cell = cells[Math.floor(Math.random() * cells.length)];
    const { x, y } = this.center(cell);
    const c = this.owner[cell] >= 0 ? this.owner[cell] : this.endOwner[cell];
    this.spark(x + (Math.random() - 0.5) * 8, y + 2 + (Math.random() - 0.5) * 6, Math.random() < 0.5 ? 0xffffff : this.pairs[c].num, 0.55, 0, -8);
  }

  private spark(x: number, y: number, tint: number, base = 1, delay = 0, vy = -6): void {
    const s = new Sprite(this.tex.sparkle);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.tint = tint;
    s.position.set(Math.round(x), Math.round(y));
    s.scale.set(0);
    s.visible = delay >= 0;
    this.fxLayer.addChild(s);
    this.fx.push({ s, life: delay, max: 0.7, vx: 0, vy, base, spin: 2 });
  }

  // ---------- HTML ----------

  private showBanner(text: string, seconds = 0): void {
    this.banner.textContent = text;
    this.banner.classList.add('show');
    this.bannerTimer = seconds;
  }

  private hideBanner(): void {
    this.banner.classList.remove('show');
    this.bannerTimer = 0;
  }

  /** low — карточка внизу без затемнения, чтобы было видно горящую гирлянду. */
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
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('resize', this.resizeHandler);
    this.root.classList.add('closing');
    setTimeout(() => {
      this.app.ticker.remove(this.tick);
      this.tweens = [];
      for (const pr of this.pairs) {
        pr.on.destroy(true);
        pr.off.destroy(true);
        pr.end.destroy(true);
      }
      this.world.destroy({ children: true });
      this.root.remove();
      this.done(won);
    }, 250);
  }
}

/** Поменять текстуру спрайта, освободив старую (она у каждого спрайта своя). */
function setTex(s: Sprite, t: Texture): void {
  const old = s.texture;
  s.texture = t;
  if (old && old !== Texture.EMPTY && old !== Texture.WHITE) old.destroy(true);
}

/** 1 гирлянду, 2 гирлянды, 5 гирлянд. */
function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
