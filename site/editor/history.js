// Desfazer: guarda estados anteriores (objetos que não mudam), até um limite.

export class History {
  constructor(limit = 100) {
    this.limit = limit;
    this.states = [];
  }

  get canUndo() {
    return this.states.length > 0;
  }

  push(state) {
    this.states = [...this.states, state].slice(-this.limit);
  }

  /** O estado que o próximo desfazer devolveria, sem tirá-lo. */
  peek() {
    return this.states.at(-1) ?? null;
  }

  /** O estado anterior, ou null se não há o que desfazer. */
  undo() {
    return this.states.pop() ?? null;
  }

  clear() {
    this.states = [];
  }
}
