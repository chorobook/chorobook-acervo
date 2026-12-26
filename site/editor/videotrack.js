// Faixa do vídeo (painel 1): o vídeo, com as músicas marcadas. A música em edição tem alças nas
// bordas para ajustar o trecho; clicar noutra passa a editar ela; arrastar num espaço vazio marca uma
// música nova; clicar no resto põe a agulha.
//
// Com régua e zoom, para acertar as pontas: a escala é uma janela do vídeo, a do zoom da régua de
// tempo (RulerZoom, da extensão: botões, Ctrl+roda no ponteiro, Shift+roda de lado). A onda do som
// (a do vídeo inteiro, se foi ouvida, e a de cada música calculada) aparece dentro dela.
//
// Para acertar uma ponta, como no loop da régua: arrastando, a lupa (RulerLens) mostra 4 s em volta
// dela, e o Ctrl desacelera; com a alça em foco (Tab), as setas andam 0,1 s (Shift: 1 s) e o trecho
// muda ao soltar a tecla. Clique duplo numa música edita o nome dela ali mesmo.

import { FINE_FACTOR, paintWave, RulerLens, RulerZoom } from '../vendor/chorobook.js';
import { formatClock } from './clock.js';
import { gapsOf, limitsOf, MIN_SONG_SECONDS } from './songs.js';

