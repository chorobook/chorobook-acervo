// A música em leitura numa trilha (painel 4, visão linear): a mesma faixa das cifras, completa e só
// para ler. Em cima as partes; embaixo os compassos, todos da mesma largura, com o número, a casa, o
// ♩ onde muda, a fórmula grande colada na barra (como na grade) onde começa ou muda e os acordes nas
// casas. A agulha fica parada a 30% e a
// trilha anda com o vídeo; o tempo da agulha acende. Clicar num compasso leva a agulha.

import { drawSlots, measureWidth, slotsOf } from './measurebox.js';
import { partClass } from './partcolor.js';

const PLAYHEAD_AT = 0.3;

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

/** A fórmula empilhada (2 sobre 4), ou "livre". */
function signature(meter, parent) {
  const box = node('span', meter === 'livre' ? 'cbar__sig cbar__sig--free' : 'cbar__sig', parent);
  if (meter === 'livre') box.textContent = 'livre';
  else for (const number of meter.split('/')) node('span', '', box, number);
}

export class ReviewTrack {
  /** `onSeek(time)` num clique num compasso. */
  constructor(root, { onSeek }) {
    this.root = root;
    root.classList.add('ltrack');
    this.track = node('div', 'ltrack__bars', root);
    this.partRow = node('div', 'ltrack__parts', this.track);
    this.measureRow = node('div', 'ltrack__measures', this.track);
    node('div', 'ltrack__playhead', root);
    this.bars = [];
    this.cells = [];
    this.width = 0;
    this.active = { measure: null, slot: null };
    this.measureRow.addEventListener('click', (event) => {
      const bar = this.bars[this.cells.indexOf(event.target.closest('.cbar'))];
      if (bar) onSeek(bar.start + 0.001);
    });
  }

  /** `lines` de readingLines. */
  render(lines) {
    this.bars = lines.flatMap((line) =>
      line.bars.map((bar, i) => ({ ...bar, part: line.part, partStart: i === 0 && line.part !== null, slots: slotsOf(bar.beats, bar.marks) })),
    );
    this.width = measureWidth(this.bars.map((bar) => bar.slots));
    this.root.style.setProperty('--measure-width', `${this.width}px`);
    this.active = { measure: null, slot: null };
    this.partRow.replaceChildren(...lines.filter((line) => line.part !== null).map((line) => this.partOf(line)));
    this.cells = this.bars.map((bar) => this.cellOf(bar));
    this.measureRow.replaceChildren(...this.cells);
  }

  partOf({ part, label, bars }) {
    const first = bars[0].index;
    const last = bars.at(-1).index;
    const box = node('span', `cpart ${partClass(part)}`);
    Object.assign(box.style, { left: `${first * this.width}px`, width: `${(last - first + 1) * this.width - 2}px` });
    node('strong', '', box, label);
    node('span', 'cpart__range', box, last > first ? `${first + 1}–${last + 1}` : `${first + 1}`);
    return box;
  }

  cellOf(bar) {
    const cell = node('div', 'cbar');
    if (bar.part !== null) cell.classList.add('cbar--in-part', partClass(bar.part));
    if (bar.partStart) cell.classList.add('cbar--part-start');
    if (bar.barline) cell.classList.add(`cbar--${bar.barline}`);
    const head = node('span', 'cbar__head', cell);
    node('span', 'cbar__num', head, String(bar.index + 1));
    if (bar.ending) {
      cell.classList.add('cbar--ending');
      if (bar.endingStart) node('strong', 'cbar__ending', head, `${bar.ending}.`);
    }
    if (bar.bpm) node('span', 'cbar__bpm', head, `♩ ${bar.bpm}`);
    const body = node('span', 'cbar__body', cell);
    if (bar.meter) signature(bar.meter, body);
    drawSlots(bar.slots, body);
    const names = bar.marks.map((mark) => mark.name).join(' ');
    cell.title = `Compasso ${bar.index + 1}${bar.ending ? `, casa ${bar.ending}` : ''}: ${names || 'sem acorde'}. Clique para pôr a agulha aqui.`;
    return cell;
  }

  /** A cada quadro, com a posição de positionInGrid (null fora da grade): a trilha anda sob a agulha. */
  follow(position) {
    if (this.root.hidden || this.cells.length === 0) return;
    const offset = Math.max(0, position?.offset ?? 0);
    this.track.style.transform = `translateX(${this.root.clientWidth * PLAYHEAD_AT - offset * this.width}px)`;
    const measure = position && position.measure >= 0 ? position.measure : null;
    const bar = this.bars[measure];
    const slot = bar ? Math.min(bar.slots.length - 1, Math.floor((position.offset - measure) * bar.slots.length)) : null;
    if (measure === this.active.measure && slot === this.active.slot) return;
    this.light(this.active, false);
    this.light({ measure, slot }, true);
    this.active = { measure, slot };
  }

  light({ measure, slot }, on) {
    const cell = this.cells[measure];
    if (!cell) return;
    cell.classList.toggle('cbar--current', on);
    cell.querySelector('.cbar__slots')?.children[slot]?.classList.toggle('cbar__slot--now', on);
  }
}
