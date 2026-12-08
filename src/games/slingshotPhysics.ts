// «Рогатка»: физика на matter.js, без DOM и Pixi — её же гоняет scripts/slingshot-sim.ts.
// Координаты — арт-пиксели: x вправо, y вниз, земля на y = 0 (всё над землёй — с минусом).
// В matter всё в PS раз крупнее: так тела ~30–150 единиц, под такие размеры matter и настроен.
import Matter from 'matter-js';

const { Engine, Bodies, Body, Composite, Events, Sleeping } = Matter;

export const PS = 4;
/** Шаг физики, с. Мельче кадра — стопки стоят ровнее, снежок не проскакивает тонкие доски. */
export const STEP = 1 / 120;
/** Ускорение свободного падения, арт-пикселей/с². */
export const GRAVITY = 300;
/** Ширина поля в арт-пикселях: слева рогатка, справа крепость. */
export const FIELD_W = 160;
/** Кармашек рогатки (откуда летит снежок) и как далеко его можно оттянуть. */
export const SLING = { x: 36, y: -30 };
export const PULL_MAX = 22;
/** Насколько кармашек сдвигается за пальцем (доля натяжения): чтобы не залезал на Зайчика. */
export const POCKET = 0.6;
/** Скорость снежка на пиксель натяжения, 1/с. Полное натяжение — 22 × 12 = 264 пикс/с. */
export const POWER = 12;
export const BALL_R = 3.5;
export const SNOWMAN = { w: 12, h: 17 };

export type Material = 'snow' | 'ice' | 'wood' | 'rock';

/**
 * Материалы: плотность, трение, упругость, прочность.
 * Лёд хрупкий и скользкий, снег лёгкий, дерево тяжёлое и крепкое, камень не ломается и стоит на месте.
 */
export const MATERIALS: Record<Material, { density: number; friction: number; restitution: number; hp: number }> = {
  ice: { density: 0.0018, friction: 0.12, restitution: 0.08, hp: 0.75 },
  snow: { density: 0.0011, friction: 0.8, restitution: 0.02, hp: 1.15 },
  wood: { density: 0.0022, friction: 0.65, restitution: 0.04, hp: 2.6 },
  rock: { density: 0.004, friction: 0.8, restitution: 0.02, hp: Infinity },
};
const SNOWMAN_MAT = { density: 0.001, friction: 0.7, restitution: 0.02, hp: 0.55 };
const BALL_MAT = { density: 0.004, friction: 0.5, restitution: 0.22 };

/** Удары слабее этого импульса не ранят (иначе стопки крошились бы от собственного веса). */
const J_MIN = 26;
/** Импульс, который снимает 1 очко прочности у блока 8×8. */
const J_HP = 110;
/** Снеговик, наклонившийся сильнее этого (рад), падает и рассыпается. */
const FALL_ANGLE = 1.0;

/** Блок уровня: материал, левый нижний угол (y — высота над землёй) и размер. */
export type BlockDef = { m: Material; x: number; y: number; w: number; h: number };
/** Снеговик: центр по x и на какой высоте стоит. hat — какая шапка (0–3). */
export type SnowmanDef = { x: number; y: number; hat?: number };
export type LevelDef = { title: string; balls: number; blocks: BlockDef[]; snowmen: SnowmanDef[] };

export type Piece = {
  id: number;
  kind: 'block' | 'snowman' | 'ball';
  m: Material | 'snowman' | 'ball';
  w: number;
  h: number;
  body: Matter.Body;
  hp: number;
  maxHp: number;
  dead: boolean;
  hat: number;
};

export type SimEvent =
  | { k: 'impact'; p: Piece; x: number; y: number; power: number; other: Piece | null }
  | { k: 'break'; p: Piece }
  | { k: 'snowman'; p: Piece }
  | { k: 'ballGone'; p: Piece };

const b = (m: Material, x: number, y: number, w: number, h: number): BlockDef => ({ m, x, y, w, h });

