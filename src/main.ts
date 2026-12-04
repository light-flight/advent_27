import '@fontsource/ruslan-display/400.css';
import '@fontsource/kurale/400.css';
import './style.css';
import { TextureSource } from 'pixi.js';
import { CALENDAR, DOOR_DAY, humanDate, isReached, type DateKey } from './calendar';
import { dayContent, DAYS } from './days';
import { playSled } from './games/sled';
import { HouseScene } from './scene/HouseScene';
import { initSound, sfx } from './sound';
import { Store } from './store';
import { el, toast } from './ui/dom';
import { showLogin } from './ui/login';
import { showBag, showBubble, showReward } from './ui/panels';
import { soundToggle } from './ui/soundToggle';

TextureSource.defaultOptions.scaleMode = 'nearest';
initSound();
// тихий щелчок на любую кнопку интерфейса (capture — чтобы не мешал stopPropagation)
document.addEventListener(
  'click',
  (e) => {
    const btn = (e.target as Element | null)?.closest?.('button');
    if (btn && !btn.classList.contains('sound-toggle')) sfx.click();
  },
  true,
);

/** Секретная ссылка для Гоши: ?preview — все окошки открыты, прогресс не сохраняется. */
const preview = new URLSearchParams(location.search).has('preview');
const store = new Store(preview);

/** Можно ли открыть день. В превью — всё. */
const isOpen = (day: DateKey) => preview || isReached(day);

async function main() {
  const scene = await HouseScene.create(document.getElementById('app')!);

  if (preview) document.body.appendChild(el('div', 'preview-badge', ['ПРЕВЬЮ · прогресс не сохраняется']));
  document.body.appendChild(soundToggle());
  // ВРЕМЕННО: какая сборка открыта. Убрать, когда разработка закончится.
  document.body.appendChild(el('div', 'version-badge', [import.meta.env.DEV ? 'dev' : `v ${__BUILD__}`]));

  const refresh = () => {
    for (const day of CALENDAR) {
      const content = dayContent(day);
      const state = store.isDone(day) ? 'open' : isOpen(day) ? 'available' : 'locked';
      scene.setWindow(day, state, content?.resident);
    }
    scene.setSackCount(DAYS.filter((d) => store.isDone(d.date) && !store.isUsed(d.date)).length);
  };
  refresh();

  // в полночь по Москве новое окошко должно загореться без перезагрузки
  setInterval(refresh, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });

  if (!store.progress.loggedIn) {
    await showLogin();
    store.login();
  }

  // наклон для параллакса: на iOS разрешение спрашивается только по тапу
  window.addEventListener('pointerup', () => void scene.enableTilt(), { once: true });

  let busy = false;
  scene.onSackTap = () => {
    if (busy) return;
    sfx.rustle();
    showBag(store);
  };

  scene.onWindowTap = async (day) => {
    if (busy) return;
    if (!isOpen(day)) {
      sfx.knock();
      toast(day === DOOR_DAY ? `Дверь откроется ${humanDate(day)}` : `Это окошко откроется ${humanDate(day)}`);
      return;
    }
    const content = dayContent(day);
    if (!content) {
      sfx.knock();
      toast('Здесь пока никто не живёт');
      return;
    }
    busy = true;
    try {
      sfx.open();
      await scene.openWindow(day, content.resident);

      if (store.isDone(day)) {
        const replay = content.replay;
        const again = await new Promise<boolean>((resolve) => {
          const close = showBubble(
            content,
            content.doneLine,
            replay
              ? [
                  { label: 'Пока!', onClick: () => close().then(() => resolve(false)) },
                  { label: replay.action, primary: true, onClick: () => close().then(() => resolve(true)) },
                ]
              : [{ label: 'Пока!', primary: true, onClick: () => close().then(() => resolve(false)) }],
          );
        });
        // повторный заезд просто для удовольствия: прогресс и награды не трогаем
        if (again) {
          scene.suspend();
          await playSled(scene.app, content.check.params, true);
          scene.restore();
        }
        return;
      }

      const start = await new Promise<boolean>((resolve) => {
        const close = showBubble(content, content.line, [
          { label: 'Потом', onClick: () => close().then(() => resolve(false)) },
          { label: content.action, primary: true, onClick: () => close().then(() => resolve(true)) },
        ]);
      });
      if (!start) return;

      scene.suspend();
      const won = await playSled(scene.app, content.check.params);
      scene.restore();
      if (!won) return;

      await showReward(content);
      store.complete(day);
      refresh();
      scene.setSackCount(DAYS.filter((d) => store.isDone(d.date) && !store.isUsed(d.date)).length, true);
    } finally {
      busy = false;
    }
  };

  store.onChange(refresh);
}

void main();
