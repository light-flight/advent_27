// Облачко с репликой жителя, экран награды и мешок Деда Мороза.
import { humanDate, type DateKey } from '../calendar';
import { DAYS, RESIDENTS, type Day, type Reward } from '../days';
import { artDataUrl } from '../pixel';
import { PAL, SACK, SNEGIR } from '../sprites';
import type { Store } from '../store';
import { el, overlay, typewriter } from './dom';

const PORTRAITS = { snegir: SNEGIR };

type Action = { label: string; primary?: boolean; onClick: () => void };

/** Житель говорит репликой в облачке. */
export function showBubble(day: Day, text: string, actions: Action[]): () => Promise<void> {
  const portrait = el('img', 'bubble-portrait');
  portrait.src = artDataUrl(PORTRAITS[day.resident], PAL, 5);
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

function rewardCard(reward: Reward, day: DateKey, used = false): HTMLElement {
  const kind = reward.kind === 'coupon' ? 'Купон' : 'Подарок ждёт в пункте выдачи';
  const children: (HTMLElement | string)[] = [
    el('div', 'coupon-kind', [kind]),
    el('div', 'coupon-title', [reward.title]),
  ];
  if (reward.note) children.push(el('div', 'coupon-note', [reward.note]));
  children.push(el('div', 'coupon-date', [humanDate(day)]));
  return el('div', `coupon${used ? ' used' : ''}`, children);
}

/** Награда за день. Кнопка кладёт её в мешок. */
export function showReward(day: Day): Promise<void> {
  return new Promise((resolve) => {
    const btn = el('button', 'btn', ['Положить в мешок']);
    const sack = el('img', 'reward-sack');
    sack.src = artDataUrl(SACK, PAL, 4);
    const box = el('div', 'reward', [el('h2', 'reward-title', ['Награда!']), rewardCard(day.reward, day.date), sack, btn]);
    const { close } = overlay('reward-overlay', box);
    btn.addEventListener('click', async () => {
      await close();
      resolve();
    });
  });
}

/** Мешок Деда Мороза: все полученные награды. */
export function showBag(store: Store): void {
  const list = el('div', 'bag-list');
  const render = () => {
    const items = DAYS.filter((d) => store.isDone(d.date)).sort((a, b) => store.progress.done[a.date] - store.progress.done[b.date]);
    if (!items.length) {
      list.replaceChildren(el('p', 'bag-empty', ['Пока пусто. Открывай окошки — сюда будут падать подарки!']));
      return;
    }
    list.replaceChildren(
      ...items.map((d) => {
        const used = store.isUsed(d.date);
        const item = el('div', 'bag-item', [rewardCard(d.reward, d.date, used)]);
        if (d.reward.kind === 'barcode') {
          const image = d.reward.image;
          const show = el('button', 'btn btn-small', ['Показать код']);
          show.addEventListener('click', () => showBarcode(image));
          item.append(show);
        }
        if (used) {
          item.append(el('div', 'bag-used', ['Использован']));
        } else {
          const use = el('button', 'btn btn-small', ['Использовать']);
          use.addEventListener('click', () => {
            const yes = el('button', 'btn btn-small', ['Да']);
            const no = el('button', 'btn btn-small btn-ghost', ['Нет']);
            const confirm = el('div', 'bag-confirm', [el('span', '', ['Точно?']), yes, no]);
            use.replaceWith(confirm);
            yes.addEventListener('click', () => {
              store.use(d.date);
              render();
            });
            no.addEventListener('click', () => confirm.replaceWith(use));
          });
          item.append(use);
        }
        return item;
      }),
    );
  };
  render();

  const closeBtn = el('button', 'btn btn-ghost', ['Закрыть']);
  const sack = el('img', 'bag-sack');
  sack.src = artDataUrl(SACK, PAL, 4);
  const panel = el('div', 'bag', [el('div', 'bag-head', [sack, el('h2', '', ['Мешок Деда Мороза'])]), list, closeBtn]);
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
