// Faixa do vídeo (painel 1): o vídeo inteiro, com o trecho da música destacado entre duas alças.
// Arrastar uma alça ajusta o início ou o fim; arrastar numa área vazia marca um trecho novo; clicar
// põe a agulha.

import { formatClock } from './clock.js';

/** Passos possíveis entre as marcas de tempo da régua (segundos). */
const TICK_STEPS = [5, 10, 15, 30, 60, 120, 300, 600];
/** Marcas que cabem, no máximo, na largura da faixa. */
const MAX_TICKS = 12;
/** Menor trecho que o arraste aceita (segundos). */
const MIN_SONG_SECONDS = 5;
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
  /** `onRange({ from, to })` ao soltar um arraste; `onSeek(time)` num clique. */
  constructor(root, { onRange, onSeek }) {
    this.root = root;
    this.onRange = onRange;
    this.onSeek = onSeek;
    this.duration = 0;
    this.range = null;
    this.gapBefore = el('vtrack__gap', root);
    this.gapAfter = el('vtrack__gap', root);
    this.song = el('vtrack__song', root);
    this.label = el('vtrack__label', this.song);
    this.ruler = el('vtrack__ruler', root);
    this.edges = [el('vtrack__edge', root), el('vtrack__edge', root)];
    this.grips = [el('vtrack__grip', root), el('vtrack__grip', root)];
    this.head = el('vtrack__head', root);
    this.ticks = [];
    root.addEventListener('pointerdown', (event) => this.down(event));
    root.addEventListener('pointermove', (event) => this.move(event));
    root.addEventListener('pointerup', (event) => this.up(event));
    root.addEventListener('pointercancel', () => {
      this.drag = null;
    });
  }

  percent(time) {
    return this.duration > 0 ? (time / this.duration) * 100 : 0;
  }

  timeAt(clientX) {
    const box = this.root.getBoundingClientRect();
    return Math.min(this.duration, Math.max(0, ((clientX - box.left) / box.width) * this.duration));
  }

  render({ duration, range, label }) {
    if (duration !== this.duration) {
      this.duration = duration;
      this.renderTicks();
    }
    this.range = range;
    this.label.textContent = label;
    this.place(range);
  }

  place(range) {
    const visible = this.duration > 0 && range !== null;
    for (const node of [this.song, ...this.edges, ...this.grips, this.gapBefore, this.gapAfter]) node.hidden = !visible;
    if (!visible) return;
    const from = this.percent(range.from);
    const to = this.percent(range.to);
    this.gapBefore.style.left = '0';
    this.gapBefore.style.width = `${from}%`;
    this.gapAfter.style.left = `${to}%`;
    this.gapAfter.style.width = `${100 - to}%`;
    this.song.style.left = `${from}%`;
    this.song.style.width = `${to - from}%`;
    [from, to].forEach((x, k) => {
      this.edges[k].style.left = `${x}%`;
      this.grips[k].style.left = `${x}%`;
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
  follow(time) {
    this.head.hidden = this.duration <= 0;
    this.head.style.left = `${this.percent(time)}%`;
  }

  down(event) {
    if (this.duration <= 0 || event.button !== 0) return;
    const grip = this.grips.indexOf(event.target);
    const time = this.timeAt(event.clientX);
    const insideSong = this.range && time > this.range.from && time < this.range.to;
    // Alça: ajusta aquela borda. Vazio: marca um trecho novo. Dentro da música ou na régua: só agulha.
    const kind = grip >= 0 ? 'edge' : insideSong || event.target === this.ruler ? 'seek' : 'create';
    this.drag = { kind, grip, startX: event.clientX, anchor: time, moved: false };
    this.root.setPointerCapture(event.pointerId);
  }

  move(event) {
    const drag = this.drag;
    if (!drag) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < DRAG_PX) return;
    drag.moved = true;
    const time = this.timeAt(event.clientX);
    if (drag.kind === 'edge') {
      const { from, to } = this.range;
      drag.range = drag.grip === 0 ? { from: Math.min(time, to - MIN_SONG_SECONDS), to } : { from, to: Math.max(time, from + MIN_SONG_SECONDS) };
    } else if (drag.kind === 'create') {
      drag.range = { from: Math.min(drag.anchor, time), to: Math.max(drag.anchor, time) };
    } else {
      return;
    }
    this.place(drag.range);
  }

  up(event) {
    const drag = this.drag;
    this.drag = null;
    if (!drag) return;
    const valid = drag.range && drag.range.to - drag.range.from >= MIN_SONG_SECONDS;
    if (drag.moved && valid) this.onRange(drag.range);
    else if (drag.moved) this.place(this.range);
    else this.onSeek(this.timeAt(event.clientX));
  }
}
