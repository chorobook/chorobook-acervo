// Gerado pela extensão (npm run acervo:schema). Não edite à mão.

// src/beats/messages.ts
function decodeFloats(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

// src/beats/meter.ts
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}
function beatsPerBar(beats, downbeats) {
  const index = downbeats.map((d) => beats.indexOf(d)).filter((i) => i >= 0);
  const gaps = index.slice(1).map((i, k) => i - index[k]);
  return gaps.length > 0 ? median(gaps) : null;
}
function subsample(beats, isDown, step) {
  let bestPhase = 0;
  let best = -1;
  for (let phase = 0; phase < step; phase++) {
    let hits = 0;
    for (let i = phase; i < beats.length; i += step) if (isDown[i]) hits++;
    if (hits > best) {
      best = hits;
      bestPhase = phase;
    }
  }
  return beats.filter((_, i) => i % step === bestPhase);
}
function densify(beats) {
  const out = [];
  beats.forEach((b, i) => {
    out.push(b);
    const next = beats[i + 1];
    if (next !== void 0) out.push(Math.round((b + next) / 2 * 1e3) / 1e3);
  });
  return out;
}
function autoFactor(beats, downbeats, beatsPerMeasure2) {
  const perBar = beatsPerBar(beats, downbeats);
  if (perBar === null) return 1;
  const ratio = perBar / beatsPerMeasure2;
  return ratio >= 1.75 ? Math.round(ratio) : 1;
}
function fitMeter(beats, downbeats, beatsPerMeasure2, factor = null) {
  const used = factor ?? autoFactor(beats, downbeats, beatsPerMeasure2);
  const downSet = new Set(downbeats);
  let out;
  if (used >= 2) out = subsample(beats, beats.map((b) => downSet.has(b)), Math.round(used));
  else if (used < 1) out = densify(beats);
  else out = [...beats];
  const isDown = out.map((b) => downSet.has(b));
  let pickup = 0;
  let best = -1;
  for (let phase = 0; phase < beatsPerMeasure2; phase++) {
    let hits = 0;
    for (let i = phase; i < out.length; i += beatsPerMeasure2) if (isDown[i]) hits++;
    if (hits > best) {
      best = hits;
      pickup = phase;
    }
  }
  return { beats: out, pickupBeats: pickup, factor: used };
}
function doubtfulMeasures(beats, downbeats, beatsPerMeasure2, pickupBeats, tolerance = 0.03) {
  const sorted = [...downbeats].sort((a, b) => a - b);
  let cursor = 0;
  const isDown = beats.map((b) => {
    while (cursor < sorted.length && sorted[cursor] < b - tolerance) cursor++;
    return cursor < sorted.length && Math.abs(sorted[cursor] - b) <= tolerance;
  });
  const result = [];
  for (let m = 0, i = pickupBeats; i + beatsPerMeasure2 <= beats.length; m++, i += beatsPerMeasure2) {
    const inside = isDown.slice(i, i + beatsPerMeasure2);
    if (!inside[0] && inside.some(Boolean)) result.push(m);
  }
  return result;
}

