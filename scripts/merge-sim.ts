// Баланс «Снежной банки»: node scripts/merge-sim.ts [партий] [W] [H]
// Три игрока: «умный» (кидает к такому же предмету, иначе пониже), «небрежный» (умный, но мажет
// и иногда кидает куда попало) и «случайный». Считаем, как часто и как быстро собирается снеговик.
import { Jar, MAX_LEVEL, RADII, randomDrop } from '../src/games/mergePhysics.ts';

const games = Number(process.argv[2] ?? 60);
const W = Number(process.argv[3] ?? 100);
const H = Number(process.argv[4] ?? 146);
const FPS = 60;
/** Секунд между бросками: предмет появляется через 0,45 с, плюс время прицелиться. */
const PACE = 1.3;

type Player = (jar: Jar, lvl: number, rand: () => number) => number;

const smart: Player = (jar, lvl) => {
  const r = RADII[lvl];
  let best = jar.W / 2;
  let bestScore = -Infinity;
  for (let i = 0; i <= 24; i++) {
    const x = r + ((jar.W - 2 * r) * i) / 24;
    const { y, on } = jar.landing(x, r);
    let score = y;
    if (on && on.lvl === lvl) score += 1000;
    else if (on && on.lvl < lvl) score -= 12 * (lvl - on.lvl);
    for (const b of jar.balls)
      if (b.lvl === lvl && b !== on && Math.abs(b.x - x) < b.r + r + 3 && Math.abs(b.y - y) < b.r + r) score += 40;
    if (score > bestScore) {
      bestScore = score;
      best = x;
    }
  }
  return best;
};

const sloppy: Player = (jar, lvl, rand) => {
  if (rand() < 0.3) return rand() * jar.W;
  return smart(jar, lvl, rand) + (rand() - 0.5) * 24;
};

const random: Player = (jar, _lvl, rand) => rand() * jar.W;

function play(player: Player, seed: number): { won: boolean; time: number; drops: number; best: number } {
  const rand = rng(seed);
  const jar = new Jar({ W, H });
  let t = 0;
  let nextDrop = 0.5;
  let drops = 0;
  let cur = randomDrop(rand, 0);
  let best = 0;
  while (t < 900) {
    if (t >= nextDrop) {
      const x = player(jar, cur, rand);
      jar.drop(cur, x, -RADII[cur] - 4);
      drops++;
      cur = randomDrop(rand, drops);
      nextDrop = t + PACE * (0.7 + rand() * 0.6);
    }
    const ev = jar.step(1 / FPS);
    t += 1 / FPS;
    for (const e of ev) {
      best = Math.max(best, e.into.lvl);
      if (e.into.lvl === MAX_LEVEL) return { won: true, time: t, drops, best };
    }
    if (jar.danger() >= 1) {
      if (process.env.DBG) {
        const bad = jar.balls.filter((b) => b.above > 0);
        const area = jar.balls.reduce((s, b) => s + Math.PI * b.r * b.r, 0);
        console.log(`проигрыш t=${t.toFixed(1)} шаров ${jar.balls.length} заполнено ${(area / (W * H)).toFixed(2)}`,
          bad.map((b) => `ур${b.lvl} y=${b.y.toFixed(1)} vy=${((b.y - b.py) * 240).toFixed(1)} age=${b.age.toFixed(1)}`).join('; '),
          'уровни:', jar.balls.map((b) => b.lvl).sort().join(''));
      }
      return { won: false, time: t, drops, best };
    }
  }
  return { won: false, time: t, drops, best };
}

const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : NaN);
console.log(`банка ${W}×${H}, радиусы ${RADII.join(' ')}`);
for (const [name, p] of [
  ['умный', smart],
  ['небрежный', sloppy],
  ['случайный', random],
] as const) {
  const res = Array.from({ length: games }, (_, i) => play(p, 1000 + i));
  const wins = res.filter((r) => r.won);
  const bestHist = Array(MAX_LEVEL + 1).fill(0);
  for (const r of res) bestHist[r.best]++;
  console.log(
    `${name.padEnd(10)} побед ${wins.length}/${games}  время ${med(wins.map((r) => r.time)).toFixed(0)} с  бросков ${med(wins.map((r) => r.drops))}  ` +
      `проигрыш на ${med(res.filter((r) => !r.won).map((r) => r.drops))} броске  лучший ур.: ${bestHist.join(' ')}`,
  );
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
