// Геометрия сцены в «арт-пикселях». Когда придут картинки из Frame River,
// поправить координаты окошек здесь — логика их не трогает.
import type { DateKey } from '../calendar';

export const ART_W = 240;
export const ART_H = 520;
/** Запас по краям слоёв для параллакса. */
export const MARGIN = 24;

export type Rect = { x: number; y: number; w: number; h: number };

const WIN_W = 22;
const WIN_H = 26;
const win = (x: number, y: number): Rect => ({ x, y, w: WIN_W, h: WIN_H });

export const HOUSE = {
  body: { x: 36, y: 238, w: 168, h: 202 },
  apex: { x: 120, y: 112 },
  eaveLeft: { x: 22, y: 240 },
  eaveRight: { x: 218, y: 240 },
  ground: 440,
  chimney: { x: 158, y: 128, w: 15, h: 50 },
  smoke: { x: 165, y: 126 },
  door: { x: 106, y: 390, w: 28, h: 50 } as Rect,
  sack: { x: 207, y: 425 },
};

/**
 * Окошки и какой день за каким. Номера раскиданы, как в настоящем адвент-календаре.
 * Ряды сверху вниз: чердак, 3 этажа, первый этаж (с дверью посередине).
 */
export const WINDOWS: { day: DateKey; rect: Rect }[] = [
  { day: '2026-12-31', rect: win(109, 178) },

  { day: '2026-12-21', rect: win(46, 250) },
  { day: '2026-12-17', rect: win(88, 250) },
  { day: '2026-12-26', rect: win(130, 250) },
  { day: '2026-12-19', rect: win(172, 250) },

  { day: '2026-12-24', rect: win(46, 300) },
  { day: '2026-12-15', rect: win(88, 300) },
  { day: '2026-12-28', rect: win(130, 300) },
  { day: '2026-12-22', rect: win(172, 300) },

  { day: '2026-12-18', rect: win(46, 350) },
  { day: '2026-12-30', rect: win(88, 350) },
  { day: '2026-12-16', rect: win(130, 350) },
  { day: '2026-12-25', rect: win(172, 350) },

  { day: '2026-12-27', rect: win(44, 400) },
  { day: '2026-12-20', rect: win(74, 400) },
  { day: '2026-12-23', rect: win(144, 400) },
  { day: '2026-12-29', rect: win(174, 400) },
];
