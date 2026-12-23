// Grade de tempo (painel 2), como no protótipo: à esquerda os rótulos (Régua com zoom, Batidas
// ouvidas com o olho, Grade com o cadeado); à direita, rolando juntas, a régua de segundos, as
// batidas que o modelo ouviu e os compassos, com a borda conforme a situação de cada um.
// Clique num compasso para selecionar (e pôr a agulha); Shift+clique ou arrastar estende a seleção.
// Clique duplo abre o andamento do compasso ali mesmo, com as setas; Ctrl+roda muda o zoom da régua.

import { formatClock } from './clock.js';
import { icon } from './icons.js';
import { Stepper } from './stepper.js';
import { Reclick } from './reclick.js';

/** Pixels por segundo com zoom 1×. */
const BASE_PX_PER_SECOND = 60;
const ZOOMS = [0.5, 1, 1.5, 2, 3, 4];
const DEFAULT_ZOOM = 1;
/** Margem antes do primeiro e depois do último compasso (segundos). */
const MARGIN_SECONDS = 1;
/** Onde a agulha fica enquanto toca (fração da largura visível). */
const NEEDLE_AT = 0.3;
const STATUS_TEXT = { ok: 'alinhado', near: 'perto', off: 'fora ou em dúvida', unknown: 'sem batidas ouvidas' };
/** Quanto de roda (com Ctrl, ou a pinça do trackpad) vale um passo de zoom. */
const WHEEL_PER_ZOOM = 60;
/** Rótulo da régua a cada tantos segundos, conforme o zoom. */
const LABEL_EVERY = (zoom) => (zoom >= 2 ? 1 : zoom >= 1 ? 2 : 5);

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

/** A folga, em px, em volta do andamento escrito para o clique duplo abrir o campo. */
const TEMPO_TEXT_PAD = 6;

export class TempoGrid {
  /**
   * `onSeek(time)` num clique na régua ou num compasso; `onBeatsToggle(show)` no olho;
   * `onSelect(from, to)` quando a seleção de compassos muda (null, null: sem seleção); `onMenu(x, y)` no clique direito
   * num compasso (que entra na seleção, se ainda não estava); `onTempo(text)` quando o andamento
   * escrito na célula (clique duplo) é aplicado aos compassos selecionados; `onAddEnd()` no
   * compasso tracejado depois do último, `onAddStart()` no de antes do primeiro; `onLocked(index)`
   * no clique duplo num compasso travado.
   */
  constructor(root, { onSeek, onBeatsToggle, onSelect, onMenu, onTempo, onAddEnd, onAddStart, onLocked, limits }) {
    this.onSeek = onSeek;
    this.onSelect = onSelect;
    this.onMenu = onMenu;
    this.onTempo = onTempo;
    this.onAddEnd = onAddEnd;
    this.onAddStart = onAddStart;
    this.onLocked = onLocked;
    this.reclick = new Reclick(() => {
      this.anchor = null;
      this.onSelect(null, null);
    });
    this.limits = limits;
    /** O compasso com o andamento aberto para escrever, ou null. */
    this.editing = null;
    this.wheel = 0;
    this.selection = null;
    this.anchor = null;
    this.zoom = DEFAULT_ZOOM;
    this.view = { from: 0, to: 0 };
    this.measures = [];
    this.current = -2;
    this.buildLabels(root, onBeatsToggle);
    this.buildTracks(root);
    root.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
  }

  /** Ctrl+roda (ou a pinça do trackpad) sobre a grade: zoom da régua, não da página. */
  onWheel(event) {
    if (!event.ctrlKey) return;
    event.preventDefault();
    this.wheel += event.deltaY;
    if (Math.abs(this.wheel) < WHEEL_PER_ZOOM) return;
    const direction = this.wheel < 0 ? 1 : -1;
    this.wheel = 0;
    this.setZoom(direction, event.clientX);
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
    // Pelo teclado (Enter num compasso): seleciona só ele.
    this.cells.addEventListener('click', () => this.reclick.click());
    this.cells.addEventListener('click', (event) => {
      const index = Number(event.target.closest('.cell')?.dataset.index);
      if (event.detail === 0 && Number.isInteger(index)) this.pick(index);
    });
    // Clique duplo no andamento (♩ 112) abre o campo. O ponteiro fica preso na faixa ao clicar: o
    // compasso e o número saem da posição, não do alvo.
    this.cells.addEventListener('dblclick', (event) => {
      if (event.target.closest('.cell-edit, .cell-add')) return;
      const index = this.measureAt(event.clientX);
      if (index === null || !this.onTempoText(index, event)) return;
      this.reclick.cancel();
      this.startEdit(index);
    });
  }

