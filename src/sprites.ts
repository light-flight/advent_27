// Пиксельные спрайты жителей и предметов.
import type { Palette } from './pixel';

export const PAL: Palette = {
  k: '#1a1626', // чёрный
  d: '#3a3550', // тёмно-серый
  g: '#7d8aa8', // серо-голубой
  l: '#aeb8cf', // светло-серый
  r: '#e5533f', // красный
  R: '#a8352e', // тёмно-красный
  w: '#eef3ff', // снег / белый
  W: '#b9c6e6', // тень снега
  e: '#ffffff', // блик
  b: '#2b2333', // клюв
  o: '#d99a5b', // лапки / морковка
  y: '#c8843f', // светлое дерево
  Y: '#8a5328', // тёмное дерево
  t: '#7a4a2a', // кора
  T: '#4f2e19', // тёмная кора
  s: '#6c7690', // камень
  S: '#4d5570', // тёмный камень
  G: '#ffd257', // золото
  n: '#2f7a4c', // хвоя
  N: '#1f5536', // тёмная хвоя
  p: '#8b8fa3', // древко
};

/** Снегирь, смотрит вправо. 16×14 */
export const SNEGIR = [
  '......kkkk......',
  '.....kkkkkkk....',
  '....kkkkkkekk...',
  '....kkkkkkkkkbb.',
  '...ggkkkrrkkbb..',
  '..gggggrrrrrr...',
  '.dgggggrrrrrrr..',
  'ddwwwggrrrrrrrr.',
  'dddwwwlrrrrrrrr.',
  '.dddddlrrrrrrr..',
  '..dddddRrrrrRR..',
  '...ddd.RRRRRR...',
  '........o..o....',
  '.......oo.oo....',
];

/** Снегирь без лапок — сидит на санках. */
export const SNEGIR_SITTING = SNEGIR.slice(0, 12);

/** Санки, нос вправо. 22×4 */
export const SLED = [
  '..yyyyyyyyyyyyyyyy...r',
  '..YYYYYYYYYYYYYYYY..r.',
  '...r...r......r...rr..',
  '.rrrrrrrrrrrrrrrrrr...',
];

export const STUMP = [
  '..wwwwwwww..',
  '.wwwwwwwwww.',
  '.tTttTttTtt.',
  '.tttTtttttt.',
  '.ttTtttTttt.',
  '.tttttTtttt.',
  'wttTtttttTw.',
  'wwtttttTttww',
  'wwwwwwwwwwww',
];

export const ROCK = [
  '....wwwww.....',
  '..wwwwwwwww...',
  '.wsswwwwwsss..',
  '.sSssssSsssss.',
  'sssSsssssSsss.',
  'ssssssSsssssSs',
  'wSsssssssSsssw',
  'wwwwwwwwwwwwww',
];

/** Большой снеговик из трёх комов — высокое препятствие, нужен долгий прыжок. */
export const SNOWMAN = [
  '.....kkkk.....',
  '.....kkkk.....',
  '.....kkkk.....',
  '....kkkkkk....',
  '.....wwww.....',
  '....wkwwkw....',
  '....wwwwwooo..',
  '....Wwwwww....',
  '....rrrrrr....',
  '...WwwwrRww...',
  '..Wwwwwrwwww..',
  '..Wwwwwkwwww..',
  '..WWwwwwwwww..',
  '..WWwwwkwwww..',
  '...WWwwwwww...',
  '..WWwwwwwwww..',
  '.WWwwwwwwwwww.',
  'WWwwwwwkwwwwww',
  'WWwwwwwwwwwwww',
  'WWwwwwwkwwwwww',
  'WWwwwwwwwwwwww',
  '.WWwwwwwwwwww.',
  '..WWwwwwwwww..',
];

