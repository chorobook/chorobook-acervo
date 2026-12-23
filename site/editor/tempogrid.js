// Grade de tempo (painel 2), como no protótipo: à esquerda os rótulos (Régua com zoom, Batidas
// ouvidas com o olho, Grade com o cadeado); à direita, rolando juntas, a régua de segundos, as
// batidas que o modelo ouviu e os compassos, com a borda conforme a situação de cada um.
// Clique num compasso para selecionar (e pôr a agulha); Shift+clique ou arrastar estende a seleção.

import { formatClock } from './clock.js';
import { icon } from './icons.js';

/** Pixels por segundo com zoom 1×. */
const BASE_PX_PER_SECOND = 60;
const ZOOMS = [0.5, 1, 1.5, 2, 3, 4];
const DEFAULT_ZOOM = 1;
/** Margem antes do primeiro e depois do último compasso (segundos). */
const MARGIN_SECONDS = 1;
/** Onde a agulha fica enquanto toca (fração da largura visível). */
const NEEDLE_AT = 0.3;
const STATUS_TEXT = { ok: 'alinhado', near: 'perto', off: 'fora ou em dúvida', unknown: 'sem batidas ouvidas' };
/** Rótulo da régua a cada tantos segundos, conforme o zoom. */
const LABEL_EVERY = (zoom) => (zoom >= 2 ? 1 : zoom >= 1 ? 2 : 5);

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

export class TempoGrid {
  /**
   * `onSeek(time)` num clique na régua ou num compasso; `onBeatsToggle(show)` no olho;
   * `onSelect(from, to)` quando a seleção de compassos muda; `onMenu(x, y)` no clique direito
   * num compasso (que entra na seleção, se ainda não estava).
   */
  constructor(root, { onSeek, onBeatsToggle, onSelect, onMenu }) {
    this.onSeek = onSeek;
    this.onSelect = onSelect;
    this.onMenu = onMenu;
    this.selection = null;
    this.anchor = null;
    this.zoom = DEFAULT_ZOOM;
    this.view = { from: 0, to: 0 };
    this.measures = [];
    this.current = -2;
    this.buildLabels(root, onBeatsToggle);
    this.buildTracks(root);
  }

  buildLabels(root, onBeatsToggle) {
    const labels = node('div', 'tgrid__labels', root);
    const top = node('div', 'tgrid__box', labels);
    const ruler = node('div', 'tgrid__row tgrid__row--ruler', top);
    node('strong', '', ruler, 'Régua').title = 'Clique ou arraste na régua para mover a agulha';
    this.zoomOut = this.squareButton(ruler, 'minus', 'Menos zoom', () => this.setZoom(-1));
    this.zoomText = node('span', 'tgrid__zoom', ruler);
    this.zoomText.setAttribute('aria-live', 'polite');
    this.zoomIn = this.squareButton(ruler, 'plus', 'Mais zoom', () => this.setZoom(1));
    const beats = node('div', 'tgrid__row tgrid__row--beats', top);
    node('strong', '', beats, 'Batidas ouvidas').title = 'Onde o modelo ouviu batidas; traço alto: tempo 1';
    this.eye = node('button', 'eye', beats);
    this.eye.type = 'button';
    this.eye.setAttribute('aria-label', 'Mostrar as batidas ouvidas');
    this.eye.addEventListener('click', () => onBeatsToggle(this.eye.getAttribute('aria-pressed') !== 'true'));
    const grid = node('div', 'tgrid__box tgrid__row tgrid__row--grid', labels);
    node('strong', '', grid, 'Grade');
    this.lock = icon('lock', 14, 2.4);
    this.lock.classList.add('c-ok');
    grid.append(this.lock);
  }

  squareButton(parent, iconName, label, onClick) {
    const button = node('button', 'sq sq--small', parent);
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.append(icon(iconName, 16));
    button.addEventListener('click', onClick);
    return button;
  }

