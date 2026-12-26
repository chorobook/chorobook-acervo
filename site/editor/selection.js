// Operações nos compassos selecionados da grade (painel 2): andamento da seleção, ouvir de novo,
// fórmula a partir de um compasso, compasso livre e apagar no começo ou no fim. Sem DOM, para ter
// testes. Cada operação recebe os tempos da música (`timing`, como em timing.js) e devolve os
// tempos novos, null quando nada muda, ou { error } quando não dá para fazer.
//
// As mudanças de fórmula e os compassos livres são guardados por compasso. Quando a fórmula muda
// num ponto, os compassos depois dele se reagrupam: as mudanças e os livres mais adiante ficam
// presos ao tempo onde estavam (no tempo 1 mais perto), não ao número do compasso.

import { beatsInMeasure, beatsPerMeasure, bpmOfMeasures, downbeatIndex, measureCount, meterAt, timeOfMeasure } from '../vendor/chorobook.js';
import { gridOf } from './timing.js';

/** O andamento que dá para escrever na seleção; o mínimo baixo é para o ralentando de um ou outro compasso. */
export const MIN_BPM = 10;
export const MAX_BPM = 300;
/** A ponte só ouve trechos a partir de 5 s; um pouco de folga para a borda. */
const MIN_LISTEN_SECONDS = 5.5;
/** Antes do 1º compasso e depois do último, para a escuta pegar os tempos da borda. */
const LISTEN_BEFORE_SECONDS = 0.5;
const LISTEN_AFTER_SECONDS = 2;

const roundTime = (seconds) => Math.round(seconds * 1000) / 1000;
const error = (text) => ({ error: text });
/** "compasso 3" ou "compassos 3 a 5", contando de 1. */
export const measuresText = (from, to) => (from === to ? `compasso ${from + 1}` : `compassos ${from + 1} a ${to + 1}`);
/** O mesmo, com maiúscula: o título da seleção e o começo de uma frase. */
export const measuresTitle = (from, to) => measuresText(from, to).replace(/^c/, 'C');

/** Andamento médio da seleção; null se ela tem compasso livre. */
export function selectionBpm(timing, from, to) {
  const grid = gridOf(timing);
  const bpm = bpmOfMeasures(from, to, grid);
  if (bpm !== null || grid.free?.some((m) => m >= from && m <= to)) return bpm;
  // O último compasso não tem o começo do seguinte: o andamento vem dos tempos que ele tem ou, só com
  // o tempo 1, do fim da música (o mesmo dos compassos acrescentados no fim).
  const first = downbeatIndex(from, grid);
  const last = Math.min(downbeatIndex(to + 1, grid), grid.beats.length - 1);
  if (last > first) return (60 * (last - first)) / (grid.beats[last] - grid.beats[first]);
  const gap = edgeGap(timing, grid, true);
  return gap ? 60 / gap : null;
}

/** A seleção até o último compasso (ou de volta a um só compasso, se já ia até lá). */
export function toEnd(timing, { from, to }) {
  const last = measureCount(gridOf(timing)) - 1;
  return { from, to: to === last ? from : last };
}

/** Quantos intervalos de uma ponta da música dizem o andamento dela. */
const EDGE_GAPS = 8;

/** O intervalo entre tempos numa ponta (mediana dos primeiros ou dos últimos, fora dos livres), ou null. */
function edgeGap(timing, grid, atEnd) {
  const { beats } = timing;
  // O intervalo que começa num tempo de compasso livre não diz o andamento.
  const inFree = (index) => timing.freeMeasures.some((m) => index >= downbeatIndex(m, grid) && index < downbeatIndex(m + 1, grid));
  const gaps = [];
  for (let k = 0; k < beats.length - 1 && gaps.length < EDGE_GAPS; k++) {
    const i = atEnd ? beats.length - 2 - k : k;
    if (!inFree(i)) gaps.push(beats[i + 1] - beats[i]);
  }
  return gaps.length > 0 ? median(gaps) : null;
}

/**
 * `count` compassos no fim, no andamento dos últimos tempos (fora dos livres) e na fórmula do
 * último compasso; um último compasso incompleto é completado antes. Devolve { timing, end }, com
 * `end` onde o novo último compasso termina (estimado), para esticar o fim da música.
 */
export function withMeasuresAtEnd(timing, count = 1) {
  const grid = gridOf(timing);
  const { beats } = timing;
  const last = measureCount(grid) - 1;
  if (last < 0) return error('Ainda não há compassos.');
  const gap = edgeGap(timing, grid, true);
  if (gap === null) return error('Não há andamento para seguir: os últimos compassos são livres.');
  const newLast = last + count;
  const total = downbeatIndex(newLast, grid) + beatsInMeasure(newLast, grid);
  const added = Array.from({ length: total - beats.length }, (_, k) => roundTime(beats.at(-1) + (k + 1) * gap));
  return { timing: { ...timing, beats: [...beats, ...added] }, end: roundTime(beats.at(-1) + (added.length + 1) * gap) };
}

