// Faixa do vídeo (painel 1): o vídeo, com as músicas marcadas. A música em edição tem alças nas
// bordas para ajustar o trecho; clicar noutra passa a editar ela; arrastar num espaço vazio marca uma
// música nova; clicar no resto põe a agulha.
//
// Com régua e zoom, para acertar as pontas: a escala é uma janela do vídeo (1×: o vídeo todo), que se
// aproxima pelos botões ou com Ctrl+roda (no ponteiro) e anda de lado com Shift+roda ou o trackpad. A
// onda do som de cada música calculada (a mesma da régua do player) aparece dentro dela.

import { paintWave } from '../vendor/chorobook.js';
import { formatClock } from './clock.js';
import { icon } from './icons.js';
import { gapsOf, limitsOf, MIN_SONG_SECONDS } from './songs.js';

/** Passos possíveis entre as marcas de tempo da régua (segundos). */
const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
/** Os zooms possíveis e a menor janela (s): perto disso, um pixel vale uns 5 ms. */
const ZOOMS = [1, 2, 4, 8, 16, 32, 64];
const MIN_VIEW_SECONDS = 6;
/** Quanto de roda (com Ctrl) vale um passo de zoom, como na régua de Tempo. */
const WHEEL_PER_ZOOM = 60;
/** Marcas que cabem, no máximo, na largura da faixa. */
const MAX_TICKS = 12;
/** Quanto o ponteiro precisa andar para um clique virar arraste (px). */
const DRAG_PX = 4;

/** O menor passo da lista que deixa no máximo `MAX_TICKS` marcas. */
export function tickStep(duration) {
  return TICK_STEPS.find((step) => duration / step <= MAX_TICKS) ?? TICK_STEPS.at(-1);
}

function el(className, parent) {
  const node = document.createElement('span');
  node.className = className;
  parent.append(node);
  return node;
}