  buildTracks(root) {
    this.scroll = node('div', 'tgrid__scroll', root);
    this.inner = node('div', 'tgrid__inner', this.scroll);
    this.scrub = node('div', 'tgrid__scrub', this.inner);
    this.marks = node('div', 'tgrid__marks', this.scrub);
    this.pulses = node('div', 'tgrid__pulses', this.scrub);
    this.cells = node('div', 'tgrid__cells', this.inner);
    this.head = node('span', 'tgrid__head', this.inner);
    this.knob = node('span', 'tgrid__knob', this.inner);
    this.scrub.addEventListener('pointerdown', (event) => {
      this.scrubbing = true;
      this.scrub.setPointerCapture(event.pointerId);
      this.onSeek(this.timeAt(event.clientX));
    });
    this.scrub.addEventListener('pointermove', (event) => {
      if (this.scrubbing) this.onSeek(this.timeAt(event.clientX));
    });
    this.scrub.addEventListener('pointerup', () => {
      this.scrubbing = false;
    });
    this.cells.addEventListener('pointerdown', (event) => this.pressCell(event));
    this.cells.addEventListener('pointermove', (event) => {
      if (this.selecting) this.extendTo(this.measureAt(event.clientX));
    });
    this.cells.addEventListener('pointerup', () => {
      this.selecting = false;
    });
    this.cells.addEventListener('contextmenu', (event) => {
      const index = Number(event.target.closest('.cell')?.dataset.index);
      if (!Number.isInteger(index)) return;
      event.preventDefault();
      const inside = this.selection && index >= this.selection.from && index <= this.selection.to;
      if (!inside) this.pick(index);
      this.onMenu(event.clientX, event.clientY);
    });
    // Pelo teclado (Enter ou espaço num compasso): seleciona só ele.
    this.cells.addEventListener('click', (event) => {
      const index = Number(event.target.closest('.cell')?.dataset.index);
      if (event.detail === 0 && Number.isInteger(index)) this.pick(index);
    });
  }

  pressCell(event) {
    const index = Number(event.target.closest('.cell')?.dataset.index);
    if (!Number.isInteger(index) || event.button !== 0) return;
    this.selecting = true;
    this.cells.setPointerCapture?.(event.pointerId);
    if (event.shiftKey && this.anchor !== null) this.extendTo(index);
    else this.pick(index);
  }

  /** Um compasso só: vira o ponto de partida da seleção e leva a agulha ao começo dele. */
  pick(index) {
    this.anchor = index;
    this.onSelect(index, index);
    const measure = this.measures.find((m) => m.index === index);
    if (measure) this.onSeek(measure.start);
  }

  extendTo(index) {
    if (index === null || this.anchor === null) return;
    const from = Math.min(this.anchor, index);
    const to = Math.max(this.anchor, index);
    if (this.selection?.from !== from || this.selection?.to !== to) this.onSelect(from, to);
  }

  /** O compasso sob o ponteiro (o primeiro ou o último, fora deles). */
  measureAt(clientX) {
    const time = this.timeAt(clientX);
    const real = this.measures.filter((m) => m.index >= 0);
    if (real.length === 0) return null;
    return (real.findLast((m) => m.start <= time) ?? real[0]).index;
  }

  /** Marca a seleção nos compassos já desenhados. */
  select(selection) {
    this.selection = selection;
    if (!selection) this.anchor = null;
    else if (this.anchor === null || this.anchor < selection.from || this.anchor > selection.to) this.anchor = selection.from;
    for (const cell of this.cells.querySelectorAll('.cell')) {
      const index = Number(cell.dataset.index);
      const chosen = selection !== null && index >= selection.from && index <= selection.to;
      cell.classList.toggle('cell--sel', chosen);
      cell.setAttribute('aria-pressed', String(chosen));
    }
  }

  get pxPerSecond() {
    return BASE_PX_PER_SECOND * this.zoom;
  }

  x(time) {
    return (time - this.view.from) * this.pxPerSecond;
  }

  timeAt(clientX) {
    const box = this.inner.getBoundingClientRect();
    return this.view.from + (clientX - box.left) / this.pxPerSecond;
  }

  setZoom(direction) {
    const index = ZOOMS.indexOf(this.zoom) + direction;
    if (index < 0 || index >= ZOOMS.length) return;
    this.zoom = ZOOMS[index];
    this.draw();
  }

  /**
   * `measures` de measuresOf, `statuses` de measureStatus, `pulses` de heardBeats.
   * `locked`: tempo concluído (o cadeado aparece). `selection`: { from, to } ou null.
   */
  render({ measures, statuses, pulses, showBeats, locked, selection }) {
    this.data = { measures, statuses, pulses, showBeats, selection };
    this.lock.style.display = locked ? '' : 'none';
    this.eye.setAttribute('aria-pressed', String(showBeats));
    this.eye.title = showBeats ? 'Esconder as batidas ouvidas' : 'Mostrar as batidas ouvidas';
    this.eye.replaceChildren(icon(showBeats ? 'eye' : 'eyeOff', 16));
    this.draw();
  }

