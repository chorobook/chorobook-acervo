// A seleção de compassos, a mesma em Tempo (as células) e em Cifras (a linear e a grade): um clique escolhe um compasso; Shift+clique ou arrastar estende a partir da âncora; de
// novo no único selecionado, tira a seleção (Reclick, depois da espera do clique duplo); clique
// direito num compasso de fora escolhe ele e abre o menu; Enter pelo teclado (um click sem ponteiro)
// escolhe o compasso em foco. Pelo teclado (step e moveTo), as setas andam com a ponta que se move
// (o cursor) e, com Shift, estendem a partir da âncora.
//
// Os gestos e a marca: quem usa desenha a seleção com markSelection (a mesma cara em todo o editor: as
// células do Tempo, a linear e a grade das Cifras; um retângulo em volta de cada trecho seguido) e decide o que escolher um compasso faz (levar a
// agulha, rolar a faixa). As teclas das ações ficam em selectionkeys.js.

import { Reclick } from './reclick.js';

/** Se o compasso `index` está em `selection` ({ from, to } ou null). */
export const inSelection = (selection, index) => selection !== null && index >= selection.from && index <= selection.to;

/**
 * Marca os compassos selecionados entre `elements` (na ordem): a classe msel e o aria-pressed, e as
 * pontas de cada trecho seguido na mesma linha (msel--start, msel--end), para o CSS desenhar um
 * retângulo só em volta dele. Na grade, cada linha (o mesmo pai) fecha o seu retângulo.
 */
export function markSelection(elements, isOn) {
  const on = elements.map(isOn);
  const joined = (a, b) => on[a] && on[b] && elements[a].parentElement === elements[b].parentElement;
  elements.forEach((element, k) => {
    element.classList.toggle('msel', on[k]);
    element.classList.toggle('msel--start', on[k] && !(k > 0 && joined(k - 1, k)));
    element.classList.toggle('msel--end', on[k] && !(k < elements.length - 1 && joined(k, k + 1)));
    if (element.tagName === 'BUTTON') element.setAttribute('aria-pressed', String(on[k]));
  });
}

export class MeasureSelect {
  /**
   * `row`: o elemento com os compassos. `indexOf(event)`: o compasso do alvo (ou null); `indexAt(event)`:
   * o compasso sob o ponteiro (clientX e clientY: a grade tem várias linhas), para o arraste;
   * `count()`: quantos compassos há (as setas param nas pontas).
   * `onSelect(from, to)` (null, null: sem seleção); `onPick(index)` depois de escolher um compasso só;
   * `onMenu(x, y)` no clique direito.
   */
  constructor(row, { indexOf, indexAt, count = () => Infinity, onSelect, onPick = () => {}, onMenu = null }) {
    this.row = row;
    this.options = { indexOf, indexAt, count, onSelect, onPick, onMenu };
    this.selection = null;
    this.anchor = null;
    /** A ponta que anda com as setas (a última escolhida). */
    this.cursor = null;
    this.dragging = false;
    this.reclick = new Reclick(() => this.clear());
    row.addEventListener('pointerdown', (event) => this.down(event));
    row.addEventListener('pointermove', (event) => {
      if (this.dragging) this.extendTo(indexAt(event));
    });
    row.addEventListener('pointerup', () => {
      this.dragging = false;
    });
    row.addEventListener('click', (event) => {
      this.reclick.click();
      // Pelo teclado (Enter ou espaço num compasso em foco): escolhe só ele.
      const index = indexOf(event);
      if (event.detail === 0 && index !== null) this.pick(index);
    });
    if (onMenu) {
      row.addEventListener('contextmenu', (event) => {
        const index = indexOf(event);
        if (index === null) return;
        event.preventDefault();
        if (!this.has(index)) this.pick(index);
        onMenu(event.clientX, event.clientY);
      });
    }
  }

  down(event) {
    if (event.button !== 0) return;
    const { indexOf } = this.options;
    const index = indexOf(event);
    if (index === null || event.target.closest?.('input')) return;
    if (this.reclick.press(index, this.selection, event)) return;
    this.grab(event);
    if (event.shiftKey && this.anchor !== null) this.extendTo(index);
    else this.pick(index);
  }

  grab(event) {
    this.dragging = true;
    this.row.setPointerCapture?.(event.pointerId);
  }

  /** Se o compasso `index` está na seleção. */
  has(index) {
    return this.selection !== null && index >= this.selection.from && index <= this.selection.to;
  }

  /** Um compasso só: vira a âncora da seleção. */
  pick(index) {
    this.anchor = index;
    this.cursor = index;
    this.options.onSelect(index, index);
    this.options.onPick(index);
  }

  /** Da âncora até `index`. */
  extendTo(index) {
    if (index === null || this.anchor === null) return;
    this.cursor = index;
    const from = Math.min(this.anchor, index);
    const to = Math.max(this.anchor, index);
    if (this.selection?.from !== from || this.selection?.to !== to) this.options.onSelect(from, to);
  }

  /** Um trecho escolhido de fora (a visão geral das Cifras), com a âncora no começo. */
  range(from, to) {
    this.anchor = from;
    this.options.onSelect(from, to);
  }

  clear() {
    this.anchor = null;
    this.options.onSelect(null, null);
  }

  /** A seleção de agora (desenhada por quem usa): a âncora e o cursor ficam dentro dela. */
  select(selection) {
    this.selection = selection;
    if (!selection) this.anchor = null;
    else if (this.anchor === null || this.anchor < selection.from || this.anchor > selection.to) this.anchor = selection.from;
    if (!this.has(this.cursor ?? -1)) this.cursor = selection ? (this.anchor === selection.from ? selection.to : selection.from) : null;
  }

  /** O compasso do cursor (a ponta que anda), ou null sem seleção. */
  cursorIndex() {
    return this.selection ? this.cursor : null;
  }

  /** As setas: o cursor vai para `target` (um compasso só) ou, com `extend`, estende da âncora até ele. */
  moveTo(target, extend) {
    if (target === null || target < 0 || target >= this.options.count()) return;
    if (extend && this.anchor !== null) this.extendTo(target);
    else this.pick(target);
  }

  /** ← e →: o cursor anda `delta` compassos. */
  step(delta, extend) {
    const at = this.cursorIndex();
    if (at !== null) this.moveTo(at + delta, extend);
  }
}
