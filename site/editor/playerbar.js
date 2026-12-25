// Player fixo embaixo, em três zonas, como no protótipo: à esquerda o que tocar (uma das músicas ou
// o vídeo todo) e onde está a agulha; no centro voltar ao início, play, loop e a trilha; à direita
// metrônomo, som do vídeo e velocidade.

import { formatClock } from './clock.js';
import { icon } from './icons.js';
import { partClass } from './partcolor.js';
import { handleEdge, loopHandle } from '../vendor/chorobook.js';

export const SPEEDS = [0.5, 0.75, 1];
/** Quanto as setas andam na trilha (segundos). */
const KEY_STEP_SECONDS = 5;

const byId = (id) => document.getElementById(id);
const speedText = (rate) => `${rate}x`.replace('.', ',');

export class PlayerBar {
  /**
   * Callbacks: onPlay(), onStart(), onLoop(), onSeek(time), onPickSong(index), onPickAll(),
   * onMetronome(), onMute(), onSpeed(rate), onLoopRange({ from, to } ou null) quando o trecho é
   * marcado, ajustado ou apagado na faixa do loop, e snap(time) para grudar nas bordas dos compassos.
   */
  constructor(actions) {
    this.actions = actions;
    this.ui = {
      song: byId('p-song'),
      songText: byId('p-song-text'),
      where: byId('p-where'),
      songs: byId('p-songs'),
      songList: byId('p-song-list'),
      pickAll: byId('p-pick-all'),
      pickAllSub: byId('p-pick-all-sub'),
      start: byId('p-start'),
      play: byId('p-play'),
      loop: byId('p-loop'),
      from: byId('p-from'),
      to: byId('p-to'),
      track: byId('p-track'),
      lane: byId('p-lane'),
      tags: byId('p-tags'),
      metro: byId('p-metro'),
      mute: byId('p-mute'),
      speed: byId('p-speed'),
      speedText: byId('p-speed-text'),
      speeds: byId('p-speeds'),
    };
    this.span = { from: 0, to: 0 };
    this.loopRange = null;
    this.buildTrack();
    this.buildLane();
    this.buildSpeeds();
    this.bind();
  }

  buildTrack() {
    this.bar = document.createElement('div');
    this.bar.className = 'p-track__bar';
    this.done = document.createElement('span');
    this.done.className = 'p-track__done';
    this.bar.append(this.done);
    this.head = document.createElement('span');
    this.head.className = 'p-track__head';
    // O trecho que o ↻ repete (os compassos selecionados): um contorno branco na trilha.
    this.loopMark = document.createElement('span');
    this.loopMark.className = 'p-track__loop';
    this.loopMark.hidden = true;
    this.bar.append(this.loopMark);
    this.ui.track.append(this.bar, this.head);
  }

  /** A faixa do loop: o trecho (claro) com as duas alças. */
  buildLane() {
    this.laneLoop = document.createElement('span');
    this.laneLoop.className = 'p-lane__loop';
    this.laneLoop.hidden = true;
    loopHandle('from', this.laneLoop);
    loopHandle('to', this.laneLoop);
    this.ui.lane.append(this.laneLoop);
  }

  /** Marcar (arrastar no vazio) ou ajustar (puxar uma alça) o trecho na faixa do loop. */
  bindLane() {
    const { lane } = this.ui;
    const snap = (time) => this.actions.snap?.(time) ?? time;
    lane.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const edge = handleEdge(event.target);
      const time = this.timeAt(event.clientX, lane);
      if (!edge && event.target.closest('.p-lane__loop')) return;
      // Puxando uma alça, a outra ponta fica; arrastando no vazio, o trecho começa onde se clicou.
      const anchor = edge === 'from' ? this.loopRange.to : edge === 'to' ? this.loopRange.from : snap(time);
      this.laneDrag = { anchor, moved: false };
      lane.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    lane.addEventListener('pointermove', (event) => {
      if (!this.laneDrag) return;
      const time = snap(this.timeAt(event.clientX, lane));
      const from = Math.min(this.laneDrag.anchor, time);
      const to = Math.max(this.laneDrag.anchor, time);
      if (to - from < 0.05) return;
      this.laneDrag.moved = true;
      this.laneDrag.range = { from, to };
      this.drawLoop({ ...(this.loopRange ?? {}), from, to });
    });
    lane.addEventListener('pointerup', () => {
      const drag = this.laneDrag;
      this.laneDrag = null;
      if (drag?.moved) this.actions.onLoopRange?.(drag.range);
    });
    lane.addEventListener('dblclick', (event) => {
      if (event.target.closest('.p-lane__loop')) this.actions.onLoopRange?.(null);
    });
  }

