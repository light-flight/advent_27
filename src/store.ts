// Прогресс на устройстве. В режиме превью — только в памяти, её прогресс не трогаем.
import type { DateKey } from './calendar';

export type Progress = {
  loggedIn: boolean;
  /** Пройденные дни: дата → время прохождения. */
  done: Record<DateKey, number>;
  /** Использованные награды: дата дня → время использования. */
  used: Record<DateKey, number>;
};

const KEY = 'advent27:v1';

const empty = (): Progress => ({ loggedIn: false, done: {}, used: {} });

export class Store {
  private data: Progress;
  private listeners = new Set<() => void>();

  constructor(readonly preview: boolean) {
    if (preview) {
      this.data = { ...empty(), loggedIn: true };
    } else {
      this.data = load();
    }
  }

  get progress(): Readonly<Progress> {
    return this.data;
  }

  isDone(day: DateKey): boolean {
    return day in this.data.done;
  }

  isUsed(day: DateKey): boolean {
    return day in this.data.used;
  }

  login(): void {
    this.data.loggedIn = true;
    this.save();
  }

  complete(day: DateKey): void {
    if (!this.isDone(day)) this.data.done[day] = Date.now();
    this.save();
  }

  use(day: DateKey): void {
    if (!this.isUsed(day)) this.data.used[day] = Date.now();
    this.save();
  }

  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }

  private save(): void {
    if (!this.preview) localStorage.setItem(KEY, JSON.stringify(this.data));
    this.listeners.forEach((fn) => fn());
  }
}

function load(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...empty(), ...JSON.parse(raw) };
  } catch {
    // битые данные — начинаем заново
  }
  return empty();
}
