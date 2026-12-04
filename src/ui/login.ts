// Вход: 5 клеточек как в 2FA, проверка сразу после пятой буквы.
import { sfx } from '../sound';
import { el } from './dom';

export const CODES = ['HTBWY', 'HTBWU', 'HTDWY', 'HTDWU'];
const LENGTH = 5;

// Если на iPhone включена русская раскладка — переводим букву в латинскую на той же клавише.
const RU_TO_EN: Record<string, string> = {
  Й: 'Q', Ц: 'W', У: 'E', К: 'R', Е: 'T', Н: 'Y', Г: 'U', Ш: 'I', Щ: 'O', З: 'P',
  Ф: 'A', Ы: 'S', В: 'D', А: 'F', П: 'G', Р: 'H', О: 'J', Л: 'K', Д: 'L',
  Я: 'Z', Ч: 'X', С: 'C', М: 'V', И: 'B', Т: 'N', Ь: 'M',
};

function normalize(raw: string): string {
  return [...raw.toUpperCase()]
    .map((ch) => RU_TO_EN[ch] ?? ch)
    .filter((ch) => /[A-Z]/.test(ch))
    .join('')
    .slice(0, LENGTH);
}

export function showLogin(): Promise<void> {
  return new Promise((resolve) => {
    const input = el('input', 'login-input');
    input.type = 'text';
    input.setAttribute('autocapitalize', 'characters');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('inputmode', 'text');
    input.setAttribute('aria-label', 'Код');

    const cells = Array.from({ length: LENGTH }, () => el('div', 'login-cell'));
    const row = el('label', 'login-cells', [...cells, input]);
    const hint = el('p', 'login-hint', [' ']);
    const root = el('div', 'login show', [
      el('div', 'login-box', [el('h1', 'login-title', ['Введи код — аббревиатура на моих открытках']), row, hint]),
    ]);
    document.body.appendChild(root);

    let checking = false;
    const render = () => {
      const v = input.value;
      cells.forEach((c, i) => {
        c.textContent = v[i] ?? '';
        c.classList.toggle('active', document.activeElement === input && i === Math.min(v.length, LENGTH - 1));
      });
    };

    input.addEventListener('focus', render);
    input.addEventListener('blur', render);
    input.addEventListener('input', () => {
      if (checking) return;
      input.value = normalize(input.value);
      sfx.key();
      hint.textContent = ' ';
      render();
      if (input.value.length < LENGTH) return;
      checking = true;
      if (CODES.includes(input.value)) {
        row.classList.add('ok');
        sfx.chime();
        hint.textContent = 'Добро пожаловать домой ✨';
        input.blur();
        setTimeout(() => {
          root.classList.remove('show');
          setTimeout(() => {
            root.remove();
            resolve();
          }, 500);
        }, 900);
      } else {
        row.classList.add('shake');
        sfx.buzz();
        hint.textContent = 'Попробуй ещё';
        setTimeout(() => {
          row.classList.remove('shake');
          input.value = '';
          checking = false;
          render();
        }, 600);
      }
    });

    render();
    // на iOS клавиатура не откроется без тапа, но на десктопе фокус сразу удобен
    setTimeout(() => input.focus(), 300);
  });
}