// src/schema/song.ts
var SchemaError = class extends Error {
};
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// src/schema/chart.ts
var CHART_SCHEMA_VERSION = 1;
var STAGES = ["tempo", "chart", "review"];
var TIME_SIGNATURES = ["2/4", "3/4", "4/4"];
function emptyChart(videoId, title = "", timeSignature = "2/4") {
  return {
    schemaVersion: CHART_SCHEMA_VERSION,
    videoId,
    title,
    artist: "",
    key: "",
    transcriber: "",
    version: 0,
    timeSignature,
    beats: [],
    pickupBeats: 0,
    parts: [],
    chords: [],
    endings: [],
    completed: []
  };
}
function normalizeKey(text) {
  const key = text.trim().replace("♭", "b").replace("♯", "#");
  if (key === "") return "";
  const match = /^([a-g])([#b]?)(m?)$/i.exec(key);
  if (!match) return null;
  if (match[3] === "M") return null;
  return match[1].toUpperCase() + match[2].toLowerCase() + match[3];
}
function beatsPerMeasure(timeSignature) {
  const beats = Number(timeSignature?.split("/")[0]);
  return Number.isInteger(beats) && beats > 0 ? beats : 2;
}
function parseChart(data) {
  if (!isObject(data)) throw new SchemaError("O documento deve ser um objeto JSON.");
  if (data.schemaVersion !== CHART_SCHEMA_VERSION) {
    throw new SchemaError(`Versão de formato não suportada: ${String(data.schemaVersion)}.`);
  }
  if (typeof data.videoId !== "string" || data.videoId === "") throw new SchemaError("Falta o id do vídeo.");
  if (typeof data.title !== "string") throw new SchemaError('"title" deve ser texto.');
  if (typeof data.timeSignature !== "string" || !/^\d+\/\d+$/.test(data.timeSignature)) {
    throw new SchemaError('"timeSignature" deve ser uma fórmula como "2/4".');
  }
  const beats = data.beats;
  if (!Array.isArray(beats) || !beats.every((t) => typeof t === "number" && Number.isFinite(t) && t >= 0)) {
    throw new SchemaError('"beats" deve ser uma lista de segundos (números não negativos).');
  }
  for (let i = 1; i < beats.length; i++) {
    if (beats[i] <= beats[i - 1]) throw new SchemaError(`"beats" deve ser crescente (posição ${i + 1}).`);
  }
  if (!isNonNegativeInteger(data.pickupBeats)) throw new SchemaError('"pickupBeats" deve ser um inteiro ≥ 0.');
  if (!Array.isArray(data.parts)) throw new SchemaError('"parts" deve ser uma lista.');
  const parts = data.parts.map((p, i) => {
    if (!isObject(p) || typeof p.label !== "string" || p.label === "" || !isNonNegativeInteger(p.startMeasure)) {
      throw new SchemaError(`Parte ${i + 1} inválida: precisa de "label" e "startMeasure".`);
    }
    if (p.length === void 0) return { label: p.label, startMeasure: p.startMeasure };
    if (!isNonNegativeInteger(p.length) || p.length === 0) {
      throw new SchemaError(`Parte ${i + 1} inválida: "length" deve ser um inteiro ≥ 1.`);
    }
    return { label: p.label, startMeasure: p.startMeasure, length: p.length };
  });
  if (!Array.isArray(data.chords)) throw new SchemaError('"chords" deve ser uma lista.');
  const chords = data.chords.map((c, i) => {
    if (!isObject(c) || !isNonNegativeInteger(c.measure) || !isHalfBeat(c.beat) || typeof c.name !== "string") {
      throw new SchemaError(`Acorde ${i + 1} inválido: precisa de "measure", "beat" e "name".`);
    }
    return { measure: c.measure, beat: c.beat, name: c.name };
  });
  const endingsData = data.endings ?? [];
  if (!Array.isArray(endingsData)) throw new SchemaError('"endings" deve ser uma lista.');
  const endings = endingsData.map((e, i) => {
    if (!isObject(e) || !isNonNegativeInteger(e.measure) || !isNonNegativeInteger(e.number) || e.number === 0) {
      throw new SchemaError(`Casa ${i + 1} inválida: precisa de "measure" e "number" (1, 2...).`);
    }
    return { measure: e.measure, number: e.number };
  });
  const transcriber = data.transcriber ?? "";
  if (typeof transcriber !== "string") throw new SchemaError('"transcriber" deve ser texto.');
  const artist = data.artist ?? "";
  if (typeof artist !== "string") throw new SchemaError('"artist" deve ser texto.');
  const key = typeof (data.key ?? "") === "string" ? normalizeKey(data.key ?? "") : null;
  if (key === null) throw new SchemaError('"key" deve ser um tom como "Dm" ou "Bb".');
  const version = data.version ?? 0;
  if (!isNonNegativeInteger(version)) throw new SchemaError('"version" deve ser um inteiro ≥ 0.');
  const completedData = data.completed ?? [];
  if (!Array.isArray(completedData) || !completedData.every((c) => STAGES.includes(c))) {
    throw new SchemaError(`"completed" deve listar etapas (${STAGES.join(", ")}).`);
  }
  return {
    schemaVersion: CHART_SCHEMA_VERSION,
    videoId: data.videoId,
    title: data.title,
    artist,
    key,
    transcriber,
    version,
    timeSignature: data.timeSignature,
    beats,
    pickupBeats: data.pickupBeats,
    parts,
    chords,
    endings,
    completed: completedData
  };
}
function isNonNegativeInteger(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}
function isHalfBeat(value) {
  return typeof value === "number" && isNonNegativeInteger(value * 2);
}

// src/sync/timeline.ts
function positionAt(time, marks) {
  if (marks.length === 0 || time < marks[0]) return null;
  let lo = 0;
  let hi = marks.length - 1;
  while (lo < hi) {
    const mid = lo + hi + 1 >> 1;
    if (marks[mid] <= time) lo = mid;
    else hi = mid - 1;
  }
  const start = marks[lo];
  const end = marks[lo + 1] ?? estimateLastEnd(marks);
  if (end === null) return { measure: lo, progress: 0 };
  if (time >= end) return null;
  return { measure: lo, progress: (time - start) / (end - start) };
}
function timeOfMeasure(index, marks) {
  if (index < 0) return null;
  if (index < marks.length) return marks[index];
  if (index === marks.length) return estimateLastEnd(marks);
  return null;
}
function estimateLastEnd(marks) {
  const n = marks.length;
  if (n < 2) return null;
  return marks[n - 1] + (marks[n - 1] - marks[n - 2]);
}

// src/chart/grid.ts
function measureCount(grid) {
  const afterPickup = grid.beats.length - grid.pickupBeats;
  return afterPickup > 0 ? Math.ceil(afterPickup / grid.beatsPerMeasure) : 0;
}
function positionInGrid(time, grid) {
  const position = positionAt(time, grid.beats);
  if (!position) return null;
  const relative = position.measure + position.progress - grid.pickupBeats;
  const measure = Math.floor(relative / grid.beatsPerMeasure);
  const beat = Math.floor(relative) - measure * grid.beatsPerMeasure;
  return { measure, beat, offset: relative / grid.beatsPerMeasure };
}
function timeOfMeasure2(index, grid) {
  return timeOfMeasure(grid.pickupBeats + index * grid.beatsPerMeasure, grid.beats);
}
function downbeatIndex(measure, grid) {
  return grid.pickupBeats + measure * grid.beatsPerMeasure;
}
function bpmOfMeasures(from, to, grid) {
  const start = timeOfMeasure2(from, grid);
  const end = timeOfMeasure2(to + 1, grid);
  return start === null || end === null || end <= start ? null : 60 * grid.beatsPerMeasure * (to - from + 1) / (end - start);
}
var TEMPO_MARK_CHANGE = 0.04;
function tempoMarks(bpms) {
  let shown = null;
  return bpms.map((bpm) => {
    if (bpm === null) {
      shown = null;
      return null;
    }
    if (shown !== null && Math.abs(bpm - shown) / shown < TEMPO_MARK_CHANGE) return null;
    shown = Math.round(bpm);
    return shown;
  });
}
var MIN_BEAT_SECONDS = 0.15;
function startNextMeasureAt(measure, time, grid) {
  const { beats, beatsPerMeasure: n } = grid;
  const first = downbeatIndex(measure, grid);
  const next = first + n;
  const start = beats[first];
  const end = beats[next + n];
  const room = MIN_BEAT_SECONDS * n;
  if (start === void 0 || time - start < room || end !== void 0 && end - time < room) return null;
  const old = beats[next];
  const inside = Array.from({ length: n - 1 }, (_, k) => {
    const fraction = old === void 0 ? (k + 1) / n : (beats[first + 1 + k] - start) / (old - start);
    return round3(start + (time - start) * fraction);
  });
  const after = old === void 0 ? [] : beats.slice(next + 1, next + n).map((b) => round3(end === void 0 ? b + time - old : time + (b - old) * (end - time) / (end - old)));
  return [...beats.slice(0, first + 1), ...inside, round3(time), ...after, ...beats.slice(next + n)];
}
function startMeasureAt(measure, time, grid) {
  if (measure > 0) return startNextMeasureAt(measure - 1, time, grid);
  const { beats, beatsPerMeasure: n } = grid;
  const first = downbeatIndex(0, grid);
  const old = beats[first];
  if (old === void 0) return null;
  const end = beats[first + n];
  const delta = time - old;
  const room = MIN_BEAT_SECONDS * n;
  if (end !== void 0 && end - time < room) return null;
  if ((beats[0] ?? old) + delta < 0) return null;
  const pickup = beats.slice(0, first).map((b) => round3(b + delta));
  const inside = beats.slice(first + 1, first + n).map((b) => round3(end === void 0 ? b + delta : time + (b - old) * (end - time) / (end - old)));
  return [...pickup, round3(time), ...inside, ...beats.slice(first + n)];
}
function round3(value) {
  return Math.round(value * 1e3) / 1e3;
}

// src/chart/review.ts
var IRREGULAR_TOLERANCE = 0.3;
function irregularBeats(beats, radius = 4) {
  const intervals = intervalsOf(beats);
  const result = [];
  intervals.forEach((interval, i) => {
    const neighbors = [];
    for (let k = Math.max(0, i - radius); k <= Math.min(intervals.length - 1, i + radius); k++) {
      if (k !== i) neighbors.push(intervals[k]);
    }
    if (neighbors.length < 3) return;
    const median3 = percentile(neighbors, 0.5);
    if (Math.abs(interval - median3) > median3 * IRREGULAR_TOLERANCE) result.push(i + 1);
  });
  return result.filter((index, k) => k === 0 || index !== result[k - 1] + 1);
}
function intervalsOf(beats) {
  return beats.slice(1).map((t, i) => t - beats[i]);
}
function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

// src/beats/repair.ts
var TIGHTNESS = 100;
var STEADY_TIGHTNESS = 1e3;
var STEADY_STEP = [0.85, 1.18];
var DOWNBEAT_WEIGHT = 4;
var DOWNBEAT_LOOKAHEAD = 8;
var TOLERANCE = 0.03;
var FLOOR = -2;
var CONFIDENT_LOGIT = 0;
function median2(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}
function repairRange(beats, analysis, beatsPerMeasure2, pickupBeats, from, to, options = {}) {
  const { bpm } = options;
  const steady = bpm !== void 0;
  const first = pickupBeats + from * beatsPerMeasure2;
  const end = Math.min(beats.length - 1, pickupBeats + (to + 1) * beatsPerMeasure2);
  const anchorA = steady ? first : Math.max(0, first - 1);
  const openEnd = steady && end === beats.length - 1;
  const anchorB = end;
  if (anchorB - anchorA < 2) return null;
  const a = beats[anchorA];
  const b = beats[anchorB];
  const intervals = [];
  for (let i = Math.max(1, anchorA - 7); i <= anchorA; i++) intervals.push(beats[i] - beats[i - 1]);
  for (let i = anchorB + 1; i <= Math.min(beats.length - 1, anchorB + 8); i++) intervals.push(beats[i] - beats[i - 1]);
  const period = bpm !== void 0 ? 60 / bpm : median2(intervals.length > 0 ? intervals : [(b - a) / (anchorB - anchorA)]);
  const frameOf = (t) => Math.round((t - analysis.start) * analysis.fps);
  const fa = frameOf(a);
  const fb = openEnd ? Math.min(analysis.beat.length - 1, frameOf(b)) : frameOf(b);
  if (fa < 0 || fb >= analysis.beat.length || fb - fa < 2) return null;
  const p = period * analysis.fps;
  const tightness = steady ? STEADY_TIGHTNESS : TIGHTNESS;
  const minStep = Math.max(1, Math.floor((steady ? STEADY_STEP[0] : 0.6) * p));
  const maxStep = Math.ceil((steady ? STEADY_STEP[1] : 1.6) * p);
  const expected = Math.round((b - a) / period) - 1;
  const slack = Math.max(2, Math.ceil(expected * 0.1));
  const kMin = Math.max(0, expected - slack);
  const kMax = Math.max(kMin, expected + slack);
  const span = fb - fa;
  const kStates = kMax + 2;
  const score = Array.from({ length: kStates }, () => new Float64Array(span + 1).fill(Number.NEGATIVE_INFINITY));
  const back = Array.from({ length: kStates }, () => new Int32Array(span + 1).fill(-1));
  score[0][0] = 0;
  const transition = (from2, toFrame) => {
    const deviation = Math.log((toFrame - from2) / p);
    return -tightness * deviation * deviation;
  };
  for (let k = 1; k <= kMax + 1; k++) {
    for (let t = 1; t <= span; t++) {
      let best = Number.NEGATIVE_INFINITY;
      let arg = -1;
      for (let step = minStep; step <= maxStep && step <= t; step++) {
        const prev = score[k - 1][t - step];
        if (prev === Number.NEGATIVE_INFINITY) continue;
        const value = prev + transition(t - step, t);
        if (value > best) {
          best = value;
          arg = t - step;
        }
      }
      if (arg < 0) continue;
      score[k][t] = best + (t === span && !openEnd ? 0 : Math.max(analysis.beat[fa + t], FLOOR) - FLOOR);
      back[k][t] = arg;
    }
  }
  const downbeats = [...analysis.downbeats].sort((x, y) => x - y);
  const isDown = (t) => downbeats.some((d) => Math.abs(d - t) <= TOLERANCE);
  const tail = beats.slice(anchorB);
  let bestTotal = Number.NEGATIVE_INFINITY;
  let bestBeats = null;
  let bestK = 0;
  const lastFrames = openEnd ? Array.from({ length: maxStep + 1 }, (_, i) => span - i).filter((t) => t > 0) : [span];
  for (let k = kMin; k <= kMax; k++) {
    let total = Number.NEGATIVE_INFINITY;
    let last = span;
    for (const t of lastFrames) {
      const value2 = score[k + 1]?.[t] ?? Number.NEGATIVE_INFINITY;
      if (value2 > total) {
        total = value2;
        last = t;
      }
    }
    if (total === Number.NEGATIVE_INFINITY) continue;
    const middle = openEnd ? [last] : [];
    for (let t = back[k + 1][last], level = k; level > 0; level--) {
      middle.push(t);
      t = back[level][t];
    }
    middle.reverse();
    const repaired = [
      ...beats.slice(0, anchorA + 1),
      ...middle.map((f) => Math.round((analysis.start + (fa + f) / analysis.fps) * 1e3) / 1e3),
      ...openEnd ? [] : tail
    ];
    const newB = anchorA + 1 + k;
    let agreement = 0;
    for (let i = newB; i < Math.min(repaired.length, newB + DOWNBEAT_LOOKAHEAD * beatsPerMeasure2); i++) {
      if (!isDown(repaired[i])) continue;
      agreement += (i - pickupBeats) % beatsPerMeasure2 === 0 ? 1 : -1;
    }
    const value = total + DOWNBEAT_WEIGHT * agreement;
    if (value > bestTotal) {
      bestTotal = value;
      bestBeats = repaired;
      bestK = k;
    }
  }
  if (!bestBeats) return null;
  return { beats: bestBeats, before: anchorB - anchorA - (openEnd ? 0 : 1), after: bestK + (openEnd ? 1 : 0) };
}
function regionsOf(measures, pad = 1) {
  const regions = [];
  for (const m of [...measures].sort((x, y) => x - y)) {
    const from = Math.max(0, m - pad);
    const last = regions[regions.length - 1];
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], m + pad);
    else regions.push([from, m + pad]);
  }
  return regions;
}
function withoutMeasures(regions, excluded) {
  const result = [];
  for (const [from, to] of regions) {
    let start = from;
    for (let m = from; m <= to + 1; m++) {
      if (m <= to && !excluded.has(m)) continue;
      if (m > start) result.push([start, m - 1]);
      start = m + 1;
    }
  }
  return result;
}
function beatConfidence(analysis, time) {
  const f = Math.round((time - analysis.start) * analysis.fps);
  if (f < 0 || f >= analysis.beat.length) return null;
  let best = Number.NEGATIVE_INFINITY;
  for (let d = -2; d <= 2; d++) {
    const value = analysis.beat[f + d];
    if (value !== void 0 && value > best) best = value;
  }
  return best;
}
function uncertainMeasures(beats, analysis, beatsPerMeasure2, pickupBeats) {
  const result = [];
  for (let m = 0, i = pickupBeats; i + beatsPerMeasure2 <= beats.length; m++, i += beatsPerMeasure2) {
    for (let k = 0; k < beatsPerMeasure2; k++) {
      const confidence = beatConfidence(analysis, beats[i + k]);
      if (confidence !== null && confidence < CONFIDENT_LOGIT) {
        result.push(m);
        break;
      }
    }
  }
  return result;
}
function shiftAnalysis(analysis, shift) {
  if (shift === 0) return analysis;
  return { ...analysis, start: analysis.start + shift, downbeats: analysis.downbeats.map((d) => d + shift) };
}
function cleanModelBeats(beats, analysis) {
  let result = [...beats];
  for (const [from, to] of regionsOf(irregularBeats(result), 2).reverse()) {
    const repaired = repairRange(result, analysis, 1, 0, from, to);
    if (repaired) result = repaired.beats;
  }
  return result;
}
export {
  CHART_SCHEMA_VERSION,
  TIME_SIGNATURES,
  beatsPerMeasure,
  bpmOfMeasures,
  cleanModelBeats,
  decodeFloats,
  doubtfulMeasures,
  downbeatIndex,
  emptyChart,
  fitMeter,
  irregularBeats,
  measureCount,
  parseChart,
  positionInGrid,
  regionsOf,
  repairRange,
  shiftAnalysis,
  startMeasureAt,
  tempoMarks,
  timeOfMeasure2 as timeOfMeasure,
  uncertainMeasures,
  withoutMeasures
};
