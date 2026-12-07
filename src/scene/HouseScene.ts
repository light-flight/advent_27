import { Application, Container, Graphics, Polygon, Rectangle, Sprite, Texture, type Ticker } from 'pixi.js';
import { DOOR_DAY, dayNumber, type DateKey } from '../calendar';
import { easeOutBack, tween } from '../anim';
import { artTexture, canvasTexture, drawNumber, glowTexture, numberWidth, pixelTexture, subTexture } from '../pixel';
import { BEAR_PAL_EXTRA, BEAR_PORTRAIT } from '../games/bearArt';
import { RESIDENT_PAL_EXTRA, RESIDENT_PORTRAITS } from '../residentsArt';
import { PAL, SACK, SNEGIR } from '../sprites';
import type { ResidentId } from '../days';
import { sfx } from '../sound';
import { drawHouseArt, TREE, treeHalfWidth } from './houseArt';
import { ART_H, ART_W, HOUSE, MARGIN, WINDOWS, type Rect } from './layout';

export type WindowState = 'locked' | 'available' | 'open';

const RESIDENT_ART: Record<ResidentId, string[]> = { snegir: SNEGIR, bear: BEAR_PORTRAIT, ...RESIDENT_PORTRAITS };

const SKY_TOP = 0x050820;
/** Сколько арт-пикселей снега снизу обрезаем, чтобы дом стоял ниже, а над ним было больше неба. */
const CROP_BOTTOM = 36;
const SACK_SCALE = 1.4;
const SNOW = 0xc9d6f6;

/** Ставни с номером дня, разрезанные на две створки. */
function flapTextures(w: number, h: number, label: string, bright: boolean): [Texture, Texture] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const plank = Math.floor(x / 3) % 2;
      let col = plank ? '#8a5328' : '#9b6031';
      if (x % 3 === 0) col = '#5c351b';
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1 || x === w / 2 - 1 || x === w / 2) col = '#4a2a14';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  // ромбик-прорезь на каждой створке — оттуда пробивается свет
  for (const cx of [Math.floor(w / 4), Math.floor((w * 3) / 4)]) {
    ctx.fillStyle = bright ? '#ffe39a' : '#e0a24f';
    ctx.fillRect(cx - 1, 4, 2, 1);
    ctx.fillRect(cx - 2, 5, 4, 1);
    ctx.fillRect(cx - 1, 6, 2, 1);
  }
  // плашка с номером
  const tw = numberWidth(label);
  const ny = Math.floor(h / 2) - 1;
  ctx.fillStyle = bright ? '#fff1c4' : '#d9c7a0';
  ctx.fillRect(Math.floor((w - tw) / 2) - 2, ny - 2, tw + 4, 9);
  drawNumber(ctx, label, Math.floor((w - tw) / 2), ny, bright ? '#b0281e' : '#5c351b');
  const tex = canvasTexture(c);
  return [subTexture(tex, 0, 0, w / 2, h), subTexture(tex, w / 2, 0, w / 2, h)];
}

/** Тёплая комнатка за окном. */
function roomTexture(w: number, h: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const cols = ['#ffd98a', '#f8c46a', '#efab4f', '#e39440'];
  for (let y = 0; y < h; y++) {
    ctx.fillStyle = cols[Math.min(Math.floor((y / h) * cols.length), cols.length - 1)];
    ctx.fillRect(0, y, w, 1);
  }
  // шторки
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(0, 0, 3, h - 6);
  ctx.fillRect(w - 3, 0, 3, h - 6);
  ctx.fillRect(0, 0, w, 2);
  ctx.fillStyle = '#922b21';
  ctx.fillRect(2, 2, 1, h - 8);
  ctx.fillRect(w - 3, 2, 1, h - 8);
  // переплёт
  ctx.fillStyle = 'rgba(90,50,20,0.35)';
  ctx.fillRect(Math.floor(w / 2), 2, 1, h - 6);
  ctx.fillRect(3, Math.floor(h / 2) - 3, w - 6, 1);
  // подоконник внутри
  ctx.fillStyle = '#7a4a2a';
  ctx.fillRect(0, h - 4, w, 4);
  ctx.fillStyle = '#a0653a';
  ctx.fillRect(0, h - 4, w, 1);
  return canvasTexture(c);
}