/** Три уровня, крепости всё хитрее. Проходимость: node scripts/slingshot-sim.ts */
export const LEVELS: LevelDef[] = [
  {
    title: 'Разминка',
    balls: 3,
    blocks: [
      // снежная стенка, за ней первый снеговик
      b('snow', 76, 0, 8, 8),
      b('snow', 76, 8, 8, 8),
      // деревянный столик со вторым снеговиком
      b('wood', 114, 0, 4, 16),
      b('wood', 138, 0, 4, 16),
      b('wood', 110, 16, 36, 4),
    ],
    snowmen: [
      { x: 94, y: 0, hat: 0 },
      { x: 128, y: 20, hat: 1 },
    ],
  },
  {
    title: 'Ледяной домик',
    balls: 4,
    blocks: [
      // первый этаж: ледяные стойки, ледяное перекрытие
      b('ice', 86, 0, 4, 20),
      b('ice', 118, 0, 4, 20),
      b('ice', 82, 20, 44, 4),
      // второй этаж
      b('ice', 88, 24, 4, 18),
      b('ice', 116, 24, 4, 18),
      b('ice', 84, 42, 40, 4),
      // снежная крыша
      b('snow', 90, 46, 8, 8),
      b('snow', 110, 46, 8, 8),
      b('snow', 98, 46, 12, 4),
      // снежный постамент справа
      b('snow', 136, 0, 14, 8),
      b('snow', 137, 8, 12, 8),
    ],
    snowmen: [
      { x: 104, y: 0, hat: 2 },
      { x: 104, y: 24, hat: 0 },
      { x: 143, y: 16, hat: 3 },
    ],
  },
  {
    title: 'Крепость',
    balls: 6,
    blocks: [
      // деревянный частокол впереди
      b('wood', 74, 0, 4, 28),
      b('wood', 78, 0, 4, 22),
      // ледяная будка за частоколом, крыша деревянная
      b('ice', 86, 0, 4, 20),
      b('ice', 106, 0, 4, 20),
      b('wood', 82, 20, 32, 4),
      b('snow', 90, 24, 16, 6),
      // каменный пригорок справа, на нём башня
      b('rock', 124, 0, 34, 14),
      b('wood', 128, 14, 4, 22),
      b('wood', 150, 14, 4, 22),
      b('ice', 124, 36, 34, 4),
      b('ice', 134, 40, 4, 14),
      b('ice', 144, 40, 4, 14),
      b('snow', 130, 54, 22, 4),
    ],
    snowmen: [
      { x: 98, y: 0, hat: 1 },
      { x: 98, y: 30, hat: 3 },
      { x: 141, y: 14, hat: 0 },
      { x: 141, y: 58, hat: 2 },
    ],
  },
];

/** Сила удара 0..1 для звуков и эффектов. */
const powerOf = (j: number) => Math.min(1, j / 260);

export class SlingWorld {
  readonly engine: Matter.Engine;
  readonly pieces: Piece[] = [];
  ball: Piece | null = null;
  /** Секунд с выстрела и сколько уже всё спокойно. */
  sinceShot = 0;
  quietFor = 0;
  /** Удары по блокам и снеговикам за выстрел (для реплик «мимо»). */
  shotDamage = 0;
  private acc = 0;
  private nextId = 1;
  private armed = false;
  private queue: SimEvent[] = [];
  private byBody = new Map<number, Piece>();

  readonly level: LevelDef;

  constructor(level: LevelDef) {
    this.level = level;
    this.engine = Engine.create({ enableSleeping: true, positionIterations: 10, velocityIterations: 8 });
    this.engine.gravity.y = 1;
    this.engine.gravity.scale = (GRAVITY * PS) / 1e6;
    const ground = Bodies.rectangle((FIELD_W / 2) * PS, 40 * PS, (FIELD_W + 600) * PS, 80 * PS, { isStatic: true, friction: 0.9, label: 'ground' });
    Composite.add(this.engine.world, ground);
    for (const d of level.blocks) this.addBlock(d);
    for (const s of level.snowmen) this.addSnowman(s);
    Events.on(this.engine, 'collisionStart', (e) => this.onCollide(e.pairs));
    // дать постройке улечься: удары при этом не считаются
    for (let i = 0; i < 120 * 1.2; i++) Engine.update(this.engine, STEP * 1000);
    for (const p of this.pieces) {
      Body.setVelocity(p.body, { x: 0, y: 0 });
      Body.setAngularVelocity(p.body, 0);
    }
    this.armed = true;
  }

