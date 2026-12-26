// Player fixo embaixo, em três zonas, como no protótipo: à esquerda a música e onde está a agulha; no
// centro voltar ao início, play, loop e a régua de tempo; à direita metrônomo, som do vídeo e
// velocidade.
//
// A régua (TimeRuler, da extensão), a mesma de Tempo e de Músicas do vídeo: em todas, arrastar marca
// o loop, as alças ajustam com a lupa (Ctrl: fino), duplo clique apaga, um clique leva a agulha. O player é
// o mesmo em todas as etapas: a música aberta com uma folga apagada nas pontas (o vídeo todo fica na
// faixa de Trechos); quem usa muda só as camadas: a onda, as batidas ou o acorde da vez (docs/EIXOS.md
// e o protótipo da régua, no repositório da extensão).

import { formatClock } from './clock.js';
import { icon } from './icons.js';
import { setPressed } from './toggle.js';
import { fillTag, keepInside, LoopBadge, partKey, RulerLayers, TimeRuler } from '../vendor/chorobook.js';

export const SPEEDS = [0.5, 0.75, 1];
/** Quanto as setas andam na régua (segundos). */
const KEY_STEP_SECONDS = 5;

const byId = (id) => document.getElementById(id);
const speedText = (rate) => `${rate}x`.replace('.', ',');
/** Onde fica o que se escolheu nas camadas da régua do player. */
const LAYERS_KEY = 'chorobook-editor:player-layers';

export class PlayerBar {
  /**
   * Callbacks: onPlay(), onStart(), onLoop() (o ↻), onLoopRange(loop ou null) (marcado ou apagado na
   * régua), onSeek(time), onPickSong(index), onMetronome(), onMute(), onSpeed(rate).
   */
  constructor(actions) {
    this.actions = actions;
    this.ui = {
      song: byId('p-song'),
      songText: byId('p-song-text'),
      where: byId('p-where'),
      songs: byId('p-songs'),
      songList: byId('p-song-list'),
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
      layers: byId('p-layers'),
      layerList: byId('p-layer-list'),
    };
    this.span = { from: 0, to: 0 };
    this.time = 0;
    this.loop = null;
    this.loopOn = false;
    this.ruler = new TimeRuler(
      {
        onSeek: (time) => actions.onSeek(time),
        onLoop: (loop) => actions.onLoopRange(loop),
        onPreview: (loop) => (loop ? this.badge.renderDrag(loop) : this.showBadge()),
      },
      { lens: 'above' },
    );
    this.ui.track.append(this.ruler.element);
    // O aviso do loop, o mesmo da extensão, logo depois do ↻ que o liga: o × apaga (o Esc fica com a
    // seleção e as gavetas).
    this.badge = new LoopBadge({ onClear: () => actions.onLoopRange(null) });
    this.ui.loop.after(this.badge.element);
    // As camadas da régua, na gaveta do botão: uma lista com ✓, como as outras gavetas do player.
    const layer = (id, label, iconName, what) => ({ id, label, icon: icon(iconName, 16, 2.2), title: (on) => `${on ? 'Esconder' : 'Mostrar'} ${what}` });
    this.layers = new RulerLayers({
      layers: [
        layer('wave', 'Onda', 'wave', 'a onda do som'),
        layer('beats', 'Batidas', 'beats', 'as batidas da grade (traço alto: tempo 1)'),
        layer('parts', 'Partes', 'parts', 'as partes da música (as cores embaixo da régua)'),
      ],
      storageKey: LAYERS_KEY,
      buttonClass: 'drawer__item drawer__layer',
      onChange: () => {
        this.drawLayersButton();
        if (this.shown) this.render(this.shown);
      },
    });
    this.ui.layerList.append(this.layers.element);
    this.drawLayersButton();
    this.buildSpeeds();
    this.bind();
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
    ui.layers.addEventListener('click', () => this.toggleDrawer('layers'));
    // Fora das gavetas, um clique ou o Esc fecha todas.
    document.addEventListener('pointerdown', (event) => {
      if (!event.target.closest('[data-drawer]')) this.closeDrawers();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.closeDrawers();
    });
    ui.track.addEventListener('keydown', (event) => this.key(event));
  }

