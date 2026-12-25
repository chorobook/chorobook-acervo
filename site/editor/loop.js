// O loop do editor: com o ↻ ligado e compassos selecionados (em Tempo ou em Cifras), o vídeo repete
// a seleção; sem seleção, a música inteira (holdInSong). Sem DOM, para ter testes.

import { measuresOf } from './timing.js';

/** Antes do fim do trecho, quanto ainda conta como "no fim" para o play recomeçar do início dele. */
export const END_SLACK_SECONDS = 0.2;

/** Os segundos dos compassos `selection` ({ from, to }, a partir de 0), ou null se não há o que repetir. */
export function loopRange(timing, selection) {
  if (!timing || !selection) return null;
  const measures = measuresOf(timing).filter((m) => m.index >= 0);
  const first = measures[selection.from];
  const last = measures[selection.to];
  if (!first || !last || last.end <= first.start) return null;
  return { from: first.start, to: last.end, measures: { from: selection.from, to: selection.to } };
}

/**
 * Se o vídeo, tocando, acabou de passar do fim do trecho (de `previous` para `time`): aí volta ao
 * início dele. Um salto para fora (clique na régua, outra parte) não conta: só a passagem pelo fim.
 */
export const crossedEnd = (previous, time, range) => previous !== null && previous < range.to && time >= range.to && time - previous < 1;

/** Ao dar play: fora do trecho, ou no fim dele, começa do início. */
export const startsOver = (time, range) => time < range.from || time >= range.to - END_SLACK_SECONDS;
