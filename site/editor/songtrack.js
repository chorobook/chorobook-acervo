// A régua de Trechos: o vídeo todo, com a onda e as músicas, onde elas se ajustam e se nomeiam (e,
// como em toda régua, arrastar marca o loop). É a mesma régua de tempo do player (TimeRuler, da extensão), com a camada das músicas
// (rulersongs.ts), o zoom e a lupa; o player embaixo fica na música aberta, como nas outras etapas.

import { TimeRuler } from '../vendor/chorobook.js';

export class SongTrack {
  /**
   * `root`: onde a régua entra; `zoomHost`: onde entram os botões do zoom. Callbacks: onSeek(time),
   * onRange(range), onSelect(index), onRename(index, title) e onLoop(loop): arrastar marca o loop,
   * como no player (uma música nova vem do botão "+ Nova música").
   */
  constructor(root, zoomHost, actions) {
    this.ruler = new TimeRuler(
      {
        onSeek: (time) => actions.onSeek(time),
        onSongRange: (range) => actions.onRange(range),
        onLoop: (loop) => actions.onLoop(loop),
        onSongSelect: (index) => actions.onSelect(index),
        onSongRename: (index, title) => actions.onRename(index, title),
      },
      { lens: 'above', zoom: true },
    );
    root.append(this.ruler.element);
    zoomHost.append(this.ruler.zoom.element);
  }

  /**
   * `duration`: o vídeo; `songs`: [{ label, title, range }]; `current`: a aberta; `editable`: se dá para
   * mexer (trechos abertos); `minLength`: a música mais curta (s); `waves`: a onda do vídeo e a de cada
   * música calculada (decodeWave). O loop vem à parte (setLoop).
   */
  render({ duration, songs, current, editable, minLength, waves }) {
    this.data = { duration, songs, current, editable, minLength, waves };
    this.draw();
  }

  /** O loop ({ from, to } ou null), o mesmo do player; `on`: repetindo. */
  setLoop(loop, on) {
    if (this.loop?.from === loop?.from && this.loop?.to === loop?.to && this.loopOn === on) return;
    this.loop = loop;
    this.loopOn = on;
    this.draw();
  }

  draw() {
    if (!this.data) return;
    const { duration, songs, current, editable, minLength, waves } = this.data;
    this.ruler.render({
      span: { from: 0, to: Math.max(0, duration || 0) },
      parts: [],
      loop: this.loop ?? null,
      loopOn: this.loopOn ?? false,
      editable: true,
      waves,
      songs: { songs, current, editable, minLength },
    });
  }

  /** A cada quadro: a agulha e, com zoom, a janela atrás dela (tocando, sem pulos). */
  follow(time, playing = false) {
    this.ruler.follow(time);
    this.ruler.keepInView(time, playing);
  }
}
