// Даты календаря и «сегодня» по Москве.
// Москва живёт в UTC+3 круглый год (без перехода на летнее время),
// поэтому достаточно сдвинуть UTC на 3 часа — время устройства не важно.

const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000;

/** Ключ дня в формате YYYY-MM-DD. */
export type DateKey = string;

/** 18 дней календаря: 15–31 декабря 2026 и 1 января 2027. */
export const CALENDAR: DateKey[] = (() => {
  const keys: DateKey[] = [];
  for (let d = 15; d <= 31; d++) keys.push(`2026-12-${String(d).padStart(2, '0')}`);
  keys.push('2027-01-01');
  return keys;
})();

export const DOOR_DAY: DateKey = '2027-01-01';

/** Сегодняшняя дата по Москве. */
export function moscowToday(now: Date = new Date()): DateKey {
  return new Date(now.getTime() + MOSCOW_OFFSET_MS).toISOString().slice(0, 10);
}

/** Наступил ли день (по Москве). Ключи ISO сравниваются как строки. */
export function isReached(day: DateKey, now: Date = new Date()): boolean {
  return moscowToday(now) >= day;
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** «15 декабря» */
export function humanDate(day: DateKey): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** Число месяца: 15, 16… 31, 1 */
export function dayNumber(day: DateKey): number {
  return Number(day.slice(8, 10));
}