/** Passos possíveis entre as marcas de tempo da régua (segundos). */
const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
/** Marcas que cabem, no máximo, na largura da faixa. */
const MAX_TICKS = 12;
/** Quanto o ponteiro precisa andar para um clique virar arraste (px). */
const DRAG_PX = 4;
/** Quanto as setas andam uma ponta (s): sem e com Shift. */
const KEY_STEP = 0.1;
const KEY_STEP_BIG = 1;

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
   * uma música nova num espaço vazio; `onSelect(index)` ao clicar noutra música; `onSeek(time)`;
   * `onRename(index, title)` ao editar o nome na faixa.
   * `controls`: onde vão os botões de zoom (o cabeçalho da faixa).
   */
  constructor(root, { onRange, onCreate, onSelect, onSeek, onRename }, controls = null) {
    this.root = root;
    this.actions = { onRange, onCreate, onSelect, onSeek, onRename };
    this.duration = 0;
    this.songs = [];
    this.segments = [];
    this.current = 0;
    this.waves = [];
    this.time = 0;
    this.zoom = new RulerZoom({ label: 'Régua', onChange: () => this.redraw(), anchor: () => this.time });
    el('vtrack__gap', root);
    this.layer = el('vtrack__songs', root);
    // A onda por cima do fundo das músicas; o nome delas sobe acima dela (z-index, no CSS).
    this.wave = document.createElement('canvas');
    this.wave.className = 'vtrack__wave';
    root.append(this.wave);
    this.preview = el('vtrack__song vtrack__song--new', root);
    this.preview.hidden = true;
    this.ruler = el('vtrack__ruler', root);
    this.edges = [el('vtrack__edge', root), el('vtrack__edge', root)];
    this.grips = [el('vtrack__grip', root), el('vtrack__grip', root)];
    this.grips.forEach((grip, k) => {
      grip.tabIndex = 0;
      grip.setAttribute('role', 'slider');
      grip.setAttribute('aria-label', k === 0 ? 'Começo da música' : 'Fim da música');
      grip.title = 'Arraste (Ctrl: fino) ou use as setas (Shift: 1 s)';
      grip.addEventListener('keydown', (event) => this.key(event, k));
      grip.addEventListener('keyup', (event) => this.keyUp(event));
      grip.addEventListener('blur', () => this.keyUp(null));
    });
    // A lupa fica fora da faixa (que corta o que passa dela), num lugar com as cores da régua.
    this.lensHost = document.createElement('div');
    this.lensHost.className = 'vtrack-lens cby-reading';
    this.lens = new RulerLens();
    this.lensHost.append(this.lens.element);
    root.before(this.lensHost);
    this.keyRange = null;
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
    root.addEventListener('dblclick', (event) => this.rename(event));
    this.zoom.attach(root, (clientX) => this.timeAt(clientX));
    controls?.append(this.zoom.element);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.paintWave()).observe(root);
  }

  percent(time) {
    const length = this.view.to - this.view.from;
    return length > 0 ? ((time - this.view.from) / length) * 100 : 0;
  }

  /** A parte do vídeo à vista (a janela do zoom). */
  get view() {
    return this.zoom.view;
  }

  /** Tudo o que depende da escala, de novo. */
  redraw() {
    this.renderTicks();
    for (const [index, segment] of this.segments.entries()) if (segment) this.placeSegment(segment, this.songs[index].range);
    this.placeEdges(this.range);
    if (this.loop) this.setLoop(this.loop, this.loopLine.classList.contains('vtrack__loop--on'));
    this.follow(this.time);
    this.paintWave();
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
   * `songs`: [{ range, label, title }] em ordem (`label`, o nome mostrado; `title`, o digitado); `current`: a música em edição; `locked`: trechos concluídos
   * (sem alças, e arrastar num espaço vazio não marca música nova); `waves`: a onda de cada música
   * calculada (decodeWave).
   */
  render({ duration, songs, current, locked = false, waves = [] }) {
    if (this.renaming) return;
    this.locked = locked;
    this.root.classList.toggle('vtrack--locked', locked);
    this.waves = waves;
    this.duration = duration;
    // Outro vídeo (ou a duração chegou): o zoom volta ao vídeo todo.
    const resized = this.zoom.setSpan({ from: 0, to: duration });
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
      this.grips[k].setAttribute('aria-valuetext', formatClock(time));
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
    if (this.duration <= 0 || event.button !== 0 || event.target.closest?.('input')) return;
    const time = this.timeAt(event.clientX);
    this.drag = { ...this.kindAt(event, time), startX: event.clientX, x: event.clientX, anchor: time, time, moved: false };
    if (this.drag.kind === 'edge') this.drag.time = this.drag.grip === 0 ? this.range.from : this.range.to;
    this.root.setPointerCapture(event.pointerId);
  }

  move(event) {
    const drag = this.drag;
    if (!drag || (drag.kind !== 'edge' && drag.kind !== 'create')) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < DRAG_PX) return;
    drag.moved = true;
    // Com Ctrl, a ponta anda dez vezes mais devagar que o ponteiro (como no loop da régua).
    const { from: viewFrom, to: viewTo } = this.view;
    const time = event.ctrlKey
      ? Math.min(this.duration, Math.max(0, drag.time + ((event.clientX - drag.x) / (this.root.clientWidth || 1)) * (viewTo - viewFrom) / FINE_FACTOR))
      : this.timeAt(event.clientX);
    drag.time = time;
    drag.x = event.clientX;
    if (drag.kind === 'edge') {
      const { from, to } = this.range;
      const { min, max } = limitsOf(this.songs, this.current, this.duration);
      drag.range =
        drag.grip === 0
          ? { from: Math.max(min, Math.min(time, to - MIN_SONG_SECONDS)), to }
          : { from, to: Math.min(max, Math.max(time, from + MIN_SONG_SECONDS)) };
      this.placeSegment(this.segments[this.current], drag.range);
      this.placeEdges(drag.range);
      this.showLens(drag.grip === 0 ? drag.range.from : drag.range.to, drag.range, event.ctrlKey);
    } else {
      const clamped = Math.max(drag.gap.from, Math.min(drag.gap.to, time));
      drag.range = { from: Math.min(drag.anchor, clamped), to: Math.max(drag.anchor, clamped) };
      this.preview.hidden = false;
      this.placeSegment(this.preview, drag.range);
      this.showLens(clamped, drag.range, event.ctrlKey);
    }
  }

  /** A lupa em volta da ponta `time`, com o trecho que vai ficar. */
  showLens(time, range, fine) {
    const width = this.root.clientWidth;
    this.lens.show({ time, bounds: { from: 0, to: this.duration }, range, waves: this.waves, fine, x: (this.percent(time) / 100) * width, hostWidth: width });
  }

  /** As setas na alça em foco: a ponta anda, e o trecho muda ao soltar a tecla (keyUp). */
  key(event, grip) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const range = this.keyRange ?? this.range;
    if (!range || this.locked) return;
    const step = (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? KEY_STEP_BIG : KEY_STEP);
    const { min, max } = limitsOf(this.songs, this.current, this.duration);
    const round = (t) => Math.round(t * 1000) / 1000;
    this.keyRange =
      grip === 0
        ? { from: round(Math.max(min, Math.min(range.from + step, range.to - MIN_SONG_SECONDS))), to: range.to }
        : { from: range.from, to: round(Math.min(max, Math.max(range.to + step, range.from + MIN_SONG_SECONDS))) };
    this.placeSegment(this.segments[this.current], this.keyRange);
    this.placeEdges(this.keyRange);
    this.showLens(grip === 0 ? this.keyRange.from : this.keyRange.to, this.keyRange, false);
  }

  keyUp(event) {
    if (event && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const range = this.keyRange;
    this.keyRange = null;
    this.lens.hide();
    const old = this.range;
    if (range && old && (range.from !== old.from || range.to !== old.to)) this.actions.onRange(range);
  }

  /** Clique duplo numa música: o nome vira um campo ali mesmo (Enter ou sair guarda; Esc desiste). */
  rename(event) {
    // Pela posição: com a captura do ponteiro (down), o clique duplo chega na faixa, não na música.
    if (this.duration <= 0 || event.target.closest?.('input')) return;
    const time = this.timeAt(event.clientX);
    const index = this.songs.findIndex((item) => item.range && time >= item.range.from && time <= item.range.to);
    const song = this.songs[index];
    const label = this.segments[index]?.querySelector('.vtrack__label');
    if (!song || !label || this.renaming) return;
    const input = document.createElement('input');
    input.className = 'vtrack__rename';
    input.type = 'text';
    input.maxLength = 80;
    input.value = song.title ?? '';
    input.placeholder = song.label;
    input.setAttribute('aria-label', 'Nome da música');
    label.replaceWith(input);
    this.renaming = true;
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      this.renaming = false;
      input.replaceWith(label);
      if (save && input.value.trim() !== (song.title ?? '')) this.actions.onRename(index, input.value.trim());
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    input.focus();
    input.select();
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
    this.lens.hide();
  }
}