  /** Abre o andamento do compasso para escrever (nada com o tempo concluído ou num compasso livre). */
  startEdit(index) {
    const measure = this.measures.find((m) => m.index === index);
    if (this.data?.locked || !measure || measure.free) return;
    if (this.data.locks.includes(index)) {
      this.onLocked(index);
      return;
    }
    this.editing = index;
    this.drawEditor();
  }

  stopEdit() {
    if (this.drawing) return;
    // Tirar da página o campo em foco dispara o fechamento de novo: ele já não acha nada.
    const { editor } = this;
    this.editing = null;
    this.editor = null;
    editor?.remove();
    this.unmarkEditing();
  }

  /** Sem redesenho (nada mudou), a célula volta a mostrar o andamento que o campo cobria. */
  unmarkEditing() {
    this.cells.querySelector('.cell--editing')?.classList.remove('cell--editing');
  }

  /** O campo sobre a célula, refeito depois de cada desenho enquanto estiver aberto. */
  drawEditor() {
    const typed = this.editor?.dataset.index === String(this.editing) ? this.editor.querySelector('input').value : null;
    this.editor?.remove();
    this.editor = null;
    this.unmarkEditing();
    const cell = this.cells.querySelector(`.cell[data-index="${this.editing}"]`);
    const measure = this.measures.find((m) => m.index === this.editing);
    if (!cell || !measure) {
      this.editing = null;
      return;
    }
    cell.classList.add('cell--editing');
    const box = node('div', 'cell-edit', this.cells);
    box.dataset.index = String(this.editing);
    Object.assign(box.style, { left: cell.style.left, width: cell.style.width });
    const input = node('input', 'cell-edit__input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', `Andamento do compasso ${this.editing + 1}`);
    input.value = String(Math.round(measure.rawBpm ?? 0));
    box.append(input);
    const stepper = new Stepper(input, { ...this.limits, onCommit: (text) => this.onTempo(text), onClose: () => this.stopEdit() });
    if (typed !== null && typed !== input.value) input.value = typed;
    box.prepend(node('span', 'cell-edit__label', null, '♩'));
    this.editor = box;
    input.focus();
    if (typed === null) input.select();
    return stepper;
  }

