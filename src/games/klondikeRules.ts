// «Косынка»: правила, раздача по seed и солвер. Без Pixi — этот файл гоняет и
// scripts/klondike-seeds.ts, чтобы заранее проверить, что раздачи решаемые.
//
// Правила классические (Klondike): из колоды по одной карте, проходов по колоде сколько угодно.
// Карта — число 0…51: масть = id / 13, достоинство = id % 13 + 1 (1 — туз, 13 — король).
// Масти: 0 — ёлочный шар, 1 — колокольчик (красные), 2 — ёлка, 3 — снежинка (тёмные).

export const suitOf = (c: number) => Math.floor(c / 13);
export const rankOf = (c: number) => (c % 13) + 1;
export const isRed = (c: number) => suitOf(c) < 2;

export type State = {
  /** Колода рубашкой вверх, верх — последний элемент. */
  stock: number[];
  /** Открытые из колоды, верх — последний. */
  waste: number[];
  /** Дома по мастям: found[s] — сколько карт масти s уже собрано (0…13). */
  found: number[];
  /** Столбцы: карты снизу вверх. */
  tab: number[][];
  /** Сколько нижних карт в столбце лежат рубашкой вверх. */
  hidden: number[];
};

export type Loc = { p: 't'; i: number } | { p: 'w' } | { p: 'f'; i: number };
export type Move = { k: 'draw' } | { k: 'move'; from: Loc; to: Loc; n: number };

/** ГПСЧ mulberry32 — тот же, что rng() в pixel.ts. */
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

/** Раздача по seed: 7 столбцов по 1…7 карт, верхняя открыта, остальное — в колоду. */
export function deal(seed: number): State {
  const r = rng(seed);
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tab: number[][] = [];
  const hidden: number[] = [];
  let k = 0;
  for (let i = 0; i < 7; i++) {
    tab.push(deck.slice(k, k + i + 1));
    hidden.push(i);
    k += i + 1;
  }
  return { stock: deck.slice(k).reverse(), waste: [], found: [0, 0, 0, 0], tab, hidden };
}

export function clone(s: State): State {
  return { stock: s.stock.slice(), waste: s.waste.slice(), found: s.found.slice(), tab: s.tab.map((c) => c.slice()), hidden: s.hidden.slice() };
}

export const won = (s: State) => s.found.every((n) => n === 13);

/** Можно ли положить карту c на карту под ней (в столбце): на единицу младше и другого цвета. */
export const fitsOn = (c: number, under: number) => rankOf(under) === rankOf(c) + 1 && isRed(under) !== isRed(c);

/** Можно ли карту c положить в дом. */
export const fitsHome = (s: State, c: number) => s.found[suitOf(c)] === rankOf(c) - 1;

/** Можно ли положить карту c (низ переносимой стопки) в столбец i. */
export function fitsColumn(s: State, c: number, i: number): boolean {
  const col = s.tab[i];
  if (!col.length) return rankOf(c) === 13;
  return fitsOn(c, col[col.length - 1]);
}

/** Карты, которые берём из места loc (n штук сверху). */
export function cardsAt(s: State, loc: Loc, n: number): number[] {
  if (loc.p === 'w') return s.waste.slice(-1);
  if (loc.p === 'f') return s.found[loc.i] ? [loc.i * 13 + s.found[loc.i] - 1] : [];
  return s.tab[loc.i].slice(-n);
}

/** Проверка хода. */
export function legal(s: State, m: Move): boolean {
  if (m.k === 'draw') return s.stock.length > 0 || s.waste.length > 0;
  const { from, to, n } = m;
  if (n < 1) return false;
  if (from.p === 'w' && (!s.waste.length || n !== 1)) return false;
  if (from.p === 'f' && (!s.found[from.i] || n !== 1)) return false;
  if (from.p === 't') {
    const col = s.tab[from.i];
    if (n > col.length - s.hidden[from.i]) return false;
  }
  if (from.p === to.p && (from.p === 'w' || (from as { i: number }).i === (to as { i: number }).i)) return false;
  const cards = cardsAt(s, from, n);
  if (to.p === 'w') return false;
  if (to.p === 'f') return n === 1 && suitOf(cards[0]) === to.i && fitsHome(s, cards[0]);
  return fitsColumn(s, cards[0], to.i);
}

/** Сделать ход (без проверки). Открывшаяся карта столбца переворачивается сама. */
export function apply(s: State, m: Move): void {
  if (m.k === 'draw') {
    if (s.stock.length) s.waste.push(s.stock.pop()!);
    else {
      s.stock = s.waste.reverse();
      s.waste = [];
    }
    return;
  }
  const { from, to, n } = m;
  let cards: number[];
  if (from.p === 'w') cards = [s.waste.pop()!];
  else if (from.p === 'f') cards = [from.i * 13 + --s.found[from.i]];
  else {
    const col = s.tab[from.i];
    cards = col.splice(col.length - n, n);
    if (s.hidden[from.i] >= col.length && col.length) s.hidden[from.i] = col.length - 1;
    if (!col.length) s.hidden[from.i] = 0;
  }
  if (to.p === 'f') s.found[to.i]++;
  else if (to.p === 't') s.tab[to.i].push(...cards);
}

