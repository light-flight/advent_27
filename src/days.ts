// Весь контент календаря. Правка = поменять этот файл и задеплоить.
import type { DateKey } from './calendar';

export type ResidentId = 'snegir';

export const RESIDENTS: Record<ResidentId, { name: string }> = {
  snegir: { name: 'Снегирь' },
};

export type Check = {
  type: 'game';
  game: 'sled';
  /** Длина трассы в пикселях (≈ 75 px в секунду) и количество жизней. */
  params: { length: number; lives: number };
};

export type Reward =
  | { kind: 'coupon'; title: string; note?: string }
  /** Скрин кода получения из ПВЗ. image — путь к картинке в public/. */
  | { kind: 'barcode'; title: string; image: string; note?: string };

export type Day = {
  date: DateKey;
  resident: ResidentId;
  /** Реплика жителя: он сам выдаёт задание. */
  line: string;
  /** Что жилец говорит, когда задание уже выполнено. */
  doneLine: string;
  /** Текст кнопки, которая запускает задание. */
  action: string;
  /** Мини-игру можно сыграть ещё раз, когда день уже пройден: текст кнопки. Позвать её ещё раз — в doneLine. */
  replay?: { action: string };
  check: Check;
  reward: Reward;
};

export const DAYS: Day[] = [
  {
    date: '2026-12-15',
    resident: 'snegir',
    // ЧЕРНОВИК: текст реплики ещё не утверждён.
    line: 'Чик-чирик! Я взял санки покататься, а горка оказалась такой крутой! Помоги мне съехать до самого низа и ни во что не врезаться. Тапай, чтобы подпрыгнуть!',
    doneLine: 'Чик-чирик! Это был лучший спуск в моей жизни. Спасибо, что помогла! У меня до сих пор перья дыбом — может, ещё разок?',
    action: 'Поехали!',
    replay: { action: 'Ещё разок!' },
    check: { type: 'game', game: 'sled', params: { length: 4000, lives: 3 } },
    // ЧЕРНОВИК: награда за 15 декабря не утверждена.
    reward: { kind: 'coupon', title: 'Завтрак в постель', note: 'Выбирай любое утро — Гоша принесёт завтрак прямо в кровать.' },
  },
];

export function dayContent(date: DateKey): Day | undefined {
  return DAYS.find((d) => d.date === date);
}
