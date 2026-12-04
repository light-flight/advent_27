// Кнопка вкл/выкл звука в правом верхнем углу. Выбор запоминается на телефоне.
import { artDataUrl } from '../pixel';
import { setSoundEnabled, sfx, soundEnabled } from '../sound';
import { PAL, SPEAKER_OFF, SPEAKER_ON } from '../sprites';
import { el } from './dom';

export function soundToggle(): HTMLElement {
  const on = artDataUrl(SPEAKER_ON, PAL, 2);
  const off = artDataUrl(SPEAKER_OFF, PAL, 2);
  const img = el('img');
  const btn = el('button', 'sound-toggle', [img]);
  const render = () => {
    img.src = soundEnabled() ? on : off;
    btn.setAttribute('aria-label', soundEnabled() ? 'Выключить звук' : 'Включить звук');
  };
  btn.addEventListener('click', () => {
    setSoundEnabled(!soundEnabled());
    render();
    if (soundEnabled()) sfx.click();
  });
  render();
  return btn;
}