/**
 * Um compasso antes do compasso 1, no andamento dos primeiros tempos (fora dos livres) e na fórmula
 * da música; a anacruse, se houver, vira o fim dele. Os compassos passam a contar de 2: as mudanças
 * de fórmula e os livres andam um. Devolve { timing, start }, com `start` onde o novo começa.
 */
export function withMeasureAtStart(timing) {
  const grid = gridOf(timing);
  const { beats, pickupBeats } = timing;
  if (measureCount(grid) < 1) return error('Ainda não há compassos.');
  const gap = edgeGap(timing, grid, false);
  if (gap === null) return error('Não há andamento para seguir: os primeiros compassos são livres.');
  const missing = beatsPerMeasure(timing.timeSignature) - pickupBeats;
  if (missing < 1) return error('A anacruse já tem o tamanho de um compasso.');
  const added = Array.from({ length: missing }, (_, k) => roundTime(beats[0] - (missing - k) * gap));
  if (added[0] < 0) return error('Não cabe um compasso antes: o vídeo começa logo ali.');
  const next = (m) => m + 1;
  return {
    timing: {
      ...timing,
      beats: [...added, ...beats],
      pickupBeats: 0,
      meterChanges: timing.meterChanges.map((c) => ({ ...c, measure: next(c.measure) })),
      freeMeasures: timing.freeMeasures.map(next),
    },
    start: added[0],
  };
}

/** Os compassos da seleção ficam com o andamento dado; os de antes não mudam, os seguintes só deslocam. */
export function withTempo(timing, from, to, bpm) {
  if (!(bpm >= MIN_BPM && bpm <= MAX_BPM)) return error(`Escreva um andamento entre ${MIN_BPM} e ${MAX_BPM}.`);
  const free = timing.freeMeasures.find((m) => m >= from && m <= to);
  if (free !== undefined) return error(`O compasso ${free + 1} é livre: tire o Livre para dar um andamento.`);
  const grid = gridOf(timing);
  const { beats } = timing;
  const first = downbeatIndex(from, grid);
  const last = Math.min(downbeatIndex(to + 1, grid), beats.length - 1);
  const step = 60 / bpm;
  const inside = [];
  for (let i = first + 1; i <= last; i++) inside.push(roundTime(beats[first] + (i - first) * step));
  const delta = inside.length > 0 ? inside.at(-1) - beats[last] : 0;
  const after = beats.slice(last + 1).map((b) => roundTime(b + delta));
  return { ...timing, beats: [...beats.slice(0, first + 1), ...inside, ...after] };
}

/** As mudanças de fórmula e os livres, cada um preso ao índice do tempo onde começa. */
function anchorsOf(timing) {
  const grid = gridOf(timing);
  return {
    changes: timing.meterChanges.map((c) => ({ beat: downbeatIndex(c.measure, grid), timeSignature: c.timeSignature })),
    free: timing.freeMeasures.map((m) => downbeatIndex(m, grid)),
  };
}

/** O compasso cujo tempo 1 fica mais perto do tempo `beat`. */
function nearestMeasure(beat, grid, count) {
  let best = 0;
  for (let m = 1; m < count; m++) {
    if (Math.abs(downbeatIndex(m, grid) - beat) < Math.abs(downbeatIndex(best, grid) - beat)) best = m;
  }
  return best;
}

/** De volta aos compassos: cada âncora vai ao tempo 1 mais perto; as que repetem a fórmula saem. */
function fromAnchors(timing, timeSignature, { changes, free }) {
  const meterChanges = [];
  let index = timing.pickupBeats;
  let at = 0;
  let current = timeSignature;
  for (const change of [...changes].sort((a, b) => a.beat - b.beat)) {
    if (change.timeSignature === current) continue;
    const n = beatsPerMeasure(current);
    const measure = Math.max(at + 1, at + Math.round((change.beat - index) / n));
    index += (measure - at) * n;
    at = measure;
    current = change.timeSignature;
    meterChanges.push({ measure, timeSignature: current });
  }
  const placed = { ...timing, timeSignature, meterChanges };
  const grid = gridOf(placed);
  const count = measureCount(grid);
  const kept = meterChanges.filter((c) => c.measure < count);
  const freeMeasures = [...new Set(free.map((beat) => nearestMeasure(beat, grid, count)))].sort((a, b) => a - b);
  return { ...placed, meterChanges: kept, freeMeasures };
}

/** A fórmula passa a ser `timeSignature` a partir do compasso `measure`, até a próxima mudança. */
export function withMeterFrom(timing, measure, timeSignature) {
  if (meterAt(timing, measure) === timeSignature) return null;
  const anchors = anchorsOf(timing);
  if (measure === 0) return fromAnchors(timing, timeSignature, anchors);
  const beat = downbeatIndex(measure, gridOf(timing));
  const changes = [...anchors.changes.filter((c) => c.beat !== beat), { beat, timeSignature }];
  return fromAnchors(timing, timing.timeSignature, { ...anchors, changes });
}

