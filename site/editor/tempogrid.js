// Grade de tempo (painel 2), como no protótipo: à esquerda os rótulos (Régua com zoom, Batidas
// ouvidas com o olho, Grade com o cadeado); à direita, rolando juntas, a régua de segundos, as
// batidas que o modelo ouviu e os compassos, com a borda conforme a situação de cada um.
// Clique num compasso para selecionar (e pôr a agulha); Shift+clique ou arrastar estende a seleção.
// Clique duplo abre o andamento do compasso ali mesmo, com as setas; Ctrl+roda muda o zoom da régua.
// Puxar a borda de um compasso estica ou encolhe ele e empurra os outros; com Alt, aperta o vizinho
// (stretch.js). A borda gruda nas batidas ouvidas por perto (Shift solta); Esc desiste.

import { snapToPulse } from './stretch.js';

import { formatClock } from './clock.js';
import { icon } from './icons.js';
import { Stepper } from './stepper.js';
import { Reclick } from './reclick.js';
import { handleEdge, rangeHandle, NeedleFollow, OverviewBrowse, OverviewSelect, OverviewView } from '../vendor/chorobook.js';

/** Pixels por segundo com zoom 1×. */
const BASE_PX_PER_SECOND = 60;
const ZOOMS = [0.5, 1, 1.5, 2, 3, 4, 8, 16];
const DEFAULT_ZOOM = 1;
/** Margem antes do primeiro e depois do último compasso (segundos). */
const MARGIN_SECONDS = 1;
/** Onde a agulha fica enquanto toca (fração da largura visível). */
const NEEDLE_AT = 0.3;
const STATUS_TEXT = { ok: 'alinhado', near: 'perto', off: 'fora ou em dúvida', checked: 'conferido à mão', unknown: 'sem batidas ouvidas' };
/** Quanto de roda (com Ctrl, ou a pinça do trackpad) vale um passo de zoom. */
const WHEEL_PER_ZOOM = 60;
/** A régua, em décimos de segundo, conforme o zoom: uma marca a cada `mark` e um rótulo a cada `label`. */
const RULER = (zoom) => (zoom >= 8 ? { mark: 1, label: 5 } : zoom >= 2 ? { mark: 5, label: 10 } : zoom >= 1 ? { mark: 10, label: 20 } : { mark: 10, label: 50 });
/** Quantos px da borda de um compasso ainda pegam a borda para puxar. */
const EDGE_PX = 6;
/** Até quantos px a borda puxada gruda numa batida ouvida. */
const SNAP_PX = 5;
/** Com Ctrl, a borda anda isto do que o ponteiro anda (ajuste fino). */
const FINE_FACTOR = 0.2;

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

/** A folga, em px, em volta do andamento escrito para o clique duplo abrir o campo. */
const TEMPO_TEXT_PAD = 6;

/** O aviso discreto ao lado de "Batidas ouvidas": quem ouve é um modelo, e ele erra. */
export const MODEL_NOTE = 'Geradas automaticamente por um modelo que ouve o áudio: podem não ser precisas. Confira de ouvido.';
/** Na linha das batidas, quando a música não tem o que o modelo ouviu (tempos vindos do acervo). */
export const NOT_HEARD = 'Sem batidas ouvidas: estes tempos vieram do acervo. Calcule para o modelo ouvir.';