class WindowView {
  readonly container = new Container();
  readonly glow: Sprite;
  private left: Sprite;
  private right: Sprite;
  private flapsDim: [Texture, Texture];
  private flapsBright: [Texture, Texture];
  private resident?: Sprite;
  private interior = new Container();
  private t = Math.random() * 100;
  state: WindowState = 'locked';

  constructor(
    readonly day: DateKey,
    readonly rect: Rect,
    glowTex: Texture,
  ) {
    const iw = rect.w - 4;
    const ih = rect.h - 4;
    this.container.position.set(rect.x + 2, rect.y + 2);

    this.interior.addChild(new Sprite(roomTexture(iw, ih)));
    this.interior.visible = false;
    this.container.addChild(this.interior);

    const label = String(dayNumber(day));
    this.flapsDim = flapTextures(iw, ih, label, false);
    this.flapsBright = flapTextures(iw, ih, label, true);
    this.left = new Sprite(this.flapsDim[0]);
    this.right = new Sprite(this.flapsDim[1]);
    this.right.anchor.set(1, 0);
    this.right.x = iw;
    this.container.addChild(this.left, this.right);

    this.glow = new Sprite(glowTex);
    this.glow.anchor.set(0.5);
    this.glow.blendMode = 'add';
    this.glow.tint = 0xffa64d;
    this.glow.position.set(rect.x + rect.w / 2, rect.y + rect.h / 2);
    this.glow.width = rect.w * 3.2;
    this.glow.height = rect.h * 2.6;

    this.container.eventMode = 'static';
    this.container.cursor = 'pointer';
    this.container.hitArea = new Rectangle(-6, -8, iw + 12, ih + 14);
  }

  setResident(id: ResidentId | undefined): void {
    if (this.resident || !id) return;
    const tex = artTexture(RESIDENT_ART[id], { ...PAL, ...BEAR_PAL_EXTRA, ...RESIDENT_PAL_EXTRA });
    const s = new Sprite(tex);
    s.anchor.set(0.5, 1);
    s.position.set((this.rect.w - 4) / 2, this.rect.h - 4 - 3);
    this.resident = s;
    this.interior.addChild(s);
  }

  setState(state: WindowState): void {
    // окошко, которое уже распахнули в этой сессии, не захлопываем обратно
    if (this.state === 'open' && state === 'available') return;
    this.state = state;
    const flaps = state === 'available' ? this.flapsBright : this.flapsDim;
    this.left.texture = flaps[0];
    this.right.texture = flaps[1];
    const open = state === 'open';
    this.interior.visible = open;
    this.left.scale.x = open ? -0.45 : 1;
    this.right.scale.x = open ? -0.45 : 1;
    if (this.resident) this.resident.scale.set(1);
  }

  /** Ставни распахиваются наружу, житель выпрыгивает. */
  async open(ticker: Ticker): Promise<void> {
    if (this.state === 'open') return;
    this.state = 'open';
    this.interior.visible = true;
    if (this.resident) this.resident.scale.set(0);
    await tween(ticker, 550, (t) => {
      const sx = 1 - t * 1.45;
      this.left.scale.x = sx;
      this.right.scale.x = sx;
    });
    if (this.resident) {
      const r = this.resident;
      await tween(ticker, 380, (t) => r.scale.set(t), easeOutBack);
    }
  }

  update(dt: number): void {
    this.t += dt;
    const flicker = Math.sin(this.t * 2.1) * 0.04 + Math.sin(this.t * 5.3) * 0.025 + Math.sin(this.t * 13.7) * 0.015;
    const base = this.state === 'open' ? 0.62 : this.state === 'available' ? 0.42 + Math.sin(this.t * 3) * 0.14 : 0.2;
    this.glow.alpha = base + flicker;
    if (this.resident && this.state === 'open' && this.resident.scale.x === 1) {
      this.resident.y = this.rect.h - 4 - 3 - (Math.sin(this.t * 4) > 0.85 ? 1 : 0);
    }
  }
}

type Flake = { s: Sprite; vy: number; vx: number; phase: number };

