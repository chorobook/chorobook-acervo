// O loop do editor, como a faixa de ciclo das DAWs: um trecho fixo, marcado na faixa acima da trilha
// do player (ou com "Repetir" na seleção), que o ↻ repete; editar outros compassos não o muda. Sem
// trecho, o ↻ repete a música inteira (holdInSong). Sem DOM, para ter testes.

import { formatClock } from './clock.js';
import { measuresOf } from './timing.js';

/** As bordas dos compassos da música (o início de cada um e o fim do último), em segundos. */
function edgesOf(timing) {
  const measures = measuresOf(timing).filter((m) => m.index >= 0);
  return measures.length ? [...measures.map((m) => m.start), measures.at(-1).end] : [];
}

/** O instante grudado na borda de compasso mais perto; sem tempos (em Trechos), fica como está. */
export function snapToMeasure(timing, time) {
  if (!timing) return time;
  const edges = edgesOf(timing);
  if (edges.length === 0) return time;
  return edges.reduce((best, edge) => (Math.abs(edge - time) < Math.abs(best - time) ? edge : best));
}

/** "compassos 3 a 4", se o trecho cai nas bordas dos compassos; senão "0:04–0:08". */
export function loopLabel(timing, { from, to }) {
  const edges = timing ? edgesOf(timing) : [];
  const first = edges.findIndex((edge) => Math.abs(edge - from) < 0.01);
  const last = edges.findIndex((edge) => Math.abs(edge - to) < 0.01);
  if (first >= 0 && last > first) return last - first === 1 ? `o compasso ${first + 1}` : `os compassos ${first + 1} a ${last}`;
  return `${formatClock(from, 1)}–${formatClock(to, 1)}`;
}

/** O selo curto do ↻: "3–4" ou "3" nas bordas dos compassos; "" fora delas. */
export function loopBadge(timing, { from, to }) {
  const edges = timing ? edgesOf(timing) : [];
  const first = edges.findIndex((edge) => Math.abs(edge - from) < 0.01);
  const last = edges.findIndex((edge) => Math.abs(edge - to) < 0.01);
  if (first < 0 || last <= first) return '';
  return last - first === 1 ? `${first + 1}` : `${first + 1}–${last}`;
}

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

/** Ao dar play na música: fora dela, ou no fim, começa do início. */
export const startsOver = (time, range) => time < range.from || time >= range.to - END_SLACK_SECONDS;

/**
 * Ao dar play com um trecho marcado: só parado no fim dele recomeça do início. Fora do trecho, toca
 * de onde a agulha está (como nas DAWs), e o trecho volta a repetir quando o vídeo chegar nele.
 */
export const atLoopEnd = (time, range) => time >= range.to - END_SLACK_SECONDS && time < range.to + END_SLACK_SECONDS;

/** Se o trecho cabe na música ({ from, to } dos dois): com os limites mudados em Trechos, pode sair dela. */
export const loopInSong = (loop, song) => loop.from >= song.from - 0.01 && loop.to <= song.to + 0.01 && loop.to > loop.from;

/** Se a seleção de compassos é o trecho marcado (para o "Repetir" aparecer ligado). */
export const sameLoop = (a, b) => !!a && !!b && Math.abs(a.from - b.from) < 0.01 && Math.abs(a.to - b.to) < 0.01;
