// Seletor da fórmula de compasso: um botão discreto (2/4 ▾) que abre a lista, como a velocidade
// do player. Fecha com Esc, com um clique fora ou ao escolher.

import { icon } from './icons.js';

/** As fórmulas oferecidas, todas com a semínima como tempo (o ♩ da grade continua certo). */
export const METERS = [
  { meter: '2/4', hint: 'choro, polca, maxixe' },
  { meter: '3/4', hint: 'valsa' },
  { meter: '4/4', hint: 'quatro tempos' },
  'sep',
  { meter: '1/4', hint: 'um compasso solto, de um tempo' },
  { meter: '5/4', hint: 'cinco tempos' },
  { meter: '6/4', hint: 'seis tempos' },
];

function node(tag, className, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

export class MeterPicker {
  /** `root`: o contêiner (vazio). `label`: o nome do seletor. `onPick(meter)` ao escolher outra fórmula. */
  constructor(root, { label, onPick }) {
    this.root = root;
    this.onPick = onPick;
    this.meter = null;
    root.classList.add('meterpick');
    this.button = node('button', 'meterpick__button');
    this.button.type = 'button';
    this.button.setAttribute('aria-haspopup', 'true');
    this.button.setAttribute('aria-expanded', 'false');
    this.text = node('span', 'meterpick__text');
    this.button.append(this.text, icon('chevronUp', 12, 2.4));
    this.list = node('div', 'drawer meterpick__list');
    this.list.setAttribute('role', 'group');
    this.list.setAttribute('aria-label', label);
    this.list.hidden = true;
    this.items = [];
    for (const entry of METERS) this.list.append(entry === 'sep' ? node('div', 'drawer__sep') : this.item(entry));
    root.append(this.button, this.list);
    this.label = label;
    this.button.addEventListener('click', () => this.toggle());
    this.list.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      this.toggle(false);
      this.button.focus();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!this.list.hidden && !root.contains(event.target)) this.toggle(false);
    });
  }

  item({ meter, hint }) {
    const button = node('button', 'drawer__item meterpick__item');
    button.type = 'button';
    button.dataset.meter = meter;
    button.append(node('strong', 'meterpick__meter', meter), node('span', 'drawer__sub', hint));
    button.addEventListener('click', () => {
      this.toggle(false);
      if (meter !== this.meter) this.onPick(meter);
    });
    this.items.push(button);
    return button;
  }

  toggle(open = this.list.hidden) {
    this.list.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    if (open) (this.items.find((b) => b.dataset.meter === this.meter) ?? this.items[0]).focus();
  }

  /** Mostra a fórmula atual. Uma que não está na lista (vinda do acervo) entra no fim dela. */
  set(meter) {
    this.meter = meter;
    this.text.textContent = meter;
    this.button.setAttribute('aria-label', `${this.label}: ${meter}`);
    if (meter && !this.items.some((b) => b.dataset.meter === meter)) this.list.append(this.item({ meter, hint: 'desta transcrição' }));
    for (const button of this.items) button.setAttribute('aria-pressed', String(button.dataset.meter === meter));
  }

  set disabled(value) {
    this.button.disabled = value;
    if (value) this.toggle(false);
  }
}
