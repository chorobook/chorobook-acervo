// A grade de editar das Cifras (a ReadingSheet da extensão, com todos os compassos, na ordem tocada),
// ao lado da linear. O componente desenha e segue a agulha; os gestos são os mesmos da linear e do
// Tempo (MeasureGestures): selecionar (clique, Shift+clique, arrastar, clique direito), escolher um
// compasso leva a agulha, o duplo clique (ou o Enter) escreve (onEdit, com a fração dos acordes da
// célula sob o ponteiro, para o editor pôr o cursor no acorde certo) e a etiqueta da parte escolhe a
// parte (clique direito: as ações dela).

import { ReadingSheet } from '../vendor/chorobook.js';
import { MeasureGestures } from './measuregestures.js';
import { markSelection } from './measureselect.js';

const CELLS = '.cby-cell[data-measures]';

/** O compasso de uma célula (na grade com todos os compassos, cada célula é um só). */
const measureOfCell = (cell) => Number(cell.dataset.measures.split(' ')[0]);

export class CifraGrid {
  /**
   * @param {HTMLElement} host a área da grade
   * @param {{ onSeek: (measure: number) => void, onSelect: (from: number | null, to: number | null) => void,
   *   onMenu: (x: number, y: number) => void, onPickPart: (start: number) => void,
   *   onPartMenu: (start: number, x: number, y: number) => void,
   *   onEdit: (measure: number, at: number | null) => void, editable: () => boolean }} options
   *   `onEdit(compasso, onde)`: o duplo clique (onde: a fração dos acordes da célula, de 0 a 1) ou o
   *   Enter (null).
   */
  constructor(host, { onSeek, onSelect, onMenu, onPickPart, onPartMenu, onEdit, editable }) {
    this.host = host;
    this.sheet = new ReadingSheet(onSeek, host);
    this.selection = null;
    this.part = null;
    const measureOf = (target) => {
      const cell = target?.closest?.(CELLS);
      return cell ? measureOfCell(cell) : null;
    };
    this.gestures = new MeasureGestures(host, {
      measureOf,
      // Com o ponteiro preso ao arrastar, o compasso sob ele vem pela posição (várias linhas).
      measureAt: (event) => measureOf(document.elementFromPoint(event.clientX, event.clientY)),
      count: () => this.host.querySelectorAll(CELLS).length,
      editable,
      onSelect,
      onSeek,
      onMenu,
      onEdit: (measure, event) => onEdit(measure, event ? this.chordAt(measure, event.target) : null),
      // A etiqueta da parte (só na primeira linha dela): o compasso onde a parte começa.
      partOf: (target) => (target.closest('.cby-row__label .cby-part-tag') ? measureOf(target.closest('.cby-row')?.querySelector(CELLS)) : null),
      onPart: (start) => {
        if (editable()) onPickPart(start);
      },
      onPartMenu,
    });
    this.picker = this.gestures.picker;
  }

  /** Desenha as linhas da música, com a seleção e a parte escolhida de antes. */
  draw(lines) {
    this.sheet.draw(lines, false);
    this.paint();
  }

  /** A agulha na posição `offset` (em compassos; null: fora); o laranja do compasso só tocando. */
  follow(offset, playing) {
    this.sheet.follow(offset, playing);
  }

  paint() {
    const { selection, part } = this;
    markSelection([...this.host.querySelectorAll(CELLS)], (cell) => {
      const measure = measureOfCell(cell);
      return selection !== null && measure >= selection.from && measure <= selection.to;
    });
    for (const row of this.host.querySelectorAll('.cby-row')) {
      const first = row.querySelector(CELLS);
      const tag = row.querySelector('.cby-row__label .cby-part-tag');
      tag?.classList.toggle('cby-part-tag--picked', part !== null && !!first && measureOfCell(first) === part);
    }
  }

  /** Marca a parte escolhida (pelo compasso onde começa; null: nenhuma), como a etiqueta da linear. */
  selectPart(start) {
    this.part = start;
    this.paint();
  }

  /** Marca a seleção que veio de fora ({ from, to } ou null), sem avisar. */
  show(selection) {
    this.selection = selection;
    this.picker.select(selection);
    this.paint();
  }

  /**
   * ↑ e ↓: o compasso na mesma coluna da linha de cima ou de baixo (`dir` 'up' ou 'down'; o último da
   * linha, se ela for mais curta), ou null na primeira ou na última linha.
   */
  neighbor(measure, dir) {
    const cell = this.cellOf(measure);
    if (!cell) return null;
    const rows = [...this.host.querySelectorAll('.cby-row__bars')].filter((row) => row.querySelector(CELLS));
    const at = rows.indexOf(cell.parentElement);
    const next = rows[at + (dir === 'up' ? -1 : 1)];
    if (at < 0 || !next) return null;
    const column = [...cell.parentElement.querySelectorAll(CELLS)].indexOf(cell);
    const cells = [...next.querySelectorAll(CELLS)];
    return measureOfCell(cells[Math.min(column, cells.length - 1)]);
  }

  /** A célula do compasso `measure`, ou null. */
  cellOf(measure) {
    return [...this.host.querySelectorAll(CELLS)].find((cell) => measureOfCell(cell) === measure) ?? null;
  }

  /** Onde, entre os acordes da célula do compasso, está o alvo do duplo clique (de 0 a 1), ou null. */
  chordAt(measure, target) {
    const chords = [...(this.cellOf(measure)?.querySelectorAll('.cby-cell__chord') ?? [])];
    const at = chords.indexOf(target?.closest?.('.cby-cell__chord'));
    return at < 0 ? null : at / chords.length;
  }
}