  /** O trecho na faixa do loop e o contorno na trilha. */
  drawLoop(range) {
    const width = this.span.to - this.span.from;
    const at = (t) => (width > 0 ? Math.min(100, Math.max(0, ((t - this.span.from) / width) * 100)) : 0);
    for (const element of [this.laneLoop, this.loopMark]) {
      element.hidden = !range;
      if (!range) continue;
      element.style.left = `${at(range.from)}%`;
      element.style.width = `${at(range.to) - at(range.from)}%`;
    }
  }

  buildSpeeds() {
    this.speedButtons = SPEEDS.map((rate) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'drawer__speed';
      button.textContent = speedText(rate);
      button.setAttribute('aria-label', `Velocidade ${speedText(rate)}`);
      button.addEventListener('click', () => {
        this.toggleDrawer('speed', false);
        this.actions.onSpeed(rate);
      });
      this.ui.speeds.append(button);
      return { rate, button };
    });
  }

  bind() {
    const { ui, actions } = this;
    ui.play.addEventListener('click', () => actions.onPlay());
    ui.start.addEventListener('click', () => actions.onStart());
    ui.loop.addEventListener('click', () => actions.onLoop());
    ui.metro.addEventListener('click', () => actions.onMetronome());
    ui.mute.addEventListener('click', () => actions.onMute());
    ui.song.addEventListener('click', () => this.toggleDrawer('songs'));
    ui.speed.addEventListener('click', () => this.toggleDrawer('speed'));
    ui.pickAll.addEventListener('click', () => {
      this.closeDrawers();
      actions.onPickAll();
    });
    // Fora das gavetas, um clique ou o Esc fecha as duas.
    document.addEventListener('pointerdown', (event) => {
      if (!event.target.closest('[data-drawer]')) this.closeDrawers();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.closeDrawers();
    });
    ui.track.addEventListener('pointerdown', (event) => {
      this.dragging = true;
      ui.track.setPointerCapture(event.pointerId);
      actions.onSeek(this.timeAt(event.clientX));
    });
    ui.track.addEventListener('pointermove', (event) => {
      if (this.dragging) actions.onSeek(this.timeAt(event.clientX));
    });
    ui.track.addEventListener('pointerup', () => {
      this.dragging = false;
    });
    ui.track.addEventListener('keydown', (event) => this.key(event));
    this.bindLane();
  }

  toggleDrawer(name, open) {
    const [button, drawer] = name === 'songs' ? [this.ui.song, this.ui.songs] : [this.ui.speed, this.ui.speeds];
    const next = open ?? drawer.hidden;
    drawer.hidden = !next;
    button.setAttribute('aria-expanded', String(next));
  }

  closeDrawers() {
    this.toggleDrawer('songs', false);
    this.toggleDrawer('speed', false);
  }

  timeAt(clientX, element = this.ui.track) {
    const box = element.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    return this.span.from + fraction * (this.span.to - this.span.from);
  }

  key(event) {
    const steps = { ArrowLeft: -KEY_STEP_SECONDS, ArrowRight: KEY_STEP_SECONDS };
    let time = null;
    if (event.key in steps) time = this.time + steps[event.key];
    else if (event.key === 'Home') time = this.span.from;
    else if (event.key === 'End') time = this.span.to;
    if (time === null) return;
    event.preventDefault();
    this.actions.onSeek(Math.min(this.span.to, Math.max(this.span.from, time)));
  }

  /**
   * Estado que muda pouco: modo, músicas, loop, metrônomo e velocidade. `songs`: [{ name, range }];
   * a trilha vai da música `current` (modo 'song') ou do vídeo todo (modo 'all'). `parts`: as partes
   * da música, [{ label, name, from, to }] em segundos; com elas, a trilha mostra as partes.
   * `loopRange`: o trecho marcado para o ↻ repetir ({ from, to, label }), ou null (repete a música).
   */
  render({ mode, songs, current, duration, loop, loopRange = null, metronome, muted, rate, parts = [] }) {
    const { ui } = this;
    const all = mode === 'all';
    const song = songs[current];
    this.span = all || !song?.range ? { from: 0, to: duration ?? 0 } : song.range;
    const spanOf = ({ range }) => (range ? `${formatClock(range.from)}–${formatClock(range.to)}` : '');
    ui.songText.textContent = all ? 'Vídeo todo' : song.name;
    ui.songList.replaceChildren(...songs.map((item, index) => this.songItem(item, index, !all && index === current, spanOf(item))));
    ui.pickAllSub.textContent = duration ? formatClock(duration) : '';
    ui.pickAll.setAttribute('aria-pressed', String(all));
    ui.from.textContent = formatClock(this.span.from);
    ui.to.textContent = formatClock(this.span.to);
    ui.start.setAttribute('aria-label', all ? 'Voltar ao início do vídeo' : `Voltar ao início de ${song.name}`);
    ui.start.title = ui.start.getAttribute('aria-label');
    ui.loop.setAttribute('aria-pressed', String(loop));
    const range = all ? null : loopRange;
    this.loopRange = range;
    ui.loop.title = !loop
      ? `Repetir: desligado, para no fim${range ? ` (o trecho ${range.label} fica marcado)` : ''}`
      : range
        ? `Repetindo ${range.label}. Duplo clique no trecho, acima da trilha, apaga`
        : 'Repetir a música (ligado). Arraste acima da trilha para repetir só um trecho';
    ui.lane.classList.toggle('p-lane--off', !loop);
    // Repetindo um trecho, o ↻ fica preenchido, com o selo dos compassos.
    ui.loop.classList.toggle('p-loop--range', loop && !!range);
    ui.loop.dataset.badge = loop && range ? range.badge : '';
    ui.lane.hidden = all;
    ui.metro.setAttribute('aria-pressed', String(metronome));
    if (ui.mute.getAttribute('aria-pressed') !== String(muted) || !ui.mute.firstChild) {
      ui.mute.setAttribute('aria-pressed', String(muted));
      ui.mute.title = muted ? 'Vídeo sem som: clique ou aperte M para ligar' : 'Tirar o som do vídeo (M), para ouvir só o metrônomo ou tocar junto';
      ui.mute.replaceChildren(icon(muted ? 'muted' : 'sound'));
    }
    ui.speedText.textContent = speedText(rate);
    ui.speed.classList.toggle('p-speed--changed', rate !== 1);
    for (const { rate: value, button } of this.speedButtons) button.setAttribute('aria-pressed', String(value === rate));
    // Na trilha: a música (no modo música) ou todas elas, no lugar de cada uma no vídeo.
    const shown = all ? songs.map((item, index) => ({ ...item, index })) : [{ ...song, index: current }];
    const segments = shown.filter((item) => item.range).map((item) => this.segmentOf(item, item.index === current, spanOf(item)));
    this.parts = all ? [] : parts;
    this.partNow = null;
    this.bar.replaceChildren(...(this.parts.length > 0 ? this.parts.map((part) => this.partOf(part)) : segments), this.done, this.loopMark);
    this.drawLoop(range);
    this.loopMark.classList.toggle('p-track__loop--off', !loop);
    if (range) this.laneLoop.title = `${range.label}: puxe as alças para ajustar; duplo clique apaga`;
    ui.tags.hidden = this.parts.length === 0;
    ui.tags.replaceChildren(...this.parts.map((part) => this.tagOf(part)));
    ui.track.setAttribute('aria-label', all ? 'Posição no vídeo' : `Posição em ${song.name}`);
    ui.track.setAttribute('aria-valuemin', String(Math.round(this.span.from)));
    ui.track.setAttribute('aria-valuemax', String(Math.round(this.span.to)));
  }

  songItem({ name }, index, pressed, sub) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'drawer__item';
    button.setAttribute('aria-pressed', String(pressed));
    const mark = document.createElement('span');
    mark.className = 'drawer__mark';
    const text = document.createElement('span');
    text.className = 'grow';
    text.textContent = name;
    const detail = document.createElement('span');
    detail.className = 'drawer__sub';
    detail.textContent = sub;
    button.append(mark, text, detail);
    button.addEventListener('click', () => {
      this.closeDrawers();
      this.actions.onPickSong(index);
    });
    return button;
  }

  /** Uma parte na trilha, na cor dela (o nome fica na etiqueta embaixo); a da agulha fica acesa (em follow). */
  partOf({ label, name, from, to }) {
    const width = this.span.to - this.span.from;
    const at = (t) => (width > 0 ? ((t - this.span.from) / width) * 100 : 0);
    const segment = document.createElement('span');
    segment.className = `p-track__seg p-track__seg--part ${partClass(label)}`;
    segment.style.left = `${at(from)}%`;
    segment.style.width = `${at(to) - at(from)}%`;
    segment.title = `${name}: ${formatClock(from)}–${formatClock(to)}`;
    return segment;
  }

  /** A etiqueta de uma parte, embaixo da trilha, no meio do trecho dela: um clique vai ao começo. */
  tagOf({ label, name, from, to }) {
    const width = this.span.to - this.span.from;
    const tag = document.createElement('button');
    tag.type = 'button';
    tag.className = `p-tag ${partClass(label)}`;
    tag.style.left = `${width > 0 ? ((from + to) / 2 - this.span.from) / width * 100 : 0}%`;
    tag.textContent = label;
    tag.title = `Ir para ${name} (${formatClock(from)})`;
    tag.addEventListener('click', () => this.actions.onSeek(from));
    return tag;
  }

  segmentOf({ name, range }, current, title) {
    const width = this.span.to - this.span.from;
    const at = (t) => (width > 0 ? ((t - this.span.from) / width) * 100 : 0);
    const segment = document.createElement('span');
    segment.className = current ? 'p-track__seg' : 'p-track__seg p-track__seg--other';
    segment.style.left = `${at(range.from)}%`;
    segment.style.width = `${at(range.to) - at(range.from)}%`;
    segment.textContent = name;
    segment.title = `${name}: ${title}`;
    return segment;
  }

  /** A cada quadro: posição, onde está e o botão de play. */
  follow({ time, playing, where }) {
    const { ui } = this;
    this.time = time;
    const now = this.parts?.findIndex((p) => p.from <= time && time < p.to) ?? -1;
    if (now !== this.partNow) {
      this.bar.children[this.partNow]?.classList.remove('p-track__seg--now');
      ui.tags.children[this.partNow]?.classList.remove('p-tag--now');
      if (now >= 0) {
        this.bar.children[now].classList.add('p-track__seg--now');
        ui.tags.children[now].classList.add('p-tag--now');
      }
      this.partNow = now;
    }
    const width = this.span.to - this.span.from;
    const percent = width > 0 ? Math.min(100, Math.max(0, ((time - this.span.from) / width) * 100)) : 0;
    this.head.style.left = `${percent}%`;
    this.done.style.width = `${percent}%`;
    ui.track.setAttribute('aria-valuenow', String(Math.round(time)));
    ui.track.setAttribute('aria-valuetext', formatClock(time));
    ui.where.textContent = where;
    if (this.playing === playing) return;
    this.playing = playing;
    ui.play.replaceChildren(icon(playing ? 'pause' : 'play', 24));
    ui.play.setAttribute('aria-label', playing ? 'Pausar' : 'Tocar');
    ui.play.title = ui.play.getAttribute('aria-label');
  }
}