  pressCell(event) {
    const index = Number(event.target.closest('.cell')?.dataset.index);
    if (!Number.isInteger(index) || event.button !== 0) return;
    if (this.reclick.press(index, this.selection, event)) return;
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

  /** Se o ponteiro está sobre o andamento escrito na célula do compasso `index`, com folga. */
  onTempoText(index, { clientX, clientY }) {
    const box = this.cells.querySelector(`.cell[data-index="${index}"] .cell__bpm`)?.getBoundingClientRect();
    if (!box || box.width === 0) return false;
    const pad = TEMPO_TEXT_PAD;
    return clientX >= box.left - pad && clientX <= box.right + pad && clientY >= box.top - pad && clientY <= box.bottom + pad;
  }

  /** O compasso sob o ponteiro (o primeiro ou o último, fora deles). */
  measureAt(clientX) {
    const time = this.timeAt(clientX);
    const real = this.measures.filter((m) => m.index >= 0);
    if (real.length === 0) return null;
    return (real.findLast((m) => m.start <= time) ?? real[0]).index;
  }

  /**
   * Um compasso tracejado de `seconds`, a partir de `from` (s): um clique acrescenta um compasso ali.
   * `atStart`: antes do compasso 1 (senão, depois do último).
   */
  addCell(from, seconds, atStart) {
    const add = node('button', 'cell-add');
    add.type = 'button';
    add.title = atStart ? 'Mais um compasso no início, no andamento dos primeiros e na fórmula da música' : 'Mais um compasso no fim, no andamento e na fórmula do último';
    add.setAttribute('aria-label', atStart ? 'Acrescentar um compasso no início' : 'Acrescentar um compasso no fim');
    Object.assign(add.style, { left: `${this.x(from)}px`, width: `${seconds * this.pxPerSecond - 1}px` });
    add.append(icon('plus', 20));
    add.addEventListener('click', () => (atStart ? this.onAddStart() : this.onAddEnd()));
    return add;
  }

  /** A duração do primeiro e do último compasso (sem a anacruse): o tamanho dos tracejados. */
  edgeSeconds(measures) {
    const real = measures.filter((m) => m.index >= 0);
    const first = real[0] ?? measures[0];
    const last = measures.at(-1);
    return { head: first.end - first.start, tail: last.end - last.start };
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

  /** Um passo de zoom; com `clientX`, o instante sob o ponteiro fica no mesmo lugar. */
  setZoom(direction, clientX = null) {
    const index = ZOOMS.indexOf(this.zoom) + direction;
    if (index < 0 || index >= ZOOMS.length) return;
    const box = this.scroll.getBoundingClientRect();
    const anchorX = clientX === null ? box.width / 2 : clientX - box.left;
    const time = this.timeAt(box.left + anchorX);
    this.zoom = ZOOMS[index];
    this.draw();
    this.scroll.scrollLeft = this.x(time) - anchorX;
  }

  /**
   * `measures` de measuresOf, `statuses` de measureStatus, `pulses` de heardBeats.
   * `locked`: tempo concluído (o cadeado aparece). `locks`: os compassos travados, com cadeado na
   * célula. `selection`: { from, to } ou null.
   */
  render({ measures, statuses, pulses, showBeats, locked, locks, selection }) {
    this.data = { measures, statuses, pulses, showBeats, selection, locked, locks };
    if (locked) this.editing = null;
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
    // Destravada, a grade guarda antes do primeiro e depois do último o lugar dos tracejados.
    const { head, tail } = this.data.locked ? { head: 0, tail: 0 } : this.edgeSeconds(measures);
    this.view = { from: measures[0].start - head - MARGIN_SECONDS, to: measures.at(-1).end + tail + MARGIN_SECONDS };
    const width = `${this.x(this.view.to)}px`;
    for (const part of [this.inner, this.scrub, this.cells]) part.style.width = width;
    this.drawRuler();
    this.drawPulses(showBeats ? pulses : []);
    // Refazer as células tira o campo aberto da página: o fechamento que isso dispara não conta.
    this.drawing = true;
    this.drawCells(measures, statuses);
    this.drawing = false;
    this.select(this.data.selection ?? null);
    if (this.editing !== null) this.drawEditor();
    else this.editor = null;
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
      const pinned = this.data.locks.includes(measure.index);
      if (pinned) {
        cell.classList.add('cell--locked');
        const lock = icon('lock', 12, 2.4);
        lock.classList.add('cell__lock');
        cell.append(lock);
      }
      if (measure.meter) node('span', 'cell__meter', cell, measure.meter);
      node('span', 'cell__num', cell, String(measure.index + 1));
      node('span', 'cell__bpm', cell, measure.free ? 'livre' : bpm ? `♩${bpm}` : '');
      const tempo = measure.free ? 'livre' : `♩ ${bpm}`;
      const meter = measure.meter ? `, ${measure.index === 0 ? 'em' : 'passa a'} ${measure.meter}` : '';
      cell.setAttribute('aria-label', `Compasso ${measure.index + 1}${meter}, ${tempo}, ${STATUS_TEXT[status]}${pinned ? ', travado' : ''}`);
      cells.push(cell);
    }
    if (!this.data.locked) {
      const { head, tail } = this.edgeSeconds(measures);
      cells.push(this.addCell(measures[0].start - head, head, true), this.addCell(measures.at(-1).end, tail, false));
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
