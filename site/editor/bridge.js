// Cliente da ponte da extensão do ChoroBook, que roda dentro do player embutido (veja
// docs/PONTE.md no repositório da extensão). A extensão ouve o vídeo e calcula os tempos; a página
// pede por postMessage e recebe os avisos.

import { PLAYER_ORIGIN } from './player.js';

const TARGET = 'chorobook-bridge';
const SOURCE = 'chorobook-bridge';
export const PROTOCOL = 1;

/** Textos para os códigos de erro da ponte. */
export const ERROR_TEXT = {
  busy: 'Já há uma escuta em andamento.',
  'bad-range': 'O trecho precisa ter pelo menos 5 s, dentro do vídeo.',
  'no-video': 'O player ainda não tem vídeo. Este vídeo pode não permitir ser embutido.',
  'not-started': 'O player não carregou o vídeo. Dê play uma vez e tente de novo.',
  'needs-gesture': 'O navegador não liberou o som do vídeo. Clique de novo em Calcular.',
  cancelled: 'Cálculo cancelado.',
  failed: 'Não foi possível calcular os tempos.',
};

export class BridgeError extends Error {
  constructor(code, message) {
    super(message || ERROR_TEXT[code] || code);
    this.code = code;
  }
}

export class Bridge {
  /** `frameWindow()` devolve o contentWindow do iframe; `onTime` recebe os avisos de posição. */
  constructor(frameWindow, { onTime = () => {}, onReady = () => {} } = {}) {
    this.frameWindow = frameWindow;
    this.onTime = onTime;
    this.onReady = onReady;
    this.version = null;
    this.jobs = new Map();
    this.next = 0;
  }

  get connected() {
    return this.version !== null;
  }

  send(message) {
    this.frameWindow()?.postMessage({ target: TARGET, ...message }, PLAYER_ORIGIN);
  }

  hello() {
    this.send({ type: 'hello' });
  }

  /** Um vídeo novo no iframe: a ponte de lá ainda não respondeu. */
  reset() {
    this.version = null;
    for (const job of this.jobs.values()) job.reject(new BridgeError('cancelled'));
    this.jobs.clear();
  }

  /** Trata uma mensagem da página; devolve true se era da ponte. */
  receive(event) {
    const data = event.data;
    if (event.origin !== PLAYER_ORIGIN || typeof data !== 'object' || data === null || data.source !== SOURCE) return false;
    if (data.type === 'ready') {
      this.version = data.protocol;
      this.onReady(data);
    } else if (data.type === 'time') {
      this.onTime(data);
    } else if (data.type === 'progress') {
      this.jobs.get(data.id)?.onProgress(data.heard);
    } else if (data.type === 'beats') {
      const job = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      job?.resolve({ beats: data.beats, downbeats: data.downbeats, analysis: data.analysis, millis: data.millis });
    } else if (data.type === 'error') {
      const job = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      job?.reject(new BridgeError(data.code, data.code === 'failed' ? `${ERROR_TEXT.failed} (${data.message})` : ''));
    }
    return true;
  }

  /** Ouve o trecho e devolve os tempos. Chamar dentro de um clique (o gesto que libera o som). */
  listen(from, to, onProgress = () => {}) {
    const id = `escuta-${++this.next}`;
    const promise = new Promise((resolve, reject) => this.jobs.set(id, { resolve, reject, onProgress }));
    this.send({ type: 'listen', id, from, to });
    return { id, promise };
  }

  cancel(id) {
    this.send({ type: 'cancel', id });
  }
}
