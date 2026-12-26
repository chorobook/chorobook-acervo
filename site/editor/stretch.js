// Esticar um compasso puxando a borda dele na grade de tempo (painel 2). Sem DOM, para ter testes.
//
// Empurrar (o padrão): o compasso passa a durar o tempo pedido, com os tempos de dentro na mesma
// proporção, e o resto só se desloca, sem mudar de tamanho. Pela borda direita, o começo fica e os
// seguintes andam; pela esquerda, o fim fica e os anteriores andam (a música pode começar antes ou
// depois no vídeo). Um compasso travado (locks.js) não sai do lugar: o empurrão vai até ele, e o
// compasso sem mudança mais perto dele, do lado de cá, estica ou encolhe para encaixar.
//
// Apertar (com Alt): só a divisa entre dois compassos anda; um cresce, o vizinho diminui, o resto fica.

import { downbeatIndex, measureCount } from '../vendor/chorobook.js';
import { keepLocks } from './locks.js';
import { endOfBeats, gridOf } from './timing.js';

const roundTime = (seconds) => Math.round(seconds * 1000) / 1000;
const error = (text) => ({ error: text });
/** Nenhum compasso fica mais curto que isto (s): seria um compasso que não se toca. */
export const MIN_MEASURE_SECONDS = 0.2;

/**
 * Os índices, em `beats`, do tempo 1 do compasso `measure` e do tempo 1 do seguinte (o fim), e onde
 * ele termina (`end`, s). O último compasso não tem o tempo 1 seguinte (`open`): `last` é a última
 * batida dele, e o fim é estimado como no desenho (endOfBeats, linear nas duas últimas batidas, por
 * isso acompanha quando o compasso estica ou encolhe por dentro).
 */
function spanOf(timing, measure) {
  const grid = gridOf(timing);
  const next = downbeatIndex(measure + 1, grid);
  const open = !(next < timing.beats.length);
  const last = open ? timing.beats.length - 1 : next;
  return { first: downbeatIndex(measure, grid), last, open, end: open ? endOfBeats(timing.beats) : timing.beats[last], count: measureCount(grid) };
}

/** Os tempos de `from` a `to` (índices) levados do trecho [a, b] para [a2, b2], na mesma proporção. */
function rescale(beats, from, to, [a, b], [a2, b2]) {
  const k = (b2 - a2) / (b - a);
  for (let i = from; i <= to; i++) beats[i] = roundTime(a2 + (beats[i] - a) * k);
}

/**
 * Empurrar: o compasso `measure` passa a durar `seconds`. `side`: 'end' (puxado pela borda direita)
 * ou 'start' (pela esquerda). Devolve os tempos novos, null se nada muda, ou { error }.
 */
export function stretchMeasure(timing, measure, seconds, side, locks = []) {
  if (locks.includes(measure)) return error(`O compasso ${measure + 1} está travado: tire o cadeado (L) para mudar o tamanho.`);
  if (!(seconds >= MIN_MEASURE_SECONDS)) return error('O compasso ficaria curto demais.');
  const { beats: old } = timing;
  const { first, last, open, end } = spanOf(timing, measure);
  const start = old[first];
  const delta = seconds - (end - start);
  if (Math.abs(delta) < 0.0005) return null;
  const beats = [...old];
  if (side === 'end') {
    rescale(beats, first + 1, last, [start, end], [start, start + seconds]);
    for (let i = last + 1; i < beats.length; i++) beats[i] = roundTime(old[i] + delta);
    return keepLocks(timing, { ...timing, beats }, locks, { from: measure, to: measure });
  }
  // Aberto (o último), a última batida é de dentro do compasso e anda junto; senão, é o fim, que fica.
  rescale(beats, first, open ? last : last - 1, [start, end], [end - seconds, end]);
  const lock = Math.max(-1, ...locks.filter((m) => m < measure));
  if (lock < 0) {
    for (let i = 0; i < first; i++) beats[i] = roundTime(old[i] - delta);
    if (beats[0] < 0) return error('Não cabe: a música passaria a começar antes do vídeo.');
    return { ...timing, beats };
  }
  // Um travado antes: o empurrão vai até ele; o compasso logo depois dele encaixa.
  const neighbor = lock + 1;
  if (neighbor === measure) return error(`O compasso ${lock + 1} está travado e encosta neste: puxe com Alt para apertar o outro lado, ou destrave.`);
  const span = spanOf(timing, neighbor);
  for (let i = span.last + 1; i < first; i++) beats[i] = roundTime(old[i] - delta);
  const newEnd = old[span.last] - delta;
  if (newEnd - old[span.first] < MIN_MEASURE_SECONDS) return error(`O compasso ${neighbor + 1} ficaria curto demais para encaixar no ${lock + 1}, que está travado.`);
  rescale(beats, span.first + 1, span.last, [old[span.first], old[span.last]], [old[span.first], newEnd]);
  return { ...timing, beats };
}

/**
 * Apertar: a divisa antes do compasso `border` (entre ele e o anterior) vai para `time`. Os dois
 * mudam de tamanho, na mesma proporção por dentro; o resto fica. Devolve os tempos, null ou { error }.
 */
export function moveBorder(timing, border, time, locks = []) {
  if (border < 1) return error('Antes do primeiro compasso não há vizinho para apertar.');
  for (const m of [border - 1, border]) {
    if (locks.includes(m)) return error(`O compasso ${m + 1} está travado: tire o cadeado (L) para apertar.`);
  }
  const left = spanOf(timing, border - 1);
  const right = spanOf(timing, border);
  if (border >= right.count) return error('Depois do último compasso não há vizinho para apertar.');
  const { beats: old } = timing;
  const a = old[left.first];
  const mid = old[right.first];
  // O fim do da direita fica (no último, o fim estimado).
  const b = right.end;
  const at = roundTime(Math.min(b - MIN_MEASURE_SECONDS, Math.max(a + MIN_MEASURE_SECONDS, time)));
  if (Math.abs(at - mid) < 0.0005) return null;
  const beats = [...old];
  rescale(beats, left.first + 1, right.first, [a, mid], [a, at]);
  rescale(beats, right.first + 1, right.open ? right.last : right.last - 1, [mid, b], [at, b]);
  return { ...timing, beats };
}

/** A batida ouvida mais perto de `time`, se estiver a até `tolerance` s (o ímã); senão, o próprio time. */
export function snapToPulse(time, pulses, tolerance) {
  let best = null;
  for (const pulse of pulses) {
    const gap = Math.abs(pulse.time - time);
    if (gap <= tolerance && (best === null || gap < Math.abs(best - time))) best = pulse.time;
  }
  return best ?? time;
}
