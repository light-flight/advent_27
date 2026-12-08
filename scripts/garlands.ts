// «Гирлянды»: проверка и генерация уровней.
//   node scripts/garlands.ts check            — все уровни игры garlands в days.ts: формат, решение есть и оно единственное
//   node scripts/garlands.ts gen 6 6 6 [штук]  — придумать уровни W×H с K парами (каждый — с единственным решением)
// Генерация: случайный гамильтонов путь по полю (змейка, перемешанная «backbite»-ходами) режется на K кусков
// длиной от 3 — концы кусков становятся лампочками. Значит, решение с заполнением всех клеток точно есть;
// солвер (src/games/garlandsSolver.ts) перебирает все решения и оставляет только уровни, где оно одно.
import { DAYS } from '../src/days.ts';
import { GARLAND_COLORS, parsePuzzle, solve, type GarlandLetter, type Puzzle } from '../src/games/garlandsSolver.ts';

const [cmd = 'check', ...args] = process.argv.slice(2);

function show(p: Puzzle, paths: number[][]): string {
  const g = Array<string>(p.w * p.h).fill('.');
  paths.forEach((path, c) => path.forEach((i) => (g[i] = p.letters[c].toLowerCase())));
  p.ends.forEach(([a, b], c) => (g[a] = g[b] = p.letters[c]));
  const out: string[] = [];
  for (let y = 0; y < p.h; y++) out.push('  ' + g.slice(y * p.w, (y + 1) * p.w).join(' '));
  return out.join('\n');
}

function check(): void {
  let bad = 0;
  let total = 0;
  for (const day of DAYS) {
    if (day.check.type !== 'game' || day.check.game !== 'garlands') continue;
    day.check.params.levels.forEach((rows, li) => {
      total++;
      const p = parsePuzzle(rows);
      const name = `${day.date}, уровень ${li + 1}`;
      if (typeof p === 'string') {
        bad++;
        console.log(`✗ ${name}: ${p}`);
        return;
      }
      const t = performance.now();
      const r = solve(p, 2);
      const ms = Math.round(performance.now() - t);
      if (r.count === 1) console.log(`✓ ${name}: ${p.w}×${p.h}, пар ${p.letters.length}, решение одно (перебор ${r.nodes} узлов, ${ms} мс)\n${show(p, r.paths!)}`);
      else {
        bad++;
        console.log(r.count === 0 ? `✗ ${name}: решения нет` : `✗ ${name}: решений больше одного\n${show(p, r.paths!)}`);
      }
    });
  }
  console.log(bad ? `\nОшибок: ${bad} из ${total}` : `\nВсё в порядке, уровней проверено: ${total}.`);
  if (bad) process.exitCode = 1;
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

/** Случайный гамильтонов путь: змейка + много backbite-ходов. */
function hamPath(w: number, h: number, rand: () => number): number[] {
  const path: number[] = [];
  for (let y = 0; y < h; y++) for (let k = 0; k < w; k++) path.push(y * w + (y % 2 ? w - 1 - k : k));
  const nb = (i: number) => {
    const x = i % w;
    const y = Math.floor(i / w);
    return [y > 0 ? i - w : -1, x < w - 1 ? i + 1 : -1, y < h - 1 ? i + w : -1, x > 0 ? i - 1 : -1].filter((j) => j >= 0);
  };
  for (let step = 0; step < w * h * 60; step++) {
    if (rand() < 0.5) path.reverse();
    const end = path[path.length - 1];
    const opts = nb(end).filter((j) => j !== path[path.length - 2]);
    const v = opts[Math.floor(rand() * opts.length)];
    const i = path.indexOf(v);
    const tail = path.splice(i + 1).reverse();
    path.push(...tail);
  }
  return path;
}

function gen(): void {
  const w = Number(args[0] ?? 6);
  const h = Number(args[1] ?? w);
  const k = Number(args[2] ?? w);
  const want = Number(args[3] ?? 5);
  const letters = (Object.keys(GARLAND_COLORS) as GarlandLetter[]).slice(0, k);
  const n = w * h;
  let found = 0;
  for (let seed = 1; found < want && seed < 200000; seed++) {
    const rand = rng(seed);
    const path = hamPath(w, h, rand);
    // K кусков длиной от 3: случайно раскидываем «лишние» клетки
    const lens = Array<number>(k).fill(3);
    for (let i = 0; i < n - 3 * k; i++) lens[Math.floor(rand() * k)]++;
    const segs: number[][] = [];
    let at = 0;
    for (const len of lens) {
      segs.push(path.slice(at, at + len));
      at += len;
    }
    // концы одной пары не должны стоять вплотную — иначе гирлянда из двух лампочек
    const adj = (a: number, b: number) => Math.abs((a % w) - (b % w)) + Math.abs(Math.floor(a / w) - Math.floor(b / w)) === 1;
    if (segs.some((s) => adj(s[0], s[s.length - 1]))) continue;
    const g = Array<string>(n).fill('.');
    segs.forEach((s, c) => (g[s[0]] = g[s[s.length - 1]] = letters[c]));
    const rows = Array.from({ length: h }, (_, y) => g.slice(y * w, (y + 1) * w).join(''));
    const p = parsePuzzle(rows) as Puzzle;
    const r = solve(p, 2);
    if (r.count !== 1) continue;
    found++;
    console.log(`seed ${seed}, перебор ${r.nodes} узлов, длины ${lens.join(',')}`);
    console.log(rows.map((s) => `  '${s}',`).join('\n'));
    console.log(show(p, r.paths!) + '\n');
  }
}

if (cmd === 'gen') gen();
else check();
