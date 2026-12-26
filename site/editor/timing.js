// Tempos e compassos do editor: do resultado do modelo (vindo da ponte) aos tempos de cada compasso,
// com os mesmos passos da extensão (limpeza, encaixe no compasso, conserto dos trechos em dúvida).
// Sem DOM, para ter testes.
//
// `model`: o que o modelo achou, guardado para refazer o encaixe sem ouvir de novo.
//   { result, beats, factor, shift, estimated }
//   - result: a resposta da ponte ({ beats, downbeats, analysis: { start, fps, beat, downbeat } });
//   - beats: os tempos do modelo depois da limpeza;
//   - factor: tempos do modelo por tempo da grade (null = automático; 0,5 dobra o andamento);
//   - shift: ajuste de sincronia em segundos;
//   - estimated: compassos que ficaram estimados pelos vizinhos depois do conserto;
//   - reheard: trechos ouvidos de novo pela seleção ({ from, to, beats: [{ time, down }] }, sem o
//     ajuste de sincronia): nas batidas ouvidas, valem no lugar do resultado (ausente: nenhum).
// `timing`: a parte da música que sai daqui.
//   { timeSignature, meterChanges, freeMeasures, beats, pickupBeats }
//   O encaixe do modelo sai com uma fórmula só; mudanças de compasso e compassos livres vêm do
//   acervo (e, depois, da seleção de compassos).
//
// Um documento importado do acervo não tem `model` (null): dá para mudar o tempo 1 e a sincronia,
// mas não refazer o encaixe nem consertar trechos.

import {
  beatsInMeasure,
  beatsPerMeasure,
  bpmOfMeasures,
  downbeatIndex,
  gridOf as songGrid,
  hasFixedMeter,
  cleanModelBeats,
  decodeFloats,
  doubtfulMeasures,
  fitMeter,
  irregularBeats,
  measureCount,
  meterAt,
  regionsOf,
  repairRange,
  positionInGrid,
  shiftAnalysis,
  tempoMarks,
  timeOfMeasure,
  uncertainMeasures,
} from '../vendor/chorobook.js';

/** ÷2 até um tempo a cada 4 do modelo; ×2 só uma vez sobre o resultado dele. */
const MIN_FACTOR = 0.5;
const MAX_FACTOR = 4;
/** Os tempos são guardados em milissegundos inteiros. */
const roundTime = (seconds) => Math.round(seconds * 1000) / 1000;

const analyses = new WeakMap();

/** As notas do modelo em Float32Array, decodificadas uma vez por resultado. */
function baseAnalysis(result) {
  let analysis = analyses.get(result);
  if (!analysis) {
    const { start, fps, beat, downbeat } = result.analysis;
    analysis = { start, fps, beat: decodeFloats(beat), downbeat: decodeFloats(downbeat), downbeats: result.downbeats };
    analyses.set(result, analysis);
  }
  return analysis;
}

/** As notas do modelo com o ajuste de sincronia aplicado. */
const analysisOf = (model) => shiftAnalysis(baseAnalysis(model.result), model.shift);

export { beatKind } from '../vendor/chorobook.js';

/** Os tempos com as mudanças de compasso e os compassos livres (vazios em rascunhos antigos). */
const withMeters = (timing) => ({ meterChanges: [], freeMeasures: [], ...timing });

export function gridOf(timing) {
  return songGrid(withMeters(timing));
}

/** Um resultado novo da ponte: limpa os tempos crus (tempos perdidos e picos duplos). */
export function newModel(result) {
  return { result, beats: cleanModelBeats(result.beats, baseAnalysis(result)), factor: null, shift: 0, estimated: [] };
}