/** Liga o Livre nos compassos da seleção, ou desliga se todos já são livres. */
export function withFree(timing, from, to) {
  const chosen = Array.from({ length: to - from + 1 }, (_, k) => from + k);
  const free = new Set(timing.freeMeasures);
  const all = chosen.every((m) => free.has(m));
  for (const m of chosen) {
    if (all) free.delete(m);
    else free.add(m);
  }
  return { ...timing, freeMeasures: [...free].sort((a, b) => a - b) };
}

/** Tira os compassos da grade: só no começo ou no fim da música (no meio o som continua). */
export function withoutSelection(timing, from, to) {
  const grid = gridOf(timing);
  const last = measureCount(grid) - 1;
  if (from === 0 && to === last) return error('Não dá para apagar todos os compassos.');
  if (from > 0 && to < last) return error('Só dá para apagar compassos no começo ou no fim da música: no meio o som continua.');
  if (from === 0) {
    const cut = downbeatIndex(to + 1, grid);
    const shift = to + 1;
    return {
      ...timing,
      beats: timing.beats.slice(cut),
      pickupBeats: 0,
      timeSignature: meterAt(timing, shift),
      meterChanges: timing.meterChanges.filter((c) => c.measure > shift).map((c) => ({ ...c, measure: c.measure - shift })),
      freeMeasures: timing.freeMeasures.filter((m) => m >= shift).map((m) => m - shift),
    };
  }
  return {
    ...timing,
    beats: timing.beats.slice(0, downbeatIndex(from, grid)),
    meterChanges: timing.meterChanges.filter((c) => c.measure < from),
    freeMeasures: timing.freeMeasures.filter((m) => m < from),
  };
}

/** O trecho do vídeo que a ponte ouve para refazer a seleção (pelo menos 5 s, dentro de `bounds`). */
export function listenSpan(timing, from, to, bounds) {
  const grid = gridOf(timing);
  const last = measureCount(grid) - 1;
  const start = Math.max(bounds.from, timeOfMeasure(from, grid) - LISTEN_BEFORE_SECONDS);
  const end = to === last ? bounds.to : Math.min(bounds.to, timeOfMeasure(to + 1, grid) + LISTEN_AFTER_SECONDS);
  const longEnd = Math.min(bounds.to, Math.max(end, start + MIN_LISTEN_SECONDS));
  return { from: roundTime(Math.max(bounds.from, Math.min(start, longEnd - MIN_LISTEN_SECONDS))), to: roundTime(longEnd) };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/**
 * Os tempos ouvidos depois de `anchor`, na densidade da grade (`gap` segundos por tempo): o modelo
 * pode ter ouvido no dobro ou na metade. A contagem parte do tempo ouvido mais perto da âncora.
 */
function heardAfter(heard, anchor, gap) {
  if (heard.length < 2) return [];
  let start = 0;
  for (let j = 1; j < heard.length; j++) if (Math.abs(heard[j] - anchor) < Math.abs(heard[start] - anchor)) start = j;
  const from = heard.slice(start);
  const ratio = gap / median(heard.slice(1).map((t, j) => t - heard[j]));
  let fitted = from;
  if (ratio >= 1.5) {
    const step = Math.round(ratio);
    fitted = from.filter((_, q) => q % step === 0);
  } else if (ratio <= 2 / 3) {
    fitted = from.flatMap((t, q) => (q + 1 < from.length ? [t, roundTime((t + from[q + 1]) / 2)] : [t]));
  }
  return fitted.slice(1).filter((t) => t > anchor + gap / 2);
}

/**
 * Refaz os tempos da seleção com o que a ponte ouviu de novo (`heard`, em segundos do vídeo). O
 * tempo 1 do primeiro compasso fica onde estava; os de antes não mudam. Até o último compasso,
 * tudo dali em diante vem da escuta (as mudanças e os livres mais adiante saem); senão a seleção
 * mantém o número de tempos e os seguintes deslocam junto com o fim dela.
 */
export function relistened(timing, from, to, heard) {
  const grid = gridOf(timing);
  const { beats } = timing;
  const last = measureCount(grid) - 1;
  const first = downbeatIndex(from, grid);
  const end = downbeatIndex(to + 1, grid);
  const known = Math.min(end, beats.length - 1);
  const gap = known > first ? (beats[known] - beats[first]) / (known - first) : beats[first] - beats[first - 1];
  const found = heardAfter(heard, beats[first], gap);
  const before = beats.slice(0, first + 1);
  if (to === last) {
    if (found.length < beatsInMeasure(from, grid)) return error('A escuta não achou tempos depois daqui.');
    return {
      ...timing,
      beats: [...before, ...found],
      meterChanges: timing.meterChanges.filter((c) => c.measure <= from),
      freeMeasures: timing.freeMeasures.filter((m) => m <= from),
    };
  }
  const count = end - first;
  if (found.length < count) return error('A escuta não achou tempos suficientes na seleção.');
  const inside = found.slice(0, count);
  const delta = inside.at(-1) - beats[end];
  return { ...timing, beats: [...before, ...inside, ...beats.slice(end + 1).map((b) => roundTime(b + delta))] };
}
