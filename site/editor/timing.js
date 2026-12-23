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
//   - estimated: compassos que ficaram estimados pelos vizinhos depois do conserto.
// `timing`: a parte do documento que sai daqui. { timeSignature, beats, pickupBeats }

import {
  beatsPerMeasure,
  bpmOfMeasures,
  cleanModelBeats,
  decodeFloats,
  doubtfulMeasures,
  fitMeter,
  irregularBeats,
  measureCount,
  regionsOf,
  repairRange,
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

export function gridOf(timing) {
  return { beats: timing.beats, beatsPerMeasure: beatsPerMeasure(timing.timeSignature), pickupBeats: timing.pickupBeats };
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
    timing: { timeSignature, beats: fitted.beats.map((b) => roundTime(b + model.shift)), pickupBeats: fitted.pickupBeats },
  };
}

/**
 * Compassos em dúvida: o modelo põe o tempo 1 noutro tempo, há um tempo que ele não viu com
 * segurança (menos os já estimados) ou um intervalo foge do andamento.
 */
export function doubtful(timing, model) {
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
    model: { ...model, shift: roundTime(model.shift + delta) },
    timing: { ...timing, beats: timing.beats.map((b) => roundTime(b + delta)) },
  };
}

/** Muda o tempo 1 (a anacruse); null se já está no limite. */
export function withPickup(model, timing, delta) {
  const max = beatsPerMeasure(timing.timeSignature) - 1;
  const pickupBeats = Math.max(0, Math.min(max, timing.pickupBeats + delta));
  if (pickupBeats === timing.pickupBeats) return null;
  return { model: { ...model, estimated: [] }, timing: { ...timing, pickupBeats } };
}

/** Andamento médio, do primeiro ao último tempo. */
export function averageBpm({ beats }) {
  return beats.length > 1 ? (60 * (beats.length - 1)) / (beats.at(-1) - beats[0]) : null;
}

/** Onde termina o último tempo: um intervalo depois dele, como o anterior. */
function endOfBeats(beats) {
  return beats.length > 1 ? beats.at(-1) * 2 - beats.at(-2) : beats.at(-1);
}

/**
 * Os compassos para desenhar: onde começam e terminam, os tempos de cada um, o ♩ só quando muda
 * e se está em dúvida. A anacruse, se houver, vem como compasso -1.
 */
export function measuresOf(timing, doubts = []) {
  const grid = gridOf(timing);
  const count = measureCount(grid);
  const bpms = [];
  for (let m = 0; m < count; m++) bpms.push(bpmOfMeasures(m, m, grid));
  const marks = tempoMarks(bpms);
  const doubtSet = new Set(doubts);
  const measures = [];
  if (grid.pickupBeats > 0) {
    const beats = grid.beats.slice(0, grid.pickupBeats);
    measures.push({ index: -1, start: beats[0], end: timeOfMeasure(0, grid), beats, bpm: null, doubtful: false });
  }
  for (let m = 0; m < count; m++) {
    const first = grid.pickupBeats + m * grid.beatsPerMeasure;
    const start = timeOfMeasure(m, grid);
    const end = timeOfMeasure(m + 1, grid) ?? endOfBeats(grid.beats);
    measures.push({
      index: m,
      start,
      end,
      beats: grid.beats.slice(first, first + grid.beatsPerMeasure),
      bpm: marks[m],
      doubtful: doubtSet.has(m),
    });
  }
  return measures;
}
