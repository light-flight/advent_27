import type { Ticker } from 'pixi.js';

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeOutBack = (t: number) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);
export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Простая анимация на тикере Pixi. */
export function tween(ticker: Ticker, ms: number, fn: (t: number) => void, ease = easeOutCubic): Promise<void> {
  return new Promise((resolve) => {
    let elapsed = 0;
    const step = (tk: Ticker) => {
      elapsed += tk.deltaMS;
      const t = Math.min(elapsed / ms, 1);
      fn(ease(t));
      if (t >= 1) {
        ticker.remove(step);
        resolve();
      }
    };
    ticker.add(step);
  });
}

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
