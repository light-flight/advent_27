// Купон-билет с отрывным корешком. Оторвать корешок = использовать купон.
import { CALENDAR, humanDate, type DateKey } from '../calendar';
import type { Reward } from '../days';
import { sfx } from '../sound';
import { el } from './dom';

const TEAR_DISTANCE = 56;

type TicketOptions = {
  used?: boolean;
  /** Корешок можно оторвать (в мешке). На экране награды — нельзя. */
  onTear?: () => void;
  /** Только что использован — штамп «прихлопывается» с анимацией. */
  stampIn?: boolean;
  extra?: HTMLElement[];
};

export function ticket(reward: Reward, day: DateKey, opts: TicketOptions = {}): HTMLElement {
  const kind = reward.kind === 'coupon' ? 'Купон' : 'Подарок ждёт в пункте выдачи';
  // как на настоящих билетах: один и тот же номер на билете и на корешке
  const serial = `№ ${String(CALENDAR.indexOf(day) + 1).padStart(2, '0')}`;
  const main = el('div', 'ticket-main', [el('div', 'ticket-kind', [`✦ ${kind} ✦`]), el('div', 'ticket-title', [reward.title])]);
  if (reward.note) main.append(el('div', 'ticket-note', [reward.note]));
  if (opts.extra) main.append(...opts.extra);
  main.append(el('div', 'ticket-foot', [el('span', 'ticket-serial', [serial]), el('span', 'ticket-date', [humanDate(day)])]));

  const root = el('div', `ticket${opts.used ? ' used' : ''}`, [main]);

  if (opts.used) {
    root.append(el('div', `ticket-stamp${opts.stampIn ? ' stamp-in' : ''}`, ['Использован']));
    if (opts.stampIn) sfx.stamp();
    return root;
  }

  const stub = el('div', 'ticket-stub', [el('span', 'ticket-stub-serial', [serial]), el('span', 'ticket-stub-text', ['Контроль'])]);
  root.append(stub);
  if (opts.onTear) makeTearable(root, stub, opts.onTear);
  return root;
}

/** Тянешь корешок вправо или вниз — он надрывается и улетает. */
function makeTearable(root: HTMLElement, stub: HTMLElement, onTear: () => void): void {
  stub.classList.add('tearable');
  let start: { x: number; y: number } | null = null;
  let pull = 0;

  const set = (p: number) => {
    const k = Math.min(p / TEAR_DISTANCE, 1);
    stub.style.transform = `translate(${k * 10}px, ${k * 4}px) rotate(${k * 14}deg)`;
  };

  stub.addEventListener('pointerdown', (e) => {
    start = { x: e.clientX, y: e.clientY };
    pull = 0;
    stub.setPointerCapture(e.pointerId);
    stub.classList.add('dragging');
  });

  stub.addEventListener('pointermove', (e) => {
    if (!start) return;
    pull = Math.max(0, e.clientX - start.x, e.clientY - start.y);
    set(pull);
    root.classList.toggle('pulling', pull > 2);
  });

  const release = () => {
    if (!start) return;
    start = null;
    stub.classList.remove('dragging');
    if (pull >= TEAR_DISTANCE) {
      root.classList.add('tearing');
      sfx.rip();
      flyAway(root, stub);
      setTimeout(onTear, 520);
      return;
    }
    stub.style.transform = '';
    root.classList.remove('pulling');
    // просто тапнули — корешок подёргивается, подсказывая, что его надо тянуть
    if (pull < 4) {
      stub.classList.remove('wiggle');
      void stub.offsetWidth;
      stub.classList.add('wiggle');
    }
  };
  stub.addEventListener('pointerup', release);
  stub.addEventListener('pointercancel', release);
}

/**
 * Оторванный корешок улетает поверх всего экрана: внутри списка мешка
 * его обрезала бы прокрутка. Копия встаёт ровно на место оригинала и падает.
 */
function flyAway(root: HTMLElement, stub: HTMLElement): void {
  const box = root.getBoundingClientRect();
  const holder = el('div', 'ticket ticket-flying');
  Object.assign(holder.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  const copy = stub.cloneNode(true) as HTMLElement;
  copy.classList.remove('dragging', 'wiggle', 'tearable');
  Object.assign(copy.style, { position: 'absolute', margin: '0', left: `${stub.offsetLeft}px`, top: `${stub.offsetTop}px`, width: `${stub.offsetWidth}px`, height: `${stub.offsetHeight}px` });
  holder.append(copy);
  document.body.append(holder);
  stub.style.visibility = 'hidden';
  requestAnimationFrame(() => requestAnimationFrame(() => copy.classList.add('torn')));
  setTimeout(() => holder.remove(), 650);
}
