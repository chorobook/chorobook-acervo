// O seletor (.switcher): escolher uma entre opções, numa peça só; acender uma apaga as outras. É o
// mesmo no Editar/Leitura do Tempo e das Cifras e no Inteira/Por partes da importação. Para ligar e
// desligar uma coisa só, o redondo (toggle.js).

import { icon } from './icons.js';

/** As opções do Editar/Leitura, iguais nas duas etapas; `titles`: a dica de cada uma, que é da etapa. */
export const editOrRead = (titles) => [
  { value: 'edit', icon: 'pencil', text: 'Editar', title: titles.edit },
  { value: 'reading', icon: 'book', text: 'Leitura', title: titles.reading },
];

export class Switcher {
  /**
   * @param {HTMLElement} root onde as opções entram (ganha a classe .switcher).
   * @param {{ label: string, options: { value: string, text: string, icon?: string, title?: string }[],
   *   value?: string, onChange: (value: string) => void }} options `onChange`: só quando muda.
   */
  constructor(root, { label, options, value = options[0].value, onChange }) {
    this.root = root;
    root.classList.add('switcher');
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', label);
    this.buttons = options.map((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'switcher__btn';
      button.dataset.value = option.value;
      if (option.title) button.title = option.title;
      if (option.icon) button.append(icon(option.icon, 15));
      button.append(option.text);
      button.addEventListener('click', () => {
        if (option.value === this.value) return;
        this.set(option.value);
        onChange(option.value);
      });
      return button;
    });
    root.replaceChildren(...this.buttons);
    this.set(value);
  }

  /** Acende `value` e apaga as outras (sem chamar onChange). */
  set(value) {
    this.value = value;
    for (const button of this.buttons) button.setAttribute('aria-pressed', String(button.dataset.value === value));
  }
}