/** Сколько карт лежат рубашкой вверх (в столбцах). */
export const hiddenCount = (s: State) => s.hidden.reduce((a, b) => a + b, 0);

/**
 * Есть ли хоть один полезный ход: что-то в дом, карта из колоды (любая — её можно докрутить)
 * в столбец, перенос стопки, который что-то открывает или освобождает. Нет — тупик.
 */
export function hasUsefulMove(s: State): boolean {
  const talon = [...s.stock, ...s.waste];
  for (const c of talon) {
    if (fitsHome(s, c)) return true;
    for (let i = 0; i < 7; i++) if (fitsColumn(s, c, i)) return true;
  }
  for (let i = 0; i < 7; i++) {
    const col = s.tab[i];
    if (!col.length) continue;
    if (fitsHome(s, col[col.length - 1])) return true;
    const h = s.hidden[i];
    for (let k = h; k < col.length; k++) {
      // целиком с короля на пустое место из пустого столбца — без толку
      const base = k === 0;
      for (let j = 0; j < 7; j++) {
        if (j === i || !fitsColumn(s, col[k], j)) continue;
        if (!s.tab[j].length && base) continue;
        if (k === h) return true; // откроет карту или освободит столбец
        if (k > h && fitsHome(s, col[k - 1])) return true; // откроет карту для дома
      }
    }
  }
  return false;
}

// ---------- солвер ----------

/**
 * Ход солвера. Колода при сдаче по одной и бесконечных проходах — просто набор карт,
 * любую можно докрутить, поэтому ход «из колоды» указывает саму карту.
 */
export type SolverMove = { from: 'talon'; card: number; to: Loc } | { from: Loc; n: number; to: Loc };

type SState = { talon: number[]; found: number[]; tab: number[][]; hidden: number[] };

/** Карту безопасно отправить в дом: она уже не понадобится как подложка в столбце. */
function safeHome(found: number[], c: number): boolean {
  const r = rankOf(c);
  if (found[suitOf(c)] !== r - 1) return false;
  if (r <= 2) return true;
  const red = isRed(c);
  const opp = red ? [2, 3] : [0, 1];
  return found[opp[0]] >= r - 1 && found[opp[1]] >= r - 1;
}

function sKey(s: SState): string {
  const cols = s.tab.map((c, i) => s.hidden[i] + ':' + c.join(','));
  cols.sort();
  return s.found.join(',') + '|' + cols.join('/');
}

/**
 * Поиск решения в глубину с памятью посещённых позиций. Возвращает ходы или null,
 * если за budget позиций решение не нашлось (это не значит, что его нет).
 */
