// Campo de andamento com duas setas pequenas, uma sobre a outra: cada clique soma ou tira 1 (com
// Shift, 5); as setas do teclado fazem o mesmo. Cliques seguidos viram uma mudança só (aplicada um
// pouco depois do último); Enter ou sair do campo aplica na hora e fecha (onClose). Sem `auto`
// (vários compassos de uma vez), só Enter (ou o Aplicar de fora, com commit) aplica: as setas só
// mudam o número, que fica até aplicar ou até mostrar outro valor (set).

import { icon } from './icons.js';

/** O valor do campo mais `delta`, dentro de [min, max]; null se o campo não tem número. */
export function stepValue(text, delta, { min, max }) {
  const value = Number(String(text).replace(',', '.'));
  if (!Number.isFinite(value) || String(text).trim() === '') return null;
  return Math.min(max, Math.max(min, Math.round(value) + delta));
}

export class Stepper {
  /**
   * Põe as setas ao lado de `input`. `onCommit(text)` aplica o valor; `onClose()` depois de Enter,
   * Esc ou sair do campo. `delay`: quanto esperar depois do último clique numa seta para aplicar.
   */
  constructor(input, { onCommit, onClose = () => {}, min = 20, max = 400, step = 1, bigStep = 5, delay = 600 }) {
    this.input = input;
    this.options = { onCommit, onClose, min, max, step, bigStep, delay };
    this.committed = input.value;
    this.timer = null;
    /** Aplicar sozinho (setas e sair do campo) ou só no Enter. */
    this.auto = true;
    this.root = document.createElement('span');
    this.root.className = 'stepper';
    input.replaceWith(this.root);
    const arrows = document.createElement('span');
    arrows.className = 'stepper__arrows';
    arrows.append(this.arrow('Mais 1 (Shift: mais 5)', 1), this.arrow('Menos 1 (Shift: menos 5)', -1));
    this.root.append(input, arrows);
    input.addEventListener('keydown', (event) => this.onKey(event));
    this.root.addEventListener('focusout', (event) => {
      if (this.root.contains(event.relatedTarget)) return;
      if (this.auto) this.commit();
      this.options.onClose();
    });
  }

  /** A de baixo é a de cima girada (o CSS gira). */
  arrow(label, sign) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `stepper__arrow stepper__arrow--${sign > 0 ? 'up' : 'down'}`;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.tabIndex = -1;
    button.append(icon('chevronUp', 10, 3));
    // Sem tirar o foco do campo: a mudança continua sendo dele.
    button.addEventListener('pointerdown', (event) => event.preventDefault());
    button.addEventListener('click', (event) => this.nudge(sign, event.shiftKey));
    return button;
  }

  onKey(event) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.nudge(event.key === 'ArrowUp' ? 1 : -1, event.shiftKey);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.commit();
      this.options.onClose();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.cancel();
    }
  }

  nudge(sign, big) {
    const { step, bigStep, min, max, delay } = this.options;
    const value = stepValue(this.input.value || this.committed, sign * (big ? bigStep : step), { min, max });
    if (value === null) return;
    this.input.value = String(value);
    if (!this.auto) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.commit(), delay);
  }

  /** Aplica, se o valor mudou desde o último aplicado (ou mostrado por set). */
  commit() {
    clearTimeout(this.timer);
    this.timer = null;
    if (this.input.value.trim() === this.committed.trim()) return;
    this.committed = this.input.value;
    this.options.onCommit(this.input.value);
  }

  cancel() {
    clearTimeout(this.timer);
    this.timer = null;
    this.input.value = this.committed;
    this.options.onClose();
  }

  /** Um valor escrito ou ajustado nas setas que ainda não foi aplicado. */
  get dirty() {
    return this.timer !== null || this.input.value.trim() !== this.committed.trim();
  }

  /**
   * Mostra um valor sem aplicar (o da seleção nova). Com `auto`, não troca um valor ainda não
   * aplicado (ele vai ser aplicado); sem, descarta. Diz se trocou.
   */
  set(text) {
    if (this.auto && this.dirty) return false;
    clearTimeout(this.timer);
    this.timer = null;
    this.committed = text;
    this.input.value = text;
    return true;
  }

  set disabled(off) {
    this.input.disabled = off;
    for (const button of this.root.querySelectorAll('button')) button.disabled = off;
  }
}
