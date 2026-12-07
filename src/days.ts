// Весь контент календаря. Правка = поменять этот файл и задеплоить.
import type { DateKey } from './calendar';
import type { MosquitoParams } from './games/mosquito';
import type { SledParams } from './games/sled';
import type { TiltMazeParams } from './games/tiltMaze';

export type ResidentId = 'snegir' | 'bear';

export const RESIDENTS: Record<ResidentId, { name: string }> = {
  snegir: { name: 'Снегирь' },
  bear: { name: 'Медвежонок' },
};

export type Check =
  /** Длина трассы в пикселях (≈ 75 px в секунду) и количество жизней. */
  | { type: 'game'; game: 'sled'; params: SledParams }
  /** Сколько секунд длится ночь и сколько укусов медвежонок стерпит. */
  | { type: 'game'; game: 'mosquito'; params: MosquitoParams }
  /** Какой лабиринт, сколько звёздочек собрать, по желанию — лимит времени в секундах. */
  | { type: 'game'; game: 'tiltMaze'; params: TiltMazeParams };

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
    check: { type: 'game', game: 'sled', params: { length: 6000, lives: 3 } },
    // ЧЕРНОВИК: награда за 15 декабря не утверждена.
    reward: { kind: 'coupon', title: 'Завтрак в постель', note: 'Выбирай любое утро — Гоша принесёт завтрак прямо в кровать.' },
  },
  {
    date: '2026-12-16',
    resident: 'bear',
    // ЧЕРНОВИК: текст реплики ещё не утверждён.
    line: 'Ох-х… Зима! Медведям пора спать до самой весны. Только я улёгся — а тут ЖЖЖЖ! Откуда зимой комары?! Посиди со мной до утра, а? Шлёпай их, чтобы не кусались. Мне очень нужна твоя помощь… *зевает*',
    doneLine: 'Хр-р… А? Это ты! Я так сладко выспался, спасибо, что охраняла. Ой… кажется, опять жужжит. Посидишь со мной ещё ночку?',
    action: 'Посижу с тобой',
    replay: { action: 'Ещё ночку' },
    check: { type: 'game', game: 'mosquito', params: { duration: 45, lives: 3 } },
    reward: { kind: 'coupon', title: 'Массаж 30 минут', note: 'Полчаса массажа от Гоши — в любой вечер, когда скажешь.' },
  },
  {
    date: '2026-12-18',
    // ЧЕРНОВИК: житель-заглушка, пока не выбрали, кто живёт в этом окошке.
    resident: 'snegir',
    // ЧЕРНОВИК: текст реплики ещё не утверждён.
    line: 'Чик-чирик! Я слепил снежок, а он укатился в заснеженный лабиринт! Наклоняй телефон — и снежок покатится. Собери по пути звёздочки и докати его до тёплого домика.',
    doneLine: 'Снежок дома и греется у печки! Спасибо! Хочешь прокатить его по лабиринту ещё раз?',
    action: 'Покатили!',
    replay: { action: 'Ещё разок!' },
    check: { type: 'game', game: 'tiltMaze', params: { level: 'first', stars: 5 } },
    // ЧЕРНОВИК: награда за 18 декабря не утверждена.
    reward: { kind: 'coupon', title: 'Какао-вечер', note: 'Гоша варит какао с зефирками, а фильм выбираешь ты.' },
  },
];

export function dayContent(date: DateKey): Day | undefined {
  return DAYS.find((d) => d.date === date);
}
