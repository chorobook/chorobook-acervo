// O relógio da agulha: tocando, ela anda sozinha na velocidade do vídeo e só se aproxima aos poucos
// da posição que chega (do player ou da ponte). Essas posições têm trancos pequenos (o vídeo do
// YouTube acerta o relógio logo depois de começar, uns 30 ms para trás; trocar de fonte também), e
// seguir cada um faria a agulha voltar e pular de novo. Uma diferença grande (um pulo) vale na hora.

/** Diferença a partir da qual a posição nova vale na hora (s): um pulo, não um tranco. */
export const JUMP_SECONDS = 0.3;
/** Quanto da diferença a agulha corrige a cada quadro. */
const BLEND = 0.12;

export class NeedleClock {
  constructor() {
    this.shown = null;
    this.at = 0;
  }

  /**
   * A posição da agulha neste quadro. `estimate`: a posição que chegou; `playing` e `rate`: se o
   * vídeo toca e a que velocidade; `now`: performance.now().
   */
  read(estimate, { playing, rate = 1, now = performance.now() }) {
    if (!playing || this.shown === null) return this.set(estimate, now);
    const predicted = this.shown + ((now - this.at) / 1000) * rate;
    const error = estimate - predicted;
    if (Math.abs(error) > JUMP_SECONDS) return this.set(estimate, now);
    // Tocando, nunca para trás: no máximo fica parada até a posição alcançá-la.
    return this.set(Math.max(this.shown, predicted + error * BLEND), now);
  }

  set(time, now) {
    this.shown = time;
    this.at = now;
    return time;
  }
}