export class TempoGrid {
  /**
   * `onSeek(time)` num clique na régua ou num compasso; `onBeatsToggle(show)` no olho;
   * `onSelect(from, to)` quando a seleção de compassos muda (null, null: sem seleção); `onMenu(x, y)` no clique direito
   * num compasso (que entra na seleção, se ainda não estava); `onTempo(text)` quando o andamento
   * escrito na célula (clique duplo) é aplicado aos compassos selecionados; `onAddEnd()` no
   * compasso tracejado depois do último, `onAddStart()` no de antes do primeiro; `onLocked(index)`
   * no clique duplo num compasso travado. `onBorder({ measure, side, border, time, squeeze, done })`
   * enquanto uma borda é puxada (side: 'start' ou 'end'; border: o compasso depois da divisa; time: onde
   * ela está; squeeze: com Alt): devolve { measures, tip } para a prévia, ou { error }; com done, aplica.
   */
  constructor(root, { onSeek, onBeatsToggle, onSelect, onMenu, onTempo, onAddEnd, onAddStart, onLocked, onBorder, limits }) {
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
    /** A borda sendo puxada: { measure, side, border }, ou null. */
    this.pull = null;
    this.onBorder = onBorder;
    this.view = { from: 0, to: 0 };
    this.measures = [];
    this.current = -2;
    this.buildLabels(root, onBeatsToggle);
    this.buildTracks(root);
    this.buildOverview(root);
    /** Tocando, a grade vai atrás da agulha sem pulos (a mesma regra da linear). */
    this.follower = new NeedleFollow();
    root.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
  }

  /**
   * A visão geral em cima da grade (a mesma das Cifras e da extensão, sem partes): uma caixinha por
   * compasso na cor do alinhamento, os livres hachurados, um ponto nos travados. Arrastar nela
   * seleciona um lote de compassos; um clique leva a agulha. Sem o retângulo do que está à vista
   * (ficava por cima das caixinhas e atrapalhava o clique).
   */
  buildOverview(root) {
    this.overview = new OverviewView(() => {});
    this.overview.element.classList.add('cby-reading', 'tgrid__overview');
    root.before(this.overview.element);
    new OverviewBrowse(this, this.overview);
    new OverviewSelect(this.overview, {
      current: () => this.selection,
      onRange: (from, to) => {
        this.anchor = from;
        this.onSelect(from, to);
        // A grade vai até o lote, se ele não está à vista.
        const seen = this.visibleRange();
        if (!seen || from > seen.to || to < seen.from) this.scrollToMeasure(from);
      },
      onGoTo: (index) => {
        const measure = this.measures.find((m) => m.index === index);
        if (measure) this.onSeek(measure.start);
      },
    });
  }

  /** O que rola a grade (para o OverviewBrowse, como a linear). */
  get element() {
    return this.scroll;
  }

  /** Os compassos que a grade tem à vista ({ from, to }), ou null. */
  visibleRange() {
    const left = this.scroll.scrollLeft;
    const right = left + this.scroll.clientWidth;
    const seen = this.measures.filter((m) => m.index >= 0 && this.x(m.end) > left && this.x(m.start) < right);
    return seen.length > 0 ? { from: seen[0].index, to: seen.at(-1).index } : null;
  }

  scrollToMeasure(index) {
    const measure = this.measures.find((m) => m.index === index);
    if (measure) this.scroll.scrollLeft = this.x(measure.start);
  }

  scrollBy(dx) {
    this.scroll.scrollLeft += dx;
  }

