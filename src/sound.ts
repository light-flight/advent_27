// Звуковые эффекты: 8-битный синтез прямо в браузере, без аудиофайлов.
// iPhone пускает звук только после первого касания, поэтому AudioContext
// создаём и «будим» на жестах.

const KEY = 'advent27:sound';

let ctx: AudioContext | null = null;
let master: GainNode;
let noiseBuf: AudioBuffer;
let enabled = localStorage.getItem(KEY) !== 'off';
let usingMicrophone = false;

/** На iPhone playback использует громкость медиа даже при выключенном звонке. */
function syncAudioSession(): void {
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (!session) return;
    const type = usingMicrophone ? 'play-and-record' : enabled && !document.hidden ? 'playback' : 'auto';
    if (session.type !== type) session.type = type;
  } catch {
    // При неполной поддержке Audio Session API оставляем штатный Web Audio.
  }
}

export function setMicrophoneActive(active: boolean): void {
  usingMicrophone = active;
  syncAudioSession();
}

export function soundEnabled(): boolean {
  return enabled;
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
  localStorage.setItem(KEY, on ? 'on' : 'off');
  syncAudioSession();
  if (ctx) master.gain.setTargetAtTime(on ? 0.6 : 0, ctx.currentTime, 0.02);
}

/** Подписаться на жесты, чтобы разбудить звук, как только iPhone разрешит. */
export function initSound(): void {
  syncAudioSession();
  const wake = () => {
    if (enabled && !document.hidden) audio();
  };
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'])
    window.addEventListener(ev, wake, { capture: true, passive: true });
  // свернули приложение — звук на паузу; вернулась — разбудит первый же тап
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx?.suspend();
    syncAudioSession();
  });
}

function audio(): AudioContext | null {
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = enabled ? 0.6 : 0;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running' && !document.hidden) void ctx.resume();
  return ctx;
}

/**
 * Контекст, если звук включён. Самый первый звук может прийти, пока контекст
 * ещё просыпается (resume асинхронный) — он прозвучит, как только тот проснётся.
 */
function live(): AudioContext | null {
  if (!enabled) return null;
  const c = audio();
  return c && c.state !== 'closed' ? c : null;
}

/** Огибающая: быстрый вход и затухание до тишины к концу. */
function envelope(c: AudioContext, t: number, dur: number, vol: number, attack = 0.005): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(master);
  return g;
}

type Tone = { f: number; to?: number; dur: number; type?: OscillatorType; vol?: number; at?: number; attack?: number };