  draw() {
    const { measures, statuses, pulses, showBeats } = this.data ?? { measures: [] };
    this.measures = measures;
    this.current = -2;
    this.zoomText.textContent = `${this.zoom}×`.replace('.', ',');
    this.zoomOut.disabled = this.zoom === ZOOMS[0];
    this.zoomIn.disabled = this.zoom === ZOOMS.at(-1);
    if (measures.length === 0) return;
    this.view = { from: measures[0].start - MARGIN_SECONDS, to: measures.at(-1).end + MARGIN_SECONDS };
    const width = `${this.x(this.view.to)}px`;
    for (const part of [this.inner, this.scrub, this.cells]) part.style.width = width;
    this.drawRuler();
    this.drawPulses(showBeats ? pulses : []);
    this.drawCells(measures, statuses);
    this.select(this.data.selection ?? null);
  }

  drawRuler() {
    const marks = [];
    const every = LABEL_EVERY(this.zoom);
    for (let t = Math.ceil(this.view.from); t <= this.view.to; t++) {
      const labeled = t % every === 0;
      const mark = node('span', 'tgrid__mark');
      mark.style.left = `${this.x(t)}px`;
      mark.style.height = `${labeled ? 12 : 6}px`;
      marks.push(mark);
      if (labeled) {
        const label = node('span', 'tgrid__label', null, formatClock(t));
        label.style.left = `${this.x(t)}px`;
        marks.push(label);
      }
    }
    this.marks.replaceChildren(...marks);
  }

  drawPulses(pulses) {
    this.pulses.replaceChildren(
      ...pulses.map(({ time, down }) => {
        const pulse = node('span', down ? 'tgrid__pulse tgrid__pulse--down' : 'tgrid__pulse');
        pulse.style.left = `${this.x(time)}px`;
        return pulse;
      }),
    );
  }

  drawCells(measures, statuses) {
    const cells = [];
    for (const measure of measures) {
      const left = this.x(measure.start);
      const width = (measure.end - measure.start) * this.pxPerSecond - 1;
      if (measure.index < 0) {
        const pickup = node('span', 'pickup', null, 'anac.');
        pickup.title = 'Anacruse: tempos antes do compasso 1';
        Object.assign(pickup.style, { left: `${left}px`, width: `${width}px` });
        cells.push(pickup);
        continue;
      }
      const status = statuses[measure.index];
      const cell = node('button', `cell cell--${status}`);
      cell.type = 'button';
      cell.dataset.index = String(measure.index);
      Object.assign(cell.style, { left: `${left}px`, width: `${width}px` });
      const bpm = Math.round(measure.rawBpm ?? 0);
      if (measure.free) cell.classList.add('cell--free');
      if (measure.meter) node('span', 'cell__meter', cell, measure.meter);
      node('span', 'cell__num', cell, String(measure.index + 1));
      node('span', 'cell__bpm', cell, measure.free ? 'livre' : bpm ? `♩${bpm}` : '');
      const tempo = measure.free ? 'livre' : `♩ ${bpm}`;
      const meter = measure.meter ? `, passa a ${measure.meter}` : '';
      cell.setAttribute('aria-label', `Compasso ${measure.index + 1}${meter}, ${tempo}, ${STATUS_TEXT[status]}`);
      cells.push(cell);
    }
    this.cells.replaceChildren(...cells);
  }

  /** A cada quadro: agulha, compasso atual e rolagem (a agulha fica a 30% enquanto toca). */
  follow(time, playing) {
    if (this.measures.length === 0) return;
    const x = this.x(time);
    this.head.style.left = `${x}px`;
    this.knob.style.left = `${x}px`;
    const width = this.scroll.clientWidth;
    const left = this.scroll.scrollLeft;
    // Parada, a grade só vai atrás da agulha quando ela muda de lugar: dá para rolar até outros compassos.
    const moved = time !== this.needleTime;
    this.needleTime = time;
    if ((playing && !this.scrubbing) || (moved && (x < left || x > left + width))) this.scroll.scrollLeft = x - width * NEEDLE_AT;
    const current = this.measures.find((m) => m.index >= 0 && time >= m.start && time < m.end)?.index ?? -1;
    if (current === this.current) return;
    this.cells.querySelector('.cell--current')?.classList.remove('cell--current');
    this.cells.querySelector(`[data-index="${current}"]`)?.classList.add('cell--current');
    this.current = current;
  }
}
