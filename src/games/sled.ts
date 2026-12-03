// Мини-игра «Санки»: снегирь едет с горки, тап — прыжок через препятствия.
import { Application, Container, Sprite, Texture, TilingSprite, type Ticker } from 'pixi.js';
import { artDataUrl, artTexture, canvasTexture, pixelTexture, rng } from '../pixel';
import { FIR, FLAG, HEART, HEART_EMPTY, PAL, ROCK, SLED, SNEGIR_SITTING, SNOWMAN, STUMP } from '../sprites';
import { el } from '../ui/dom';

export type SledParams = { length: number; lives: number };

const SLOPE = 0.32;
const ANGLE = Math.atan(SLOPE);
const PLAYER_X = 44;
const GRAVITY = 440;
const JUMP_V = 158;

type Obstacle = { x: number; w: number; h: number; s: Sprite; hit: boolean; fly?: { vx: number; vy: number; y: number } };
type Decor = { x: number; s: Sprite; depth: number };

/** Игра рисуется в том же Pixi-приложении, что и дом (второе приложение в Pixi v8 ломает первое при destroy). */
export function playSled(app: Application, params: SledParams): Promise<boolean> {
  return new Promise((resolve) => {
    new SledGame(app, params, resolve).start();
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
  private obstacleLayer = new Container();
  private player = new Container();
  private snow: { s: Sprite; vx: number; vy: number }[] = [];
  private flag!: Sprite;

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
  private coyote = 0;
  private buffer = 0;
  private lives = 0;
  private invuln = 0;
  private shake = 0;
  private time = 0;
  private mode: 'intro' | 'run' | 'crash' | 'finish' | 'done' = 'intro';
  private finishTimer = 0;
  private speed = 0;
  private keyHandler = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      this.jump();
    }
  };

  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    private params: SledParams,
    private done: (won: boolean) => void,
  ) {
    const heartsEl = el('div', 'hearts');
    const fill = el('div', 'progress-fill');
    const bird = el('img', 'progress-bird') as HTMLImageElement;
    bird.src = artDataUrl(SNEGIR_SITTING, PAL, 3);
    const flagImg = el('img', 'progress-flag') as HTMLImageElement;
    flagImg.src = artDataUrl(FLAG.slice(0, 7), PAL, 3);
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
    // для отладки в dev-сборке: window.__sled
    if (import.meta.env.DEV) (window as unknown as { __sled: unknown }).__sled = this;

    this.app.stage.addChild(this.world);
    this.hills = new TilingSprite({ texture: hillsTexture(), width: 10, height: 150 });
    this.world.addChild(this.bgSprite, this.hills, this.slope, this.decorLayer, this.obstacleLayer, this.player);

    const sled = new Sprite(artTexture(SLED, PAL));
    sled.anchor.set(0.5, 1);
    const bird = new Sprite(artTexture(SNEGIR_SITTING, PAL));
    bird.anchor.set(0.5, 1);
    bird.position.set(1, -2);
    this.player.addChild(bird, sled);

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
    this.showMessage('Тапай по экрану, чтобы снегирь подпрыгнул. Доедь до флажка!', 'Старт!', () => {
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

  /** Y линии склона на экране (в арт-пикселях). */
  private lineY(sx: number): number {
    return Math.round(this.gh * 0.52 + (sx - PLAYER_X) * SLOPE);
  }

  private reset(): void {
    for (const o of this.obstacles) o.s.destroy();
    for (const d of this.decor) d.s.destroy();
    this.obstacles = [];
    this.decor = [];
    this.d = 0;
    this.jy = 0;
    this.vy = 0;
    this.lives = this.params.lives;
    this.invuln = 0;
    this.time = 0;
    this.finishTimer = 0;

    const rand = rng(Math.floor(Math.random() * 1e9));
    const kinds = [
      { art: STUMP, w: 12, h: 9 },
      { art: ROCK, w: 14, h: 8 },
      { art: SNOWMAN, w: 12, h: 16 },
    ];
    const textures = kinds.map((k) => artTexture(k.art, PAL));
    let x = 260;
    let last = -1;
    while (x < this.params.length - 120) {
      let k = Math.floor(rand() * kinds.length);
      if (k === 2 && last === 2) k = 0; // два снеговика подряд — многовато
      last = k;
      const s = new Sprite(textures[k]);
      s.anchor.set(0.5, 1);
      this.obstacleLayer.addChild(s);
      this.obstacles.push({ x, w: kinds[k].w, h: kinds[k].h, s, hit: false });
      // чем дальше, тем чуть плотнее
      const progress = x / this.params.length;
      x += 110 + rand() * 90 - progress * 25;
    }
    const firTex = artTexture(FIR, PAL);
    for (let fx = -40; fx < this.params.length + 400; fx += 30 + rand() * 60) {
      const s = new Sprite(firTex);
      s.anchor.set(0.5, 1);
      const depth = 6 + rand() * 18;
      s.scale.set(0.7 + rand() * 0.6);
      s.alpha = 0.95;
      this.decorLayer.addChildAt(s, 0);
      this.decor.push({ x: fx, s, depth });
    }
    this.renderHearts();
  }

  private jump(): void {
    if (this.mode !== 'run') return;
    this.buffer = 0.14;
  }

  private update(tk: Ticker): void {
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    if (this.app.screen.width !== this.screenW || this.app.screen.height !== this.screenH) this.layout();
    this.time += dt;

    if (this.mode === 'run' || this.mode === 'finish') this.step(dt);

    // отрисовка
    const playerScreen = PLAYER_X;
    const toScreen = (wx: number) => playerScreen + (wx - this.d);

    for (const o of this.obstacles) {
      const sx = toScreen(o.x);
      o.s.visible = sx > -30 && sx < this.gw + 30;
      if (!o.s.visible) continue;
      if (o.fly) {
        o.s.position.set(sx, this.lineY(sx) + 3 - o.fly.y);
      } else {
        o.s.position.set(sx, this.lineY(sx) + 3);
      }
    }
    for (const dcr of this.decor) {
      const sx = toScreen(dcr.x);
      dcr.s.visible = sx > -30 && sx < this.gw + 30;
      if (dcr.s.visible) dcr.s.position.set(sx, this.lineY(sx) - dcr.depth + 3);
    }
    const fx = toScreen(this.params.length);
    this.flag.position.set(fx, this.lineY(fx) + 2);
    this.hills.tilePosition.x = -this.d * 0.12;

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * 4 * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * 4 * this.shake : 0;
    this.world.position.set(shakeX * this.scale, shakeY * this.scale);

    const py = this.lineY(playerScreen) + 1 - this.jy;
    this.player.position.set(playerScreen, py);
    this.player.rotation = this.grounded ? ANGLE : ANGLE - Math.max(-0.35, Math.min(0.35, this.vy / 500));
    this.player.alpha = this.invuln > 0 && Math.floor(this.time * 14) % 2 === 0 ? 0.3 : 1;
    if (this.mode === 'crash') this.player.rotation += dt * 10;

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

  private step(dt: number): void {
    const progress = this.d / this.params.length;
    this.speed = this.mode === 'finish' ? Math.max(0, this.speed - 70 * dt) : 68 + progress * 32;
    this.d += this.speed * dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.shake = Math.max(0, this.shake - dt * 3);
    this.buffer = Math.max(0, this.buffer - dt);
    this.coyote = this.grounded ? 0.1 : Math.max(0, this.coyote - dt);

    if (this.buffer > 0 && (this.grounded || this.coyote > 0) && this.mode === 'run') {
      this.vy = JUMP_V;
      this.grounded = false;
      this.coyote = 0;
      this.buffer = 0;
    }
    if (!this.grounded) {
      this.vy -= GRAVITY * dt;
      this.jy += this.vy * dt;
      if (this.jy <= 0) {
        this.jy = 0;
        this.vy = 0;
        this.grounded = true;
      }
    }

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
      if (o.hit || this.invuln > 0) continue;
      const overlap = Math.abs(o.x - this.d) < o.w / 2 + 6;
      if (overlap && this.jy < o.h - 3) this.onHit(o);
    }

    if (this.mode === 'run' && this.d >= this.params.length + 10) {
      this.mode = 'finish';
    }
    if (this.mode === 'finish' && this.speed <= 0) {
      this.finishTimer += dt;
      if (this.finishTimer > 0.3 && this.mode === 'finish') {
        this.mode = 'done';
        this.showMessage('Ура, доехали! Снегирь в восторге 🎉', 'Забрать награду', () => this.finish(true));
      }
    }
  }

  private onHit(o: Obstacle): void {
    o.hit = true;
    o.fly = { vx: 60, vy: 120, y: 0 };
    this.lives -= 1;
    this.shake = 1;
    this.invuln = 1.3;
    this.renderHearts();
    if (navigator.vibrate) navigator.vibrate(60);
    if (this.lives <= 0) {
      this.mode = 'crash';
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
  for (let x = 0; x < w; x++) {
    const top = Math.round(26 + Math.sin((x / w) * Math.PI * 2) * 10 + Math.sin((x / w) * Math.PI * 6) * 4);
    for (let y = top; y < h; y++) {
      ctx.fillStyle = y - top < 2 ? '#8da0d6' : (x + y) % 2 === 0 && y - top < 6 ? '#5f73ae' : '#3f5190';
      ctx.fillRect(x, y, 1, 1);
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
      else if ((x * 7 + y * 13) % 71 === 0) col = '#ffffff';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvasTexture(c);
}
