// Логика поля «Три в ряд» без графики: совпадения, падение, поиск хода, перемешивание.
// grid[r][c] — цвет кристалла (0…colors-1), -1 — пусто. Строка 0 — верхняя.

export type Grid = number[][];
export type Cell = { r: number; c: number };
/** Линия из 3+ одинаковых кристаллов. */
export type Run = { cells: Cell[]; color: number; dir: 'h' | 'v' };
/** Куда упал кристалл: from — строка, откуда он начал (у новых она отрицательная). */
export type Fall = { c: number; from: number; to: number; color: number; fresh: boolean };

export function findRuns(g: Grid): Run[] {
  const rows = g.length;
  const cols = g[0].length;
  const runs: Run[] = [];
  for (let r = 0; r < rows; r++) {
    let start = 0;
    for (let c = 1; c <= cols; c++) {
      if (c < cols && g[r][c] === g[r][start] && g[r][c] >= 0) continue;
      if (c - start >= 3 && g[r][start] >= 0)
        runs.push({ color: g[r][start], dir: 'h', cells: Array.from({ length: c - start }, (_, i) => ({ r, c: start + i })) });
      start = c;
    }
  }
  for (let c = 0; c < cols; c++) {
    let start = 0;
    for (let r = 1; r <= rows; r++) {
      if (r < rows && g[r][c] === g[start][c] && g[r][c] >= 0) continue;
      if (r - start >= 3 && g[start][c] >= 0)
        runs.push({ color: g[start][c], dir: 'v', cells: Array.from({ length: r - start }, (_, i) => ({ r: start + i, c })) });
      start = r;
    }
  }
  return runs;
}

/** Все клетки из линий без повторов (крест из двух линий считается один раз). */
export function matchedCells(runs: Run[]): Cell[] {
  const seen = new Set<number>();
  const out: Cell[] = [];
  for (const run of runs)
    for (const cell of run.cells) {
      const k = cell.r * 1000 + cell.c;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(cell);
    }
  return out;
}

export function swap(g: Grid, a: Cell, b: Cell): void {
  const t = g[a.r][a.c];
  g[a.r][a.c] = g[b.r][b.c];
  g[b.r][b.c] = t;
}

/** Есть ли совпадение, в которое входит клетка (быстрее, чем findRuns по всему полю). */
function matchesAt(g: Grid, r: number, c: number): boolean {
  const v = g[r][c];
  if (v < 0) return false;
  const at = (rr: number, cc: number) => (rr >= 0 && rr < g.length && cc >= 0 && cc < g[0].length ? g[rr][cc] : -2);
  let h = 1;
  for (let x = c - 1; at(r, x) === v; x--) h++;
  for (let x = c + 1; at(r, x) === v; x++) h++;
  if (h >= 3) return true;
  let w = 1;
  for (let y = r - 1; at(y, c) === v; y--) w++;
  for (let y = r + 1; at(y, c) === v; y++) w++;
  return w >= 3;
}

/** Даст ли обмен двух соседей совпадение. */
export function swapMatches(g: Grid, a: Cell, b: Cell): boolean {
  if (g[a.r][a.c] === g[b.r][b.c]) return false;
  swap(g, a, b);
  const ok = matchesAt(g, a.r, a.c) || matchesAt(g, b.r, b.c);
  swap(g, a, b);
  return ok;
}

/** Все ходы, которые что-то соберут. */
export function findMoves(g: Grid): [Cell, Cell][] {
  const moves: [Cell, Cell][] = [];
  for (let r = 0; r < g.length; r++)
    for (let c = 0; c < g[0].length; c++) {
      if (c + 1 < g[0].length && swapMatches(g, { r, c }, { r, c: c + 1 })) moves.push([{ r, c }, { r, c: c + 1 }]);
      if (r + 1 < g.length && swapMatches(g, { r, c }, { r: r + 1, c })) moves.push([{ r, c }, { r: r + 1, c }]);
    }
  return moves;
}

/** Цвет для новой клетки, который не собирает линию с соседями слева и сверху. */
function safeColor(g: Grid, r: number, c: number, colors: number, rand: () => number): number {
  for (let tries = 0; tries < 20; tries++) {
    const v = Math.floor(rand() * colors);
    if (c >= 2 && g[r][c - 1] === v && g[r][c - 2] === v) continue;
    if (r >= 2 && g[r - 1][c] === v && g[r - 2][c] === v) continue;
    return v;
  }
  return Math.floor(rand() * colors);
}

/** Новое поле без готовых линий и хотя бы с одним ходом. */
export function newGrid(rows: number, cols: number, colors: number, rand = Math.random): Grid {
  for (;;) {
    const g: Grid = Array.from({ length: rows }, () => Array<number>(cols).fill(-1));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) g[r][c] = safeColor(g, r, c, colors, rand);
    if (findRuns(g).length === 0 && findMoves(g).length > 0) return g;
  }
}

/** Убрать клетки, уронить оставшиеся вниз, сверху досыпать новые. Возвращает, кто куда упал. */
export function collapse(g: Grid, colors: number, rand = Math.random): Fall[] {
  const falls: Fall[] = [];
  const rows = g.length;
  for (let c = 0; c < g[0].length; c++) {
    let write = rows - 1;
    for (let r = rows - 1; r >= 0; r--) {
      if (g[r][c] < 0) continue;
      if (write !== r) {
        falls.push({ c, from: r, to: write, color: g[r][c], fresh: false });
        g[write][c] = g[r][c];
        g[r][c] = -1;
      }
      write--;
    }
    // новые падают из-за верхнего края стопкой, в том же порядке
    const missing = write + 1;
    for (let r = write; r >= 0; r--) {
      const color = Math.floor(rand() * colors);
      g[r][c] = color;
      falls.push({ c, from: r - missing, to: r, color, fresh: true });
    }
  }
  return falls;
}

/**
 * Перемешать те же кристаллы так, чтобы не было готовых линий и нашёлся ход.
 * Возвращает перестановку: order[новая клетка] = старая клетка (индекс r*cols+c),
 * или null, если пришлось насыпать новое поле.
 */
export function shuffle(g: Grid, colors: number, rand = Math.random): number[] | null {
  const rows = g.length;
  const cols = g[0].length;
  const flat = g.flat();
  for (let attempt = 0; attempt < 200; attempt++) {
    const order = flat.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let i = 0; i < order.length; i++) g[Math.floor(i / cols)][i % cols] = flat[order[i]];
    if (findRuns(g).length === 0 && findMoves(g).length > 0) return order;
  }
  // совсем не везёт (бывает на крошечном поле) — новое поле, кристаллы «переродятся»
  const fresh = newGrid(rows, cols, colors, rand);
  for (let r = 0; r < rows; r++) g[r] = fresh[r];
  return null;
}
