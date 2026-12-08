// Облачко с репликой жителя, экран награды и мешок Деда Мороза.
import { humanDate, type DateKey } from '../calendar';
import { DAYS, RESIDENTS, type Day, type ResidentId } from '../days';
import { artDataUrl } from '../pixel';
import { BEAR_PAL_EXTRA, BEAR_PORTRAIT } from '../games/bearArt';
import { RESIDENT_PAL_EXTRA, RESIDENT_PORTRAITS } from '../residentsArt';
import { PAL, SACK, SNEGIR } from '../sprites';
import { sfx } from '../sound';
import type { Store } from '../store';
import { el, overlay, typewriter } from './dom';
import { ticket } from './ticket';

const PORTRAITS: Record<ResidentId, string[]> = { snegir: SNEGIR, bear: BEAR_PORTRAIT, ...RESIDENT_PORTRAITS };

type Action = { label: string; primary?: boolean; onClick: () => void };

/** Житель говорит репликой в облачке. */
export function showBubble(day: Day, text: string, actions: Action[]): () => Promise<void> {
  const portrait = el('img', 'bubble-portrait');
  portrait.src = artDataUrl(PORTRAITS[day.resident], { ...PAL, ...BEAR_PAL_EXTRA, ...RESIDENT_PAL_EXTRA }, 5);
  const textEl = el('p', 'bubble-text');
  const buttons = actions.map((a) => {
    const b = el('button', a.primary ? 'btn' : 'btn btn-ghost', [a.label]);
    b.addEventListener('click', a.onClick);
    return b;
  });
  const card = el('div', 'bubble', [
    el('div', 'bubble-head', [portrait, el('span', 'bubble-name', [RESIDENTS[day.resident].name]), el('span', 'bubble-date', [humanDate(day.date)])]),
    textEl,
    el('div', 'bubble-actions', buttons),
  ]);
  const { close } = overlay('bubble-overlay', card);
  typewriter(textEl, text);
  return close;
}

/** Награда за день. Кнопка кладёт её в мешок. */
export function showReward(day: Day): Promise<void> {
  return new Promise((resolve) => {
    const btn = el('button', 'btn', ['Положить в мешок']);
    const box = el('div', 'reward', [el('h2', 'reward-title', ['Награда!']), ticket(day.reward, day.date), btn]);
    const { close } = overlay('reward-overlay', box);
    sfx.bell();
    btn.addEventListener('click', async () => {
      await close();
      resolve();
    });
  });
}

/** Мешок Деда Мороза: все полученные награды. Использовать купон = оторвать корешок. */
export function showBag(store: Store): void {
  const list = el('div', 'bag-list');
  const hint = el('p', 'bag-hint', ['Чтобы использовать купон, потяни за корешок и оторви его']);

  const render = (justUsed?: DateKey) => {
    const items = DAYS.filter((d) => store.isDone(d.date)).sort((a, b) => store.progress.done[a.date] - store.progress.done[b.date]);
    hint.hidden = !items.some((d) => !store.isUsed(d.date));
    if (!items.length) {
      list.replaceChildren(el('p', 'bag-empty', ['Пока пусто. Открывай окошки — сюда будут падать подарки!']));
      return;
    }
    list.replaceChildren(
      ...items.map((d) => {
        const extra: HTMLElement[] = [];
        if (d.reward.kind === 'barcode') {
          const image = d.reward.image;
          const show = el('button', 'btn btn-small ticket-action', ['Показать код']);
          show.addEventListener('click', () => showBarcode(image));
          extra.push(show);
        }
        return ticket(d.reward, d.date, {
          used: store.isUsed(d.date),
          stampIn: justUsed === d.date,
          extra,
          onTear: () => {
            store.use(d.date);
            render(d.date);
          },
        });
      }),
    );
  };
  render();

  const closeBtn = el('button', 'btn btn-ghost', ['Закрыть']);
  const sack = el('img', 'bag-sack');
  sack.src = artDataUrl(SACK, PAL, 4);
  const panel = el('div', 'bag', [el('div', 'bag-head', [sack, el('h2', '', ['Мешок Деда Мороза'])]), hint, list, closeBtn]);
  const { root, close } = overlay('bag-overlay', panel);
  closeBtn.addEventListener('click', () => close());
  root.addEventListener('click', (e) => {
    if (e.target === root) close();
  });
}

function showBarcode(src: string): void {
  const img = el('img', 'barcode-img');
  img.src = src;
  const { root, close } = overlay('barcode-overlay', img);
  root.addEventListener('click', () => close());
}
