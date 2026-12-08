// Мини-игра «Угадай слово»: слово из 5 букв, 6 попыток. После попытки плитки переворачиваются:
// буква на своём месте / есть в слове / нет. Словаря нет — любые 5 букв считаются попыткой, Ё = Е.
// Несколько слов подряд (по умолчанию три). Не угадала — показываем слово и начинаем его заново.
// Фон — Pixi (ночь, луна, холмы, снегопад), поле и своя экранная клавиатура — HTML поверх.
import { Application, Container, Sprite, Texture, type Ticker } from 'pixi.js';
import type { WordleParams } from '../days';
import { glowTexture, pixelTexture, artTexture } from '../pixel';
import { sfx } from '../sound';
import { el } from '../ui/dom';
import { hillsTexture, skyTexture, SPARKLE, SPARKLE_PAL } from './match3Art';
import { ICONS, SPARKS } from './wordleArt';

const LEN = 5;
const TRIES = 6;
const DEFAULT_WORDS = ['ШАРИК', 'ВЬЮГА', 'ДОМИК'];

/** hit — буква на своём месте, near — есть в слове, но не здесь, miss — такой нет. */
export type Mark = 'hit' | 'near' | 'miss';
const RANK: Record<Mark, number> = { miss: 1, near: 2, hit: 3 };

const KB_ROWS = ['ЙЦУКЕНГШЩЗХЪ', 'ФЫВАПРОЛДЖЭ', 'ЯЧСМИТЬБЮ'];

/** Физическая клавиатура в английской раскладке → русская ЙЦУКЕН (для превью на компьютере). */
const LATIN: Record<string, string> = {
  KeyQ: 'Й', KeyW: 'Ц', KeyE: 'У', KeyR: 'К', KeyT: 'Е', KeyY: 'Н', KeyU: 'Г', KeyI: 'Ш', KeyO: 'Щ', KeyP: 'З',
  BracketLeft: 'Х', BracketRight: 'Ъ', KeyA: 'Ф', KeyS: 'Ы', KeyD: 'В', KeyF: 'А', KeyG: 'П', KeyH: 'Р', KeyJ: 'О',
  KeyK: 'Л', KeyL: 'Д', Semicolon: 'Ж', Quote: 'Э', KeyZ: 'Я', KeyX: 'Ч', KeyC: 'С', KeyV: 'М', KeyB: 'И',
  KeyN: 'Т', KeyM: 'Ь', Comma: 'Б', Period: 'Ю', Backquote: 'Е',
};

/** Заглавные, Ё → Е. */
export function norm(s: string): string {
  return s.toUpperCase().replace(/Ё/g, 'Е');
}

/**
 * Подсветка попытки с учётом повторов: сначала буквы на своих местах, потом «есть в слове» —
 * ровно столько раз, сколько таких букв осталось в слове. КАКАО против ШАРИК: К(есть) А(место) К(нет) А(нет) О(нет).
 */
export function score(guess: string, answer: string): Mark[] {
  const marks: Mark[] = Array(LEN).fill('miss');
  const left = new Map<string, number>();
  for (let i = 0; i < LEN; i++) {
    if (guess[i] === answer[i]) marks[i] = 'hit';
    else left.set(answer[i], (left.get(answer[i]) ?? 0) + 1);
  }
  for (let i = 0; i < LEN; i++) {
    if (marks[i] === 'hit') continue;
    const n = left.get(guess[i]) ?? 0;
    if (n > 0) {
      marks[i] = 'near';
      left.set(guess[i], n - 1);
    }
  }
  return marks;
}

/** Похвала по номеру попытки, с которой угадала. */
const PRAISE = ['С первой попытки?!', 'Блестяще!', 'Здорово!', 'Отлично!', 'Хорошо!', 'Фух, успела!'];

const CONFETTI = ['#ffd257', '#ff5f6d', '#6fd8ff', '#7be08f', '#ffffff', '#ff8fd8'];

type Cell = { node: HTMLElement; letter: HTMLElement };

type Bit = {
  n: HTMLElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  rot: number;
  spin: number;
  life: number;
  max: number;
  size: number;
  pulse: boolean;
};

export function playWordle(app: Application, params: WordleParams, replay = false): Promise<boolean> {
  return new Promise((resolve) => {
    new WordleGame(app, params, replay, resolve).start();
  });
}

