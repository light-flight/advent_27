// Пиксельные значки и искорки для «Угадай слово» (HTML-интерфейс, поэтому всё — data-URL).
import { artDataUrl, type Palette } from '../pixel';
import { SPARKLE } from './match3Art';

/** Стереть букву: клавиша-стрелка с крестиком, 13×9. */
const BACKSPACE = [
  '...kkkkkkkkkk',
  '..kk........k',
  '.kk..kk..kk.k',
  'kk....kkkk..k',
  'k......kk...k',
  'kk....kkkk..k',
  '.kk..kk..kk.k',
  '..kk........k',
  '...kkkkkkkkkk',
];

/** Проверить слово: жирная галочка, 11×9. */
const CHECK = [
  '.........kk',
  '........kkk',
  '.......kkk.',
  'kk....kkk..',
  'kkk..kkk...',
  '.kkkkkk....',
  '..kkkk.....',
  '...kk......',
  '...........',
];

/** Снежинка 7×7 для прогресса по словам. */
const FLAKE = [
  '...w...',
  '.w.w.w.',
  '..www..',
  'wwwwwww',
  '..www..',
  '.w.w.w.',
  '...w...',
];

const INK: Palette = { k: '#1a1626' };

export const ICONS = {
  backspace: () => artDataUrl(BACKSPACE, INK, 3),
  check: () => artDataUrl(CHECK, INK, 3),
  flake: (color: string) => artDataUrl(FLAKE, { w: color }, 3),
};

/** Искорки: белая и золотая (для праздничных брызг поверх плиток). */
export const SPARKS = {
  white: () => artDataUrl(SPARKLE, { e: '#ffffff', h: 'rgba(255,255,255,0.55)' }, 3),
  gold: () => artDataUrl(SPARKLE, { e: '#fff3b8', h: 'rgba(255,210,87,0.75)' }, 3),
};