/**
 * Пасхалка: тап по ёлке — её по спирали снизу вверх обвивают золотые огоньки,
 * потом вспыхивает звезда с расходящимися лучами. Тайминг совпадает с переливом в sfx.treeMagic.
 */
const MAGIC = {
  bulbs: 56,
  turns: 4.5,
  /** За сколько секунд спираль доходит до макушки. */
  spiral: 2.6,
  /** Когда вспыхивает звезда. */
  star: 2.75,
  /** Когда огоньки начинают гаснуть и когда всё заканчивается. */
  fade: 5.4,
  end: 6.8,
};
type MagicBulb = { s: Sprite; g: Sprite; at: number; front: boolean; color: number; phase: number };
type MagicSpark = { s: Sprite; vx: number; vy: number; life: number; max: number };
type TreeMagic = {
  t: number;
  c: Container;
  gc: Container;
  bulbs: MagicBulb[];
  star: Sprite;
  rays: Graphics;
  sparks: MagicSpark[];
  burst: boolean;
};
type Puff = { s: Sprite; life: number; max: number; vx: number; vy: number };

export class HouseScene {
  onWindowTap: (day: DateKey) => void = () => {};
  onSackTap: () => void = () => {};

  private world = new Container();
  private bg = new Graphics();
  private layers: { c: Container; k: number }[] = [];
  private windows = new Map<DateKey, WindowView>();
  private flakes: { layer: Container; list: Flake[] }[] = [];
  private puffs: Puff[] = [];
  private twinkles: { s: Sprite; phase: number; speed: number; base: number }[] = [];
  private bulbs: { s: Sprite; g: Sprite; i: number }[] = [];
  private warm: { g: Sprite; phase: number }[] = [];
  private sack!: Sprite;
  private sackBadge = new Sprite();
  private tree!: { layer: Container; glows: Container };
  private glowTex!: Texture;
  private magic?: TreeMagic;
  private view = { s: 1, ox: 0, oy: 0, w: 0, h: 0 };
  private cam = { x: 0, y: 0, tx: 0, ty: 0 };
  private time = 0;
  private smokeTimer = 0;
  private active = true;

  private constructor(readonly app: Application) {}

  static async create(root: HTMLElement): Promise<HouseScene> {
    const app = new Application();
    await app.init({
      resizeTo: window,
      background: SKY_TOP,
      antialias: false,
      roundPixels: true,
      resolution: Math.min(window.devicePixelRatio || 1, 3),
      autoDensity: true,
    });
    root.appendChild(app.canvas);
    const scene = new HouseScene(app);
    scene.build();
    // для отладки в dev-сборке: window.__scene
    if (import.meta.env.DEV) (window as unknown as { __scene: unknown }).__scene = scene;
    return scene;
  }