  private addBlock(d: BlockDef): void {
    const mat = MATERIALS[d.m];
    const body = Bodies.rectangle((d.x + d.w / 2) * PS, -(d.y + d.h / 2) * PS, d.w * PS, d.h * PS, {
      density: mat.density,
      friction: mat.friction,
      frictionStatic: d.m === 'ice' ? 0.25 : 0.9,
      restitution: mat.restitution,
      isStatic: d.m === 'rock',
      slop: 0.02,
    });
    const hp = mat.hp * Math.sqrt((d.w * d.h) / 64);
    this.register({ id: this.nextId++, kind: 'block', m: d.m, w: d.w, h: d.h, body, hp, maxHp: hp, dead: false, hat: 0 });
  }

  private addSnowman(s: SnowmanDef): void {
    const { w, h } = SNOWMAN;
    const body = Bodies.rectangle(s.x * PS, -(s.y + h / 2) * PS, w * PS, h * PS, {
      density: SNOWMAN_MAT.density,
      friction: SNOWMAN_MAT.friction,
      frictionStatic: 0.9,
      restitution: SNOWMAN_MAT.restitution,
      chamfer: { radius: [3 * PS, 3 * PS, 2 * PS, 2 * PS] },
      slop: 0.02,
    });
    this.register({ id: this.nextId++, kind: 'snowman', m: 'snowman', w, h, body, hp: SNOWMAN_MAT.hp, maxHp: SNOWMAN_MAT.hp, dead: false, hat: s.hat ?? 0 });
  }

  private register(p: Piece): void {
    this.pieces.push(p);
    this.byBody.set(p.body.id, p);
    Composite.add(this.engine.world, p.body);
  }

  get snowmenLeft(): number {
    return this.pieces.filter((p) => p.kind === 'snowman' && !p.dead).length;
  }

  /** Выпустить снежок из кармашка со скоростью vx, vy (арт-пикселей/с). */
  launch(vx: number, vy: number, from = SLING): Piece {
    const body = Bodies.circle(from.x * PS, from.y * PS, BALL_R * PS, {
      density: BALL_MAT.density,
      friction: BALL_MAT.friction,
      restitution: BALL_MAT.restitution,
      frictionAir: 0,
    });
    const ball: Piece = { id: this.nextId++, kind: 'ball', m: 'ball', w: BALL_R * 2, h: BALL_R * 2, body, hp: 1, maxHp: 1, dead: false, hat: 0 };
    this.register(ball);
    Body.setVelocity(body, { x: (vx * PS) / 60, y: (vy * PS) / 60 });
    this.ball = ball;
    this.sinceShot = 0;
    this.quietFor = 0;
    this.shotDamage = 0;
    return ball;
  }

