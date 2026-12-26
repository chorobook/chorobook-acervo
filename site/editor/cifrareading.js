// A grade das Cifras (a ReadingSheet da extensão), de dois jeitos: com todos os compassos, na ordem
// tocada (`compact: false`, a grade de editar, ao lado da faixa), ou a forma escrita (compacta, a
// Leitura), onde cada compasso escrito junta todas as vezes em que é tocado igual. O componente
// desenha e segue a agulha. Com todos os compassos, a seleção é a do resto do editor (MeasureSelect:
// clique, Shift+clique, arrastar, clique direito, avisando onSelect e onMenu); na forma, o clique
// escolhe um compasso escrito (todas as vezes dele, onPick). Com `onEdit`, avisa o duplo clique (ou
// Enter) para o editor abrir o campo de escrever sobre a célula (MeasureField); sem ele, é só de ler.

import { compactLines, ReadingSheet } from '../vendor/chorobook.js';
import { readingPlays } from './cifras.js';
import { markSelection, MeasureSelect } from './measureselect.js';

const CELLS = '.cby-cell[data-measures]';

export class CifraReading {
  /**
   * @param {HTMLElement} host a área da grade
   * @param {{ compact?: boolean, onSeek: (measure: number) => void, onPick?: (measures: number[]) => void,
   *   onSelect?: (from: number | null, to: number | null) => void, onMenu?: (x: number, y: number) => void,
   *   onPickPart?: (start: number) => void, onPartMenu?: (start: number, x: number, y: number) => void,
   *   onEdit?: (measures: number[], at: number | null) => void, editable: () => boolean }} options
   *   `compact`: a forma escrita (padrão, com onPick) ou todos os compassos (com onSelect e onMenu, e
   *   o rótulo da linha que começa uma parte como a etiqueta da linear: onPickPart e onPartMenu);
   *   `onEdit(vezes, onde)`: o duplo clique (onde: a fração dos acordes da célula, de 0 a 1) ou o
   *   Enter (null).
   */
  constructor(host, { compact = true, onSeek, onPick, onSelect, onMenu, onPickPart, onPartMenu, onEdit, editable }) {
    this.host = host;
    this.sheet = new ReadingSheet(onSeek, host);
    Object.assign(this, { compact, onPick, onEdit, editable });
    /** As vezes de cada compasso escrito, pela primeira (readingPlays), da última leitura desenhada. */
    this.plays = new Map();
    /** As vezes do compasso escrito selecionado, ou null. */
    this.selected = null;
    const measureOf = (target) => {
      const cell = target?.closest?.(CELLS);
      return cell ? this.playsOf(cell)[0] : null;
    };
    if (compact) {
      host.addEventListener('click', (event) => {
        const cell = event.target.closest(CELLS);
        if (cell) this.pick(this.playsOf(cell));
      });
    } else {
      // Com o ponteiro capturado ao arrastar, o compasso sob ele vem pela posição (várias linhas).
      this.picker = new MeasureSelect(host, {
        indexOf: (event) => (editable() ? measureOf(event.target) : null),
        indexAt: (event) => measureOf(document.elementFromPoint(event.clientX, event.clientY)),
        count: () => this.host.querySelectorAll(CELLS).length,
        onSelect,
        onPick: (measure) => onSeek(measure),
        onMenu,
      });
      // O rótulo da parte (só na primeira linha dela): o compasso onde a parte começa.
      const partAt = (event) => {
        const label = event.target.closest('.cby-row__label');
        if (!label?.textContent.trim() || !editable()) return null;
        return measureOf(label.closest('.cby-row')?.querySelector(CELLS));
      };
      host.addEventListener('click', (event) => {
        const start = partAt(event);
        if (start !== null) onPickPart?.(start);
      });
      host.addEventListener('contextmenu', (event) => {
        const start = partAt(event);
        if (start === null || !onPartMenu) return;
        event.preventDefault();
        onPickPart?.(start);
        onPartMenu(start, event.clientX, event.clientY);
      });
    }
    host.addEventListener('dblclick', (event) => {
      this.picker?.reclick.cancel();
      this.edit(event.target.closest(CELLS), event.target);
    });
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

  /** A agulha na posição `offset` (em compassos; null: fora); o laranja do compasso só tocando. */
  follow(offset, playing) {
    this.sheet.follow(offset, playing);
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
    markSelection([...this.host.querySelectorAll(CELLS)], (cell) => on.has(this.playsOf(cell)[0]));
    for (const row of this.host.querySelectorAll('.cby-row')) {
      const first = row.querySelector(CELLS);
      const label = row.querySelector('.cby-row__label');
      label?.classList.toggle('cby-row__label--picked', this.part !== null && this.part !== undefined && !!first && label.textContent.trim() !== '' && this.playsOf(first)[0] === this.part);
    }
  }

  /** Marca a parte escolhida (pelo compasso onde começa; null: nenhuma), como a etiqueta da linear. */
  selectPart(start) {
    this.part = start;
    this.paint();
  }

  /** Marca a seleção que veio de fora (a do editor: os compassos `measures`, seguidos), sem avisar. */
  show(measures) {
    this.selected = measures;
    this.picker?.select(measures?.length ? { from: measures[0], to: measures.at(-1) } : null);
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
    return this.playsOf(cells[Math.min(column, cells.length - 1)])[0];
  }

  /** A célula onde o compasso tocado `measure` aparece, ou null. */
  cellOf(measure) {
    return [...this.host.querySelectorAll(CELLS)].find((cell) => this.playsOf(cell).includes(measure)) ?? null;
  }

  /** Avisa onEdit com as vezes da célula e onde, nela, foi o duplo clique (a fração dos acordes). */
  edit(cell, target = null) {
    if (!cell || !this.onEdit || !this.editable()) return;
    const measures = this.playsOf(cell);
    if (this.compact) this.pick(measures);
    const chords = [...cell.querySelectorAll('.cby-cell__chord')];
    const at = target ? chords.indexOf(target.closest('.cby-cell__chord')) : -1;
    this.onEdit(measures, at < 0 ? null : at / chords.length);
  }
}