export function solve(start: State, budget = 300_000): SolverMove[] | null {
  const s: SState = { talon: [...start.stock, ...start.waste], found: start.found.slice(), tab: start.tab.map((c) => c.slice()), hidden: start.hidden.slice() };
  const seen = new Set<string>();
  const path: SolverMove[] = [];
  let nodes = 0;

  const flip = (i: number) => {
    const col = s.tab[i];
    if (s.hidden[i] >= col.length) s.hidden[i] = Math.max(0, col.length - 1);
  };

  const dfs = (): boolean => {
    if (s.found.every((n) => n === 13)) return true;
    if (++nodes > budget) return false;
    const key = sKey(s);
    if (seen.has(key)) return false;
    seen.add(key);

    // 1. безопасные ходы в дом — без ветвления
    for (let i = 0; i < 7; i++) {
      const col = s.tab[i];
      if (col.length && safeHome(s.found, col[col.length - 1])) {
        const c = col[col.length - 1];
        const h = s.hidden[i];
        col.pop();
        flip(i);
        s.found[suitOf(c)]++;
        path.push({ from: { p: 't', i }, n: 1, to: { p: 'f', i: suitOf(c) } });
        if (dfs()) return true;
        path.pop();
        s.found[suitOf(c)]--;
        col.push(c);
        s.hidden[i] = h;
        return false;
      }
    }
    for (let t = 0; t < s.talon.length; t++) {
      const c = s.talon[t];
      if (safeHome(s.found, c)) {
        s.talon.splice(t, 1);
        s.found[suitOf(c)]++;
        path.push({ from: 'talon', card: c, to: { p: 'f', i: suitOf(c) } });
        if (dfs()) return true;
        path.pop();
        s.found[suitOf(c)]--;
        s.talon.splice(t, 0, c);
        return false;
      }
    }

    type Cand = { pri: number; run: () => boolean };
    const cands: Cand[] = [];
    const firstEmpty = s.tab.findIndex((c) => !c.length);

    // ход стопкой из столбца i начиная с k в столбец j
    const tabMove = (i: number, k: number, j: number, pri: number) => {
      cands.push({
        pri,
        run: () => {
          const col = s.tab[i];
          const h = s.hidden[i];
          const n = col.length - k;
          const cards = col.splice(k, n);
          flip(i);
          s.tab[j].push(...cards);
          path.push({ from: { p: 't', i }, n, to: { p: 't', i: j } });
          if (dfs()) return true;
          path.pop();
          s.tab[j].splice(s.tab[j].length - n, n);
          col.push(...cards);
          s.hidden[i] = h;
          return false;
        },
      });
    };

    for (let i = 0; i < 7; i++) {
      const col = s.tab[i];
      if (!col.length) continue;
      const h = s.hidden[i];
      // верхняя карта — в дом
      const top = col[col.length - 1];
      if (s.found[suitOf(top)] === rankOf(top) - 1) {
        cands.push({
          pri: col.length - 1 === h && h > 0 ? 9 : 5,
          run: () => {
            col.pop();
            flip(i);
            s.found[suitOf(top)]++;
            path.push({ from: { p: 't', i }, n: 1, to: { p: 'f', i: suitOf(top) } });
            if (dfs()) return true;
            path.pop();
            s.found[suitOf(top)]--;
            col.push(top);
            s.hidden[i] = h;
            return false;
          },
        });
      }
      for (let k = h; k < col.length; k++) {
        const c = col[k];
        const exposesHome = k > h && s.found[suitOf(col[k - 1])] === rankOf(col[k - 1]) - 1;
        if (k > h && !exposesHome) continue;
        for (let j = 0; j < 7; j++) {
          if (j === i) continue;
          if (!s.tab[j].length) {
            if (j !== firstEmpty || rankOf(c) !== 13 || k === 0) continue;
          } else if (!fitsOn(c, s.tab[j][s.tab[j].length - 1])) continue;
          tabMove(i, k, j, k === h && h > 0 ? 10 + h : exposesHome ? 6 : 3);
        }
      }
    }

    // карта из колоды — в дом или в столбец
    for (let t = 0; t < s.talon.length; t++) {
      const c = s.talon[t];
      const dests: ({ p: 'f'; i: number } | { p: 't'; i: number })[] = [];
      if (s.found[suitOf(c)] === rankOf(c) - 1) dests.push({ p: 'f', i: suitOf(c) });
      for (let j = 0; j < 7; j++) {
        if (!s.tab[j].length) {
          if (j === firstEmpty && rankOf(c) === 13) dests.push({ p: 't', i: j });
        } else if (fitsOn(c, s.tab[j][s.tab[j].length - 1])) dests.push({ p: 't', i: j });
      }
      for (const to of dests) {
        cands.push({
          pri: to.p === 'f' ? 4 : 2,
          run: () => {
            s.talon.splice(t, 1);
            if (to.p === 'f') s.found[to.i]++;
            else s.tab[to.i].push(c);
            path.push({ from: 'talon', card: c, to });
            if (dfs()) return true;
            path.pop();
            if (to.p === 'f') s.found[to.i]--;
            else s.tab[to.i].pop();
            s.talon.splice(t, 0, c);
            return false;
          },
        });
      }
    }

    cands.sort((a, b) => b.pri - a.pri);
    for (const c of cands) {
      if (c.run()) return true;
      if (nodes > budget) return false;
    }
    return false;
  };

  return dfs() ? path : null;
}

/**
 * Перевести решение солвера в настоящие ходы игры: карту из колоды докручиваем
 * до верха сброса (с переворотами колоды), потом кладём.
 */
export function expand(start: State, sol: SolverMove[]): Move[] {
  const s = clone(start);
  const out: Move[] = [];
  const push = (m: Move) => {
    if (!legal(s, m)) throw new Error('нелегальный ход ' + JSON.stringify(m));
    apply(s, m);
    out.push(m);
  };
  for (const m of sol) {
    if ('card' in m) {
      let guard = 0;
      while (s.waste[s.waste.length - 1] !== m.card) {
        push({ k: 'draw' });
        if (++guard > 200) throw new Error('карты нет в колоде');
      }
      push({ k: 'move', from: { p: 'w' }, to: m.to, n: 1 });
    } else push({ k: 'move', from: m.from, to: m.to, n: m.n });
  }
  if (!won(s)) throw new Error('решение не доводит до победы');
  return out;
}

/**
 * Раздачи, для которых солвер нашёл решение, и оно проверено проигрыванием
 * по настоящим правилам (scripts/klondike-seeds.ts). Заполняется скриптом.
 */
export const SOLVABLE_SEEDS: number[] = [
  1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 22, 23,
  24, 25, 26, 27, 28, 30, 32, 33, 35, 36, 37, 38, 40, 41, 43, 44, 45, 46, 47, 49,
  50, 51, 53, 54, 55, 56, 57, 58, 59, 61, 62, 63, 64, 65, 66, 68, 70, 71, 72, 74,
  75, 76, 77, 78, 80, 81, 82, 84, 85, 86, 87, 88, 90, 91, 93, 94, 96, 97, 98, 100,
  102, 103, 104, 106, 107, 108, 109, 110, 111, 114, 115, 118, 119, 122, 124, 126, 128, 129, 130, 131,
];
