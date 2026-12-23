// O player do YouTube embutido, controlado pela API do iframe por postMessage, sem carregar o
// script do YouTube (a página tem CSP só com 'self'). Mensagens: JSON em texto nos dois sentidos.

export const PLAYER_ORIGIN = 'https://www.youtube-nocookie.com';

/** Estados do player na API do iframe. */
export const PLAYING = 1;

export function embedUrl(videoId, pageOrigin) {
  const params = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', origin: pageOrigin });
  return `${PLAYER_ORIGIN}/embed/${encodeURIComponent(videoId)}?${params}`;
}

export class Player {
  /**
   * `frameWindow()` devolve o contentWindow do iframe; `onChange` recebe cada mudança de estado.
   * Quem cria chama `receive` com cada MessageEvent da página.
   */
  constructor(frameWindow, onChange = () => {}) {
    this.frameWindow = frameWindow;
    this.onChange = onChange;
    this.reset();
  }

  /** Para um vídeo novo no iframe. */
  reset() {
    this.ready = false;
    this.state = -1;
    this.time = 0;
    this.duration = null;
    this.title = '';
    this.rate = 1;
    this.started = false;
  }

  send(message) {
    this.frameWindow()?.postMessage(JSON.stringify(message), PLAYER_ORIGIN);
  }

  /** Pede ao player que mande os avisos (chamar no load do iframe, e de novo até ele responder). */
  listen() {
    this.send({ event: 'listening', id: 1, channel: 'widget' });
  }

  command(func, args = []) {
    this.send({ event: 'command', func, args, id: 1, channel: 'widget' });
  }

  play() {
    this.command('playVideo');
  }

  pause() {
    this.command('pauseVideo');
  }

  seek(seconds) {
    this.command('seekTo', [seconds, true]);
  }

  setRate(rate) {
    this.command('setPlaybackRate', [rate]);
  }

  get playing() {
    return this.state === PLAYING;
  }

  /** Trata um aviso do player; devolve true se era dele. */
  receive(event) {
    if (event.origin !== PLAYER_ORIGIN || typeof event.data !== 'string') return false;
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return false;
    }
    if (data?.event === 'onReady') this.ready = true;
    const info = data?.info;
    if ((data?.event === 'infoDelivery' || data?.event === 'initialDelivery') && info && typeof info === 'object') {
      this.ready = true;
      if (typeof info.currentTime === 'number') this.time = info.currentTime;
      if (typeof info.duration === 'number' && info.duration > 0) this.duration = info.duration;
      if (typeof info.playbackRate === 'number') this.rate = info.playbackRate;
      if (typeof info.videoData?.title === 'string' && info.videoData.title) this.title = info.videoData.title;
      if (typeof info.playerState === 'number') {
        this.state = info.playerState;
        if (info.playerState === PLAYING) this.started = true;
      }
    } else if (data?.event === 'onStateChange' && typeof data.info === 'number') {
      this.state = data.info;
      if (data.info === PLAYING) this.started = true;
    } else if (data?.event !== 'onReady') {
      return true;
    }
    this.onChange(this);
    return true;
  }

  /**
   * Antes do primeiro play o vídeo não está carregado e a extensão não consegue ouvi-lo: toca sem
   * som até começar e pausa.
   */
  async warmUp({ timeout = 15000, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    if (this.started) return true;
    this.command('mute');
    this.play();
    const started = Date.now();
    while (!this.started && Date.now() - started < timeout) await wait(100);
    this.pause();
    this.command('unMute');
    return this.started;
  }
}
