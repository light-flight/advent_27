// «Рогатка»: проверка уровней. node scripts/slingshot-sim.ts [уровень 1–3]
// 1) Постройка стоит сама: после «улечься» ничего не упало и не съехало.
// 2) Жадный бот: перед каждым выстрелом перебирает углы и силу натяжения, играет каждый вариант
//    на копии уровня (уровень пересобирается и прошлые выстрелы повторяются — физика детерминирована)
//    и берёт тот, что сбил больше снеговиков (при равенстве — больше разрушений).
//    Уровень проходим, если бот сбивает всех, не истратив снежков.
// 3) Сколько вариантов первого выстрела сбивают хоть кого-то — насколько уровень прощает неточность.
import { LEVELS, POCKET, POWER, PULL_MAX, SLING, SlingWorld, type LevelDef } from '../src/games/slingshotPhysics.ts';

type Shot = { a: number; p: number };

const only = Number(process.argv[2] ?? 0);

function play(level: LevelDef, shots: Shot[]): { world: SlingWorld; left: number; damage: number } {
  const world = new SlingWorld(level);
  let damage = 0;
  for (const s of shots) {
    const rad = (s.a * Math.PI) / 180;
    const pull = PULL_MAX * s.p;
    // тянем назад и вниз: снежок летит вперёд и вверх, из оттянутого кармашка — как в игре
    const from = { x: SLING.x - Math.cos(rad) * pull * POCKET, y: SLING.y + Math.sin(rad) * pull * POCKET };
    world.launch(Math.cos(rad) * pull * POWER, -Math.sin(rad) * pull * POWER, from);
    for (let t = 0; t < 14; t += 1 / 60) {
      world.step(1 / 60);
      if (!world.ball && world.quietFor > 0.4) break;
    }
    damage += world.shotDamage;
  }
  return { world, left: world.snowmenLeft, damage };
}

const candidates: Shot[] = [];
for (let a = -10; a <= 80; a += 5) for (let p = 0.4; p <= 1.0001; p += 0.1) candidates.push({ a, p: Math.round(p * 10) / 10 });

LEVELS.forEach((level, li) => {
  if (only && only !== li + 1) return;
  console.log(`\nУровень ${li + 1} «${level.title}»: снеговиков ${level.snowmen.length}, снежков ${level.balls}`);

  // 1) постройка устойчива
  const w0 = new SlingWorld(level);
  let ok = true;
  const all = [...level.blocks.map((d) => ({ x: d.x + d.w / 2, y: -(d.y + d.h / 2) })), ...level.snowmen.map((s) => ({ x: s.x, y: -(s.y + 17 / 2) }))];
  if (w0.pieces.length !== all.length) {
    console.log(`  ✗ при укладке развалилось: ${all.length - w0.pieces.length} шт.`);
    ok = false;
  }
  // постоять ещё 4 секунды без выстрелов
  for (let t = 0; t < 4; t += 1 / 60) w0.step(1 / 60);
  w0.pieces.forEach((p, i) => {
    const d = Math.hypot(p.body.position.x / 4 - all[i].x, p.body.position.y / 4 - all[i].y);
    if (d > 1.5 || Math.abs(p.body.angle) > 0.05) {
      console.log(`  ✗ ${p.kind} ${p.m} #${i} съехал на ${d.toFixed(1)} пикс, угол ${p.body.angle.toFixed(2)}`);
      ok = false;
    }
  });
  if (w0.pieces.length !== all.length) ok = false;
  if (ok) console.log('  ✓ постройка стоит');

  // 3) первый выстрел наугад
  let hits = 0;
  for (const c of candidates) if (play(level, [c]).left < level.snowmen.length) hits++;
  console.log(`  первым выстрелом кого-то сбивают ${hits} из ${candidates.length} вариантов (${Math.round((hits / candidates.length) * 100)} %)`);

  // 2) жадный бот
  const shots: Shot[] = [];
  let left = level.snowmen.length;
  while (left > 0 && shots.length < level.balls + 3) {
    let best: Shot | null = null;
    let bestScore = -Infinity;
    for (const c of candidates) {
      const r = play(level, [...shots, c]);
      const score = (level.snowmen.length - r.left) * 1000 + r.damage;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    shots.push(best!);
    left = play(level, shots).left;
    console.log(`  выстрел ${shots.length}: угол ${best!.a}°, сила ${best!.p} → осталось снеговиков ${left}`);
  }
  console.log(left === 0 && shots.length <= level.balls ? `  ✓ проходим: ${shots.length} из ${level.balls} снежков` : `  ✗ бот не прошёл за ${level.balls} снежков`);
});
