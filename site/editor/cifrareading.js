// A grade das Cifras (a ReadingSheet da extensão), de dois jeitos: com todos os compassos, na ordem
// tocada (`compact: false`, a grade de editar, ao lado da faixa), ou a forma escrita (compacta, a
// Leitura), onde cada compasso escrito junta todas as vezes em que é tocado igual. O componente
// desenha, segue a agulha, seleciona um compasso (na forma, todas as vezes dele) e, com `onEdit`,
// avisa o duplo clique (ou Enter) para o editor abrir o campo de escrever sobre a célula
// (MeasureField). Sem `onEdit`, a grade é só de ler.

import { compactLines, ReadingSheet } from '../vendor/chorobook.js';
import { readingPlays } from './cifras.js';
import { markSelected } from './measureselect.js';

const CELLS = '.cby-cell[data-measures]';

export class CifraReading {
  /**
   * @param {HTMLElement} host a área da grade
   * @param {{ compact?: boolean, onSeek: (measure: number) => void, onPick: (measures: number[]) => void,
   *   onEdit?: (measures: number[], at: number | null) => void, editable: () => boolean }} options
   *   `compact`: a forma escrita (padrão) ou todos os compassos; `onEdit(vezes, onde)`: o duplo
   *   clique (onde: a fração dos acordes da célula, de 0 a 1) ou o Enter (null).
   */
  constructor(host, { compact = true, onSeek, onPick, onEdit, editable }) {
    this.host = host;
    this.sheet = new ReadingSheet(onSeek, host);
    Object.assign(this, { compact, onPick, onEdit, editable });
    /** As vezes de cada compasso escrito, pela primeira (readingPlays), da última leitura desenhada. */
    this.plays = new Map();
    /** As vezes do compasso escrito selecionado, ou null. */
    this.selected = null;
    host.addEventListener('click', (event) => {
      const cell = event.target.closest(CELLS);
      if (cell) this.pick(this.playsOf(cell));
    });
    host.addEventListener('dblclick', (event) => this.edit(event.target.closest(CELLS), event.target));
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
    for (const cell of this.host.querySelectorAll(CELLS)) markSelected(cell, on.has(this.playsOf(cell)[0]));
  }

  /** Marca a seleção que veio de fora (a da faixa: os compassos `measures`), sem avisar onPick. */
  show(measures) {
    this.selected = measures;
    this.paint();
  }

  /** A célula onde o compasso tocado `measure` aparece, ou null. */
  cellOf(measure) {
    return [...this.host.querySelectorAll(CELLS)].find((cell) => this.playsOf(cell).includes(measure)) ?? null;
  }

  /** Avisa onEdit com as vezes da célula e onde, nela, foi o duplo clique (a fração dos acordes). */
  edit(cell, target = null) {
    if (!cell || !this.onEdit || !this.editable()) return;
    const measures = this.playsOf(cell);
    this.pick(measures);
    const chords = [...cell.querySelectorAll('.cby-cell__chord')];
    const at = target ? chords.indexOf(target.closest('.cby-cell__chord')) : -1;
    this.onEdit(measures, at < 0 ? null : at / chords.length);
  }
}
