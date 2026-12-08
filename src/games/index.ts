// Запуск мини-игры дня по её описанию из days.ts.
import type { Application } from 'pixi.js';
import type { Check } from '../days';
import { playMatch3 } from './match3';
import { playMosquito } from './mosquito';
import { playSled } from './sled';
import { playVoiceSleigh } from './voiceSleigh';
import { playTiltMaze } from './tiltMaze';
import { playMemory } from './memory';
import { playMelody } from './melody';
import { playKlondike } from './klondike';
import { playGradient } from './gradient';
import { playMerge } from './merge';
import { playWordle } from './wordle';
import { playGarlands } from './garlands';
import { playG2048 } from './g2048';
import { playSlingshot } from './slingshot';

/** replay — повторная игра по уже пройденному дню: награды в конце не будет. */
export function playGame(app: Application, check: Check, replay = false): Promise<boolean> {
  switch (check.game) {
    case 'sled':
      return playSled(app, check.params, replay);
    case 'mosquito':
      return playMosquito(app, check.params, replay);
    case 'voiceSleigh':
      return playVoiceSleigh(app, check.params, replay);
    case 'match3':
      return playMatch3(app, check.params, replay);
    case 'tiltMaze':
      return playTiltMaze(app, check.params, replay);
    case 'memory':
      return playMemory(app, check.params, replay);
    case 'melody':
      return playMelody(app, check.params, replay);
    case 'klondike':
      return playKlondike(app, check.params, replay);
    case 'gradient':
      return playGradient(app, check.params, replay);
    case 'merge':
      return playMerge(app, check.params, replay);
    case 'wordle':
      return playWordle(app, check.params, replay);
    case 'garlands':
      return playGarlands(app, check.params, replay);
    case 'g2048':
      return playG2048(app, check.params, replay);
    case 'slingshot':
      return playSlingshot(app, check.params, replay);
  }
}