export class VideoTrack {
  /**
   * Callbacks: `onRange(range)` ao soltar uma alça da música em edição; `onCreate(range)` ao marcar
   * uma música nova num espaço vazio; `onSelect(index)` ao clicar noutra música; `onSeek(time)`.
   */
  /** `controls`: onde vão os botões de zoom (o cabeçalho da faixa). */
  constructor(root, { onRange, onCreate, onSelect, onSeek }, controls = null) {
    this.root = root;
    this.actions = { onRange, onCreate, onSelect, onSeek };
    this.duration = 0;
    this.songs = [];
    this.segments = [];
    this.current = 0;
    this.zoom = 1;
    this.view = { from: 0, to: 0 };
    this.waves = [];
    this.time = 0;
    this.wheel = 0;
    el('vtrack__gap', root);
    this.layer = el('vtrack__songs', root);
    this.wave = document.createElement('canvas');
    this.wave.className = 'vtrack__wave';
    root.append(this.wave);
    this.preview = el('vtrack__song vtrack__song--new', root);
    this.preview.hidden = true;
    this.ruler = el('vtrack__ruler', root);
    this.edges = [el('vtrack__edge', root), el('vtrack__edge', root)];
    this.grips = [el('vtrack__grip', root), el('vtrack__grip', root)];
    this.head = el('vtrack__head', root);
    // O loop: só uma linha fina em cima (ele se marca na régua do player).
    this.loopLine = el('vtrack__loop', root);
    this.loopLine.hidden = true;
    this.loop = null;
    this.ticks = [];
    root.addEventListener('pointerdown', (event) => this.down(event));
    root.addEventListener('pointermove', (event) => this.move(event));
    root.addEventListener('pointerup', (event) => this.up(event));
    root.addEventListener('pointercancel', () => this.cancel());
    root.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    if (controls) this.buildZoom(controls);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.paintWave()).observe(root);
  }

  percent(time) {
    const length = this.view.to - this.view.from;
    return length > 0 ? ((time - this.view.from) / length) * 100 : 0;
  }

  buildZoom(parent) {
    const box = el('vtrack__zoom', parent);
    const button = (name, label, step) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'sq sq--small';
      node.setAttribute('aria-label', label);
      node.title = `${label} (Ctrl+roda sobre a faixa; Shift+roda anda de lado)`;
      node.append(icon(name, 16));
      node.addEventListener('click', () => this.setZoom(step));
      box.append(node);
      return node;
    };
    el('vtrack__zoom-label', box).textContent = 'Régua';
    this.zoomOut = button('minus', 'Menos zoom', -1);
    this.zoomText = el('vtrack__zoom-text', box);
    this.zoomText.setAttribute('aria-live', 'polite');
    this.zoomIn = button('plus', 'Mais zoom', 1);
    this.showZoom();
  }

  /** Os zooms que cabem neste vídeo (a janela não fica menor que MIN_VIEW_SECONDS). */
  get zooms() {
    return ZOOMS.filter((z) => z === 1 || this.duration / z >= MIN_VIEW_SECONDS);
  }

  showZoom() {
    if (!this.zoomText) return;
    this.zoomText.textContent = `${this.zoom}×`;
    this.zoomOut.disabled = this.zoom === 1;
    this.zoomIn.disabled = this.zoom === this.zooms.at(-1) || this.duration <= 0;
  }

  /**
   * Um passo de zoom (`direction`: 1 aproxima, −1 afasta), mantendo parado o instante sob `clientX`;
   * pelos botões, a agulha (se estiver à vista) ou o meio da janela.
   */
  setZoom(direction, clientX = null) {
    const zooms = this.zooms;
    const next = zooms[Math.max(0, Math.min(zooms.length - 1, zooms.indexOf(this.zoom) + direction))];
    if (next === this.zoom || this.duration <= 0) return;
    const { from, to } = this.view;
    const anchor = clientX !== null ? this.timeAt(clientX) : this.time >= from && this.time <= to ? this.time : (from + to) / 2;
    const share = (anchor - from) / (to - from || 1);
    this.zoom = next;
    const length = this.duration / next;
    this.moveView(anchor - share * length, length);
  }

  /** A janela de `length` segundos a partir de `from`, sem sair do vídeo. */
  moveView(from, length = this.view.to - this.view.from) {
    const start = Math.max(0, Math.min(this.duration - length, from));
    this.view = { from: start, to: start + length };
    this.redraw();
  }

  onWheel(event) {
    if (this.duration <= 0) return;
    if (event.ctrlKey) {
      event.preventDefault();
      this.wheel += event.deltaY;
      if (Math.abs(this.wheel) < WHEEL_PER_ZOOM) return;
      const direction = this.wheel < 0 ? 1 : -1;
      this.wheel = 0;
      this.setZoom(direction, event.clientX);
      return;
    }
    // De lado: o trackpad (deltaX) ou Shift+roda, só com zoom (a 1× não há para onde andar).
    const sideways = event.shiftKey ? event.deltaY || event.deltaX : event.deltaX;
    if (this.zoom === 1 || !sideways || Math.abs(sideways) < Math.abs(event.shiftKey ? 0 : event.deltaY)) return;
    event.preventDefault();
    const length = this.view.to - this.view.from;
    this.moveView(this.view.from + (sideways / (this.root.clientWidth || 1)) * length);
  }

  /** Tudo o que depende da escala, de novo. */
  redraw() {
    this.renderTicks();
    for (const [index, segment] of this.segments.entries()) if (segment) this.placeSegment(segment, this.songs[index].range);
    this.placeEdges(this.range);
    if (this.loop) this.setLoop(this.loop, this.loopLine.classList.contains('vtrack__loop--on'));
    this.follow(this.time);
    this.paintWave();
    this.showZoom();
  }

  paintWave() {
    this.wave.hidden = this.waves.length === 0 || this.duration <= 0;
    if (!this.wave.hidden) paintWave(this.wave, this.waves, this.view.from, this.view.to);
  }

  timeAt(clientX) {
    const box = this.root.getBoundingClientRect();
    const { from, to } = this.view;
    return Math.min(this.duration, Math.max(0, from + ((clientX - box.left) / box.width) * (to - from)));
  }

  get range() {
    return this.songs[this.current]?.range ?? null;
  }

  /**
   * `songs`: [{ range, label }] em ordem; `current`: a música em edição; `locked`: trechos concluídos
   * (sem alças, e arrastar num espaço vazio não marca música nova); `waves`: a onda de cada música
   * calculada (decodeWave).
   */
  render({ duration, songs, current, locked = false, waves = [] }) {
    this.locked = locked;
    this.root.classList.toggle('vtrack--locked', locked);
    this.waves = waves;
    const resized = duration !== this.duration;
    if (resized) {
      // Outro vídeo (ou a duração chegou): volta ao vídeo todo.
      this.duration = duration;
      this.zoom = 1;
      this.view = { from: 0, to: duration };
    }
    this.songs = songs;
    this.current = current;
    this.segments = songs.map(({ range, label }, index) => {
      if (!range) return null;
      const segment = document.createElement('span');
      segment.className = index === current ? 'vtrack__song' : 'vtrack__song vtrack__song--other';
      segment.dataset.index = String(index);
      el('vtrack__label', segment).textContent = label;
      if (index !== current) segment.title = `Editar ${label}`;
      this.placeSegment(segment, range);
      return segment;
    });
    this.layer.replaceChildren(...this.segments.filter(Boolean));
    this.placeEdges(this.range);
    if (resized) this.redraw();
    else this.paintWave();
  }

  placeSegment(node, range) {
    const from = this.percent(range.from);
    node.style.left = `${from}%`;
    node.style.width = `${this.percent(range.to) - from}%`;
  }

  /** As alças e as bordas da música em edição (ou de um arraste dela). */
  placeEdges(range) {
    const visible = this.duration > 0 && range !== null;
    for (const node of this.edges) node.hidden = !visible;
    for (const node of this.grips) node.hidden = !visible || this.locked;
    if (!visible) return;
    [range.from, range.to].forEach((time, k) => {
      this.edges[k].style.left = `${this.percent(time)}%`;
      this.grips[k].style.left = `${this.percent(time)}%`;
    });
  }

  renderTicks() {
    for (const tick of this.ticks) tick.remove();
    this.ticks = [];
    if (this.duration <= 0) return;
    const { from, to } = this.view;
    const step = tickStep(to - from);
    for (let t = Math.ceil(from / step) * step; t < to; t += step) {
      const tick = el('vtrack__tick', this.root);
      tick.textContent = formatClock(t);
      tick.style.left = `${this.percent(t)}%`;
      this.ticks.push(tick);
    }
  }

  /** O loop ({ from, to } em segundos, ou null) como uma linha fina em cima; `on`: repetindo. */
  setLoop(loop, on) {
    this.loop = loop;
    this.loopLine.hidden = !loop || this.duration <= 0;
    if (this.loopLine.hidden) return;
    this.loopLine.classList.toggle('vtrack__loop--on', on);
    this.loopLine.style.left = `${this.percent(loop.from)}%`;
    this.loopLine.style.width = `${this.percent(loop.to) - this.percent(loop.from)}%`;
    this.loopLine.title = 'O trecho do loop (ele se marca na régua do player)';
  }

  /** A cada quadro: a agulha (fora da janela, escondida). */
  follow(time) {
    this.time = time;
    this.head.hidden = this.duration <= 0 || time < this.view.from || time > this.view.to;
    this.head.style.left = `${this.percent(time)}%`;
  }

  /** O que um toque faz, pelo lugar: alça, outra música, espaço vazio ou o resto (agulha). */
  kindAt(event, time) {
    const grip = this.grips.indexOf(event.target);
    if (grip >= 0 && !this.locked) return { kind: 'edge', grip };
    const segment = event.target.closest?.('.vtrack__song');
    const index = segment ? Number(segment.dataset.index) : this.current;
    if (segment && index !== this.current) return { kind: 'select', index };
    if (segment || event.target === this.ruler) return { kind: 'seek' };
    // Trechos concluídos: clicar só põe a agulha (e troca de música).
    if (this.locked) return { kind: 'seek' };
    const gap = gapsOf(this.songs, this.duration).find((g) => time >= g.from && time <= g.to);
    return gap ? { kind: 'create', gap } : { kind: 'seek' };
  }

  down(event) {
    if (this.duration <= 0 || event.button !== 0) return;
    const time = this.timeAt(event.clientX);
    this.drag = { ...this.kindAt(event, time), startX: event.clientX, anchor: time, moved: false };
    this.root.setPointerCapture(event.pointerId);
  }

  move(event) {
    const drag = this.drag;
    if (!drag || (drag.kind !== 'edge' && drag.kind !== 'create')) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < DRAG_PX) return;
    drag.moved = true;
    const time = this.timeAt(event.clientX);
    if (drag.kind === 'edge') {
      const { from, to } = this.range;
      const { min, max } = limitsOf(this.songs, this.current, this.duration);
      drag.range =
        drag.grip === 0
          ? { from: Math.max(min, Math.min(time, to - MIN_SONG_SECONDS)), to }
          : { from, to: Math.min(max, Math.max(time, from + MIN_SONG_SECONDS)) };
      this.placeSegment(this.segments[this.current], drag.range);
      this.placeEdges(drag.range);
    } else {
      const clamped = Math.max(drag.gap.from, Math.min(drag.gap.to, time));
      drag.range = { from: Math.min(drag.anchor, clamped), to: Math.max(drag.anchor, clamped) };
      this.preview.hidden = false;
      this.placeSegment(this.preview, drag.range);
    }
  }

  up(event) {
    const drag = this.drag;
    this.cancel();
    if (!drag) return;
    const long = drag.range && drag.range.to - drag.range.from >= MIN_SONG_SECONDS;
    if (drag.kind === 'select') this.actions.onSelect(drag.index);
    else if (!drag.moved) this.actions.onSeek(this.timeAt(event.clientX));
    else if (long && drag.kind === 'edge') this.actions.onRange(drag.range);
    else if (long) this.actions.onCreate(drag.range);
    else this.render({ duration: this.duration, songs: this.songs, current: this.current, locked: this.locked });
  }

  cancel() {
    this.drag = null;
    this.preview.hidden = true;
  }
}
