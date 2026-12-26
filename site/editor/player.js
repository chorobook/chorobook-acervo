// O player do YouTube embutido, controlado pela API do iframe por postMessage, sem carregar o
// script do YouTube (a página tem CSP só com 'self'). Mensagens: JSON em texto nos dois sentidos.

export const PLAYER_ORIGIN = 'https://www.youtube-nocookie.com';

/** Estados do player na API do iframe. */
export const PLAYING = 1;
/** Não iniciado e carregado sem tocar (-1 e 5). */
const NOT_STARTED = new Set([-1, 5]);

/** Folga de cue: o aviso de posição do player chega com atraso. */
const CUE_SLACK_SECONDS = 0.5;
/** Até quanto tempo depois de o vídeo começar a agulha espera o pulo pendente chegar (ms). */
const PENDING_SEEK_MS = 3000;

export function embedUrl(videoId, pageOrigin) {
  const params = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', origin: pageOrigin });
  return `${PLAYER_ORIGIN}/embed/${encodeURIComponent(videoId)}?${params}`;
}

/** Quanto a posição estimada pode passar do último aviso do player (eles vêm a cada ~250 ms). */
const MAX_AHEAD_S = 1;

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
    /** Quando chegou o último `time` (performance.now()), para estimar a posição entre avisos. */
    this.timeAt = null;
    /** Pulo pedido antes do primeiro play, para refazer quando o vídeo começar (veja `goTo`). */
    this.pendingSeek = null;
    /** Já refeito (uma vez só), e desde quando o vídeo toca esperando por ele. */
    this.seekResent = false;
    this.pendingSince = null;
    this.duration = null;
    this.author = '';
    this.title = '';
    this.rate = 1;
    this.muted = false;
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

  /** Leva a agulha a `seconds`. Num vídeo que ainda não tocou, seekTo dá play: pausa de novo. */
  seek(seconds) {
    this.goTo(seconds);
    if (NOT_STARTED.has(this.state)) this.pause();
  }

  /**
   * Pede ao player para ir a `seconds`. Num vídeo que ainda não começou, o player esquece o pulo
   * quando recebe o play logo depois e começa do 0:00 (com um rascunho, o play pula para o início da
   * música, e o vídeo tocava a introdução inteira antes). Por isso o pulo fica guardado e é refeito
   * quando o vídeo começa a tocar. `optimistic`: a agulha já vai para lá, antes do aviso do player
   * (quem espera o player chegar, como `cue`, não usa).
   */
  goTo(seconds, { optimistic = true } = {}) {
    this.command('seekTo', [seconds, true]);
    // Todo pulo fica pendente até o player avisar que chegou: avisos de antes (do player ou da ponte)
    // levariam a agulha de volta ao ponto antigo. Só antes do primeiro play o pulo é refeito, e a
    // espera conta a partir de quando o vídeo começa.
    const started = !NOT_STARTED.has(this.state);
    this.pendingSeek = seconds;
    this.seekResent = started;
    this.pendingSince = started ? performance.now() : null;
    if (!optimistic) return;
    this.time = seconds;
    this.timeAt = performance.now();
  }

  /** Se `time` (um aviso do player ou da ponte) é de antes do pulo pendente chegar. */
  awaitingSeek(time, now = performance.now()) {
    if (this.pendingSeek === null) return false;
    if (this.pendingSince !== null && now - this.pendingSince > PENDING_SEEK_MS) return false;
    return Math.abs(time - this.pendingSeek) > CUE_SLACK_SECONDS;
  }

  /**
   * O vídeo tocando com um pulo pendente: se o player o esqueceu (começou do 0:00), refaz uma vez; o
   * pulo deixa de estar pendente quando o player chega lá (ou depois de PENDING_SEEK_MS, para a
   * agulha não ficar presa se ele nunca chegar).
   */
  resumePendingSeek(reported) {
    if (this.pendingSeek === null) return;
    const now = performance.now();
    if (reported !== null && Math.abs(reported - this.pendingSeek) <= CUE_SLACK_SECONDS) {
      this.pendingSeek = null;
      return;
    }
    if (this.pendingSince === null) {
      if (this.state !== PLAYING) return;
      this.pendingSince = now;
    }
    if (now - this.pendingSince > PENDING_SEEK_MS) {
      this.pendingSeek = null;
      if (reported !== null) {
        this.time = reported;
        this.timeAt = now;
      }
      return;
    }
    if (!this.seekResent && this.state === PLAYING) {
      this.seekResent = true;
      this.command('seekTo', [this.pendingSeek, true]);
    }
  }

  setRate(rate) {
    this.command('setPlaybackRate', [rate]);
  }

  /** Tira ou devolve o som do vídeo. */
  setMuted(muted) {
    this.command(muted ? 'mute' : 'unMute');
    this.muted = muted;
  }

  /**
   * A posição agora. O player só avisa a posição a cada ~250 ms; tocando, soma o que o vídeo andou
   * desde o último aviso (sem isso, a agulha e o metrônomo ficam até um quarto de segundo atrás do
   * som). Sem aviso há mais de MAX_AHEAD_S, para de somar.
   */
  position(now = performance.now()) {
    if (!this.playing || this.timeAt === null) return this.time;
    const ahead = Math.min(Math.max(0, (now - this.timeAt) / 1000) * this.rate, MAX_AHEAD_S);
    return this.duration ? Math.min(this.time + ahead, this.duration) : this.time + ahead;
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
    let reported = null;
    const info = data?.info;
    if ((data?.event === 'infoDelivery' || data?.event === 'initialDelivery') && info && typeof info === 'object') {
      this.ready = true;
      // Com um pulo pendente (o player começou do 0:00 e ainda vai ser levado para lá), a agulha fica
      // no lugar pedido: seguir o aviso a faria voltar ao começo e pular de novo para frente.
      reported = typeof info.currentTime === 'number' ? info.currentTime : null;
      if (reported !== null && !this.awaitingSeek(reported)) {
        this.time = reported;
        this.timeAt = performance.now();
      }
      if (typeof info.duration === 'number' && info.duration > 0) this.duration = info.duration;
      if (typeof info.playbackRate === 'number') this.rate = info.playbackRate;
      if (typeof info.muted === 'boolean') this.muted = info.muted;
      if (typeof info.videoData?.title === 'string' && info.videoData.title) this.title = info.videoData.title;
      // O canal do vídeo: a sugestão de quem toca.
      if (typeof info.videoData?.author === 'string' && info.videoData.author) this.author = info.videoData.author;
      if (typeof info.playerState === 'number') {
        this.state = info.playerState;
      }
    } else if (data?.event === 'onStateChange' && typeof data.info === 'number') {
      this.state = data.info;
    } else if (data?.event !== 'onReady') {
      return true;
    }
    this.resumePendingSeek(reported);
    this.onChange(this);
    return true;
  }

  /**
   * Deixa o vídeo pronto para a extensão ouvir a partir de `seconds`: posiciona pela API do iframe
   * (só assim o player baixa o trecho; antes do primeiro play nem o vídeo está carregado), toca sem
   * som até tocar ali e pausa. Devolve false se o player não começou a tempo.
   */
  async cue(seconds, { timeout = 15000, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    const there = () => this.state === PLAYING && this.time >= seconds - CUE_SLACK_SECONDS;
    const wasMuted = this.muted;
    this.command('mute');
    this.goTo(seconds, { optimistic: false });
    this.play();
    const started = Date.now();
    while (!there() && Date.now() - started < timeout) await wait(100);
    this.pause();
    // O som volta só se estava ligado antes (quem tirou o som no player continua sem).
    if (!wasMuted) this.command('unMute');
    this.muted = wasMuted;
    return there();
  }
}
