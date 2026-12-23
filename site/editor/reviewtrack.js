// A música em leitura como o usuário da extensão vê no YouTube: uma trilha de compassos da mesma
// largura (a de layoutMeasures, a mesma da extensão), os acordes no tempo em que caem, a agulha
// parada a 30% e a trilha andando com o vídeo. Clicar num compasso leva a agulha.

import { chordKey, layoutMeasures } from '../vendor/chorobook.js';

const PART_KEYS = new Set(['A', 'B', 'C', 'D', 'E']);
/** Os mesmos números da trilha da extensão (src/content/strip.ts). */
const MEASURE_MIN_WIDTH = 132;
const MEASURE_MAX_WIDTH = 260;
const CHORD_FONT = '700 24px Roboto, Arial, sans-serif';
const CHORD_PADDING = 8 + 8;
const PLAYHEAD_AT = 0.3;

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

function stacked(meter, className, parent) {
  const box = node('span', className, parent);
  for (const number of meter.split('/')) node('span', '', box, number);
  return box;
}

let measureContext = null;
function textWidth(text) {
  measureContext ??= document.createElement('canvas').getContext('2d');
  measureContext.font = CHORD_FONT;
  return measureContext.measureText(text).width;
}

export class ReviewTrack {
  /** `onSeek(time)` num clique num compasso. */
  constructor(root, { onSeek }) {
    this.root = root;
    root.classList.add('ltrack');
    this.track = node('div', 'ltrack__bars', root);
    node('div', 'ltrack__playhead', root);
    this.bars = [];
    this.cells = [];
    this.width = MEASURE_MIN_WIDTH;
    this.active = { measure: null, beat: null };
    root.addEventListener('click', (event) => {
      const cell = event.target.closest('.lbar');
      const bar = cell && this.bars[this.cells.indexOf(cell)];
      if (bar) onSeek(bar.start + 0.001);
    });
  }

  /** `lines` de readingLines. */
  render(lines) {
    this.bars = lines.flatMap((line) => line.bars.map((bar, i) => ({ ...bar, part: line.part, label: i === 0 ? line.label : null })));
    const beatsIn = (m) => this.bars[m]?.beats ?? 2;
    const layout = layoutMeasures(
      this.bars.flatMap((bar) => bar.marks.map((mark) => ({ measure: bar.index, beat: mark.beat, width: textWidth(mark.name) }))),
      { beatsIn, padding: CHORD_PADDING, min: MEASURE_MIN_WIDTH, max: MEASURE_MAX_WIDTH, minScale: 0.6 },
    );
    this.width = layout.measureWidth;
    this.root.style.setProperty('--measure-width', `${this.width}px`);
    this.active = { measure: null, beat: null };
    this.cells = this.bars.map((bar) => this.cellOf(bar, layout.scales));
    this.track.replaceChildren(...this.cells);
    if (this.bars[0]?.meter && this.bars[0].meter !== 'livre') stacked(this.bars[0].meter, 'ltrack__signature', this.track);
  }

  cellOf(bar, scales) {
    const cell = node('div', 'lbar');
    cell.dataset.part = bar.part === null ? 'none' : PART_KEYS.has(bar.part) ? bar.part : 'other';
    if (bar.label !== null) {
      cell.classList.add('lbar--part-start');
      if (bar.part !== null) node('span', 'lbar__part', cell, bar.label);
    }
    if (bar.meter === 'livre') {
      cell.classList.add('lbar--free');
      node('span', 'lbar__free', cell, 'livre');
    } else if (bar.meter && bar.index > 0) {
      stacked(bar.meter, 'lbar__meter', cell);
    }
    if (bar.bpm) node('span', 'lbar__bpm', cell, `♩ ${bar.bpm}`);
    node('span', 'lbar__num', cell, String(bar.index + 1));
    if (bar.ending) node('span', bar.endingStart ? 'lbar__ending' : 'lbar__ending lbar__ending--continued', cell, bar.endingStart ? `${bar.ending}.` : '');
    const chords = node('div', 'lbar__chords', cell);
    for (const mark of bar.marks) {
      const chord = node('span', 'lbar__chord', chords, mark.name);
      chord.style.left = `${(mark.beat / bar.beats) * 100}%`;
      const scale = scales.get(chordKey(bar.index, mark.beat));
      if (scale !== undefined) chord.style.fontSize = `${scale}em`;
    }
    const beats = node('div', 'lbar__beats', cell);
    for (let b = 0; b < bar.beats; b++) node('span', b === 0 ? 'lbar__beat lbar__beat--down' : 'lbar__beat', beats);
    cell.title = `Compasso ${bar.index + 1}: pôr a agulha aqui`;
    return cell;
  }

  /** A cada quadro, com a posição de positionInGrid (null fora da grade): a trilha anda sob a agulha. */
  follow(position) {
    if (this.root.hidden || this.cells.length === 0) return;
    const offset = Math.max(0, position?.offset ?? 0);
    this.track.style.transform = `translateX(${this.root.clientWidth * PLAYHEAD_AT - offset * this.width}px)`;
    const measure = position && position.measure >= 0 ? position.measure : null;
    const beat = measure === null ? null : position.beat;
    if (measure === this.active.measure && beat === this.active.beat) return;
    this.dot(this.active, false);
    this.cells[this.active.measure]?.classList.remove('lbar--active');
    this.cells[measure]?.classList.add('lbar--active');
    this.dot({ measure, beat }, true);
    this.active = { measure, beat };
  }

  dot({ measure, beat }, on) {
    if (measure === null || beat === null) return;
    this.cells[measure]?.querySelectorAll('.lbar__beat')[beat]?.classList.toggle('lbar__beat--active', on);
  }
}
