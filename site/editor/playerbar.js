// Player fixo embaixo, em três zonas, como no protótipo: à esquerda o que tocar (uma das músicas ou
// o vídeo todo) e onde está a agulha; no centro voltar ao início, play, loop e a trilha; à direita
// metrônomo, som do vídeo e velocidade.

import { formatClock } from './clock.js';
import { icon } from './icons.js';
import { partClass } from './partcolor.js';

export const SPEEDS = [0.5, 0.75, 1];
/** Quanto as setas andam na trilha (segundos). */
const KEY_STEP_SECONDS = 5;

const byId = (id) => document.getElementById(id);
const speedText = (rate) => `${rate}x`.replace('.', ',');
/** "5 a 8" ou "5", dos compassos contados a partir de 0. */
const measuresSpan = ({ from, to }) => (from === to ? `${from + 1}` : `${from + 1} a ${to + 1}`);

export class PlayerBar {
  /**
   * Callbacks: onPlay(), onStart(), onLoop(), onSeek(time), onPickSong(index), onPickAll(),
   * onMetronome(), onMute(), onSpeed(rate).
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
      tags: byId('p-tags'),
      metro: byId('p-metro'),
      mute: byId('p-mute'),
      speed: byId('p-speed'),
      speedText: byId('p-speed-text'),
      speeds: byId('p-speeds'),
    };
    this.span = { from: 0, to: 0 };
    this.buildTrack();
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

  timeAt(clientX) {
    const box = this.ui.track.getBoundingClientRect();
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
   * `loopRange`: o trecho que o ↻ repete ({ from, to, measures }), quando são os compassos selecionados.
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
    const selected = loopRange && `${loopRange.measures.from === loopRange.measures.to ? 'o compasso' : 'os compassos'} ${measuresSpan(loopRange.measures)}`;
    ui.loop.title = !loop
      ? 'Repetir: desligado, para no fim. Ligado, repete a música ou os compassos selecionados'
      : selected
        ? `Repetindo ${selected} (a seleção)`
        : 'Repetir: no fim, volta ao início (ligado). Selecione compassos para repetir só eles';
    ui.loop.classList.toggle('p-loop--selection', !!loopRange);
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
    this.loopMark.hidden = !loopRange || all;
    if (loopRange && !all) {
      const width = this.span.to - this.span.from;
      const at = (t) => (width > 0 ? Math.min(100, Math.max(0, ((t - this.span.from) / width) * 100)) : 0);
      this.loopMark.style.left = `${at(loopRange.from)}%`;
      this.loopMark.style.width = `${at(loopRange.to) - at(loopRange.from)}%`;
      this.loopMark.title = `Repetindo ${selected}`;
    }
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