/** Encaixa os tempos do modelo no compasso. A numeração muda: as estimativas antigas caem. */
export function place(model, timeSignature) {
  const fitted = fitMeter(model.beats, model.result.downbeats, beatsPerMeasure(timeSignature), model.factor);
  return {
    model: { ...model, factor: fitted.factor, estimated: [] },
    timing: {
      timeSignature,
      meterChanges: [],
      freeMeasures: [],
      beats: fitted.beats.map((b) => roundTime(b + model.shift)),
      pickupBeats: fitted.pickupBeats,
    },
  };
}

/**
 * Compassos em dúvida: o modelo põe o tempo 1 noutro tempo, há um tempo que ele não viu com
 * segurança (menos os já estimados) ou um intervalo foge do andamento.
 */
export function doubtful(timing, model) {
  // As conferências do modelo contam com uma fórmula só.
  if (!model || !hasFixedMeter(withMeters(timing))) return [];
  const { beats, beatsPerMeasure: perMeasure, pickupBeats } = gridOf(timing);
  const analysis = analysisOf(model);
  const found = new Set(doubtfulMeasures(beats, analysis.downbeats, perMeasure, pickupBeats));
  // Com ×2 os tempos do meio não são do modelo: a nota dele ali não diz nada.
  if ((model.factor ?? 1) >= 1) {
    const estimated = new Set(model.estimated);
    for (const m of uncertainMeasures(beats, analysis, perMeasure, pickupBeats)) if (!estimated.has(m)) found.add(m);
  }
  for (const i of irregularBeats(beats)) found.add(Math.max(0, Math.floor((i - pickupBeats) / perMeasure)));
  return [...found].sort((a, b) => a - b);
}

/** Refaz os tempos dos trechos dados ([de, até] em compassos). */
export function repair(timing, model, regions) {
  const { beatsPerMeasure: perMeasure, pickupBeats } = gridOf(timing);
  const analysis = analysisOf(model);
  const estimated = new Set(model.estimated);
  let beats = timing.beats;
  let changed = 0;
  // Do fim para o começo: um conserto muda a numeração só dali para a frente.
  for (const [from, to] of [...regions].sort((a, b) => b[0] - a[0])) {
    const result = repairRange(beats, analysis, perMeasure, pickupBeats, from, to);
    if (!result) continue;
    if (result.beats.length !== beats.length || result.beats.some((b, i) => Math.abs(b - beats[i]) > 0.005)) changed++;
    beats = result.beats;
    const uncertain = new Set(uncertainMeasures(beats, analysis, perMeasure, pickupBeats));
    for (let m = from; m <= to; m++) {
      if (uncertain.has(m)) estimated.add(m);
      else estimated.delete(m);
    }
  }
  return {
    timing: { ...timing, beats },
    model: { ...model, estimated: [...estimated].sort((a, b) => a - b) },
    changed,
  };
}

/** Refaz todos os trechos em dúvida. */
export function repairDoubtful(timing, model) {
  return repair(timing, model, regionsOf(doubtful(timing, model)));
}

/** Encaixe e conserto dos trechos em dúvida, como depois de calcular. */
export function placeAndRepair(model, timeSignature) {
  const placed = place(model, timeSignature);
  return repairDoubtful(placed.timing, placed.model);
}

/** ÷2 (multiplier 2) ou ×2 (0,5) no andamento; null além dos limites. */
export function withFactor(model, timing, multiplier) {
  const factor = (model.factor ?? 1) * multiplier;
  if (factor < MIN_FACTOR || factor > MAX_FACTOR) return null;
  return place({ ...model, factor }, timing.timeSignature);
}

/** Outra fórmula de compasso: o encaixe é refeito com o fator automático. */
export function withTimeSignature(model, timeSignature) {
  return placeAndRepair({ ...model, factor: null }, timeSignature);
}

/** Todos os tempos andam juntos; o modelo guarda o deslocamento para os próximos encaixes. */
export function withShift(model, timing, deltaMs) {
  const delta = deltaMs / 1000;
  return {
    model: model && { ...model, shift: roundTime(model.shift + delta) },
    timing: { ...timing, beats: timing.beats.map((b) => roundTime(b + delta)) },
  };
}