function tone({ f, to, dur, type = 'square', vol = 0.1, at = 0, attack }: Tone): void {
  const c = live();
  if (!c) return;
  const t = c.currentTime + at;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  osc.connect(envelope(c, t, dur, vol, attack));
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

type Noise = { dur: number; vol?: number; at?: number; filter?: BiquadFilterType; f?: number; to?: number; q?: number; attack?: number };

function noise({ dur, vol = 0.1, at = 0, filter = 'bandpass', f = 2000, to, q = 1, attack }: Noise): void {
  const c = live();
  if (!c) return;
  const t = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const biq = c.createBiquadFilter();
  biq.type = filter;
  biq.Q.value = q;
  biq.frequency.setValueAtTime(f, t);
  if (to) biq.frequency.exponentialRampToValueAtTime(to, t + dur);
  src.connect(biq).connect(envelope(c, t, dur, vol, attack));
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

// ноты
const N = { C5: 523, E5: 659, G5: 784, C6: 1047, E6: 1319, G6: 1568, C7: 2093 };

export const sfx = {
  /** Нажатие кнопки — бубенчик с саней: два быстрых «дзинь», будто его тряхнули. */
  click() {
    const base = 2100 + Math.random() * 250;
    for (const [at, v] of [
      [0, 1],
      [0.045, 0.55],
    ]) {
      // у бубенчика обертоны негармоничные — поэтому он звенит, а не пищит
      tone({ f: base, dur: 0.22, vol: 0.035 * v, type: 'sine', at, attack: 0.001 });
      tone({ f: base * 1.47, dur: 0.14, vol: 0.02 * v, type: 'sine', at, attack: 0.001 });
      tone({ f: base * 2.32, dur: 0.08, vol: 0.012 * v, type: 'sine', at, attack: 0.001 });
      noise({ dur: 0.025, vol: 0.025 * v, at, filter: 'highpass', f: 6000 });
    }
  },

  /** Буква в коде — щелчок клавиши. */
  key() {
    tone({ f: 700 + Math.random() * 300, dur: 0.03, vol: 0.06 });
    noise({ dur: 0.02, vol: 0.05, filter: 'highpass', f: 3000 });
  },

  /** Неверный код. */
  buzz() {
    for (const at of [0, 0.13]) {
      tone({ f: 110, dur: 0.11, vol: 0.09, at });
      tone({ f: 117, dur: 0.11, vol: 0.09, at, type: 'sawtooth' });
    }
  },

  /** Верный код — радостный перелив. */
  chime() {
    [N.C6, N.E6, N.G6].forEach((f, i) => tone({ f, dur: 0.12, vol: 0.07, at: i * 0.07 }));
    tone({ f: N.C7, dur: 0.6, vol: 0.07, at: 0.21 });
    tone({ f: N.C6, dur: 0.6, vol: 0.08, at: 0.21, type: 'triangle' });
  },

  /** Окошко ещё закрыто или там пока никто не живёт — тук-тук-тук. */
  knock() {
    // стук костяшками по дереву: щелчок удара + короткий глухой отзвук доски, без «пиу» по тону.
    // Отзвук чуть выше настоящего — динамик телефона басы почти не играет.
    [0, 0.22, 0.44].forEach((at, i) => {
      const v = i === 0 ? 1 : 0.85;
      noise({ dur: 0.012, vol: 0.45 * v, at, filter: 'bandpass', f: 2500, q: 1.5, attack: 0.0005 });
      noise({ dur: 0.06, vol: 0.5 * v, at, filter: 'bandpass', f: 850, q: 5, attack: 0.001 });
      tone({ f: 230, dur: 0.07, vol: 0.45 * v, type: 'sine', at, attack: 0.001 });
      tone({ f: 470, dur: 0.045, vol: 0.2 * v, type: 'sine', at, attack: 0.001 });
    });
  },

  /** Окошко открывается — волшебный перелив вверх, как у музыкальной шкатулки, с искрами. */
  open() {
    const notes = [N.C6, 1175, N.E6, N.G6, 1760, N.C7, 2637];
    notes.forEach((f, i) => {
      const at = i * 0.05;
      tone({ f, dur: 0.6, vol: 0.035 - i * 0.003, type: 'sine', at, attack: 0.002 });
      tone({ f: f * 2, dur: 0.15, vol: 0.008, type: 'triangle', at, attack: 0.002 });
    });
    // мерцающая «пыльца» сверху
    noise({ dur: 0.7, vol: 0.012, at: 0.05, filter: 'bandpass', f: 7000, to: 10000, q: 2, attack: 0.25 });
  },

  /** Награда — колокольчик «дзынь-дзынь». */
  bell() {
    for (const [at, f] of [
      [0, N.E6],
      [0.18, N.G6],
    ]) {
      tone({ f, dur: 1.2, vol: 0.08, at, type: 'sine', attack: 0.002 });
      tone({ f: f * 2.76, dur: 0.5, vol: 0.03, at, type: 'sine', attack: 0.002 });
      tone({ f: f * 5.4, dur: 0.2, vol: 0.015, at, type: 'sine', attack: 0.002 });
      tone({ f: f * 2, dur: 0.08, vol: 0.03, at });
    }
  },

  /** Мешок открылся — шуршание. */
  rustle() {
    for (let i = 0; i < 5; i++) noise({ dur: 0.07 + Math.random() * 0.05, vol: 0.07, at: i * 0.06 + Math.random() * 0.03, f: 2500 + Math.random() * 2000, q: 0.8 });
  },

  /** Корешок оторвали — треск бумаги. */
  rip() {
    for (let i = 0; i < 14; i++) noise({ dur: 0.025, vol: 0.04 + i * 0.006, at: i * 0.022 + Math.random() * 0.01, filter: 'highpass', f: 1800 + Math.random() * 1500 });
    noise({ dur: 0.12, vol: 0.12, at: 0.32, f: 2500, q: 0.6 });
  },

  /** Штамп «Использован» прихлопнули — глухое «бух» печати о бумагу. */
  stamp() {
    // штамп падает с размаха (анимация 0,45 с), удар — примерно на 0,15 с
    const at = 0.15;
    tone({ f: 150, to: 70, dur: 0.12, vol: 0.4, type: 'sine', at, attack: 0.001 });
    noise({ dur: 0.07, vol: 0.3, at, filter: 'lowpass', f: 1500, attack: 0.001 });
    noise({ dur: 0.02, vol: 0.15, at, filter: 'bandpass', f: 3000, attack: 0.001 });
  },

  /** Прыжок — «пью» вверх. */
  jump() {
    tone({ f: 300, to: 620, dur: 0.12, vol: 0.07 });
  },

  /** Палец держат — прыжок тянется выше. */
  jumpHigh() {
    tone({ f: 620, to: 1250, dur: 0.22, vol: 0.06, type: 'triangle' });
  },

  /** Столкновение — «бум». */
  hit() {
    tone({ f: 150, to: 45, dur: 0.3, vol: 0.35, type: 'triangle' });
    noise({ dur: 0.25, vol: 0.25, filter: 'lowpass', f: 1200, to: 200 });
  },

  /** Падение в обрыв — свист вниз. */
  fall() {
    tone({ f: 1100, to: 140, dur: 0.6, vol: 0.06 });
    tone({ f: 1108, to: 142, dur: 0.6, vol: 0.04, type: 'triangle' });
    tone({ f: 110, to: 50, dur: 0.2, vol: 0.25, at: 0.58, type: 'triangle' });
  },

  /** Доехали — маленькие фанфары. */
  fanfare() {
    [N.G5, N.C6, N.E6, N.G6].forEach((f, i) => tone({ f, dur: 0.1, vol: 0.07, at: i * 0.11 }));
    tone({ f: N.C7, dur: 0.7, vol: 0.07, at: 0.44 });
    tone({ f: N.E6, dur: 0.7, vol: 0.05, at: 0.44 });
    tone({ f: N.C5, dur: 0.7, vol: 0.1, at: 0.44, type: 'triangle' });
  },

  /** Лабиринт: снежок ткнулся в сугроб — хруст снега. k — сила удара 0..1. */
  crunch(k = 0.5) {
    const v = 0.04 + k * 0.18;
    noise({ dur: 0.08, vol: v, filter: 'bandpass', f: 1300 + Math.random() * 500, q: 0.9, attack: 0.002 });
    noise({ dur: 0.05, vol: v * 0.7, at: 0.035, filter: 'bandpass', f: 2600 + Math.random() * 600, q: 1.2, attack: 0.002 });
    noise({ dur: 0.04, vol: v * 0.5, at: 0.07, filter: 'bandpass', f: 1900, q: 1.2, attack: 0.002 });
    tone({ f: 110, to: 60, dur: 0.09, vol: v * 0.6, type: 'triangle', attack: 0.002 });
  },

  /** Лабиринт: подобрали звёздочку — звон, каждая следующая выше. */
  starChime(i = 0) {
    const notes = [N.C6, 1175, N.E6, N.G6, 1760, N.C7, 2349, 2637];
    const f = notes[Math.min(i, notes.length - 1)];
    tone({ f, dur: 0.55, vol: 0.06, type: 'sine', attack: 0.002 });
    tone({ f: f * 1.5, dur: 0.45, vol: 0.035, type: 'sine', at: 0.06, attack: 0.002 });
    tone({ f: f * 2, dur: 0.35, vol: 0.03, type: 'sine', at: 0.12, attack: 0.002 });
    tone({ f: f * 4.2, dur: 0.12, vol: 0.008, type: 'sine', attack: 0.001 });
  },

  /** Лабиринт: дверь домика заперта — глухой стук и «бум-бум» вниз. */
  locked() {
    tone({ f: 330, to: 300, dur: 0.12, vol: 0.06, type: 'square' });
    tone({ f: 247, to: 220, dur: 0.18, vol: 0.06, type: 'square', at: 0.13 });
  },

  /** Прихлопнули комара — сочный «шлёп» ладошкой. */
  slap() {
    noise({ dur: 0.05, vol: 0.4, filter: 'bandpass', f: 1800, q: 0.7, attack: 0.001 });
    noise({ dur: 0.09, vol: 0.25, filter: 'lowpass', f: 900, attack: 0.001 });
    tone({ f: 220, to: 90, dur: 0.08, vol: 0.2, type: 'triangle', attack: 0.001 });
  },

  /** Мимо — свист воздуха. */
  whiff() {
    noise({ dur: 0.13, vol: 0.06, filter: 'bandpass', f: 900, to: 2800, q: 1.5, attack: 0.03 });
  },

  /** Комар укусил: писклявое «ой» и сонное ворчание медвежонка. */
  bite() {
    tone({ f: 1400, to: 2100, dur: 0.06, vol: 0.04, type: 'square' });
    tone({ f: 150, to: 120, dur: 0.35, vol: 0.07, type: 'sawtooth', at: 0.08, attack: 0.04 });
    tone({ f: 157, to: 112, dur: 0.35, vol: 0.05, type: 'triangle', at: 0.08, attack: 0.04 });
  },

  /** Храп на выдохе — мягкое «хр-р-р». */
  snore() {
    for (let i = 0; i < 7; i++) noise({ dur: 0.09, vol: 0.022, at: i * 0.075, filter: 'bandpass', f: 380 + i * 15, q: 2.5, attack: 0.02 });
    noise({ dur: 0.5, vol: 0.008, at: 0.55, filter: 'highpass', f: 2500, attack: 0.2 });
  },

  /**
   * Пасхалка с ёлкой: перелив челесты вверх в такт огонькам (пентатоника — всё созвучно),
   * под ним тянется тихий аккорд, а когда вспыхивает звезда — волшебный аккорд, колокольчики и шелест искр.
   * spiral — сколько длится перелив, star — когда вспыхивает звезда (секунды).
   */
  treeMagic(spiral: number, star: number) {
    const notes = [392, 440, 523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093];
    notes.forEach((f, i) => {
      const at = (i / (notes.length - 1)) * spiral;
      for (const [echo, v] of [
        [0, 1],
        [0.14, 0.35],
      ]) {
        tone({ f, dur: 0.9, vol: 0.05 * v, type: 'sine', at: at + echo, attack: 0.003 });
        tone({ f: f * 4, dur: 0.22, vol: 0.01 * v, type: 'sine', at: at + echo, attack: 0.002 });
      }
    });
    // тихая подложка: до-мажор тянется, пока огоньки бегут вверх
    for (const f of [262, 330, 392]) tone({ f, dur: star + 0.4, vol: 0.022, type: 'triangle', attack: 0.9 });
    // звезда: Cmaj9 разливается, колокольчики на каждую вспышку
    for (const f of [262, 523, 659, 784, 988, 1175]) tone({ f, dur: 2.6, vol: f < 300 ? 0.05 : 0.028, type: 'sine', at: star, attack: 0.02 });
    [2093, 2637, 3136].forEach((f, i) => {
      const at = star + i * 0.25;
      tone({ f, dur: 1.2, vol: 0.03, type: 'sine', at, attack: 0.002 });
      tone({ f: f * 2.76, dur: 0.4, vol: 0.008, type: 'sine', at, attack: 0.002 });
    });
    noise({ dur: 1.8, vol: 0.014, at: star, filter: 'bandpass', f: 7000, to: 11000, q: 2, attack: 0.15 });
  },

  /** Бубенцы на упряжке: несколько колокольчиков вразнобой. v — сила тряски 0..1. */
  jingle(v = 1) {
    for (let i = 0; i < 3; i++) {
      const base = 2300 + Math.random() * 900;
      const at = i * 0.04 + Math.random() * 0.03;
      const k = (0.5 + v * 0.5) * (1 - i * 0.2);
      tone({ f: base, dur: 0.18, vol: 0.018 * k, type: 'sine', at, attack: 0.001 });
      tone({ f: base * 1.47, dur: 0.1, vol: 0.01 * k, type: 'sine', at, attack: 0.001 });
      noise({ dur: 0.02, vol: 0.012 * k, at, filter: 'highpass', f: 6500 });
    }
  },

  /** Ворона каркает: два хриплых «кар». */
  caw() {
    for (const at of [0, 0.22]) {
      tone({ f: 520, to: 360, dur: 0.16, vol: 0.05, type: 'sawtooth', at, attack: 0.01 });
      noise({ dur: 0.15, vol: 0.05, at, filter: 'bandpass', f: 1300, to: 900, q: 2, attack: 0.01 });
    }
  },

  /** Сани врезались в тучу или ёлку — мягкий снежный «пуф». */
  poof() {
    noise({ dur: 0.35, vol: 0.22, filter: 'lowpass', f: 2400, to: 300, attack: 0.002 });
    tone({ f: 180, to: 60, dur: 0.25, vol: 0.25, type: 'triangle' });
  },

  /** «Три в ряд»: кристаллы поменялись местами — лёгкий стеклянный щелчок. */
  swap() {
    tone({ f: 1400, to: 1900, dur: 0.06, vol: 0.03, type: 'sine', attack: 0.002 });
    noise({ dur: 0.05, vol: 0.03, filter: 'bandpass', f: 4000, q: 1.5 });
  },

  /** Обмен ничего не собрал — кристаллы возвращаются: глухое «тук-тук». */
  nope() {
    for (const at of [0, 0.09]) tone({ f: 260, to: 190, dur: 0.07, vol: 0.09, type: 'triangle', at, attack: 0.001 });
  },

  /** Кристаллы лопнули — стеклянный звон с хрустом; в каскаде каждая волна звучит выше. */
  shatter(chain: number) {
    const scale = [1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637];
    const f = scale[Math.min(chain - 1, scale.length - 1)];
    tone({ f, dur: 0.55, vol: 0.05, type: 'sine', attack: 0.002 });
    tone({ f: f * 1.5, dur: 0.4, vol: 0.025, type: 'sine', at: 0.05, attack: 0.002 });
    tone({ f: f * 2.76, dur: 0.2, vol: 0.012, type: 'sine', attack: 0.001 });
    noise({ dur: 0.1, vol: 0.05, filter: 'highpass', f: 5000, attack: 0.001 });
    for (let i = 0; i < 4; i++)
      noise({ dur: 0.02, vol: 0.035, at: 0.02 + i * 0.035 + Math.random() * 0.02, filter: 'bandpass', f: 5000 + Math.random() * 4000, q: 3 });
  },

  /** Кристаллик долетел до своей цели — крошечный «тинь». */
  collect() {
    tone({ f: 2300 + Math.random() * 400, dur: 0.07, vol: 0.025, type: 'sine', attack: 0.001 });
  },

  /** Цвет собран целиком — колокольчики вверх. */
  goal() {
    [N.E6, N.G6, N.C7].forEach((f, i) => {
      tone({ f, dur: 0.35, vol: 0.05, type: 'sine', at: i * 0.07, attack: 0.002 });
      tone({ f: f * 2.76, dur: 0.15, vol: 0.012, type: 'sine', at: i * 0.07, attack: 0.002 });
    });
  },

  /** Ходов нет, кристаллы перемешиваются — перелив вниз и обратно вверх. */
  shuffle() {
    const notes = [2093, 1760, 1568, 1319, 1047, 1319, 1568, 1760, 2093];
    notes.forEach((f, i) => tone({ f, dur: 0.18, vol: 0.03, type: 'sine', at: i * 0.08, attack: 0.002 }));
    noise({ dur: 0.8, vol: 0.015, filter: 'bandpass', f: 6000, to: 9000, q: 2, attack: 0.2 });
  },

  /** Кристаллы приземлились — мягкий стук. */
  land() {
    tone({ f: 420, to: 300, dur: 0.05, vol: 0.025, type: 'triangle', attack: 0.001 });
  },

  /** «Найди пары»: карточка переворачивается — бумажный шорох и мягкий щелчок, когда ложится. */
  cardFlip() {
    noise({ dur: 0.1, vol: 0.05, filter: 'bandpass', f: 1600, to: 4200, q: 1.1, attack: 0.012 });
    tone({ f: 820 + Math.random() * 120, to: 1250, dur: 0.035, vol: 0.022, type: 'triangle', at: 0.09, attack: 0.001 });
    noise({ dur: 0.025, vol: 0.03, at: 0.09, filter: 'highpass', f: 3500 });
  },

  /** Раздача: карточка шлёпается на сукно. */
  cardDeal() {
    noise({ dur: 0.045, vol: 0.045, filter: 'bandpass', f: 2200 + Math.random() * 700, q: 0.9, attack: 0.002 });
    tone({ f: 300, to: 200, dur: 0.04, vol: 0.02, type: 'triangle', attack: 0.001 });
  },

  /** Пара совпала — колокольчики мажорным арпеджио; с каждой парой подряд звучат выше. */
  cardMatch(streak = 1) {
    const base = [784, 880, 1047, 1175, 1319, 1568][Math.min(streak - 1, 5)];
    [1, 1.26, 1.5, 2].forEach((m, i) => {
      const f = base * m;
      tone({ f, dur: 0.45, vol: 0.045, type: 'sine', at: i * 0.06, attack: 0.002 });
      tone({ f: f * 2.76, dur: 0.14, vol: 0.01, type: 'sine', at: i * 0.06, attack: 0.001 });
    });
    noise({ dur: 0.6, vol: 0.014, at: 0.12, filter: 'bandpass', f: 7000, to: 10500, q: 2, attack: 0.08 });
  },

  /** Не пара — мягкое «у-у» вниз. */
  cardMiss() {
    tone({ f: 392, to: 370, dur: 0.12, vol: 0.06, type: 'triangle', attack: 0.004 });
    tone({ f: 311, to: 285, dur: 0.22, vol: 0.06, type: 'triangle', at: 0.13, attack: 0.004 });
  },

  /**
   * «Повтори мелодию»: колокольчик на ёлке поёт ноту f (Гц). Чистый тон с октавой и лёгким
   * биением — звенит и тянется; сверху негармоничный «дзинь» удара. v — громкость 0…1.
   */
  handbell(f: number, v = 1) {
    tone({ f, dur: 1.5, vol: 0.07 * v, type: 'sine', attack: 0.002 });
    tone({ f: f * 1.004, dur: 1.1, vol: 0.025 * v, type: 'sine', attack: 0.002 });
    tone({ f: f * 2, dur: 0.8, vol: 0.03 * v, type: 'sine', attack: 0.002 });
    tone({ f: f * 3.01, dur: 0.35, vol: 0.012 * v, type: 'sine', attack: 0.001 });
    tone({ f: f * 4.2, dur: 0.14, vol: 0.01 * v, type: 'sine', attack: 0.001 });
    tone({ f: f * 2, dur: 0.05, vol: 0.012 * v, type: 'triangle', attack: 0.001 });
    noise({ dur: 0.02, vol: 0.012 * v, filter: 'highpass', f: 7000 });
  },

  /** Не тот колокольчик — глухое «тюнк», как по колокольчику ладошкой. */
  bellMiss() {
    tone({ f: 240, to: 170, dur: 0.16, vol: 0.12, type: 'triangle', attack: 0.002 });
    tone({ f: 253, to: 180, dur: 0.16, vol: 0.05, type: 'square', attack: 0.002 });
    noise({ dur: 0.06, vol: 0.06, filter: 'lowpass', f: 900, attack: 0.002 });
  },

  /** Аккомпанемент: щипок баса (pizzicato) на ноте f. */
  pluck(f: number, v = 1) {
    tone({ f, dur: 0.32, vol: 0.1 * v, type: 'triangle', attack: 0.003 });
    tone({ f: f * 2, dur: 0.14, vol: 0.035 * v, type: 'sine', attack: 0.002 });
  },

  /** Аккомпанемент: мягкий аккорд из нот freqs длиной dur секунд. */
  pad(freqs: number[], dur: number, v = 1) {
    for (const f of freqs) {
      tone({ f, dur, vol: 0.016 * v, type: 'sine', attack: 0.04 });
      tone({ f: f * 2, dur: dur * 0.5, vol: 0.005 * v, type: 'triangle', attack: 0.03 });
    }
  },

  /** «Косынка»: карта легла в домик — колокольчик; чем старше карта, тем выше нота, король — с перезвоном. */
  cardHome(rank: number) {
    const scale = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637];
    const f = scale[Math.min(Math.max(rank, 1), 13) - 1];
    noise({ dur: 0.04, vol: 0.035, filter: 'bandpass', f: 2400, q: 0.9, attack: 0.002 });
    tone({ f, dur: 0.4, vol: 0.045, type: 'sine', at: 0.02, attack: 0.002 });
    tone({ f: f * 2.76, dur: 0.12, vol: 0.01, type: 'sine', at: 0.02, attack: 0.001 });
    if (rank === 13) [1.26, 1.5, 2].forEach((m, i) => tone({ f: f * m, dur: 0.45, vol: 0.035, type: 'sine', at: 0.09 + i * 0.07, attack: 0.002 }));
  },

  /** Колода кончилась — сброс переворачивается обратно: шуршащий веер карт. */
  deckRecycle() {
    noise({ dur: 0.35, vol: 0.05, filter: 'bandpass', f: 1800, to: 4200, q: 0.8, attack: 0.05 });
    for (let i = 0; i < 6; i++) noise({ dur: 0.025, vol: 0.03, at: 0.04 + i * 0.045, filter: 'bandpass', f: 2500 + Math.random() * 1500, q: 1.2 });
  },

  /** Салют: хлопок и потрескивание искр. */
  firework() {
    tone({ f: 150, to: 60, dur: 0.18, vol: 0.12, type: 'triangle', attack: 0.002 });
    noise({ dur: 0.25, vol: 0.08, filter: 'lowpass', f: 3000, to: 400, attack: 0.002 });
    for (let i = 0; i < 7; i++) noise({ dur: 0.02, vol: 0.025, at: 0.18 + i * 0.06 + Math.random() * 0.05, filter: 'highpass', f: 5000 + Math.random() * 3000 });
  },

  /** «Витраж»: взяли стёклышко — тонкий стеклянный «дзынь». */
  glassPick() {
    const f = 2400 + Math.random() * 200;
    tone({ f, dur: 0.12, vol: 0.03, type: 'sine', attack: 0.001 });
    tone({ f: f * 1.5, dur: 0.07, vol: 0.012, type: 'sine', attack: 0.001 });
  },

  /** Стёклышки поменялись местами — шорох и два стеклянных касания. */
  glassSwap() {
    noise({ dur: 0.16, vol: 0.025, filter: 'bandpass', f: 3000, to: 6000, q: 1.4, attack: 0.03 });
    tone({ f: 1760, dur: 0.1, vol: 0.025, type: 'sine', at: 0.17, attack: 0.001 });
    tone({ f: 2217, dur: 0.12, vol: 0.022, type: 'sine', at: 0.21, attack: 0.001 });
  },

  /** Стёклышко встало на место; k — какая доля уже на местах (0…1): чем больше, тем выше нота. */
  glassRight(k: number) {
    const scale = [1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637];
    const f = scale[Math.min(scale.length - 1, Math.floor(k * scale.length))];
    tone({ f, dur: 0.4, vol: 0.045, type: 'sine', at: 0.2, attack: 0.002 });
    tone({ f: f * 2, dur: 0.25, vol: 0.015, type: 'sine', at: 0.24, attack: 0.002 });
    tone({ f: f * 2.76, dur: 0.1, vol: 0.008, type: 'sine', at: 0.2, attack: 0.001 });
  },

  /** Витраж собран и загорается — перелив колокольчиков вверх с мерцанием. */
  glassShine() {
    [1047, 1319, 1568, 2093, 2637, 3136].forEach((f, i) => {
      tone({ f, dur: 0.6, vol: 0.04, type: 'sine', at: i * 0.07, attack: 0.003 });
      tone({ f: f * 2.76, dur: 0.15, vol: 0.008, type: 'sine', at: i * 0.07, attack: 0.001 });
    });
    tone({ f: 523, dur: 1.4, vol: 0.05, type: 'triangle', at: 0.05, attack: 0.05 });
    tone({ f: 784, dur: 1.4, vol: 0.03, type: 'triangle', at: 0.05, attack: 0.05 });
    noise({ dur: 1.2, vol: 0.016, at: 0.1, filter: 'bandpass', f: 7000, to: 11000, q: 2, attack: 0.15 });
  },

  /** «Снежная банка»: предмет отпустили — короткий «фьють» вниз. */
  jarDrop() {
    noise({ dur: 0.12, vol: 0.03, filter: 'bandpass', f: 3200, to: 1400, q: 1.3, attack: 0.01 });
    tone({ f: 900, to: 520, dur: 0.08, vol: 0.018, type: 'sine', attack: 0.004 });
  },

  /** Предмет стукнулся о дно или соседа: size 0…1 — чем крупнее, тем ниже; v 0…1 — сила удара. */
  jarLand(size: number, v: number) {
    const f = 340 - size * 220;
    tone({ f, to: f * 0.7, dur: 0.07 + size * 0.06, vol: 0.05 * v, type: 'triangle', attack: 0.001 });
    noise({ dur: 0.05 + size * 0.04, vol: 0.03 * v, filter: 'lowpass', f: 1800 - size * 900, attack: 0.001 });
  },

  /** Два одинаковых слиплись в предмет уровня lvl (1…7): мягкий «пуф» и звон, выше с каждым уровнем. */
  jarMerge(lvl: number) {
    const scale = [784, 880, 988, 1175, 1319, 1568, 1760, 2093];
    const f = scale[Math.min(lvl, scale.length - 1)];
    noise({ dur: 0.18, vol: 0.06, filter: 'lowpass', f: 2600, to: 500, attack: 0.002 });
    tone({ f: f / 4, to: f / 8, dur: 0.12, vol: 0.06, type: 'triangle', attack: 0.002 });
    tone({ f, dur: 0.35, vol: 0.04, type: 'sine', at: 0.03, attack: 0.002 });
    tone({ f: f * 1.5, dur: 0.28, vol: 0.022, type: 'sine', at: 0.08, attack: 0.002 });
    tone({ f: f * 2.76, dur: 0.1, vol: 0.008, type: 'sine', at: 0.03, attack: 0.001 });
    // колокольчик звенит по-настоящему, ёлка и подарок — с перезвоном
    if (lvl === 4) sfx.handbell(f / 2, 0.7);
    if (lvl >= 5) [1.26, 1.5, 2].forEach((m, i) => tone({ f: f * m, dur: 0.4, vol: 0.025, type: 'sine', at: 0.12 + i * 0.06, attack: 0.002 }));
  },

  /** Банка вот-вот переполнится — тревожное «тик». */
  jarWarn() {
    tone({ f: 1480, dur: 0.06, vol: 0.035, type: 'square', attack: 0.001 });
    tone({ f: 740, dur: 0.06, vol: 0.02, type: 'triangle', attack: 0.001 });
  },

  /**
   * «Угадай слово»: плитка перевернулась. Шорох переворота и нота: буква на месте — звонкий колокольчик
   * (с каждой плиткой выше), есть в слове — мягкий «динь», нет — глухой деревянный «тук».
   */
  wordTile(mark: 'hit' | 'near' | 'miss', i = 0) {
    noise({ dur: 0.06, vol: 0.025, filter: 'bandpass', f: 2200, to: 4200, q: 1.2, attack: 0.008 });
    if (mark === 'hit') {
      const f = [1047, 1175, 1319, 1568, 1760][Math.min(i, 4)];
      tone({ f, dur: 0.45, vol: 0.05, type: 'sine', attack: 0.002 });
      tone({ f: f * 2.76, dur: 0.12, vol: 0.012, type: 'sine', attack: 0.001 });
    } else if (mark === 'near') {
      const f = [784, 880, 988, 1047, 1175][Math.min(i, 4)];
      tone({ f, dur: 0.28, vol: 0.045, type: 'triangle', attack: 0.003 });
    } else {
      tone({ f: 240, to: 180, dur: 0.07, vol: 0.08, type: 'triangle', attack: 0.001 });
      noise({ dur: 0.03, vol: 0.03, filter: 'bandpass', f: 900, q: 3, attack: 0.001 });
    }
  },

  /** Слово угадано — колокольчики вверх и звон бубенцов. */
  wordSolved() {
    [1047, 1319, 1568, 2093].forEach((f, i) => {
      tone({ f, dur: 0.5, vol: 0.045, type: 'sine', at: 0.05 + i * 0.09, attack: 0.002 });
      tone({ f: f * 2.76, dur: 0.12, vol: 0.01, type: 'sine', at: 0.05 + i * 0.09, attack: 0.001 });
    });
    tone({ f: 523, dur: 0.9, vol: 0.05, type: 'triangle', at: 0.05, attack: 0.02 });
    for (let i = 0; i < 6; i++) noise({ dur: 0.04, vol: 0.02, at: 0.4 + i * 0.07, filter: 'highpass', f: 6000 + Math.random() * 2500 });
  },

  /** Поле сдуло снежным вихрем перед новым словом. */
  wordClear() {
    noise({ dur: 0.5, vol: 0.05, filter: 'bandpass', f: 900, to: 5000, q: 0.9, attack: 0.12 });
  },

  /** «Гирлянды»: взяли провод за лампочку — щелчок штекера. */
  plugPick() {
    tone({ f: 1900, to: 1300, dur: 0.035, vol: 0.03, type: 'square', attack: 0.001 });
    noise({ dur: 0.025, vol: 0.05, filter: 'highpass', f: 4500, attack: 0.001 });
  },

  /** Провод лёг на клетку — тихий «тик», чем длиннее гирлянда, тем выше; back — смотали назад, ниже и тише. */
  wireStep(len: number, back = false) {
    const scale = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093];
    const f = scale[Math.max(0, Math.min(Math.round(len), scale.length - 1))];
    tone({ f: back ? f * 0.75 : f, dur: 0.05, vol: back ? 0.016 : 0.026, type: 'triangle', attack: 0.002 });
    noise({ dur: 0.012, vol: 0.018, filter: 'highpass', f: 5500, attack: 0.001 });
  },

  /** Протянули поверх чужого провода — «чик» ножницами. */
  wireCut() {
    noise({ dur: 0.03, vol: 0.07, filter: 'highpass', f: 3800, attack: 0.001 });
    noise({ dur: 0.045, vol: 0.045, at: 0.045, filter: 'bandpass', f: 2600, q: 2, attack: 0.001 });
    tone({ f: 460, to: 280, dur: 0.07, vol: 0.03, type: 'triangle', at: 0.02 });
  },

  /** Гирлянда замкнулась — щелчок выключателя, тихое «ж-ж» тока и звонкий перелив; у каждого цвета своя нота. */
  garlandOn(i = 0) {
    const base = [784, 880, 988, 1047, 1175, 1319, 1480, 1568][i % 8];
    noise({ dur: 0.02, vol: 0.06, filter: 'highpass', f: 3000, attack: 0.001 });
    tone({ f: 120, dur: 0.16, vol: 0.012, type: 'sawtooth', at: 0.02, attack: 0.01 });
    [1, 1.25, 1.5, 2].forEach((m, k) => {
      tone({ f: base * m, dur: 0.35, vol: 0.04 - k * 0.006, type: 'sine', at: 0.03 + k * 0.05, attack: 0.002 });
      tone({ f: base * m * 2.76, dur: 0.08, vol: 0.006, type: 'sine', at: 0.03 + k * 0.05, attack: 0.001 });
    });
  },

  /** Гирлянду разорвали — лампочки гаснут: «пиу» вниз. */
  garlandOff() {
    tone({ f: 900, to: 320, dur: 0.14, vol: 0.028, type: 'triangle', attack: 0.002 });
  },

  /** Все гирлянды горят — перезвон колокольчиков вверх, тёплый аккорд и мерцающая пыльца. */
  garlandsShine() {
    [1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637].forEach((f, i) => {
      tone({ f, dur: 0.6, vol: 0.035, type: 'sine', at: i * 0.06, attack: 0.002 });
      tone({ f: f * 2.76, dur: 0.12, vol: 0.008, type: 'sine', at: i * 0.06, attack: 0.001 });
    });
    for (const f of [523, 659, 784]) tone({ f, dur: 1.6, vol: 0.03, type: 'triangle', at: 0.05, attack: 0.08 });
    noise({ dur: 1.4, vol: 0.018, at: 0.1, filter: 'bandpass', f: 7000, to: 11000, q: 2, attack: 0.2 });
  },

  /** Проиграли — грустные три ноты вниз. */
  /** «Звезда на макушку»: плитки поехали — мягкий шорох по снегу. */
  tileSlide() {
    noise({ dur: 0.09, vol: 0.035, filter: 'bandpass', f: 2200, to: 1100, q: 1.2, attack: 0.008 });
  },

  /** Плитки слились: чем выше ступень, тем выше и звонче; несколько слияний за ход — с перезвоном. */
  tileMerge(lvl: number, count = 1) {
    const scale = [659, 784, 880, 988, 1175, 1319, 1568, 1760, 2093];
    const f = scale[Math.min(lvl, scale.length - 1)];
    noise({ dur: 0.1, vol: 0.04, filter: 'lowpass', f: 2400, to: 600, attack: 0.002 });
    tone({ f: f / 4, to: f / 6, dur: 0.1, vol: 0.05, type: 'triangle', attack: 0.002 });
    tone({ f, dur: 0.3, vol: 0.045, type: 'sine', attack: 0.002 });
    tone({ f: f * 2, dur: 0.12, vol: 0.012, type: 'sine', attack: 0.001 });
    if (count > 1) tone({ f: f * 1.5, dur: 0.25, vol: 0.03, type: 'sine', at: 0.07, attack: 0.002 });
    if (count > 2) tone({ f: f * 2, dur: 0.25, vol: 0.02, type: 'sine', at: 0.13, attack: 0.002 });
  },

  /** Появилась новая снежинка — крошечный «тинь». */
  tileSpawn() {
    tone({ f: 2600 + Math.random() * 300, dur: 0.06, vol: 0.012, type: 'sine', at: 0.03, attack: 0.001 });
  },

  /** Ход никуда не ведёт — глухой стук о раму. */
  tileBump() {
    tone({ f: 170, to: 110, dur: 0.08, vol: 0.06, type: 'triangle', attack: 0.002 });
    noise({ dur: 0.04, vol: 0.03, filter: 'lowpass', f: 900, attack: 0.001 });
  },

  /** «Рогатка»: резинка тянется — тихий скрип, выше с натяжением. k — натяжение 0..1. */
  slingPull(k: number) {
    tone({ f: 180 + k * 260, to: 200 + k * 300, dur: 0.05, vol: 0.025, type: 'sawtooth', attack: 0.004 });
    noise({ dur: 0.04, vol: 0.02, filter: 'bandpass', f: 900 + k * 900, q: 4 });
  },

  /** Резинка щёлкнула — «твэнг» и свист снежка. k — сила выстрела 0..1. */
  slingShot(k: number) {
    tone({ f: 520, to: 140, dur: 0.16, vol: 0.12, type: 'triangle', attack: 0.001 });
    tone({ f: 260, to: 90, dur: 0.12, vol: 0.06, type: 'square', attack: 0.001 });
    noise({ dur: 0.03, vol: 0.12, filter: 'highpass', f: 3000, attack: 0.001 });
    noise({ dur: 0.3 + k * 0.2, vol: 0.05 + k * 0.04, at: 0.02, filter: 'bandpass', f: 700, to: 2600, q: 1.4, attack: 0.04 });
  },

  /** Удар по льду — стеклянный «тинь». v — сила 0..1. */
  iceHit(v: number) {
    const f = 2400 + Math.random() * 900;
    tone({ f, dur: 0.18, vol: 0.02 + v * 0.05, type: 'sine', attack: 0.001 });
    tone({ f: f * 1.53, dur: 0.1, vol: 0.01 + v * 0.025, type: 'sine', attack: 0.001 });
    noise({ dur: 0.03, vol: 0.02 + v * 0.04, filter: 'highpass', f: 5000, attack: 0.001 });
  },

  /** Лёд разбился — звон осколков рассыпается вниз. */
  iceBreak() {
    noise({ dur: 0.12, vol: 0.16, filter: 'highpass', f: 3500, attack: 0.001 });
    tone({ f: 180, to: 80, dur: 0.12, vol: 0.12, type: 'triangle', attack: 0.001 });
    for (let i = 0; i < 9; i++) {
      const at = 0.02 + i * 0.03 + Math.random() * 0.025;
      const f = 3600 - i * 180 + Math.random() * 600;
      tone({ f, dur: 0.12, vol: 0.03 - i * 0.002, type: 'sine', at, attack: 0.001 });
      noise({ dur: 0.02, vol: 0.03, at, filter: 'bandpass', f: f * 1.4, q: 3 });
    }
  },

  /** Удар по дереву — глухой «тук». v — сила 0..1. */
  woodHit(v: number) {
    noise({ dur: 0.05, vol: 0.06 + v * 0.18, filter: 'bandpass', f: 700 + Math.random() * 200, q: 4, attack: 0.001 });
    tone({ f: 200 + Math.random() * 40, to: 120, dur: 0.07, vol: 0.05 + v * 0.15, type: 'triangle', attack: 0.001 });
  },

  /** Доска треснула — сухой треск. */
  woodBreak() {
    for (let i = 0; i < 6; i++) noise({ dur: 0.03, vol: 0.18 - i * 0.02, at: i * 0.025 + Math.random() * 0.01, filter: 'bandpass', f: 1400 + Math.random() * 1600, q: 2, attack: 0.001 });
    tone({ f: 160, to: 70, dur: 0.2, vol: 0.22, type: 'triangle', attack: 0.001 });
  },

  /** Снежный блок рассыпался — мягкий «пуф» с хрустом. */
  snowBreak() {
    noise({ dur: 0.3, vol: 0.2, filter: 'lowpass', f: 2600, to: 400, attack: 0.002 });
    noise({ dur: 0.06, vol: 0.1, at: 0.02, filter: 'bandpass', f: 1600, q: 1, attack: 0.002 });
    tone({ f: 140, to: 60, dur: 0.18, vol: 0.18, type: 'triangle' });
  },

  /** Снеговик рассыпался, морковка подлетела — «пуф» и пружинистое «бойнь» вверх. */
  snowmanPop() {
    noise({ dur: 0.35, vol: 0.24, filter: 'lowpass', f: 3000, to: 300, attack: 0.002 });
    tone({ f: 120, to: 55, dur: 0.22, vol: 0.25, type: 'triangle' });
    tone({ f: 330, to: 990, dur: 0.18, vol: 0.06, type: 'square', at: 0.08 });
    tone({ f: 660, to: 1320, dur: 0.14, vol: 0.04, type: 'triangle', at: 0.12 });
  },

  /** Морковка упала в корзинку — «хрум» и колокольчик, каждая следующая выше. */
  carrotIn(i: number) {
    const notes = [N.C6, 1175, N.E6, N.G6, 1760, N.C7, 2349, 2637, 3136];
    const f = notes[Math.min(i, notes.length - 1)];
    noise({ dur: 0.04, vol: 0.08, filter: 'bandpass', f: 2200, q: 1.5, attack: 0.001 });
    tone({ f, dur: 0.4, vol: 0.05, type: 'sine', at: 0.03, attack: 0.002 });
    tone({ f: f * 2, dur: 0.2, vol: 0.02, type: 'sine', at: 0.06, attack: 0.002 });
  },

  lose() {
    [N.G5, N.E5].forEach((f, i) => tone({ f, dur: 0.22, vol: 0.06, at: i * 0.26 }));
    tone({ f: N.C5, to: 400, dur: 0.6, vol: 0.06, at: 0.52 });
    tone({ f: N.C5 / 2, to: 200, dur: 0.6, vol: 0.08, at: 0.52, type: 'triangle' });
  },
};