class WordleGame {
  private root: HTMLElement;
  private stepEl: HTMLElement;
  private dots: HTMLElement[] = [];
  private main: HTMLElement;
  private boardEl: HTMLElement;
  private rows: HTMLElement[] = [];
  private cells: Cell[][] = [];
  private kb: HTMLElement;
  private keys = new Map<string, HTMLElement>();
  private banner: HTMLElement;
  private fxEl: HTMLElement;
  private msg: HTMLElement;
  private msgAction: (() => void) | null = null;

  private world = new Container();
  private sky = new Sprite();
  private moonGlow = new Sprite();
  private houseGlow = new Sprite();
  private hills = new Sprite();
  private stars: { s: Sprite; phase: number; speed: number }[] = [];
  private snow: { s: Sprite; vy: number; vx: number; phase: number }[] = [];
  private bits: Bit[] = [];
  private sparkUrl = { white: '', gold: '' };

  private words: string[];
  private wi = 0;
  private row = 0;
  private guess = '';
  private keyMarks = new Map<string, Mark>();
  private mode: 'intro' | 'input' | 'busy' | 'over' = 'intro';
  private closed = false;
  private time = 0;
  private scale = 3;
  private gw = 0;
  private gh = 0;
  private bannerTimer = 0;

  private keyHandler = (e: KeyboardEvent) => this.onKey(e);
  private resizeHandler = () => this.layout();
  private tick = (tk: Ticker) => this.update(tk);

  constructor(
    private app: Application,
    params: WordleParams,
    private replay: boolean,
    private done: (won: boolean) => void,
  ) {
    const words = (params.words ?? []).map(norm).filter((w) => /^[А-Я]{5}$/.test(w));
    if (import.meta.env.DEV && words.length !== (params.words ?? []).length)
      console.warn('[wordle] пропущены слова не из 5 русских букв:', params.words);
    this.words = words.length ? words : DEFAULT_WORDS;

    const close = el('button', 'game-close', ['✕']);
    close.addEventListener('click', () => this.finish(false));
    this.stepEl = el('span', 'wd-step');
    const dotsEl = el('div', 'wd-dots');
    for (let i = 0; i < this.words.length; i++) {
      const flake = el('img');
      flake.src = ICONS.flake('#ffffff');
      flake.alt = '';
      const d = el('span', 'wd-dot', [flake]);
      dotsEl.appendChild(d);
      this.dots.push(d);
    }
    const level = el('div', 'wd-level', [this.stepEl, dotsEl]);

    this.boardEl = el('div', 'wd-board');
    for (let r = 0; r < TRIES; r++) {
      const rowEl = el('div', 'wd-row');
      const cells: Cell[] = [];
      for (let c = 0; c < LEN; c++) {
        const letter = el('span', 'wd-letter');
        const node = el('div', 'wd-tile', [letter]);
        node.style.setProperty('--i', String(c));
        node.addEventListener('animationend', (e) => {
          if (e.animationName !== 'wd-in') return;
          node.classList.remove('in');
          node.style.animationDelay = '';
        });
        rowEl.appendChild(node);
        cells.push({ node, letter });
      }
      this.boardEl.appendChild(rowEl);
      this.rows.push(rowEl);
      this.cells.push(cells);
    }
    this.main = el('div', 'wd-main', [this.boardEl]);

    this.kb = el('div', 'wd-kb');
    KB_ROWS.forEach((letters, ri) => {
      const rowEl = el('div', 'wd-kb-row');
      if (ri === 1) rowEl.appendChild(el('span', 'wd-kb-gap'));
      if (ri === 2) rowEl.appendChild(this.makeKey('⌫', 'wd-key wide', ICONS.backspace(), 'Стереть'));
      for (const ch of letters) rowEl.appendChild(this.makeKey(ch, 'wd-key'));
      if (ri === 1) rowEl.appendChild(el('span', 'wd-kb-gap'));
      if (ri === 2) rowEl.appendChild(this.makeKey('↵', 'wd-key wide enter', ICONS.check(), 'Проверить'));
      this.kb.appendChild(rowEl);
    });

    this.banner = el('div', 'game-banner');
    this.fxEl = el('div', 'wd-fx');
    this.msg = el('div', 'game-msg');
    this.root = el('div', 'game game-wordle', [
      el('div', 'game-hud', [level, el('div', 'm3-spacer'), close]),
      this.main,
      this.kb,
      this.banner,
      this.fxEl,
      this.msg,
    ]);
    document.body.appendChild(this.root);
  }