/** Muda o tempo 1 (a anacruse); null se já está no limite. */
export function withPickup(model, timing, delta) {
  const max = beatsPerMeasure(timing.timeSignature) - 1;
  const pickupBeats = Math.max(0, Math.min(max, timing.pickupBeats + delta));
  if (pickupBeats === timing.pickupBeats) return null;
  return { model: model && { ...model, estimated: [] }, timing: { ...timing, pickupBeats } };
}

/** Andamento médio, do primeiro ao último tempo. */
export function averageBpm({ beats }) {
  return beats.length > 1 ? (60 * (beats.length - 1)) / (beats.at(-1) - beats[0]) : null;
}

/** Onde termina o último tempo: um intervalo depois dele, como o anterior. */
export function endOfBeats(beats) {
  return beats.length > 1 ? beats.at(-1) * 2 - beats.at(-2) : beats.at(-1);
}

/**
 * Os compassos para desenhar: onde começam e terminam, os tempos de cada um, o andamento (`rawBpm`),
 * o ♩ a mostrar só quando muda (`bpm`), se está em dúvida, se é livre e a fórmula no compasso 1
 * e onde ela muda (`meter`). A anacruse, se houver, vem como compasso -1.
 */
export function measuresOf(timing, doubts = []) {
  const grid = gridOf(timing);
  const count = measureCount(grid);
  const bpms = [];
  for (let m = 0; m < count; m++) bpms.push(bpmOfMeasures(m, m, grid));
  const marks = tempoMarks(bpms);
  const doubtSet = new Set(doubts);
  const { meterChanges, freeMeasures } = withMeters(timing);
  const changes = new Map(meterChanges.map((c) => [c.measure, c.timeSignature]));
  const free = new Set(freeMeasures);
  const measures = [];
  if (grid.pickupBeats > 0) {
    const beats = grid.beats.slice(0, grid.pickupBeats);
    measures.push({ index: -1, start: beats[0], end: timeOfMeasure(0, grid), beats, bpm: null, rawBpm: null, doubtful: false, free: false, meter: null });
  }
  for (let m = 0; m < count; m++) {
    const first = downbeatIndex(m, grid);
    const start = timeOfMeasure(m, grid);
    const end = timeOfMeasure(m + 1, grid) ?? endOfBeats(grid.beats);
    measures.push({
      index: m,
      start,
      end,
      beats: grid.beats.slice(first, first + beatsInMeasure(m, grid)),
      bpm: marks[m],
      rawBpm: bpms[m],
      doubtful: doubtSet.has(m),
      free: free.has(m),
      // Como na leitura da extensão: um livre não tem fórmula; ela vai no primeiro compasso medido
      // da música e de novo onde muda ou depois de um livre.
      meter: free.has(m) ? null : changes.get(m) ?? (m === 0 || free.has(m - 1) ? meterAt({ timeSignature: timing.timeSignature, meterChanges }, m) : null),
    });
  }
  return measures;
}

/** Até onde um tempo 1 da grade pode ficar do ouvido pelo modelo e ainda contar como alinhado. */
const ALIGNED_SECONDS = 0.04;
/** E como perto (borda âmbar); além disso, fora (vermelha). */
const NEAR_SECONDS = 0.12;

/** Distância de `time` ao valor mais próximo de uma lista crescente. */
function distanceToNearest(sorted, time) {
  let best = Number.POSITIVE_INFINITY;
  for (const value of sorted) {
    const distance = Math.abs(value - time);
    if (distance < best) best = distance;
    else if (value > time) break;
  }
  return best;
}

/**
 * Situação de cada compasso, como a borda no protótipo: 'ok' (alinhado com um tempo 1 ouvido),
 * 'near', 'off' ou, sem resultado do modelo (documento importado), 'unknown'. Em dúvida é 'off'.
 */
