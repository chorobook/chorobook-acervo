// A grade das Cifras (a ReadingSheet da extensão), de dois jeitos: com todos os compassos, na ordem
// tocada (`compact: false`, a grade de editar, ao lado da faixa), ou a forma escrita (compacta, a
// Leitura), onde cada compasso escrito junta todas as vezes em que é tocado igual. O componente
// desenha, segue a agulha, seleciona um compasso (na forma, todas as vezes dele) e, com `onWrite`,
// abre o campo de escrever sobre a célula; o editor diz o que fazer com a escolha e com o texto
// (onPick, onWrite) e de onde vem o texto atual (textOf). Sem `onWrite`, a grade é só de ler.

import { compactLines, ReadingSheet } from '../vendor/chorobook.js';
import { readingPlays } from './cifras.js';

const CELLS = '.cby-cell[data-measures]';

export class CifraReading {
  /**
   * @param {HTMLElement} host a área da grade
   * @param {{ compact?: boolean, onSeek: (measure: number) => void, onPick: (measures: number[]) => void,
   *   onWrite?: (measures: number[], text: string) => void, textOf?: (measures: number[]) => string,
   *   editable: () => boolean, onField?: (input: HTMLInputElement) => void }} options `compact`: a
   *   forma escrita (padrão) ou todos os compassos; `onField`: o campo de escrever acabou de abrir
   *   (para o teclado de símbolos).
   */
  constructor(host, { compact = true, onSeek, onPick, onWrite, textOf, editable, onField }) {
    this.host = host;
    this.sheet = new ReadingSheet(onSeek, host);
    Object.assign(this, { compact, onPick, onWrite, textOf, editable, onField });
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
    // Com todos os compassos, cada célula é uma vez só (playsOf cai no compasso da própria célula).
    this.plays = this.compact ? readingPlays(compactLines(lines)) : new Map();
    this.sheet.draw(lines, this.compact);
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

  /** Seleciona todas as vezes de um compasso escrito (avisa onPick); null tira a seleção. */
  pick(measures) {
    if (measures && !this.editable()) return;
    this.selected = measures;
    this.paint();
    if (measures) this.onPick(measures);
  }

  paint() {
    const on = new Set(this.selected ?? []);
    for (const cell of this.host.querySelectorAll(CELLS)) cell.classList.toggle('cby-cell--sel', on.has(this.playsOf(cell)[0]));
  }

  /** Marca a seleção que veio de fora (a da faixa: os compassos `measures`), sem avisar onPick. */
  show(measures) {
    this.selected = measures;
    this.paint();
  }

  /** Escreve os acordes de um compasso escrito, num campo sobre a célula (a selecionada, sem `cell`). */
  edit(cell = this.host.querySelector('.cby-cell--sel')) {
    if (!cell || !this.onWrite || !this.editable()) return;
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
    this.onField?.(input);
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