  private build(): void {
    const art = drawHouseArt();
    const glow = glowTexture();
    this.glowTex = glow;
    const px = pixelTexture();

    this.app.stage.addChild(this.bg, this.world);

    const mkLayer = (k: number) => {
      const c = new Container();
      this.world.addChild(c);
      this.layers.push({ c, k });
      return c;
    };
    const artSprite = (canvas: HTMLCanvasElement) => {
      const s = new Sprite(canvasTexture(canvas));
      s.x = -MARGIN;
      return s;
    };

    // небо + мигающие звёзды
    const sky = mkLayer(0.15);
    sky.addChild(artSprite(art.sky));
    for (const p of art.stars) {
      const s = new Sprite(px);
      s.position.set(p.x, p.y);
      sky.addChild(s);
      this.twinkles.push({ s, phase: Math.random() * 6, speed: 1 + Math.random() * 2, base: 0.6 });
    }
    const farSnow = mkLayer(0.25);
    const hills = mkLayer(0.4);
    hills.addChild(artSprite(art.hills));

    // дом
    const house = mkLayer(1);
    house.addChild(artSprite(art.house));
    const glows = new Container();
    for (const { day, rect } of WINDOWS) {
      const w = new WindowView(day, rect, glow);
      w.container.on('pointertap', () => this.onWindowTap(day));
      this.windows.set(day, w);
      house.addChild(w.container);
      glows.addChild(w.glow);
    }
    const door = new WindowView(DOOR_DAY, HOUSE.door, glow);
    door.container.on('pointertap', () => this.onWindowTap(DOOR_DAY));
    this.windows.set(DOOR_DAY, door);
    house.addChild(door.container);
    glows.addChild(door.glow);

    // гирлянда и огоньки на ёлке (ёлка на своём слое — её огоньки едут вместе с ней)
    const colors = [0xff5a4f, 0xffd257, 0x5ee08a, 0x5ab8ff];
    const treeLayer = new Container();
    const treeGlows = new Container();
    treeLayer.addChild(artSprite(art.tree));
    [...art.garland, ...art.treeLights].forEach((p, i) => {
      const onTree = i >= art.garland.length;
      const s = new Sprite(px);
      s.position.set(p.x, p.y);
      s.width = s.height = 2;
      const g = new Sprite(glow);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.position.set(p.x + 1, p.y + 1);
      g.width = g.height = 12;
      const c = colors[i % colors.length];
      s.tint = c;
      g.tint = c;
      (onTree ? treeLayer : house).addChild(s);
      (onTree ? treeGlows : glows).addChild(g);
      this.bulbs.push({ s, g, i });
    });

    // тап по ёлке — пасхалка; область тапа — треугольник кроны, окошки рядом не задевает
    const treeTop = TREE.base - TREE.h;
    treeLayer.eventMode = 'static';
    treeLayer.cursor = 'pointer';
    treeLayer.hitArea = new Polygon([TREE.x, treeTop - 4, TREE.x + 18, TREE.base + 4, TREE.x - 24, TREE.base + 4]);
    treeLayer.on('pointertap', () => this.lightTree());
    this.tree = { layer: treeLayer, glows: treeGlows };

    // дым из трубы
    const smoke = new Container();
    house.addChildAt(smoke, 1);
    for (let i = 0; i < 26; i++) {
      const s = new Sprite(px);
      s.anchor.set(0.5);
      s.tint = 0x9aa3c4;
      s.visible = false;
      smoke.addChild(s);
      this.puffs.push({ s, life: 0, max: 1, vx: 0, vy: 0 });
    }

    // мешок Деда Мороза
    this.sack = new Sprite(artTexture(SACK, PAL));
    this.sack.anchor.set(0.5, 1);
    this.sack.position.set(HOUSE.sack.x + 12, HOUSE.sack.y + 17);
    this.sack.scale.set(SACK_SCALE);
    this.sack.eventMode = 'static';
    this.sack.cursor = 'pointer';
    this.sack.hitArea = new Rectangle(-14, -24, 28, 28);
    this.sack.on('pointertap', () => this.onSackTap());
    this.sackBadge.position.set(5, -19);
    this.sack.addChild(this.sackBadge);
    house.addChild(glows);

    // тёплые огоньки (фонарь, избушка вдали) — тихо дышат, как живой огонь
    for (const p of art.warmLights) {
      const g = new Sprite(glow);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.tint = 0xffc070;
      g.position.set(p.x, p.y);
      g.width = g.height = p.r;
      (p.far ? hills : glows).addChild(g);
      this.warm.push({ g, phase: Math.random() * 6 });
    }

    // ёлка и мешок стоят ближе дома: при наклоне телефона сдвигаются сильнее, дом выглядит объёмнее
    const treeL = mkLayer(1.2);
    treeL.addChild(treeLayer, treeGlows);
    const sackL = mkLayer(1.1);
    sackL.addChild(this.sack);

    const midSnow = mkLayer(1.1);
    const front = mkLayer(1.6);
    front.addChild(artSprite(art.front));
    const nearSnow = mkLayer(1.9);

    this.makeSnow(farSnow, 90, 0.45, 6, 1);
    this.makeSnow(midSnow, 110, 0.8, 11, 1);
    this.makeSnow(nearSnow, 40, 1, 20, 2);

    this.app.ticker.add((tk) => this.update(tk));
    this.layout();

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.cam.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      this.cam.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    });
  }

  private makeSnow(layer: Container, count: number, alpha: number, speed: number, size: number): void {
    const list: Flake[] = [];
    for (let i = 0; i < count; i++) {
      const s = new Sprite(pixelTexture());
      s.width = s.height = size;
      s.alpha = alpha * (0.6 + Math.random() * 0.4);
      s.position.set(Math.random() * ART_W, Math.random() * ART_H);
      layer.addChild(s);
      list.push({ s, vy: speed * (0.7 + Math.random() * 0.6), vx: (Math.random() - 0.5) * 3, phase: Math.random() * 6 });
    }
    this.flakes.push({ layer, list });
  }

  /** Масштаб сцены под экран: на телефоне — на весь экран, на широком — дом целиком. */
  private layout(): void {
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const s = Math.min(Math.max(sw / ART_W, sh / ART_H), sw / 216, sh / 425);
    const ox = sw / 2 - (ART_W / 2) * s;
    // низ арта прижимаем к низу экрана (минус обрезанный снег), сверху добираем небом
    const oy = sh - (ART_H - CROP_BOTTOM) * s;
    this.view = { s, ox, oy, w: sw, h: sh };
    this.world.scale.set(s);
    this.world.position.set(Math.round(ox), Math.round(oy));

    // заливка вне арта: небо сверху, снег снизу
    const groundY = oy + 434 * s;
    this.bg.clear().rect(0, 0, sw, sh).fill(SKY_TOP).rect(0, groundY, sw, sh - groundY).fill(SNOW);
  }

  private update(tk: Ticker): void {
    if (!this.active) return;
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    this.time += dt;
    if (this.app.screen.width !== this.view.w || this.app.screen.height !== this.view.h) this.layout();

    // параллакс
    this.cam.x += (this.cam.tx - this.cam.x) * Math.min(1, dt * 4);
    this.cam.y += (this.cam.ty - this.cam.y) * Math.min(1, dt * 4);
    for (const { c, k } of this.layers) {
      c.x = -this.cam.x * 20 * (k - 1);
      c.y = -this.cam.y * 12 * (k - 1);
    }

    // снег: падает по всей видимой области
    const { s, ox, oy, w, h } = this.view;
    const left = -ox / s - 10;
    const right = (w - ox) / s + 10;
    const top = -oy / s - 10;
    const bottom = (h - oy) / s + 10;
    for (const { list } of this.flakes)
      for (const f of list) {
        f.s.y += f.vy * dt;
        f.s.x += (f.vx + Math.sin(this.time * 1.3 + f.phase) * 4) * dt;
        if (f.s.y > bottom) {
          f.s.y = top;
          f.s.x = left + Math.random() * (right - left);
        }
        if (f.s.x < left) f.s.x = right;
        if (f.s.x > right) f.s.x = left;
      }

    // дым
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.22;
      const p = this.puffs.find((p) => p.life <= 0);
      if (p) {
        p.max = p.life = 2.6 + Math.random();
        p.vx = 3 + Math.random() * 3;
        p.vy = -9 - Math.random() * 4;
        p.s.position.set(HOUSE.smoke.x + (Math.random() - 0.5) * 4, HOUSE.smoke.y);
        p.s.visible = true;
      }
    }
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const age = 1 - p.life / p.max;
      p.s.x += (p.vx + Math.sin(this.time + p.max * 9) * 2) * dt;
      p.s.y += p.vy * dt;
      p.s.width = p.s.height = Math.round(2 + age * 7);
      p.s.alpha = 0.55 * (1 - age);
      if (p.life <= 0) p.s.visible = false;
    }

    for (const t of this.twinkles) t.s.alpha = t.base + Math.sin(this.time * t.speed + t.phase) * 0.4;

    for (const w of this.warm)
      w.g.alpha = 0.7 + Math.sin(this.time * 3.1 + w.phase) * 0.08 + Math.sin(this.time * 7.3 + w.phase * 2) * 0.05;

    // гирлянда: волна огоньков
    for (const b of this.bulbs) {
      const on = Math.sin(this.time * 2.5 - b.i * 0.7) > -0.3;
      b.s.alpha = on ? 1 : 0.35;
      b.g.alpha = on ? 0.55 : 0.08;
    }

    for (const win of this.windows.values()) win.update(dt);
    if (this.magic) this.updateMagic(dt);
  }

  /** Пасхалка: ёлка по спирали зажигается золотыми огоньками, в конце вспыхивает звезда. */
  private lightTree(): void {
    if (this.magic) return;
    const c = new Container();
    const gc = new Container();
    this.tree.layer.addChild(c);
    this.tree.glows.addChild(gc);
    const top = TREE.base - TREE.h;
    const bulbs: MagicBulb[] = [];
    for (let i = 0; i < MAGIC.bulbs; i++) {
      const k = i / (MAGIC.bulbs - 1);
      // снизу (над стволом) вверх до звезды
      const y = Math.round(TREE.h - 3 - k * (TREE.h - 12));
      const a = k * MAGIC.turns * Math.PI * 2;
      const front = Math.cos(a) > 0;
      const x = Math.round(TREE.x + Math.sin(a) * (treeHalfWidth(y) - 1));
      const color = i % 3 === 0 ? 0xfff3b0 : 0xffd257;
      const s = new Sprite(pixelTexture());
      s.position.set(x, top + y);
      s.width = s.height = front ? 2 : 1;
      s.visible = false;
      const g = new Sprite(this.glowTex);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.tint = 0xffc24d;
      g.position.set(x + 1, top + y + 1);
      g.visible = false;
      // огоньки на задней стороне спирали — за кроной: тусклые и раньше по слою
      if (front) c.addChild(s);
      else c.addChildAt(s, 0);
      gc.addChild(g);
      bulbs.push({ s, g, at: k * MAGIC.spiral, front, color, phase: Math.random() * 6 });
    }
    const star = new Sprite(this.glowTex);
    star.anchor.set(0.5);
    star.blendMode = 'add';
    star.tint = 0xfff0b0;
    star.position.set(TREE.x + 0.5, top + 3);
    star.visible = false;
    gc.addChild(star);
    const rays = new Graphics();
    c.addChild(rays);
    this.magic = { t: 0, c, gc, bulbs, star, rays, sparks: [], burst: false };
    sfx.treeMagic(MAGIC.spiral, MAGIC.star);
  }

  private updateMagic(dt: number): void {
    const m = this.magic!;
    m.t += dt;
    const t = m.t;
    const fade = t < MAGIC.fade ? 1 : Math.max(0, 1 - (t - MAGIC.fade) / (MAGIC.end - MAGIC.fade));

    for (const b of m.bulbs) {
      if (t < b.at) continue;
      b.s.visible = b.g.visible = true;
      // только зажёгся — вспышка белым, потом ровный золотой; после звезды все мерцают
      const pop = Math.max(0, 1 - (t - b.at) / 0.35);
      const shimmer = t > MAGIC.star ? 0.7 + 0.3 * Math.sin(t * 9 + b.phase) : 1;
      b.s.tint = pop > 0.5 ? 0xffffff : b.color;
      b.s.alpha = (b.front ? 1 : 0.5) * shimmer * fade;
      b.g.alpha = ((b.front ? 0.6 : 0.25) + pop * 0.9) * shimmer * fade;
      b.g.width = b.g.height = (b.front ? 14 : 8) * (1 + pop);
    }

    const top = TREE.base - TREE.h;
    const cx = TREE.x;
    const cy = top + 3;
    m.rays.clear();
    if (t >= MAGIC.star) {
      const k = t - MAGIC.star;
      if (!m.burst) {
        m.burst = true;
        // золотые искры разлетаются от звезды и медленно оседают
        for (let i = 0; i < 22; i++) {
          const s = new Sprite(pixelTexture());
          s.tint = i % 2 ? 0xffd257 : 0xffffff;
          s.position.set(cx, cy);
          m.c.addChild(s);
          const a = Math.random() * Math.PI * 2;
          const v = 14 + Math.random() * 24;
          m.sparks.push({ s, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 8, life: 0, max: 1.2 + Math.random() * 1 });
        }
      }
      // звезда трижды вспыхивает
      const flash = k < 1.5 ? (0.5 + 0.5 * Math.cos(k * Math.PI * 2 * 2)) * (1 - k / 1.5) : 0;
      m.star.visible = true;
      m.star.alpha = (0.45 + flash) * fade;
      m.star.width = m.star.height = 26 + flash * 34;
      // лучи: три волны пиксельных черточек убегают от звезды
      for (const wave of [0, 0.5, 1]) {
        const kk = k - wave;
        if (kk < 0 || kk > 0.9) continue;
        const reach = 5 + kk * 30;
        for (let d = 0; d < 8; d++) {
          const ang = (d * Math.PI) / 4;
          const len = d % 2 ? reach * 0.6 : reach;
          for (let r = len * 0.5; r <= len; r += 1) m.rays.rect(Math.round(cx + Math.sin(ang) * r), Math.round(cy - Math.cos(ang) * r), 1, 1);
        }
        m.rays.fill({ color: 0xfff3b0, alpha: 1 - kk / 0.9 });
      }
    }

    for (let i = m.sparks.length - 1; i >= 0; i--) {
      const p = m.sparks[i];
      p.life += dt;
      p.vy += 22 * dt;
      p.vx *= 1 - dt * 1.5;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      const left = 1 - p.life / p.max;
      p.s.alpha = left < 0.4 ? (Math.random() < 0.5 ? left * 2.5 : 0) : 1;
      if (p.life >= p.max) {
        p.s.destroy();
        m.sparks.splice(i, 1);
      }
    }

    if (t >= MAGIC.end) {
      m.c.destroy({ children: true });
      m.gc.destroy({ children: true });
      this.magic = undefined;
    }
  }

  setWindow(day: DateKey, state: WindowState, resident?: ResidentId): void {
    const w = this.windows.get(day);
    if (!w) return;
    w.setResident(resident);
    w.setState(state);
  }

  async openWindow(day: DateKey, resident?: ResidentId): Promise<void> {
    const w = this.windows.get(day);
    if (!w) return;
    w.setResident(resident);
    await w.open(this.app.ticker);
  }

  setSackCount(count: number, bounce = false): void {
    if (count > 0) {
      const label = String(count);
      const c = document.createElement('canvas');
      c.width = numberWidth(label) + 4;
      c.height = 9;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ffd257';
      ctx.fillRect(1, 0, c.width - 2, 9);
      ctx.fillRect(0, 1, c.width, 7);
      drawNumber(ctx, label, 2, 2, '#7a1d14');
      this.sackBadge.texture = canvasTexture(c);
      this.sackBadge.visible = true;
    } else {
      this.sackBadge.visible = false;
    }
    if (bounce) {
      const sk = this.sack;
      tween(this.app.ticker, 700, (t) => {
        const k = Math.sin(t * Math.PI * 3) * (1 - t);
        sk.scale.set(SACK_SCALE * (1 - k * 0.15), SACK_SCALE * (1 + k * 0.25));
      });
    }
  }

  /** Наклон телефона для параллакса. На iOS нужно разрешение — вызывать из обработчика тапа. */
  async enableTilt(): Promise<void> {
    const DOE = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    if (!DOE) return;
    try {
      if (typeof DOE.requestPermission === 'function' && (await DOE.requestPermission()) !== 'granted') return;
    } catch {
      return;
    }
    let base: { b: number; g: number } | undefined;
    window.addEventListener('deviceorientation', (e) => {
      if (e.beta == null || e.gamma == null) return;
      base ??= { b: e.beta, g: e.gamma };
      // «ноль» очень медленно (секунд за 10) подтягивается к тому, как телефон держат:
      // наклоны ощущаются, а если лечь с телефоном — картинка потихоньку встанет на место
      base.b += (e.beta - base.b) * 0.0015;
      base.g += (e.gamma - base.g) * 0.0015;
      // полный сдвиг уже при наклоне на 15°
      this.cam.tx = Math.max(-1, Math.min(1, (e.gamma - base.g) / 15));
      this.cam.ty = Math.max(-1, Math.min(1, (e.beta - base.b) / 15));
    });
  }

  /** Спрятать дом, пока на том же канвасе идёт мини-игра. */
  suspend(): void {
    this.active = false;
    this.world.visible = false;
    this.bg.visible = false;
  }

  restore(): void {
    this.active = true;
    this.world.visible = true;
    this.bg.visible = true;
  }
}
