// Metrônomo da grade: um bipe em cada tempo, mais agudo no tempo 1, agendado no relógio de áudio um
// pouco à frente do vídeo. Adaptado do metrônomo da extensão (src/content/metronome.ts).

/** Quanto à frente agendar (segundos de relógio). */
const LOOKAHEAD_SECONDS = 0.2;
/** Um salto maior que isto (ou para trás) no vídeo recomeça o agendamento. */
const JUMP_SECONDS = 0.5;
const DOWNBEAT_HZ = 1760;
const BEAT_HZ = 1320;
const CLICK_SECONDS = 0.05;

/** Índice do primeiro tempo estritamente depois de `time`. */
export function firstAfter(beats, time) {
  let lo = 0;
  let hi = beats.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export class Metronome {
  /** `createContext` cria o AudioContext (chamado no primeiro `enable`, dentro de um clique). */
  constructor(createContext = () => new AudioContext()) {
    this.createContext = createContext;
    this.context = null;
    this.on = false;
    this.scheduledUntil = Number.NEGATIVE_INFINITY;
    this.lastTime = null;
  }

  /**
   * Prepara o som dentro de um clique (o navegador só libera o áudio num gesto), para ligar depois,
   * fora dele: o Calcular liga o metrônomo quando o cálculo termina, muitos segundos após o clique.
   */
  prime() {
    this.context ??= this.createContext();
    if (this.context.state === 'suspended') this.context.resume().catch(() => undefined);
  }

  /** Liga ou desliga sem tocar no som: o som começa no próximo prime() (num clique, como o play). */
  set(on) {
    if (on === this.on) return;
    this.on = on;
    this.lastTime = null;
  }

  /** Liga ou desliga; ligar precisa acontecer num clique ou depois de prime(). */
  toggle() {
    this.on = !this.on;
    if (this.on) this.prime();
    this.lastTime = null;
    return this.on;
  }

  /**
   * A cada quadro: agenda os bipes até um pouco à frente de `time` (segundo do vídeo).
   * `kindOf(i)` diz o bipe do tempo de índice i: 'down' (tempo 1), 'beat' ou null (compasso livre).
   */
  tick({ time, rate, playing, beats, kindOf }) {
    const { context } = this;
    if (!this.on || !context || !playing) {
      this.lastTime = null;
      return;
    }
    // Primeiro quadro tocando ou salto no vídeo: não tocar os bipes do passado.
    if (this.lastTime === null || time < this.lastTime - 0.05 || time - this.lastTime > JUMP_SECONDS) {
      this.scheduledUntil = time;
    }
    this.lastTime = time;
    const latency = context.baseLatency + (context.outputLatency || 0);
    const horizon = time + (LOOKAHEAD_SECONDS + latency) * rate;
    for (let i = firstAfter(beats, this.scheduledUntil); i < beats.length && beats[i] <= horizon; i++) {
      const when = context.currentTime + (beats[i] - time) / rate - latency;
      const kind = kindOf(i);
      if (kind) this.click(Math.max(context.currentTime, when), kind === 'down');
      this.scheduledUntil = beats[i];
    }
  }

  click(when, downbeat) {
    const { context } = this;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = downbeat ? DOWNBEAT_HZ : BEAT_HZ;
    gain.gain.setValueAtTime(downbeat ? 0.35 : 0.22, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + CLICK_SECONDS);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(when);
    oscillator.stop(when + CLICK_SECONDS + 0.01);
  }
}