  /** A visão geral com os compassos de agora: tons, travados, seleção e o que está à vista. */
  drawOverview(measures, statuses) {
    const real = measures.filter((m) => m.index >= 0);
    this.overview.draw([], real.length);
    this.overview.setTones(real.map((m) => (m.free ? 'free' : statuses[m.index] ?? 'unknown')), ['off', 'near', 'unknown', 'free', 'checked', 'ok']);
    this.overview.setMarks(this.data.locks ?? []);
    this.overview.setRange(this.selection, false);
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
    const beatsLabel = node('strong', 'tgrid__beats-label', beats, 'Batidas ouvidas');
    beatsLabel.title = `Onde o modelo ouviu batidas; traço alto: tempo 1. ${MODEL_NOTE}`;
    const info = icon('info', 13, 2.2);
    info.classList.add('tgrid__info');
    info.setAttribute('aria-label', MODEL_NOTE);
    info.setAttribute('role', 'img');
    beatsLabel.append(info);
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
    // O loop: só uma linha fina em cima da régua (ele se marca na régua do player).
    this.loopLine = node('span', 'tgrid__loop', this.scrub);
    this.loopLine.hidden = true;
    this.loop = null;
    this.loopOn = false;
    this.pulsesNote = node('span', 'tgrid__pulses-note', this.scrub, NOT_HEARD);
    this.pulsesNote.hidden = true;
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
    this.tip = node('span', 'tgrid__tip', this.inner);
    this.tip.hidden = true;
    // A linha da borda puxada, de cima a baixo, para alinhar com as batidas ouvidas.
    this.guide = node('span', 'tgrid__guide', this.inner);
    this.guide.hidden = true;
    // As alças da seleção (as mesmas da linear e da extensão): só as bordas dela se puxam, para não
    // esticar o compasso vizinho sem querer.
    this.handles = ['from', 'to'].map((edge) => {
      const handle = rangeHandle(edge);
      handle.hidden = true;
      return handle;
    });
    this.cells.addEventListener('pointerdown', (event) => {
      const edge = this.edgeAt(event);
      if (edge && event.button === 0) this.startPull(edge, event);
      else this.pressCell(event);
    });
    this.cells.addEventListener('pointermove', (event) => {
      if (this.pull) this.movePull(event);
      else if (this.selecting) this.extendTo(this.measureAt(event.clientX));
      else this.cells.classList.toggle('tgrid__cells--edge', this.edgeAt(event) !== null);
    });
    this.cells.addEventListener('pointerup', (event) => {
      this.selecting = false;
      if (this.pull) this.endPull(event, true);
    });
    this.cells.addEventListener('pointerleave', () => this.cells.classList.remove('tgrid__cells--edge'));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.pull) {
        event.stopPropagation();
        this.endPull(event, false);
      }
    }, true);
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

  /**
   * A borda de compasso sob o ponteiro (a menos de EDGE_PX dela): { measure, side, border }, ou null.
   * Nada com o tempo concluído ou com o andamento aberto.
   */
  /**
   * A borda que o ponteiro pega para puxar: só as da seleção (a alça, ou a beirada do compasso da
   * ponta). A da esquerda estica o primeiro selecionado para trás; a da direita, o último para frente.
   */
  edgeAt(event) {
    const sel = this.selection;
    if (!sel || this.data?.locked || this.editing !== null) return null;
    const start = { measure: sel.from, side: 'start', border: sel.from };
    const end = { measure: sel.to, side: 'end', border: sel.to + 1 };
    const handle = handleEdge(event.target);
    if (handle) return handle === 'from' ? start : end;
    const cell = event.target.closest?.('.cell');
    const measure = Number(cell?.dataset.index);
    if (!Number.isInteger(measure)) return null;
    const box = cell.getBoundingClientRect();
    if (measure === sel.to && event.clientX >= box.right - EDGE_PX) return end;
    if (measure === sel.from && event.clientX <= box.left + EDGE_PX) return start;
    return null;
  }

  /** As alças nas bordas da seleção, nos compassos desenhados agora (`measures`, que mudam ao puxar). */
  placeHandles(measures = this.shown ?? []) {
    const sel = this.selection;
    const show = sel !== null && !this.data?.locked && this.editing === null;
    const first = show && measures.find((m) => m.index === sel.from);
    const last = show && measures.find((m) => m.index === sel.to);
    const [from, to] = this.handles;
    from.hidden = !first;
    to.hidden = !last;
    if (first) from.style.left = `${this.x(first.start)}px`;
    if (last) to.style.left = `${this.x(last.end)}px`;
    from.title = first ? `Puxe para esticar o compasso ${sel.from + 1} para trás (com Alt, aperta o anterior)` : '';
    to.title = last ? `Puxe para esticar o compasso ${sel.to + 1} para frente (com Alt, aperta o seguinte)` : '';
  }

  startPull(edge, event) {
    event.preventDefault();
    this.pull = edge;
    this.fine = null;
    this.cells.setPointerCapture?.(event.pointerId);
    this.cells.classList.add('tgrid__cells--pulling');
    this.movePull(event);
  }

  /**
   * Onde a borda puxada está: o ponteiro, grudado numa batida ouvida por perto (Shift solta). Com
   * Ctrl, ajuste fino: a partir de onde o Ctrl foi apertado, a borda anda um quinto do ponteiro, sem
   * grudar.
   */
  pullAt(event) {
    if (event.ctrlKey) {
      if (!this.fine) this.fine = { x: event.clientX, from: this.fineAt ?? event.clientX };
      const x = this.fine.from + (event.clientX - this.fine.x) * FINE_FACTOR;
      this.fineAt = x;
      return this.timeAt(x);
    }
    this.fine = null;
    this.fineAt = event.clientX;
    const time = this.timeAt(event.clientX);
    const pulses = this.data?.showBeats ? this.data.pulses : [];
    return event.shiftKey ? time : snapToPulse(time, pulses, SNAP_PX / this.pxPerSecond);
  }

  movePull(event) {
    const time = this.pullAt(event);
    const answer = this.onBorder({ ...this.pull, time, squeeze: event.altKey, done: false });
    if (answer?.measures) {
      this.drawCells(answer.measures, this.data.statuses);
      this.select(this.data.selection ?? null);
    }
    this.tip.hidden = !answer || (!answer.tip && !answer.error);
    this.tip.textContent = answer?.error ?? answer?.tip ?? '';
    this.tip.classList.toggle('tgrid__tip--error', !!answer?.error);
    // Na régua, ao lado da linha (do lado de dentro do compasso puxado): não cobre as batidas.
    this.tip.style.left = `${this.x(time)}px`;
    this.tip.classList.toggle('tgrid__tip--left', this.pull.side === 'end');
    this.guide.hidden = false;
    this.guide.style.left = `${this.x(time)}px`;
  }

  /** Solta a borda: `apply` aplica (no lugar de agora), senão desiste e volta como estava. */
  endPull(event, apply) {
    const pull = this.pull;
    // O lugar de agora, antes de esquecer o ajuste fino (com Ctrl, ele vem de onde o Ctrl começou).
    const time = this.pullAt(event);
    this.pull = null;
    this.fine = null;
    this.fineAt = null;
    this.tip.hidden = true;
    this.guide.hidden = true;
    this.cells.classList.remove('tgrid__cells--pulling');
    if (apply) this.onBorder({ ...pull, time, squeeze: event.altKey, done: true });
    else this.draw();
  }

  /** O passo de Shift+seta na agulha (s): uns 8 px no zoom de agora, em milésimos. */
  get fineStep() {
    return Math.max(0.005, Math.round((8 / this.pxPerSecond) * 1000) / 1000);
  }

  /** Quantas casas decimais o tempo da agulha merece no zoom de agora (milésimos de 4× em diante). */
  get decimals() {
    return this.zoom >= 4 ? 3 : 2;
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
    this.overview?.setRange(selection, false);
    this.placeHandles();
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
  render({ measures, statuses, pulses, heard = true, showBeats, locked, locks, selection }) {
    this.data = { measures, statuses, pulses, showBeats, selection, locked, locks };
    // Sem o que o modelo ouviu, o olho não teria o que mostrar: no lugar, a linha diz por quê.
    this.eye.hidden = !heard;
    this.pulsesNote.hidden = heard;
    if (locked) this.editing = null;
    this.lock.style.display = locked ? '' : 'none';
    this.eye.setAttribute('aria-pressed', String(showBeats));
    this.eye.title = showBeats ? 'Esconder as batidas ouvidas' : 'Mostrar as batidas ouvidas';
    this.eye.replaceChildren(icon(showBeats ? 'eye' : 'eyeOff', 16));
    // Puxando uma borda, a prévia fica: o editor redesenha por outros motivos (a extensão avisando,
    // o rascunho salvo...), e isso desfaria o compasso esticado no meio do arraste. Ao soltar, desenha.
    if (this.pull) return;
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
    this.drawLoop();
    this.drawPulses(showBeats ? pulses : []);
    // Refazer as células tira o campo aberto da página: o fechamento que isso dispara não conta.
    this.drawing = true;
    this.drawCells(measures, statuses);
    this.drawing = false;
    this.select(this.data.selection ?? null);
    this.drawOverview(measures, statuses);
    if (this.editing !== null) this.drawEditor();
    else this.editor = null;
  }

  /** O loop ({ from, to } em segundos, ou null) como uma linha fina em cima da régua; `on`: repetindo. */
  setLoop(loop, on) {
    this.loop = loop;
    this.loopOn = on;
    this.drawLoop();
  }

  drawLoop() {
    const { loop } = this;
    this.loopLine.hidden = !loop || !this.view;
    if (this.loopLine.hidden) return;
    this.loopLine.classList.toggle('tgrid__loop--on', this.loopOn);
    this.loopLine.style.left = `${this.x(loop.from)}px`;
    this.loopLine.style.width = `${Math.max(2, this.x(loop.to) - this.x(loop.from))}px`;
    this.loopLine.title = 'O trecho do loop (ele se marca na régua do player)';
  }

  drawRuler() {
    const marks = [];
    // Em décimos de segundo, contados em inteiros (somar 0,1 acumularia erro).
    const { mark: step, label: every } = RULER(this.zoom);
    const decimals = every % 10 === 0 ? 0 : 1;
    for (let d = Math.ceil((this.view.from * 10) / step) * step; d <= this.view.to * 10; d += step) {
      const t = d / 10;
      const labeled = d % every === 0;
      const mark = node('span', 'tgrid__mark');
      mark.style.left = `${this.x(t)}px`;
      mark.style.height = `${labeled ? 12 : d % 10 === 0 ? 8 : 4}px`;
      marks.push(mark);
      if (labeled) {
        const label = node('span', 'tgrid__label', null, formatClock(t, decimals));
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
    // A primeira fórmula da música (no compasso 1, ou no primeiro medido se ela começa livre).
    const firstMeter = measures.find((m) => m.meter)?.index;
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
      const meter = measure.meter ? `, ${measure.index === firstMeter ? 'em' : 'passa a'} ${measure.meter}` : '';
      cell.setAttribute('aria-label', `Compasso ${measure.index + 1}${meter}, ${tempo}, ${STATUS_TEXT[status]}${pinned ? ', travado' : ''}`);
      cells.push(cell);
    }
    if (!this.data.locked) {
      const { head, tail } = this.edgeSeconds(measures);
      cells.push(this.addCell(measures[0].start - head, head, true), this.addCell(measures.at(-1).end, tail, false));
    }
    this.cells.replaceChildren(...cells, ...this.handles);
    this.shown = measures;
    this.placeHandles(measures);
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
    const target = x - width * NEEDLE_AT;
    if (playing && !this.scrubbing) {
      const next = Math.round(this.follower.step(left, target, x, width));
      if (next !== Math.round(left)) this.scroll.scrollLeft = next;
    } else {
      this.follower.reset();
      if (moved && (x < left || x > left + width)) this.scroll.scrollLeft = target;
    }
    const current = this.measures.find((m) => m.index >= 0 && time >= m.start && time < m.end)?.index ?? -1;
    if (current === this.current) return;
    this.cells.querySelector('.cell--current')?.classList.remove('cell--current');
    this.cells.querySelector(`[data-index="${current}"]`)?.classList.add('cell--current');
    this.current = current;
    this.overview.setMeasure(current >= 0 ? current : null);
  }
}
