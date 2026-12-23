// Player fixo embaixo, em três zonas, como no protótipo: à esquerda o que tocar (a música ou o
// vídeo todo) e onde está a agulha; no centro voltar ao início, play, loop e a trilha; à direita
// metrônomo, banda e velocidade.

import { formatClock } from './clock.js';
import { icon } from './icons.js';

export const SPEEDS = [0.5, 0.75, 1];
/** Quanto as setas andam na trilha (segundos). */
const KEY_STEP_SECONDS = 5;

const byId = (id) => document.getElementById(id);
const speedText = (rate) => `${rate}x`.replace('.', ',');

export class PlayerBar {
  /**
   * Callbacks: onPlay(), onStart(), onLoop(), onSeek(time), onMode('song' | 'all'), onMetronome(),
   * onSpeed(rate).
   */
  constructor(actions) {
    this.actions = actions;
    this.ui = {
      song: byId('p-song'),
      songText: byId('p-song-text'),
      where: byId('p-where'),
      songs: byId('p-songs'),
      pickSong: byId('p-pick-song'),
      pickSongText: byId('p-pick-song-text'),
      pickSongSub: byId('p-pick-song-sub'),
      pickAll: byId('p-pick-all'),
      pickAllSub: byId('p-pick-all-sub'),
      start: byId('p-start'),
      play: byId('p-play'),
      loop: byId('p-loop'),
      from: byId('p-from'),
      to: byId('p-to'),
      track: byId('p-track'),
      metro: byId('p-metro'),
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
    const bar = document.createElement('div');
    bar.className = 'p-track__bar';
    this.segment = document.createElement('span');
    this.segment.className = 'p-track__seg';
    this.done = document.createElement('span');
    this.done.className = 'p-track__done';
    bar.append(this.segment, this.done);
    this.head = document.createElement('span');
    this.head.className = 'p-track__head';
    this.ui.track.append(bar, this.head);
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
    ui.song.addEventListener('click', () => this.toggleDrawer('songs'));
    ui.speed.addEventListener('click', () => this.toggleDrawer('speed'));
    ui.pickSong.addEventListener('click', () => this.pick('song'));
    ui.pickAll.addEventListener('click', () => this.pick('all'));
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

  pick(mode) {
    this.closeDrawers();
    this.actions.onMode(mode);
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
   * Estado que muda pouco: modo, nomes, trecho, loop, metrônomo e velocidade.
   * `span` é o trecho da trilha: a música, ou o vídeo todo.
   */
  render({ mode, songName, range, duration, loop, metronome, rate }) {
    const { ui } = this;
    const all = mode === 'all';
    this.span = all || !range ? { from: 0, to: duration ?? 0 } : range;
    const songSpan = range ? `${formatClock(range.from)}–${formatClock(range.to)}` : '';
    ui.songText.textContent = all ? 'Vídeo todo' : songName;
    ui.pickSongText.textContent = songName;
    ui.pickSongSub.textContent = songSpan;
    ui.pickAllSub.textContent = duration ? formatClock(duration) : '';
    ui.pickSong.setAttribute('aria-pressed', String(!all));
    ui.pickAll.setAttribute('aria-pressed', String(all));
    ui.from.textContent = formatClock(this.span.from);
    ui.to.textContent = formatClock(this.span.to);
    ui.start.setAttribute('aria-label', all ? 'Voltar ao início do vídeo' : 'Voltar ao início da música');
    ui.start.title = ui.start.getAttribute('aria-label');
    ui.loop.setAttribute('aria-pressed', String(loop));
    ui.loop.title = loop ? 'Repetir: no fim, volta ao início (ligado)' : 'Repetir: desligado, para no fim';
    ui.metro.setAttribute('aria-pressed', String(metronome));
    ui.speedText.textContent = speedText(rate);
    ui.speed.classList.toggle('p-speed--changed', rate !== 1);
    for (const { rate: value, button } of this.speedButtons) button.setAttribute('aria-pressed', String(value === rate));
    // Na trilha: a música inteira (no modo música) ou o trecho dela no vídeo todo.
    const width = this.span.to - this.span.from;
    const inSpan = (t) => (width > 0 ? ((t - this.span.from) / width) * 100 : 0);
    this.segment.hidden = !range;
    if (range) {
      this.segment.style.left = `${inSpan(range.from)}%`;
      this.segment.style.width = `${inSpan(range.to) - inSpan(range.from)}%`;
      this.segment.textContent = songName;
      this.segment.title = `${songName}: ${songSpan}`;
    }
    ui.track.setAttribute('aria-label', all ? 'Posição no vídeo' : `Posição em ${songName}`);
    ui.track.setAttribute('aria-valuemin', String(Math.round(this.span.from)));
    ui.track.setAttribute('aria-valuemax', String(Math.round(this.span.to)));
  }

  /** A cada quadro: posição, onde está e o botão de play. */
  follow({ time, playing, where }) {
    const { ui } = this;
    this.time = time;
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