/** Ворона над трассой, два кадра взмаха крыльями. Смотрит влево, навстречу снегирю. */
export const CROW_UP = [
  '......kk.....',
  '.......kk....',
  '..kk...kkk...',
  '.okekkkkkkk..',
  '..kkkkkkkkkkk',
  '....kkkkk....',
  '.............',
  '.............',
];
export const CROW_DOWN = [
  '.............',
  '.............',
  '..kk.........',
  '.okekkkkkkk..',
  '..kkkkkkkkkkk',
  '....kkkkkk...',
  '......kkk....',
  '.......kk....',
];

/** Заяц-попрыгун, смотрит влево. */
export const HARE = [
  '....l.l....',
  '....lwlw...',
  '....lwlw...',
  '...lllll...',
  '..lklllll..',
  '.rllllllll.',
  '..lllllwwl.',
  '...lwwwwwl.',
  '...lwwwwwll',
  '..llwwwwllw',
  '..ll.ll.ll.',
];

/** Снежный ком, который катится навстречу. */
export const SNOWBALL = [
  '...wwww...',
  '.wwwwwwWW.',
  '.wwwwwwwW.',
  'wwwwwwwwWW',
  'wwwwwwwwwW',
  'wwwwwwwwWW',
  'wwwwwwwWWW',
  '.wwwwwWWW.',
  '.WWwwWWWW.',
  '...WWWW...',
];

export const FIR = [
  '.......n.......',
  '......nnn......',
  '.....nnNnn.....',
  '....wwnnnww....',
  '....nNnnnnn....',
  '...nnnnnNnnn...',
  '..wwwnnnnnwww..',
  '...nnNnnnnnn...',
  '..nnnnnnnNnnn..',
  '.nnNnnnnnnnnnn.',
  'wwwwnnnnnnnwwww',
  '..nnnnnnNnnnn..',
  '.nnnNnnnnnnNnn.',
  'nnnnnnnnnnnnnnn',
  '......TtT......',
  '......TtT......',
];

export const HEART = [
  '.rr.rr.',
  'rerrrrr',
  'rrrrrrr',
  '.rrrrr.',
  '..rrr..',
  '...r...',
];

export const HEART_EMPTY = [
  '.dd.dd.',
  'd..d..d',
  'd.....d',
  '.d...d.',
  '..d.d..',
  '...d...',
];

/** Финишный флажок. */
export const FLAG = [
  'pGGGGGGGG',
  'prrrrrrrG',
  'prwrrrwrG',
  'prrrrrrrG',
  'prrwrrrr.',
  'pGGGGG...',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
  'p........',
];

/** Мешок Деда Мороза. 18×18 */
export const SACK = [
  '.....GG..GG.......',
  '......GGGG........',
  '.......GG.........',
  '......RRRR........',
  '.....rrrrrr.......',
  '....rrrrrrrr......',
  '...rrrrrrrrrr.....',
  '..rrrrrrrrrrrr....',
  '..rrrrrrrrrrrrr...',
  '.rrrrrRrrrrrrrrr..',
  '.rrrrrrrrrrrRrrr..',
  '.rrrRrrrrrrrrrrrr.',
  '.rrrrrrrrrrrrrrrr.',
  '.RrrrrrrrrrrrrrrR.',
  '..RRrrrrrrrrrrRR..',
  'wwwRRRRRRRRRRRRwww',
  'wwwwwwwwwwwwwwwwww',
];

/** Иконка звука: включён. 12×8 */
export const SPEAKER_ON = [
  '....w.......',
  '...ww...w...',
  'wwwww.w..w..',
  'wwwww..w.w..',
  'wwwww..w.w..',
  'wwwww.w..w..',
  '...ww...w...',
  '....w.......',
];

/** Иконка звука: выключен. 12×8 */
export const SPEAKER_OFF = [
  '....w.......',
  '...ww.......',
  'wwwww.r...r.',
  'wwwww..r.r..',
  'wwwww...r...',
  'wwwww..r.r..',
  '...ww.r...r.',
  '....w.......',
];
