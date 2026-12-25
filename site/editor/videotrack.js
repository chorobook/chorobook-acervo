// Faixa do vídeo (painel 1): o vídeo inteiro, com as músicas marcadas. A música em edição tem alças
// nas bordas para ajustar o trecho; clicar noutra passa a editar ela; arrastar num espaço vazio marca
// uma música nova; clicar no resto põe a agulha.

import { formatClock } from './clock.js';
import { gapsOf, limitsOf, MIN_SONG_SECONDS } from './songs.js';

/** Passos possíveis entre as marcas de tempo da régua (segundos). */
const TICK_STEPS = [5, 10, 15, 30, 60, 120, 300, 600];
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
  constructor(root, { onRange, onCreate, onSelect, onSeek }) {
    this.root = root;
    this.actions = { onRange, onCreate, onSelect, onSeek };
    this.duration = 0;
    this.songs = [];
    this.segments = [];
    this.current = 0;
    el('vtrack__gap', root);
    this.layer = el('vtrack__songs', root);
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
  }

  percent(time) {
    return this.duration > 0 ? (time / this.duration) * 100 : 0;
  }

  timeAt(clientX) {
    const box = this.root.getBoundingClientRect();
    return Math.min(this.duration, Math.max(0, ((clientX - box.left) / box.width) * this.duration));
  }

  get range() {
    return this.songs[this.current]?.range ?? null;
  }

  /** `songs`: [{ range, label }] em ordem; `current`: a música em edição. */
  /** `locked`: trechos concluídos (sem alças, e arrastar num espaço vazio não marca música nova). */
  render({ duration, songs, current, locked = false }) {
    this.locked = locked;
    this.root.classList.toggle('vtrack--locked', locked);
    if (duration !== this.duration) {
      this.duration = duration;
      this.renderTicks();
      if (this.loop) this.setLoop(this.loop, this.loopLine.classList.contains('vtrack__loop--on'));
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
    const step = tickStep(this.duration);
    for (let t = 0; t < this.duration; t += step) {
      const tick = el('vtrack__tick', this.root);
      tick.textContent = formatClock(t);
      tick.style.left = `${this.percent(t)}%`;
      this.ticks.push(tick);
    }
  }

  /** A cada quadro: a agulha. */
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

  follow(time) {
    this.head.hidden = this.duration <= 0;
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