/**
 * Шорох полозьев, как у сноуборда: шипящий шум, громче и выше с разгоном.
 * set() вызывается каждый кадр: level 0 — в воздухе, 1 — на снегу; speed 0..1.
 */
export function sledHiss(): { set(level: number, speed: number): void; stop(): void } {
  const c = audio();
  if (!c) return { set() {}, stop() {} };
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 0.7;
  band.frequency.value = 1500;
  // медленное покачивание фильтра — будто доска режет снег дугами
  const lfo = c.createOscillator();
  lfo.frequency.value = 0.8;
  const depth = c.createGain();
  depth.gain.value = 250;
  lfo.connect(depth).connect(band.frequency);
  const gain = c.createGain();
  gain.gain.value = 0;
  src.connect(band).connect(gain).connect(master);
  src.start();
  lfo.start();
  let stopped = false;
  return {
    set(level, speed) {
      if (stopped) return;
      const t = c.currentTime;
      gain.gain.setTargetAtTime(level * (0.012 + speed * 0.025), t, level ? 0.05 : 0.02);
      band.frequency.setTargetAtTime(1200 + speed * 2200, t, 0.1);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      gain.gain.setTargetAtTime(0, c.currentTime, 0.03);
      src.stop(c.currentTime + 0.2);
      lfo.stop(c.currentTime + 0.2);
    },
  };
}

