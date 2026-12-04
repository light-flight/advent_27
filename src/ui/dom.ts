export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** Показать оверлей и дождаться, пока его закроют. */
export function overlay(className: string, content: HTMLElement): { root: HTMLElement; close: () => Promise<void> } {
  const root = el('div', `overlay ${className}`, [content]);
  document.body.appendChild(root);
  requestAnimationFrame(() => root.classList.add('show'));
  const close = () =>
    new Promise<void>((resolve) => {
      root.classList.remove('show');
      setTimeout(() => {
        root.remove();
        resolve();
      }, 250);
    });
  return { root, close };
}

let toastTimer: number | undefined;
export function toast(text: string): void {
  let node = document.querySelector<HTMLElement>('.toast');
  if (!node) {
    node = el('div', 'toast');
    document.body.appendChild(node);
  }
  node.textContent = text;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node!.classList.remove('show'), 2600);
}

/**
 * Печать текста по буквам. Тап по тексту — показать сразу.
 * Весь текст выложен с самого начала, ненапечатанная часть просто невидима:
 * карточка сразу нужной высоты, строки не съезжают и слова не перепрыгивают на новую строку.
 */
export function typewriter(node: HTMLElement, text: string, speed = 28): void {
  let i = 0;
  const shown = document.createElement('span');
  const rest = el('span', 'typewriter-rest', [text]);
  node.replaceChildren(shown, rest);
  const timer = setInterval(() => {
    i += 1;
    shown.textContent = text.slice(0, i);
    rest.textContent = text.slice(i);
    if (i >= text.length) clearInterval(timer);
  }, speed);
  node.addEventListener(
    'click',
    () => {
      clearInterval(timer);
      shown.textContent = text;
      rest.textContent = '';
    },
    { once: true },
  );
}
