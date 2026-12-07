// Запуск мини-игры дня по её описанию из days.ts.
import type { Application } from 'pixi.js';
import type { Check } from '../days';
import { playMosquito } from './mosquito';
import { playSled } from './sled';
import { playVoiceSleigh } from './voiceSleigh';

/** replay — повторная игра по уже пройденному дню: награды в конце не будет. */
export function playGame(app: Application, check: Check, replay = false): Promise<boolean> {
  switch (check.game) {
    case 'sled':
      return playSled(app, check.params, replay);
    case 'mosquito':
      return playMosquito(app, check.params, replay);
    case 'voiceSleigh':
      return playVoiceSleigh(app, check.params, replay);
  }
}