/**
 * Лабиринт: снежок катится по снегу — мелкий хруст из коротких щелчков.
 * set() каждый кадр: speed 0..1 — громче и чаще на скорости, тишина, когда стоит.
 */
export function snowRoll(): { set(speed: number): void; stop(): void } {
  const c = audio();
  if (!c) return { set() {}, stop() {} };
  // секунда «хруста»: шум, который то и дело вспыхивает и быстро гаснет
  const buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = buf.getChannelData(0);
  let amp = 0;
  let next = 0;
  for (let i = 0; i < d.length; i++) {
    if (i >= next) {
      amp = 0.35 + Math.random() * 0.65;
      next = i + Math.floor(c.sampleRate * (0.01 + Math.random() * 0.035));
    }
    amp *= 0.9982;
    d[i] = (Math.random() * 2 - 1) * amp;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1100;
  band.Q.value = 0.8;
  const gain = c.createGain();
  gain.gain.value = 0;
  src.connect(band).connect(gain).connect(master);
  src.start();
  let stopped = false;
  return {
    set(speed) {
      if (stopped) return;
      const t = c.currentTime;
      const k = Math.min(Math.max(speed, 0), 1);
      gain.gain.setTargetAtTime(k > 0.03 ? 0.02 + k * 0.07 : 0, t, 0.06);
      src.playbackRate.setTargetAtTime(0.6 + k * 0.9, t, 0.1);
      band.frequency.setTargetAtTime(900 + k * 900, t, 0.1);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      gain.gain.setTargetAtTime(0, c.currentTime, 0.03);
      src.stop(c.currentTime + 0.2);
    },
  };
}

/**
 * Комариный писк: тонкий дрожащий звон. set() каждый кадр — сколько комаров сейчас летает.
 * Чем их больше, тем громче и чуть выше.
 */
export function mosquitoWhine(): { set(count: number): void; stop(): void } {
  const c = audio();
  if (!c) return { set() {}, stop() {} };
  const gain = c.createGain();
  gain.gain.value = 0;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1300;
  band.Q.value = 1.2;
  band.connect(gain).connect(master);
  const lfo = c.createOscillator();
  lfo.frequency.value = 9;
  const depth = c.createGain();
  depth.gain.value = 18;
  lfo.connect(depth);
  // два чуть расстроенных комара звенят интереснее, чем один
  const oscs = [610, 655].map((f) => {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    depth.connect(o.frequency);
    o.connect(band);
    o.start();
    return o;
  });
  lfo.start();
  let stopped = false;
  return {
    set(count) {
      if (stopped) return;
      const t = c.currentTime;
      gain.gain.setTargetAtTime(Math.min(count, 4) * 0.006, t, 0.08);
      oscs.forEach((o, i) => o.frequency.setTargetAtTime((i ? 655 : 610) + Math.min(count, 5) * 12, t, 0.3));
    },
    stop() {
      if (stopped) return;
      stopped = true;
      gain.gain.setTargetAtTime(0, c.currentTime, 0.03);
      for (const o of [...oscs, lfo]) o.stop(c.currentTime + 0.2);
    },
  };
}