  toggleDrawer(name, open) {
    const { ui } = this;
    const [button, drawer] = { songs: [ui.song, ui.songs], speed: [ui.speed, ui.speeds], layers: [ui.layers, ui.layerList] }[name];
    const next = open ?? drawer.hidden;
    drawer.hidden = !next;
    button.setAttribute('aria-expanded', String(next));
  }

  closeDrawers() {
    this.toggleDrawer('songs', false);
    this.toggleDrawer('speed', false);
    this.toggleDrawer('layers', false);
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

  /** O botão das camadas: um ponto quando alguma está escondida (para não achar que ela sumiu). */
  drawLayersButton() {
    const partial = !this.layers.allOn;
    this.ui.layers.classList.toggle('p-layers--partial', partial);
    this.ui.layers.title = partial ? 'O que a régua mostra: há camadas escondidas' : 'O que a régua mostra: onda, batidas, partes';
  }

  /** O aviso do loop: o trecho repetindo (durante um arraste na régua, a régua mostra o que vai ficar). */
  showBadge() {
    this.badge.render({ loop: this.loopOn && this.loop ? { label: this.loop.label } : null });
  }

  /**
   * Estado que muda pouco. `songs`: [{ name, range }]; `current`: a música aberta. `span`: a escala da régua;
   * `metronomeReady`: se há grade para o metrônomo (o tempo calculado); sem ela, o botão fica apagado.
   * `title`: na visão geral, o nome fixo no lugar do seletor ('Vídeo todo'); senão null.
   * `dim`: fora dele, apagado (a folga). `loop`: { from, to, label } ou null; `loopOn`: repetindo.
   * `parts`: as partes da música, [{ label, name, from, to }] em segundos; `marks`: batidas (s), `strongMarks` as do tempo 1 (o traço alto); `waves`: a onda do som (decodeWave), uma por música calculada; `loopWhat`: o que o ↻ repete sem trecho.
   * As camadas escondidas no botão das camadas (onda, batidas, partes) não vão para a régua.
   */
  render(view) {
    this.shown = view;
    this.draw(view);
  }

  draw({ title = null, songs, current, span, dim, loop, loopOn, metronome, metronomeReady = true, muted, rate, parts = [], marks = [], strongMarks = [], waves = [], loopWhat = 'a parte que está tocando' }) {
    const { ui } = this;
    const song = songs[current];
    this.span = span;
    this.loop = loop;
    this.loopOn = loopOn;
    const spanOf = ({ range }) => (range ? `${formatClock(range.from)}–${formatClock(range.to)}` : '');
    // Com `title` (a visão geral, o vídeo todo), um nome fixo no lugar do seletor de música: as
    // músicas já estão na régua, e escolher uma não muda o que o player mostra.
    ui.songText.textContent = title ?? song.name;
    ui.song.disabled = title !== null;
    ui.song.title = title !== null ? '' : 'Escolher a música';
    if (title !== null && !ui.songs.hidden) this.toggleDrawer('songs', false);
    ui.songList.replaceChildren(...songs.map((item, index) => this.songItem(item, index, index === current, spanOf(item))));
    ui.from.textContent = formatClock(span.from);
    ui.to.textContent = formatClock(span.to);
    ui.start.setAttribute('aria-label', title !== null ? 'Voltar ao início do vídeo' : `Voltar ao início de ${song.name}`);
    ui.start.title = ui.start.getAttribute('aria-label');
    setPressed(ui.loop, loopOn);
    ui.loop.classList.toggle('p-loop--range', loopOn && loop !== null);
    ui.loop.title = !loop
      ? `Repetir ${loopWhat}. Para outro trecho, arraste na régua (Ctrl: fino).`
      : loopOn
        ? `Repetindo ${loop.label}: clique para parar (o trecho fica marcado na régua; duplo clique na régua apaga)`
        : `Repetir ${loop.label} de novo`;
    this.showBadge();
    setPressed(ui.metro, metronome);
    // Com o metrônomo ligado, as batidas da régua ficam azuis (a régua, por `metronome`); sem som, a onda apaga.
    ui.metro.disabled = !metronomeReady;
    ui.metro.title = metronomeReady ? 'Metrônomo da grade, junto com o play' : 'O metrônomo segue o tempo: calcule o tempo da música na etapa Tempo';
    if (ui.mute.getAttribute('aria-pressed') !== String(muted) || !ui.mute.firstChild) {
      setPressed(ui.mute, muted);
      ui.track.classList.toggle('p-track--muted', muted);
      ui.mute.title = muted ? 'Vídeo sem som: clique ou aperte M para ligar' : 'Tirar o som do vídeo (M), para ouvir só o metrônomo ou tocar junto';
      ui.mute.replaceChildren(icon(muted ? 'muted' : 'sound'));
    }
    ui.speedText.textContent = speedText(rate);
    ui.speed.classList.toggle('p-speed--changed', rate !== 1);
    for (const { rate: value, button } of this.speedButtons) button.setAttribute('aria-pressed', String(value === rate));
    const { layers } = this;
    this.parts = layers.is('parts') ? parts : [];
    this.ruler.render({
      span,
      parts: this.parts.map(({ label, from, to }) => ({ label, from, to })),
      editable: true,
      marks: layers.is('beats') ? marks : [],
      strongMarks: layers.is('beats') ? strongMarks : [],
      metronome,
      waves: layers.is('wave') ? waves : [],
      dim,
    });
    // O loop a régua guarda; aqui ficam só o ↻ e o selo dele (this.loop, com o nome do trecho).
    this.ruler.setLoop(loop, loopOn);
    ui.tags.hidden = this.parts.length === 0;
    ui.tags.replaceChildren(...this.parts.map((part) => this.tagOf(part)));
    // No meio do trecho, na escala da régua, mas dentro da largura: a primeira parte curta não corta.
    this.parts.forEach(({ from, to }, k) => keepInside(ui.tags.children[k], ui.tags, this.ruler.position((from + to) / 2)));
    ui.track.setAttribute('aria-label', `Posição em ${song.name}`);
    ui.track.setAttribute('aria-valuemin', String(Math.round(span.from)));
    ui.track.setAttribute('aria-valuemax', String(Math.round(span.to)));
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

  /** A etiqueta de uma parte, embaixo da régua (a posição vem de render): um clique vai ao começo. */
  tagOf({ label, name, from }) {
    const tag = document.createElement('button');
    tag.type = 'button';
    // A etiqueta da parte, a mesma da visão geral (vendor): só a linha nas que vêm, cheia nas que já
    // tocaram, e a de agora enche com a agulha (follow).
    tag.className = 'cby-part-tag p-tag';
    tag.dataset.part = partKey(label);
    tag.textContent = label;
    tag.title = `Ir para ${name} (${formatClock(from)})`;
    tag.addEventListener('click', () => this.actions.onSeek(from));
    return tag;
  }

  /** A cada quadro: posição, onde está, o acorde da vez (`badge`, em Cifras) e o botão de play. */
  follow({ time, playing, where, badge = null }) {
    const { ui } = this;
    this.time = time;
    this.ruler.follow(time, badge);
    (this.parts ?? []).forEach(({ from, to }, k) => {
      const tag = ui.tags.children[k];
      if (tag) fillTag(tag, to > from ? Math.min(1, Math.max(0, (time - from) / (to - from))) : 0);
    });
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