  /** Продвинуть физику на dt секунд (фиксированными шагами), вернуть события. */
  step(dt: number): SimEvent[] {
    this.acc = Math.min(this.acc + dt, STEP * 8);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.fixedStep();
    }
    const out = this.queue;
    this.queue = [];
    return out;
  }

  private fixedStep(): void {
    Engine.update(this.engine, STEP * 1000);
    this.sinceShot += STEP;
    let moving = false;
    let removed = false;
    for (const p of this.pieces) {
      if (p.dead) continue;
      const body = p.body;
      const x = body.position.x / PS;
      const y = body.position.y / PS;
      // улетел за край поля или сквозь землю
      const out = x < -40 || x > FIELD_W + 60 || y > 20 || y < -400;
      if (p.kind === 'snowman' && (out || Math.abs(normAngle(body.angle)) > FALL_ANGLE || p.hp <= 0)) {
        this.kill(p, 'snowman');
        removed = true;
        continue;
      }
      if (p.kind === 'block' && (out || p.hp <= 0)) {
        this.kill(p, 'break');
        removed = true;
        continue;
      }
      if (p.kind === 'ball') {
        // снежок остановился, укатился или давно летает — рассыпается
        // катится по земле после удара — недолго, и всё
        const rolling = y > -BALL_R - 1.5 && this.sinceShot > 1.2;
        this.ballRest = speedPx(body) < 8 ? this.ballRest + STEP : rolling ? this.ballRest + STEP * 0.5 : 0;
        if (out || this.sinceShot > 7 || this.ballRest > 0.6) {
          this.kill(p, 'ballGone');
          removed = true;
          continue;
        }
      }
      if (!body.isStatic && !body.isSleeping && (speedPx(body) > 5 || Math.abs(body.angularVelocity) > 0.004)) moving = true;
    }
    if (removed) {
      this.pieces.splice(0, this.pieces.length, ...this.pieces.filter((p) => !p.dead));
      // убрали опору — разбудить всех, кто на ней спал
      for (const p of this.pieces) if (!p.body.isStatic) Sleeping.set(p.body, false);
    }
    this.quietFor = moving || this.ball ? 0 : this.quietFor + STEP;
  }

  private ballRest = 0;

  private kill(p: Piece, k: 'break' | 'snowman' | 'ballGone'): void {
    p.dead = true;
    Composite.remove(this.engine.world, p.body);
    this.byBody.delete(p.body.id);
    if (p === this.ball) {
      this.ball = null;
      this.ballRest = 0;
    }
    this.queue.push({ k, p });
  }

  private onCollide(pairs: Matter.Pair[]): void {
    if (!this.armed) return;
    for (const pair of pairs) {
      const a = pair.bodyA.parent;
      const bb = pair.bodyB.parent;
      const pa = this.byBody.get(a.id) ?? null;
      const pb = this.byBody.get(bb.id) ?? null;
      if (!pa && !pb) continue;
      const va = Body.getVelocity(a);
      const vb = Body.getVelocity(bb);
      const n = pair.collision.normal;
      // относительная скорость вдоль нормали, арт-пикселей/с
      const vn = Math.abs((va.x - vb.x) * n.x + (va.y - vb.y) * n.y) * (60 / PS);
      const ma = a.isStatic ? Infinity : a.mass;
      const mb = bb.isStatic ? Infinity : bb.mass;
      const mu = ma === Infinity ? mb : mb === Infinity ? ma : (ma * mb) / (ma + mb);
      const j = mu * vn;
      if (j < J_MIN * 0.5) continue;
      const sup = pair.collision.supports[0] ?? a.position;
      const x = sup.x / PS;
      const y = sup.y / PS;
      for (const [p, other] of [
        [pa, pb],
        [pb, pa],
      ] as const) {
        if (!p || p.dead) continue;
        if (p.kind !== 'ball' && j > J_MIN && p.hp !== Infinity) {
          const dmg = (j - J_MIN) / (J_HP * (p.kind === 'snowman' ? 1 : Math.sqrt((p.w * p.h) / 64)));
          p.hp -= dmg;
          this.shotDamage += dmg;
        }
        this.queue.push({ k: 'impact', p, x, y, power: powerOf(j), other });
      }
    }
  }
}

/** Скорость тела, арт-пикселей/с. */
export function speedPx(body: Matter.Body): number {
  const v = Body.getVelocity(body);
  return Math.hypot(v.x, v.y) * (60 / PS);
}

function normAngle(a: number): number {
  a %= Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Скорость вылета по натяжению: тянем назад — летит вперёд. */
export function launchVelocity(pullX: number, pullY: number): { vx: number; vy: number } {
  return { vx: -pullX * POWER, vy: -pullY * POWER };
}

/** Точка траектории через t секунд после вылета (без сопротивления воздуха — как у снежка). */
export function trajectoryAt(vx: number, vy: number, t: number, from = SLING): { x: number; y: number } {
  return { x: from.x + vx * t, y: from.y + vy * t + (GRAVITY * t * t) / 2 };
}
