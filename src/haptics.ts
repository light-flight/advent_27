// Виброотклик. В Safari на iPhone navigator.vibrate нет, поэтому трюк:
// переключение тумблера <input type="checkbox" switch> iOS 18+ сопровождает
// системным «тиком». Прячем такой тумблер и щёлкаем его из кода.
// Срабатывает надёжно только в ответ на касание. Где не работает — молча ничего.

let label: HTMLLabelElement | null = null;

/** ms — только для Android, на iPhone тик всегда одинаковый. */
export function haptic(ms = 15): void {
  if (navigator.vibrate) {
    navigator.vibrate(ms);
    return;
  }
  if (!label) {
    label = document.createElement('label');
    label.ariaHidden = 'true';
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.append(input);
    document.head.append(label);
  }
  label.click();
}

/** Тик на нажатие любой кнопки интерфейса. */
export function hapticButtons(): void {
  document.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest?.('button')) haptic();
  });
}