export function measureStatus(timing, model, doubts = []) {
  const grid = gridOf(timing);
  const count = measureCount(grid);
  if (!model) return Array(count).fill('unknown');
  const downbeats = analysisOf(model).downbeats;
  const doubtSet = new Set(doubts);
  return Array.from({ length: count }, (_, m) => {
    if (doubtSet.has(m)) return 'off';
    const distance = distanceToNearest(downbeats, timeOfMeasure(m, grid));
    return distance <= ALIGNED_SECONDS ? 'ok' : distance <= NEAR_SECONDS ? 'near' : 'off';
  });
}

/** As batidas que o modelo ouviu (com a sincronia), marcando os tempos 1. */
export function heardBeats(model) {
  if (!model) return [];
  const reheard = model.reheard ?? [];
  const covered = (time) => reheard.some((span) => time >= span.from && time <= span.to);
  const downs = new Set(model.result.downbeats);
  const first = model.result.beats.filter((time) => !covered(time)).map((time) => ({ time, down: downs.has(time) }));
  return [...first, ...reheard.flatMap((span) => span.beats)]
    .sort((a, b) => a.time - b.time)
    .map(({ time, down }) => ({ time: roundTime(time + model.shift), down }));
}

/**
 * O modelo com o trecho `span` (no tempo do vídeo) ouvido de novo: as batidas de `result` nele passam
 * a valer nas batidas ouvidas, no lugar das de antes. O encaixe e as situações seguem o resultado
 * inteiro; sem modelo (documento do acervo), fica null.
 */
export function withReheard(model, span, result) {
  if (!model) return null;
  const back = (time) => roundTime(time - model.shift);
  const from = back(span.from);
  const to = back(span.to);
  const downs = new Set(result.downbeats);
  const beats = result.beats
    .filter((time) => time >= span.from && time <= span.to)
    .map((time) => ({ time: back(time), down: downs.has(time) }));
  // Um trecho de antes que o novo cobre em parte fica só com o que sobra dos lados.
  const part = (old, a, b) => ({ from: a, to: b, beats: old.beats.filter((beat) => beat.time >= a && beat.time <= b) });
  const kept = (model.reheard ?? []).flatMap((old) => {
    if (old.to < from || old.from > to) return [old];
    return [old.from < from && part(old, old.from, roundTime(from - 0.001)), old.to > to && part(old, roundTime(to + 0.001), old.to)].filter(Boolean);
  });
  return { ...model, reheard: [...kept, { from, to, beats }].sort((a, b) => a.from - b.from) };
}

/** Em que compasso (a partir de 0) cai o instante; -1 na anacruse, null fora dos tempos. */
export function measureAt(timing, time) {
  return positionInGrid(time, gridOf(timing))?.measure ?? null;
}

/** O compasso 1 passa a começar em `time`, sem mudar o andamento: todos os tempos andam juntos. */
export function startAt(model, timing, time) {
  const first = timeOfMeasure(0, gridOf(timing));
  if (first === null) return null;
  return withShift(model, timing, Math.round((time - first) * 1000));
}

/** Onde começa o compasso 1. */
export function firstMeasureTime(timing) {
  return timeOfMeasure(0, gridOf(timing));
}

/**
 * O cadeado vale como "conferido": um compasso travado fora ou perto das batidas ouvidas passa a
 * 'checked' (quem transcreve ouviu e confirmou), e sai dos pontos a conferir.
 */
export function withChecked(statuses, locks) {
  const locked = new Set(locks);
  return statuses.map((status, m) => (locked.has(m) && (status === 'off' || status === 'near') ? 'checked' : status));
}

/** Os travados que o modelo marcava fora ou perto: os conferidos à mão, para a moderação saber. */
export function checkedByHand(statuses, locks) {
  return [...locks].filter((m) => statuses[m] === 'off' || statuses[m] === 'near').sort((a, b) => a - b);
}
