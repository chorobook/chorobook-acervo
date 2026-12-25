// Compassos travados (painel 2): quem transcreve marca os que já estão certos, e nenhuma mudança
// os tira do lugar no vídeo. Ficam só no rascunho (o formato do acervo não tem cadeado). Sem DOM,
// para ter testes.
//
// Uma mudança antes de um travado desloca os compassos seguintes; o travado volta ao lugar e o
// compasso vizinho (o último não editado antes dele) estica ou encolhe para encaixar. Sem vizinho e
// sem travado antes (a intro toda editada, por exemplo), o trecho fica preso ao travado e estica ou
// encolhe para a esquerda: a música passa a começar antes ou depois no vídeo.

import { downbeatIndex, measureCount } from '../vendor/chorobook.js';
import { gridOf } from './timing.js';

const roundTime = (seconds) => Math.round(seconds * 1000) / 1000;
const error = (text) => ({ error: text });
/** O vizinho não encolhe abaixo disto da duração que tinha: seria um compasso que não se toca. */
const MIN_SQUEEZE = 0.25;
/** Diferenças menores que isto (s) não pedem encaixe. */
const EPSILON = 0.0005;

/** O primeiro compasso travado de `from` a `to`, ou null. */
export function lockedIn(locks, from, to) {
  return locks.find((m) => m >= from && m <= to) ?? null;
}

/**
 * Os travados depois de apagar os compassos de `from` a `to` (no começo ou no fim). Do começo, os
 * seguintes passam a contar de menos: o travado fica no mesmo lugar do vídeo com outro número.
 * Um travado na seleção não se apaga: devolve { error }.
 */
export function locksWithout(locks, from, to) {
  const hit = lockedIn(locks, from, to);
  if (hit !== null) return error(`O compasso ${hit + 1} está travado: tire o cadeado para apagá-lo.`);
  const count = to - from + 1;
  return { locks: from === 0 ? locks.map((m) => m - count) : locks };
}

/** Trava os compassos de `from` a `to`, ou destrava se todos já estão travados. */
export function toggleLocks(locks, from, to) {
  const chosen = Array.from({ length: to - from + 1 }, (_, k) => from + k);
  const all = chosen.every((m) => locks.includes(m));
  const next = new Set(locks);
  for (const m of chosen) {
    if (all) next.delete(m);
    else next.add(m);
  }
  return [...next].sort((a, b) => a - b);
}

/** Os travados que ainda existem nos tempos dados (depois de apagar compassos do fim, por exemplo). */
export function locksWithin(locks, timing) {
  const count = measureCount(gridOf(timing));
  return locks.filter((m) => m < count);
}

/**
 * Põe de volta os travados depois de uma mudança nos compassos `edited` ({ from, to }, sem
 * travados), que não muda o número de tempos (o ♩ da seleção, ouvir de novo). `before` e `after`:
 * os tempos de antes e de depois. Entre dois travados, o trecho fica como a mudança o deixou,
 * preso ao fim do travado anterior; o vizinho estica ou encolhe para o trecho terminar onde o
 * travado seguinte começa. Devolve os tempos ou { error }.
 */
export function keepLocks(before, after, locks, edited) {
  if (locks.length === 0 || after.error) return after;
  const grid = gridOf(before);
  const old = before.beats;
  const beats = [...after.beats];
  const last = old.length - 1;
  let anchor = -1;
  for (const m of [...locks].sort((a, b) => a - b)) {
    const start = downbeatIndex(m, grid);
    const end = Math.min(downbeatIndex(m + 1, grid), last);
    if (start > anchor) {
      const fitted = fitSegment({ old, after: after.beats, beats, grid, edited, locks }, anchor, m, start);
      if (fitted?.error) return fitted;
    }
    for (let i = start; i <= end; i++) beats[i] = old[i];
    anchor = end;
  }
  // Depois do último travado: o trecho volta a partir do fim dele.
  const shift = anchor >= 0 ? after.beats[anchor] - old[anchor] : 0;
  for (let i = anchor + 1; i < beats.length; i++) beats[i] = roundTime(after.beats[i] - shift);
  return { ...after, beats };
}

/**
 * Os tempos de `anchor` (o fim do travado anterior, ou -1) até `start` (o começo do travado `lock`):
 * presos ao anterior, e o vizinho encaixa o trecho no travado.
 */
function fitSegment({ old, after, beats, grid, edited, locks }, anchor, lock, start) {
  const shift = anchor >= 0 ? after[anchor] - old[anchor] : 0;
  for (let i = anchor + 1; i < start; i++) beats[i] = roundTime(after[i] - shift);
  const gap = old[start] - (after[start] - shift);
  if (Math.abs(gap) < EPSILON) return null;
  const neighbor = neighborOf(lock, Math.max(anchor, 0), grid, edited, locks);
  if (neighbor === null && anchor < 0) return toTheLeft(beats, start, gap, lock);
  if (neighbor === null) {
    return error(`O compasso ${lock + 1} está travado e não há compasso sem mudança antes dele para encaixar. Deixe um entre a seleção e ele, ou destrave.`);
  }
  const from = downbeatIndex(neighbor, grid);
  const to = downbeatIndex(neighbor + 1, grid);
  const length = beats[to] - beats[from];
  const scale = (length + gap) / length;
  if (scale < MIN_SQUEEZE) return error(`O compasso ${neighbor + 1} ficaria curto demais para encaixar antes do ${lock + 1}, que está travado.`);
  for (let i = from + 1; i <= to; i++) beats[i] = roundTime(beats[from] + (beats[i] - beats[from]) * scale);
  for (let i = to + 1; i < start; i++) beats[i] = roundTime(beats[i] + gap);
  return null;
}

/** Desloca tudo antes de `start` (anacruse incluída) para o trecho terminar no travado `lock`. */
function toTheLeft(beats, start, gap, lock) {
  if (beats[0] + gap < 0) return error(`Não cabe antes do compasso ${lock + 1}, que está travado: a música começaria antes do início do vídeo.`);
  for (let i = 0; i < start; i++) beats[i] = roundTime(beats[i] + gap);
  return null;
}

/** O último compasso antes de `lock`, depois do tempo `floor`, que não foi editado nem está travado. */
function neighborOf(lock, floor, grid, edited, locks) {
  for (let m = lock - 1; m >= 0 && downbeatIndex(m, grid) >= floor; m--) {
    if ((m < edited.from || m > edited.to) && !locks.includes(m)) return m;
  }
  return null;
}
