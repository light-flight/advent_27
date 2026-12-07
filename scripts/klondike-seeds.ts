// Подбор решаемых раздач «Косынки»: node scripts/klondike-seeds.ts [сколько] [с какого seed]
// Для каждого seed солвер ищет решение, затем оно проигрывается по настоящим правилам
// (докрутка колоды по одной карте, перевороты) — и только тогда seed попадает в список.
import { deal, expand, solve } from '../src/games/klondikeRules.ts';

const want = Number(process.argv[2] ?? 60);
let seed = Number(process.argv[3] ?? 1);
const ok: number[] = [];
let tried = 0;
const t0 = Date.now();
while (ok.length < want) {
  const s = deal(seed);
  const t = Date.now();
  const sol = solve(s, 200_000);
  tried++;
  if (sol) {
    const moves = expand(s, sol);
    ok.push(seed);
    console.error(`seed ${seed}: решено, ходов солвера ${sol.length}, ходов игры ${moves.length}, ${Date.now() - t} мс`);
  } else console.error(`seed ${seed}: не решено за бюджет, ${Date.now() - t} мс`);
  seed++;
}
console.error(`решаемых ${ok.length} из ${tried}, ${Date.now() - t0} мс`);
console.log(JSON.stringify(ok));
