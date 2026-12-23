// Em toda a edição, clicar de novo no único item selecionado tira a seleção. Espera o tempo de um
// clique duplo: o duplo abre a edição do item, e a barra da seleção sumindo no meio dele mexeria a
// página sob o segundo clique.

/** Quanto esperar por um segundo clique antes de tirar a seleção. */
export const DOUBLE_CLICK_MS = 300;

export class Reclick {
  /** `onClear()`: tira a seleção. */
  constructor(onClear) {
    this.onClear = onClear;
    this.pending = false;
    this.timer = null;
  }

  /**
   * No pointerdown em `index`, com a seleção de agora: true se é o único selecionado (sem Shift).
   * Aí quem chama não seleciona de novo; a seleção sai no clique.
   */
  press(index, selection, event) {
    this.pending = !event.shiftKey && selection?.from === index && selection?.to === index;
    return this.pending;
  }

  /** No click: se o press marcou, a seleção sai depois da espera. */
  click() {
    if (!this.pending) return;
    this.pending = false;
    clearTimeout(this.timer);
    this.timer = setTimeout(this.onClear, DOUBLE_CLICK_MS);
  }

  /** No clique duplo: a seleção fica. */
  cancel() {
    clearTimeout(this.timer);
  }
}
