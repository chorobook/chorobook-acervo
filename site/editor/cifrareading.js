// A leitura nas Cifras: a forma escrita (a ReadingSheet da extensão, compacta), onde cada compasso
// escrito vale por todas as vezes em que é tocado igual. O componente desenha, segue a agulha,
// seleciona um compasso escrito (todas as vezes dele) e abre o campo de escrever sobre a célula; o
// editor diz o que fazer com a escolha e com o texto (onPick, onWrite) e de onde vem o texto atual
// (textOf).

import { compactLines, ReadingSheet } from '../vendor/chorobook.js';
import { readingPlays } from './cifras.js';

const CELLS = '.cby-cell[data-measures]';

export class CifraReading {
  /**
   * @param {HTMLElement} host a área da grade
   * @param {{ onSeek: (measure: number) => void, onPick: (measures: number[]) => void,
   *   onWrite: (measures: number[], text: string) => void, textOf: (measures: number[]) => string,
   *   editable: () => boolean }} options
   */
  constructor(host, { onSeek, onPick, onWrite, textOf, editable }) {
    this.host = host;
    this.sheet = new ReadingSheet(onSeek, host);
    Object.assign(this, { onPick, onWrite, textOf, editable });
    /** As vezes de cada compasso escrito, pela primeira (readingPlays), da última leitura desenhada. */
    this.plays = new Map();
    /** As vezes do compasso escrito selecionado, ou null. */
    this.selected = null;
    host.addEventListener('click', (event) => {
      const cell = event.target.closest(CELLS);
      if (cell) this.pick(this.playsOf(cell));
    });
    host.addEventListener('dblclick', (event) => this.edit(event.target.closest(CELLS)));
    host.addEventListener('keydown', (event) => {
      const cell = event.target.closest?.(CELLS);
      if (event.key !== 'Enter' || !cell) return;
      // O Enter numa célula (um botão) escreve, em vez de clicar.
      event.preventDefault();
      event.stopPropagation();
      this.edit(cell);
    });
  }

  /** Desenha as linhas da música; a seleção fica se o compasso escrito dela ainda existe. */
  draw(lines) {
    this.plays = readingPlays(compactLines(lines));
    this.sheet.draw(lines, true);
    if (this.selected && !this.plays.has(this.selected[0])) this.selected = null;
    this.paint();
  }

  /** A agulha no compasso tocado `measure` (null: fora). */
  follow(measure) {
    this.sheet.follow(measure);
  }

  /** As vezes do compasso escrito de uma célula da grade. */
  playsOf(cell) {
    const shown = cell.dataset.measures.split(' ').map(Number);
    return this.plays.get(shown[0]) ?? shown;
  }

  /** As vezes do compasso escrito em que o compasso tocado `measure` cai, ou null. */
  playsAt(measure) {
    const cell = [...this.host.querySelectorAll(CELLS)].find((item) => this.playsOf(item).includes(measure));
    return cell ? this.playsOf(cell) : null;
  }

  /** Seleciona todas as vezes de um compasso escrito (avisa onPick); null tira a seleção. */
  pick(measures) {
    if (measures && !this.editable()) return;
    this.selected = measures;
    this.paint();
    if (measures) this.onPick(measures);
  }

  paint() {
    const key = this.selected?.[0];
    for (const cell of this.host.querySelectorAll(CELLS)) cell.classList.toggle('cby-cell--sel', key !== undefined && this.playsOf(cell)[0] === key);
  }

  /** Escreve os acordes de um compasso escrito, num campo sobre a célula (a selecionada, sem `cell`). */
  edit(cell = this.host.querySelector('.cby-cell--sel')) {
    if (!cell || !this.editable()) return;
    const measures = this.playsOf(cell);
    this.pick(measures);
    const input = document.createElement('input');
    input.className = 'field creading__edit';
    input.setAttribute('aria-label', `Acordes do compasso, nas ${measures.length} vezes`);
    input.value = this.textOf(measures);
    const box = this.host.getBoundingClientRect();
    const rect = cell.getBoundingClientRect();
    Object.assign(input.style, {
      left: `${rect.left - box.left + this.host.scrollLeft}px`,
      top: `${rect.top - box.top + this.host.scrollTop}px`,
      width: `${Math.max(rect.width, 160)}px`,
      height: `${rect.height}px`,
    });
    this.host.append(input);
    input.focus();
    input.select();
    let closed = false;
    const close = (save) => {
      if (closed) return;
      closed = true;
      const text = input.value.trim();
      input.remove();
      if (save) this.onWrite(measures, text);
    };
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') close(true);
      if (event.key === 'Escape') close(false);
    });
    input.addEventListener('blur', () => close(true));
  }
}
