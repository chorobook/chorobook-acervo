// Cliente da ponte da extensão do ChoroBook, que roda dentro do player embutido (veja
// docs/PONTE.md no repositório da extensão). A extensão ouve o vídeo e calcula os tempos, e guarda a
// prévia que o vídeo no YouTube mostra; a página pede por postMessage e recebe os avisos.

import { PLAYER_ORIGIN } from './player.js';

const TARGET = 'chorobook-bridge';
const SOURCE = 'chorobook-bridge';
/** A versão do protocolo a partir da qual a ponte guarda prévias. */
const PREVIEW_PROTOCOL = 2;
/** A versão a partir da qual a ponte ouve só a onda (waveOnly). */
const WAVE_PROTOCOL = 3;

/** Textos para os códigos de erro da ponte. */
export const ERROR_TEXT = {
  busy: 'A extensão ainda está terminando uma escuta anterior. Espere uns segundos e tente de novo.',
  'bad-range': 'O trecho precisa ter pelo menos 5 s, dentro do vídeo.',
  'no-video': 'O player ainda não tem vídeo. Este vídeo pode não permitir ser embutido.',
  'not-started': 'O player não carregou o vídeo. Dê play uma vez e tente de novo.',
  'needs-gesture': 'O navegador não liberou o som do vídeo. Clique de novo em Calcular.',
  cancelled: 'Cálculo cancelado.',
  failed: 'Não foi possível calcular os tempos.',
  'bad-chart': 'A cifra não está no formato do acervo.',
};

/** Códigos cuja mensagem da ponte vai junto, entre parênteses. */
const EXPLAINED = new Set(['failed', 'bad-chart']);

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
    /** Escutas que a página largou sem a extensão terminar: canceladas de novo antes da próxima. */
    this.dropped = new Set();
  }

  get connected() {
    return this.version !== null;
  }

  /** Há uma escuta pedida e ainda sem resposta. */
  get listening() {
    for (const id of this.jobs.keys()) if (id.startsWith('escuta-')) return true;
    return false;
  }

  /** A extensão conectada sabe mostrar a prévia (versões antigas não). */
  get canPreview() {
    return this.connected && this.version >= PREVIEW_PROTOCOL;
  }

  /** A extensão conectada sabe ouvir só a onda (para ver o vídeo antes de marcar as músicas). */
  get canWave() {
    return this.connected && this.version >= WAVE_PROTOCOL;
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
    // A extensão pode seguir ouvindo (o vídeo a 2x, sem som) uma escuta que a página largou, e a
    // próxima daria "já há uma escuta em andamento": pede o cancelamento agora e de novo na próxima.
    for (const id of this.jobs.keys()) {
      if (!id.startsWith('escuta-')) continue;
      this.dropped.add(id);
      this.cancel(id);
    }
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
    } else if (data.type === 'previewed') {
      this.jobs.get(data.id)?.resolve();
      this.jobs.delete(data.id);
    } else if (data.type === 'progress') {
      this.jobs.get(data.id)?.onProgress(data.heard);
    } else if (data.type === 'wavePart') {
      this.jobs.get(data.id)?.onWavePart?.(data.wave);
    } else if (data.type === 'beats') {
      const job = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      // A onda do som vem das versões novas da extensão (nas antigas, o player fica sem ela).
      job?.resolve({ beats: data.beats, downbeats: data.downbeats, analysis: data.analysis, millis: data.millis, ...(data.wave && { wave: data.wave }) });
    } else if (data.type === 'wave') {
      const job = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      job?.resolve({ wave: data.wave });
    } else if (data.type === 'error') {
      const job = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      job?.reject(new BridgeError(data.code, EXPLAINED.has(data.code) ? `${ERROR_TEXT[data.code]} (${data.message})` : ''));
    }
    return true;
  }

  /**
   * Ouve o trecho e devolve os tempos (e a onda); com `waveOnly`, só a onda ({ wave }), e
   * `onWavePart(wave)` recebe as fatias novas enquanto ouve. Chamar dentro de um clique (o gesto que
   * libera o som).
   */
  listen(from, to, onProgress = () => {}, { waveOnly = false, onWavePart = null } = {}) {
    for (const old of this.dropped) this.cancel(old);
    this.dropped.clear();
    const id = `escuta-${++this.next}`;
    const promise = new Promise((resolve, reject) => this.jobs.set(id, { resolve, reject, onProgress, onWavePart }));
    this.send({ type: 'listen', id, from, to, ...(waveOnly && { waveOnly: true }) });
    return { id, promise };
  }

  /**
   * Guarda `chart` (o documento do vídeo) como prévia na extensão: o vídeo aberto no YouTube passa a
   * mostrá-la, só neste computador. Resolve quando ela está guardada.
   */
  preview(chart) {
    const id = `previa-${++this.next}`;
    const promise = new Promise((resolve, reject) => this.jobs.set(id, { resolve, reject, onProgress: () => {} }));
    this.send({ type: 'preview', id, chart });
    return promise;
  }

  cancel(id) {
    this.send({ type: 'cancel', id });
  }
}
