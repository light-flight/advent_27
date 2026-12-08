// «Гирлянды»: разбор уровня и солвер без DOM — им пользуются игра и scripts/garlands.ts.
// Уровень — строки одинаковой длины: «.» — пустая клетка, буква — лампочка (у каждой буквы ровно две).

/** Цвета лампочек по буквам уровня. */
export const GARLAND_COLORS = {
  R: { name: 'красная', hex: '#ff4d4d' },
  Y: { name: 'жёлтая', hex: '#ffd23f' },
  G: { name: 'зелёная', hex: '#4fe07a' },
  B: { name: 'синяя', hex: '#4aa8ff' },
  P: { name: 'розовая', hex: '#ff7ad1' },
  O: { name: 'оранжевая', hex: '#ff9630' },
  V: { name: 'фиолетовая', hex: '#a98bff' },
  C: { name: 'ледяная', hex: '#8ff5ec' },
} as const;

export type GarlandLetter = keyof typeof GARLAND_COLORS;

export type Puzzle = {
  w: number;
  h: number;
  /** Буквы цветов по порядку и их концы: ends[c] = [a, b] — индексы клеток (y * w + x). */
  letters: GarlandLetter[];
  ends: [number, number][];
};

/** Разобрать уровень. Ошибка — строкой. */
export function parsePuzzle(rows: string[]): Puzzle | string {
  if (!rows.length) return 'пустой уровень';
  const w = rows[0].length;
  const h = rows.length;
  if (w < 3 || h < 3 || w > 9 || h > 9) return `размер ${w}×${h}, нужно от 3 до 9`;
  if (rows.some((r) => r.length !== w)) return 'строки разной длины';
  const found = new Map<string, number[]>();
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      if (!(ch in GARLAND_COLORS)) {
        found.set('?' + ch, []);
        return;
      }
      found.set(ch, [...(found.get(ch) ?? []), y * w + x]);
    }),
  );
  for (const [ch, cells] of found) {
    if (ch.startsWith('?')) return `неизвестная буква «${ch.slice(1)}», можно: ${Object.keys(GARLAND_COLORS).join(' ')}`;
    if (cells.length !== 2) return `лампочек «${ch}» ${cells.length}, а нужно ровно две`;
  }
  if (found.size < 2) return 'нужно хотя бы две пары';
  const letters = [...found.keys()] as GarlandLetter[];
  return { w, h, letters, ends: letters.map((l) => found.get(l) as [number, number]) };
}

export function neighbors(p: Puzzle, i: number): number[] {
  const x = i % p.w;
  const y = Math.floor(i / p.w);
  const out: number[] = [];
  if (y > 0) out.push(i - p.w);
  if (x < p.w - 1) out.push(i + 1);
  if (y < p.h - 1) out.push(i + p.w);
  if (x > 0) out.push(i - 1);
  return out;
}

export type SolveResult = {
  /** Сколько решений найдено (не больше limit). */
  count: number;
  /** Первое решение: пути по цветам, от ends[c][0] до ends[c][1]. */
  paths?: number[][];
  /** Сколько узлов перебора понадобилось — грубая мера сложности. */
  nodes: number;
};

/**
 * Перебор с отсечениями: пути растут от первого конца каждого цвета; на каждом шаге ветвимся по цвету
 * с наименьшим числом ходов. Решение — все пары соединены и заняты все клетки. Считает до limit решений.
 */
export function solve(p: Puzzle, limit = 2): SolveResult {
  const n = p.w * p.h;
  const K = p.letters.length;
  const nb = Array.from({ length: n }, (_, i) => neighbors(p, i));
  const color = new Int8Array(n).fill(-1);
  const target = new Int32Array(K);
  const done = new Uint8Array(K);
  const paths: number[][] = [];
  for (let c = 0; c < K; c++) {
    const [a, b] = p.ends[c];
    color[a] = c;
    color[b] = c;
    target[c] = b;
    paths.push([a]);
  }
  let empty = n - 2 * K;
  let count = 0;
  let nodes = 0;
  let first: number[][] | undefined;
  const comp = new Int32Array(n);

  const moves = (c: number): number[] => {
    const head = paths[c][paths[c].length - 1];
    const out: number[] = [];
    for (const j of nb[head]) if (color[j] === -1 || j === target[c]) out.push(j);
    return out;
  };

  /** Можно ли ещё достроить: у пустых клеток хватает выходов, каждой области и каждому цвету есть кто/куда. */
  const feasible = (): boolean => {
    // каждая пустая клетка будет серединой пути: нужно ≥ 2 соседей, через которые туда можно прийти
    for (let i = 0; i < n; i++) {
      if (color[i] !== -1) continue;
      let k = 0;
      for (const j of nb[i]) {
        const c = color[j];
        if (c === -1) k++;
        else if (!done[c] && (j === target[c] || j === paths[c][paths[c].length - 1])) k++;
      }
      if (k < 2) return false;
    }
    // области пустых клеток
    comp.fill(-1);
    let regions = 0;
    const stack: number[] = [];
    for (let i = 0; i < n; i++) {
      if (color[i] !== -1 || comp[i] !== -1) continue;
      comp[i] = regions;
      stack.push(i);
      while (stack.length) {
        const v = stack.pop()!;
        for (const j of nb[v])
          if (color[j] === -1 && comp[j] === -1) {
            comp[j] = regions;
            stack.push(j);
          }
      }
      regions++;
    }
    const served = new Uint8Array(regions);
    for (let c = 0; c < K; c++) {
      if (done[c]) continue;
      const head = paths[c][paths[c].length - 1];
      // цвет годится области, если и голова, и второй конец её касаются; рядом стоящие концы могут замкнуться сразу
      const hs = new Set<number>();
      for (const j of nb[head]) if (color[j] === -1) hs.add(comp[j]);
      let ok = nb[head].includes(target[c]);
      for (const j of nb[target[c]])
        if (color[j] === -1 && hs.has(comp[j])) {
          served[comp[j]] = 1;
          ok = true;
        }
      if (!ok) return false;
    }
    for (let r = 0; r < regions; r++) if (!served[r]) return false;
    return true;
  };

  const rec = (): void => {
    if (count >= limit) return;
    nodes++;
    let best = -1;
    let bestMoves: number[] = [];
    for (let c = 0; c < K; c++) {
      if (done[c]) continue;
      const m = moves(c);
      if (m.length === 0) return;
      if (best === -1 || m.length < bestMoves.length) {
        best = c;
        bestMoves = m;
        if (m.length === 1) break;
      }
    }
    if (best === -1) {
      if (empty === 0) {
        count++;
        if (!first) first = paths.map((pt) => [...pt]);
      }
      return;
    }
    const c = best;
    for (const j of bestMoves) {
      const closing = j === target[c];
      if (closing) {
        paths[c].push(j);
        done[c] = 1;
      } else {
        color[j] = c;
        paths[c].push(j);
        empty--;
      }
      if (feasible()) rec();
      if (closing) {
        paths[c].pop();
        done[c] = 0;
      } else {
        color[j] = -1;
        paths[c].pop();
        empty++;
      }
      if (count >= limit) return;
    }
  };

  if (feasible()) rec();
  return { count, paths: first, nodes };
}