  private makeKey(id: string, cls: string, icon?: string, label?: string): HTMLElement {
    const k = el('div', cls);
    k.setAttribute('role', 'button');
    if (icon) {
      const img = el('img');
      img.src = icon;
      img.alt = label ?? '';
      k.appendChild(img);
    } else k.textContent = id;
    const release = () => k.classList.remove('press');
    k.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      k.classList.add('press');
      this.input(id);
    });
    k.addEventListener('pointerup', release);
    k.addEventListener('pointercancel', release);
    k.addEventListener('pointerleave', release);
    this.keys.set(id, k);
    return k;
  }

  start(): void {
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (import.meta.env.DEV) (window as unknown as { __wordle: unknown }).__wordle = this;
    this.sparkUrl = { white: SPARKS.white(), gold: SPARKS.gold() };

    // ночь: небо с луной, звёзды, тёплый свет из окошка за полем, холмы и снегопад
    const glow = glowTexture(64);
    this.moonGlow.texture = glow;
    this.moonGlow.anchor.set(0.5);
    this.moonGlow.blendMode = 'add';
    this.moonGlow.tint = 0xfff2c0;
    this.moonGlow.alpha = 0.35;
    this.moonGlow.width = this.moonGlow.height = 70;
    this.houseGlow.texture = glow;
    this.houseGlow.anchor.set(0.5);
    this.houseGlow.blendMode = 'add';
    this.houseGlow.tint = 0xffc98a;
    const sparkle = artTexture(SPARKLE, SPARKLE_PAL);
    const starLayer = new Container();
    for (let i = 0; i < 16; i++) {
      const s = new Sprite(sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.scale.set(0.35 + Math.random() * 0.3);
      starLayer.addChild(s);
      this.stars.push({ s, phase: Math.random() * 10, speed: 0.6 + Math.random() * 1.4 });
    }
    const px = pixelTexture();
    const snowLayer = new Container();
    for (let i = 0; i < 80; i++) {
      const s = new Sprite(px);
      const big = Math.random() < 0.25;
      s.width = s.height = big ? 2 : 1;
      s.alpha = big ? 0.9 : 0.5 + Math.random() * 0.4;
      snowLayer.addChild(s);
      this.snow.push({ s, vy: big ? 14 + Math.random() * 6 : 7 + Math.random() * 6, vx: Math.random() * 4 - 2, phase: Math.random() * 10 });
    }
    this.world.addChild(this.sky, this.moonGlow, starLayer, this.houseGlow, this.hills, snowLayer);
    this.app.stage.addChild(this.world);
    this.app.ticker.add(this.tick);

    this.resetWord(false);
    this.layout();

    const n = this.words.length;
    const legend = el('div', 'wd-legend', [
      legendRow('С', 'hit', 'буква на своём месте'),
      legendRow('Н', 'near', 'есть в слове, но в другом месте'),
      legendRow('Е', 'miss', 'такой буквы нет'),
    ]);
    this.showMessage(
      [
        el('p', '', [
          `Пингвин: «Позвольте-с, коллега, экзамен!» Он загадал ${n > 1 ? `${count(n)} ${plural(n, 'новогоднее слово', 'новогодних слова', 'новогодних слов')}` : 'новогоднее слово'} из пяти букв. ` +
            `Угадай ${n > 1 ? 'каждое' : 'его'} за шесть попыток! Пиши любое слово — буквы подскажут, а я подсказок не даю-с:`,
        ]),
        legend,
      ],
      'Начать!',
      () => {
        this.mode = 'input';
        this.updateCursor();
      },
    );
  }

  // ---------- ввод ----------

  private onKey(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Escape') {
      this.finish(false);
      return;
    }
    if (this.msg.classList.contains('show')) {
      if ((e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') && this.msgAction) {
        e.preventDefault();
        this.msgAction();
      }
      return;
    }
    const id =
      e.code === 'Enter' || e.code === 'NumpadEnter'
        ? '↵'
        : e.code === 'Backspace'
          ? '⌫'
          : /^[а-яё]$/i.test(e.key)
            ? norm(e.key)
            : LATIN[e.code];
    if (!id) return;
    e.preventDefault();
    this.input(id);
    const k = this.keys.get(id);
    if (k) {
      k.classList.add('press');
      setTimeout(() => k.classList.remove('press'), 110);
    }
  }

  private input(key: string): void {
    if (this.mode !== 'input') return;
    if (key === '↵') {
      void this.submit();
      return;
    }
    if (key === '⌫') {
      if (!this.guess.length) return;
      this.guess = this.guess.slice(0, -1);
      const cell = this.cells[this.row][this.guess.length];
      cell.letter.textContent = '';
      cell.node.classList.remove('filled', 'pop');
      sfx.key();
      this.updateCursor();
      return;
    }
    if (this.guess.length >= LEN) {
      this.bump(this.cells[this.row][LEN - 1].node);
      return;
    }
    const cell = this.cells[this.row][this.guess.length];
    this.guess += key;
    cell.letter.textContent = key;
    cell.node.classList.add('filled');
    this.bump(cell.node, 'pop');
    sfx.key();
    this.updateCursor();
  }

  /** Перезапустить CSS-анимацию на элементе. */
  private bump(node: HTMLElement, cls = 'pop'): void {
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
  }

  /** Золотая рамка у клеточки, куда встанет следующая буква. */
  private updateCursor(): void {
    for (const row of this.cells) for (const c of row) c.node.classList.remove('cursor');
    if (this.mode !== 'input' || this.guess.length >= LEN) return;
    this.cells[this.row][this.guess.length].node.classList.add('cursor');
  }

  private async submit(): Promise<void> {
    if (this.guess.length < LEN) {
      this.bump(this.rows[this.row], 'shake');
      sfx.nope();
      this.flashBanner(this.guess.length ? `Нужно ${LEN} букв` : 'Напиши слово');
      return;
    }
    this.mode = 'busy';
    this.updateCursor();
    const answer = this.words[this.wi];
    const guess = this.guess;
    const marks = score(guess, answer);
    const row = this.cells[this.row];

    // переворот плиток по очереди; цвет меняется, когда плитка встала ребром
    for (let i = 0; i < LEN; i++) {
      const c = row[i].node;
      c.classList.remove('pop');
      this.bump(c, 'flip');
      setTimeout(() => {
        if (this.closed) return;
        c.classList.remove('filled');
        c.classList.add(marks[i]);
        sfx.wordTile(marks[i], i);
      }, 250);
      await this.wait(i < LEN - 1 ? 280 : 520);
      if (this.closed) return;
    }
    marks.forEach((m, i) => this.markKey(guess[i], m));

    if (marks.every((m) => m === 'hit')) {
      await this.solved();
      return;
    }
    if (this.row === TRIES - 1) {
      await this.failed();
      return;
    }
    this.row++;
    this.guess = '';
    this.mode = 'input';
    this.updateCursor();
  }

  private markKey(letter: string, m: Mark): void {
    const was = this.keyMarks.get(letter);
    if (was && RANK[was] >= RANK[m]) return;
    this.keyMarks.set(letter, m);
    const k = this.keys.get(letter);
    if (!k) return;
    k.classList.remove('hit', 'near', 'miss');
    k.classList.add(m);
    this.bump(k, 'lit');
  }

  // ---------- угадала / не угадала ----------

  private async solved(): Promise<void> {
    const tries = this.row + 1;
    const row = this.cells[this.row];
    this.showBanner(PRAISE[this.row]);
    sfx.wordSolved();
    row.forEach((c, i) => {
      c.node.classList.remove('flip');
      this.bump(c.node, 'jump');
      setTimeout(() => !this.closed && this.tileBurst(c.node), 90 * i + 160);
    });
    this.dots[this.wi].classList.add('done');
    this.bump(this.dots[this.wi], 'lit');
    await this.wait(1500);
    if (this.closed) return;
    this.hideBanner();

    const last = this.wi === this.words.length - 1;
    const word = this.words[this.wi];
    if (!last) {
      const left = this.words.length - this.wi - 1;
      this.showMessage(
        [
          el('p', '', [
            `Угадала «${cap(word)}» ${tries === 1 ? 'с первой попытки!' : `за ${tries} ${plural(tries, 'попытку', 'попытки', 'попыток')}!`} ` +
              (left === 1 ? 'Осталось последнее слово.' : `Осталось ещё ${count(left)} ${plural(left, 'слово', 'слова', 'слов')}.`),
          ]),
        ],
        'Следующее слово',
        () => void this.nextWord(),
        true,
      );
      return;
    }

    this.mode = 'over';
    sfx.fanfare();
    this.fireworks();
    await this.wait(1400);
    if (this.closed) return;
    const n = this.words.length;
    this.showMessage(
      [
        el('p', '', [
          n > 1
            ? `Ура! Все ${count(n)} ${plural(n, 'слово отгадано', 'слова отгаданы', 'слов отгадано')}! Пингвин поправил очки: «Превосходно-с! Отлично в зачётку»`
            : 'Ура! Слово отгадано! Пингвин поправил очки: «Превосходно-с! Отлично в зачётку»',
        ]),
      ],
      this.replay ? 'Готово' : 'Забрать награду',
      () => this.finish(true),
      true,
    );
  }

  private async failed(): Promise<void> {
    sfx.lose();
    this.bump(this.rows[this.row], 'shake');
    await this.wait(900);
    if (this.closed) return;
    const word = this.words[this.wi];
    const tiles = el(
      'div',
      'wd-answer',
      [...word].map((ch, i) => {
        const t = el('span', 'wd-tile hit', [el('span', 'wd-letter', [ch])]);
        t.style.animationDelay = `${0.35 + i * 0.12}s`;
        return t;
      }),
    );
    this.showMessage(
      [el('p', '', ['Попытки кончились! Это было слово:']), tiles],
      'Начать это слово заново',
      () => void this.restartWord(),
      true,
    );
    // плитки слова переворачиваются в карточке по очереди
    [...word].forEach((_, i) => setTimeout(() => !this.closed && sfx.wordTile('hit', i), 350 + i * 120 + 250));
  }

  private async nextWord(): Promise<void> {
    await this.clearBoard();
    if (this.closed) return;
    this.wi++;
    this.resetWord(true);
  }

  private async restartWord(): Promise<void> {
    await this.clearBoard();
    if (this.closed) return;
    this.resetWord(true);
  }

  /** Плитки сдуваются снежным вихрем по очереди. */
  private async clearBoard(): Promise<void> {
    this.mode = 'busy';
    sfx.wordClear();
    for (let r = 0; r < TRIES; r++)
      this.cells[r].forEach((c, i) => {
        c.node.style.animationDelay = `${r * 40 + i * 30}ms`;
        this.bump(c.node, 'out');
      });
    for (const k of this.keys.values()) k.classList.remove('hit', 'near', 'miss');
    await this.wait((TRIES - 1) * 40 + LEN * 30 + 380);
  }

  private resetWord(animate: boolean): void {
    this.row = 0;
    this.guess = '';
    this.keyMarks.clear();
    for (const row of this.cells)
      for (const c of row) {
        c.letter.textContent = '';
        c.node.className = 'wd-tile';
        c.node.style.animationDelay = '';
      }
    if (animate)
      this.cells.forEach((row, r) =>
        row.forEach((c, i) => {
          c.node.style.animationDelay = `${r * 35 + i * 25}ms`;
          c.node.classList.add('in');
        }),
      );
    this.dots.forEach((d, i) => d.classList.toggle('now', i === this.wi));
    const n = this.words.length;
    this.stepEl.textContent = n > 1 ? `Слово ${this.wi + 1} из ${n}` : 'Угадай слово';
    if (animate) {
      this.mode = 'input';
      this.updateCursor();
    }
  }

  // ---------- праздничные брызги (HTML поверх плиток) ----------

  /** Искорки и конфетти из угаданной плитки. */
  private tileBurst(node: HTMLElement): void {
    const r = node.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    for (let i = 0; i < 3; i++)
      this.spark(r.left + Math.random() * r.width, r.top + Math.random() * r.height, i % 2 ? 'white' : 'gold', i * 0.08);
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const v = 140 + Math.random() * 160;
      this.confetti(cx, cy - r.height * 0.3, Math.cos(a) * v, Math.sin(a) * v, CONFETTI[Math.floor(Math.random() * CONFETTI.length)]);
    }
  }

  /** Салют: залпы над полем в разных местах. */
  private fireworks(): void {
    const w = window.innerWidth;
    const b = this.boardEl.getBoundingClientRect();
    for (let k = 0; k < 6; k++) {
      setTimeout(() => {
        if (this.closed) return;
        sfx.firework();
        const x = w * (0.18 + Math.random() * 0.64);
        const y = b.top + b.height * (0.08 + Math.random() * 0.45);
        const color = CONFETTI[k % CONFETTI.length];
        this.spark(x, y, 'white', 0, 2.2);
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * Math.PI * 2 + Math.random() * 0.1;
          const v = 110 + Math.random() * 70;
          this.confetti(x, y, Math.cos(a) * v, Math.sin(a) * v, i % 4 ? color : '#ffffff', 120, 1.3, 5);
        }
      }, k * 330);
    }
  }

  private spark(x: number, y: number, kind: 'white' | 'gold', delay = 0, size = 1): void {
    const n = el('img', 'wd-bit');
    n.src = this.sparkUrl[kind];
    this.addBit({ n, x, y, vx: 0, vy: -30, g: 0, rot: 0, spin: 2, life: -delay, max: 0.75, size, pulse: true });
  }

  private confetti(x: number, y: number, vx: number, vy: number, color: string, g = 520, max = 1.4, px = 0): void {
    const n = el('i', 'wd-bit wd-confetti');
    const s = px || (Math.random() < 0.5 ? 8 : 6);
    n.style.width = `${s}px`;
    n.style.height = `${px ? s : Math.random() < 0.5 ? 4 : 6}px`;
    n.style.background = color;
    this.addBit({ n, x, y, vx, vy, g, rot: Math.random() * 6, spin: px ? 0 : (Math.random() - 0.5) * 14, life: 0, max: max * (0.8 + Math.random() * 0.4), size: 1, pulse: false });
  }

  private addBit(b: Bit): void {
    b.n.style.opacity = '0';
    this.fxEl.appendChild(b.n);
    this.bits.push(b);
  }

  // ---------- раскладка и кадр ----------

  private layout(): void {
    if (this.closed) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    // клавиши: повыше на высоких экранах, пониже на маленьких
    const keyH = Math.round(Math.max(40, Math.min(56, H * 0.064)));
    this.root.style.setProperty('--key-h', `${keyH}px`);
    const hudBottom = this.root.querySelector('.game-hud')!.getBoundingClientRect().bottom + 10;
    const kbTop = this.kb.getBoundingClientRect().top - 12;
    const availH = Math.max(120, kbTop - hudBottom);
    const availW = Math.min(W - 28, 420);
    const gap = Math.round(Math.max(6, Math.min(10, W * 0.022)));
    const tile = Math.floor(Math.min((availW - gap * (LEN - 1)) / LEN, (availH - gap * (TRIES - 1)) / TRIES, 70));
    this.root.style.setProperty('--tile', `${tile}px`);
    this.root.style.setProperty('--gap', `${gap}px`);
    this.main.style.top = `${hudBottom}px`;
    this.main.style.height = `${availH}px`;

    // фон в пикселях Pixi
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    this.scale = Math.max(2, Math.round(sw / 130));
    this.gw = Math.ceil(sw / this.scale);
    this.gh = Math.ceil(sh / this.scale);
    this.world.scale.set(this.scale);
    // луна — между шапкой и полем, если там есть место, иначе выглядывает из-за поля левее крестика
    const b = this.boardEl.getBoundingClientRect();
    const moonX = this.gw - 40;
    const moonY = Math.max(14, Math.min(Math.round(hudBottom / this.scale) + 6, Math.round(b.top / this.scale) - 12));
    setTex(this.sky, skyTexture(this.gw, this.gh, moonX, moonY));
    this.moonGlow.position.set(moonX, moonY);
    const hillsH = Math.max(40, Math.round(this.gh - kbTop / this.scale + 34));
    setTex(this.hills, hillsTexture(this.gw, hillsH));
    this.hills.position.set(0, this.gh - hillsH);
    this.houseGlow.position.set((b.left + b.width / 2) / this.scale, (b.top + b.height / 2) / this.scale);
    this.houseGlow.width = (b.width / this.scale) * 2.2;
    this.houseGlow.height = (b.height / this.scale) * 1.5;
    for (const st of this.stars) st.s.position.set(Math.random() * this.gw, Math.random() * this.gh * 0.5);
    for (const f of this.snow) f.s.position.set(Math.random() * this.gw, Math.random() * this.gh);
  }

  private update(tk: Ticker): void {
    const dt = Math.min(tk.deltaMS / 1000, 0.05);
    this.time += dt;

    this.houseGlow.alpha = 0.13 + 0.04 * Math.sin(this.time * 1.7) + 0.02 * Math.sin(this.time * 5.3);
    for (const st of this.stars) st.s.alpha = Math.max(0, Math.sin(this.time * st.speed + st.phase)) * 0.9;
    for (const f of this.snow) {
      f.s.y += f.vy * dt;
      f.s.x += (f.vx + Math.sin(this.time * 0.8 + f.phase) * 3) * dt;
      if (f.s.y > this.gh) {
        f.s.y = -2;
        f.s.x = Math.random() * this.gw;
      }
      if (f.s.x < -2) f.s.x = this.gw;
      if (f.s.x > this.gw + 2) f.s.x = 0;
    }

    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.life += dt;
      if (b.life < 0) continue;
      const k = b.life / b.max;
      b.vy += b.g * dt;
      b.vx *= 1 - Math.min(1, dt * 1.6);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
      const s = b.pulse ? b.size * (0.2 + 0.9 * Math.sin(Math.PI * Math.min(k, 1))) : b.size;
      b.n.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px) translate(-50%, -50%) rotate(${b.rot.toFixed(2)}rad) scale(${s.toFixed(3)})`;
      b.n.style.opacity = b.pulse ? '1' : String(Math.max(0, 1 - k * k));
      if (k >= 1) {
        b.n.remove();
        this.bits.splice(i, 1);
      }
    }
  }

  // ---------- HTML ----------

  private showBanner(text: string): void {
    clearTimeout(this.bannerTimer);
    this.banner.textContent = text;
    this.banner.classList.add('show');
  }

  private hideBanner(): void {
    this.banner.classList.remove('show');
  }

  private flashBanner(text: string): void {
    this.showBanner(text);
    this.bannerTimer = window.setTimeout(() => this.hideBanner(), 1300);
  }

  /** low — карточка внизу поверх клавиатуры, без затемнения: поле видно. */
  private showMessage(content: HTMLElement[], button: string, onClick: () => void, low = false): void {
    this.msg.classList.toggle('low', low);
    const btn = el('button', 'btn', [button]);
    const go = () => {
      if (!this.msgAction) return;
      this.msgAction = null;
      this.msg.classList.remove('show');
      onClick();
    };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      go();
    });
    this.msgAction = go;
    this.msg.replaceChildren(el('div', 'pixel-card', [...content, btn]));
    this.msg.classList.add('show');
  }

  /** Пауза, которая просто не кончается, если игру закрыли. */
  private wait(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  private finish(won: boolean): void {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('resize', this.resizeHandler);
    clearTimeout(this.bannerTimer);
    this.root.classList.add('closing');
    setTimeout(() => {
      this.app.ticker.remove(this.tick);
      this.world.destroy({ children: true });
      this.root.remove();
      this.done(won);
    }, 250);
  }
}

function legendRow(ch: string, mark: Mark, text: string): HTMLElement {
  return el('div', 'wd-legend-row', [el('span', `wd-tile ${mark}`, [el('span', 'wd-letter', [ch])]), el('span', '', [text])]);
}

/** Поменять текстуру спрайта, освободив старую (она у каждого спрайта своя). */
function setTex(s: Sprite, t: Texture): void {
  const old = s.texture;
  s.texture = t;
  if (old && old !== Texture.EMPTY && old !== Texture.WHITE) old.destroy(true);
}

/** 3 → «три» (до пяти — словом, дальше цифрами). */
function count(n: number): string {
  return ['ноль', 'одно', 'два', 'три', 'четыре', 'пять'][n] ?? String(n);
}

/** ШАРИК → Шарик. */
function cap(w: string): string {
  return w[0] + w.slice(1).toLowerCase();
}

/** 1 слово, 2 слова, 5 слов. */
function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
