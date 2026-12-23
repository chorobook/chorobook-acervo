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

// src/schema/song.ts
var SONG_SCHEMA_VERSION = 1;
var SchemaError = class extends Error {
};
function parseSong(data) {
  if (!isObject(data)) throw new SchemaError("A cifra deve ser um objeto JSON.");
  if (data.schemaVersion !== SONG_SCHEMA_VERSION) {
    throw new SchemaError(`Versão de formato não suportada: ${String(data.schemaVersion)}.`);
  }
  if (typeof data.title !== "string" || data.title.trim() === "") {
    throw new SchemaError("A cifra precisa de um título.");
  }
  if (!Array.isArray(data.parts) || data.parts.length === 0) {
    throw new SchemaError("A cifra precisa de pelo menos uma parte.");
  }
  const parts = data.parts.map((part, p) => {
    if (!isObject(part) || typeof part.label !== "string" || part.label.trim() === "") {
      throw new SchemaError(`Parte ${p + 1} inválida: precisa de "label".`);
    }
    if (!Array.isArray(part.measures) || part.measures.length === 0) {
      throw new SchemaError(`Parte ${p + 1} (${part.label}) precisa de pelo menos um compasso.`);
    }
    const measures = part.measures.map((m, i) => {
      if (!isObject(m) || !Array.isArray(m.chords) || !m.chords.every((c) => typeof c === "string")) {
        throw new SchemaError(
          `Parte ${p + 1} (${part.label}), compasso ${i + 1} inválido: "chords" deve ser uma lista de textos.`
        );
      }
      if (m.ending !== void 0 && !(typeof m.ending === "number" && Number.isInteger(m.ending) && m.ending > 0)) {
        throw new SchemaError(`Parte ${p + 1} (${part.label}), compasso ${i + 1}: "ending" deve ser 1, 2...`);
      }
      return m.ending === void 0 ? { chords: m.chords } : { chords: m.chords, ending: m.ending };
    });
    return { label: part.label, measures };
  });
  return {
    schemaVersion: SONG_SCHEMA_VERSION,
    title: data.title,
    key: optionalString(data.key, "key"),
    timeSignature: optionalString(data.timeSignature, "timeSignature"),
    parts
  };
}
function optionalString(value, field) {
  if (value === void 0) return void 0;
  if (typeof value !== "string") throw new SchemaError(`"${field}" deve ser texto.`);
  return value;
}
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// src/schema/chart.ts
var CHART_SCHEMA_VERSION = 2;
var STAGES = ["tempo", "chart", "review"];
var TIME_SIGNATURES = ["2/4", "3/4", "4/4"];
function emptySong(title = "", timeSignature = "2/4") {
  return {
    title,
    composers: [],
    artist: "",
    key: "",
    start: 0,
    end: 0,
    timeSignature,
    meterChanges: [],
    freeMeasures: [],
    beats: [],
    pickupBeats: 0,
    parts: [],
    chords: [],
    endings: [],
    completed: []
  };
}
function emptyDocument(videoId, title = "", timeSignature = "2/4") {
  return { schemaVersion: CHART_SCHEMA_VERSION, videoId, transcriber: "", revisers: [], version: 0, songs: [emptySong(title, timeSignature)] };
}
function chartOf(document2, index) {
  const song = document2.songs[index] ?? emptySong();
  return { ...song, videoId: document2.videoId, transcriber: document2.transcriber, revisers: document2.revisers, version: document2.version };
}
function withChart(document2, index, chart) {
  const { videoId: _videoId, transcriber, revisers, version, ...song } = chart;
  const songs = document2.songs.slice();
  songs[index] = song;
  return { ...document2, transcriber, revisers, version, songs };
}
function songAt(document2, time) {
  let found = 0;
  document2.songs.forEach((song, index) => {
    if (song.start <= time) found = index;
  });
  return found;
}
function fitRange(song) {
  const first = song.beats[0];
  const last = song.beats.at(-1);
  if (first === void 0 || last === void 0) return song;
  if (song.end <= song.start) return { ...song, start: first, end: last };
  return { ...song, start: Math.min(song.start, first), end: Math.max(song.end, last) };
}
function meterAt(song, measure) {
  let meter = song.timeSignature;
  for (const change of song.meterChanges) if (change.measure <= measure) meter = change.timeSignature;
  return meter;
}
function hasFixedMeter(song) {
  return song.meterChanges.length === 0 && song.freeMeasures.length === 0;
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
var SIGNATURE = /^\d+\/\d+$/;
function parseChart(data) {
  if (!isObject(data)) throw new SchemaError("O documento deve ser um objeto JSON.");
  if (data.schemaVersion !== CHART_SCHEMA_VERSION) {
    throw new SchemaError(`Versão de formato não suportada: ${String(data.schemaVersion)}.`);
  }
  if (typeof data.videoId !== "string" || data.videoId === "") throw new SchemaError("Falta o id do vídeo.");
  const transcriber = data.transcriber ?? "";
  if (typeof transcriber !== "string") throw new SchemaError('"transcriber" deve ser texto.');
  const revisersData = data.revisers ?? [];
  if (!Array.isArray(revisersData) || !revisersData.every((name) => typeof name === "string")) {
    throw new SchemaError('"revisers" deve ser uma lista de nomes.');
  }
  const revisers = withReviser(transcriber, revisersData, null);
  const version = data.version ?? 0;
  if (!isNonNegativeInteger(version)) throw new SchemaError('"version" deve ser um inteiro ≥ 0.');
  const songsData = data.songs;
  if (!Array.isArray(songsData) || songsData.length === 0) throw new SchemaError('"songs" deve listar pelo menos uma música.');
  const songs = songsData.map((song, i) => parseSong2(song, songsData.length > 1 ? `Música ${i + 1}: ` : ""));
  for (let i = 1; i < songs.length; i++) {
    if (songs[i].start < songs[i - 1].end) {
      throw new SchemaError(`As músicas ${i} e ${i + 1} se sobrepõem: cada uma começa depois do fim da anterior.`);
    }
  }
  return { schemaVersion: CHART_SCHEMA_VERSION, videoId: data.videoId, transcriber, revisers, version, songs };
}
function withReviser(transcriber, revisers, name) {
  const key = (text) => text.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  const seen = /* @__PURE__ */ new Set([key(transcriber)]);
  const out = [];
  for (const raw of [...revisers, ...name === null ? [] : [name]]) {
    const text = raw.trim().replace(/\s+/g, " ");
    if (text === "" || seen.has(key(text))) continue;
    seen.add(key(text));
    out.push(text);
  }
  return out;
}
function creditText({ transcriber, revisers }) {
  const names = (list) => list.length < 2 ? list[0] ?? "" : `${list.slice(0, -1).join(", ")} e ${list.at(-1)}`;
  const parts = [transcriber ? `transcrição de ${transcriber}` : "", revisers.length ? `${revisers.length > 1 ? "correções" : "correção"} de ${names(revisers)}` : ""];
  return parts.filter(Boolean).join(" · ");
}
function parseSong2(data, where) {
  const fail = (message) => {
    throw new SchemaError(where + message);
  };
  if (!isObject(data)) return fail("a música deve ser um objeto.");
  const { title, timeSignature, start, end, pickupBeats } = data;
  if (typeof title !== "string") return fail('"title" deve ser texto.');
  if (typeof timeSignature !== "string" || !SIGNATURE.test(timeSignature)) {
    return fail('"timeSignature" deve ser uma fórmula como "2/4".');
  }
  const artist = data.artist ?? "";
  if (typeof artist !== "string") return fail('"artist" deve ser texto.');
  const composersData = data.composers ?? [];
  if (!Array.isArray(composersData) || !composersData.every((name) => typeof name === "string" && name.trim() !== "")) {
    return fail('"composers" deve ser uma lista de nomes.');
  }
  const composers = [...new Set(composersData.map((name) => name.trim()))];
  const key = typeof (data.key ?? "") === "string" ? normalizeKey(data.key ?? "") : null;
  if (key === null) return fail('"key" deve ser um tom como "Dm" ou "Bb".');
  const beats = data.beats;
  if (!Array.isArray(beats) || !beats.every(isSeconds)) {
    return fail('"beats" deve ser uma lista de segundos (números não negativos).');
  }
  for (let i = 1; i < beats.length; i++) {
    if (beats[i] <= beats[i - 1]) fail(`"beats" deve ser crescente (posição ${i + 1}).`);
  }
  if (!isSeconds(start) || !isSeconds(end) || end < start) {
    return fail('"start" e "end" devem ser segundos, com o fim depois do início.');
  }
  if (beats.length > 0 && (beats[0] < start || beats.at(-1) > end)) fail('os tempos devem ficar entre "start" e "end".');
  if (!isNonNegativeInteger(pickupBeats)) return fail('"pickupBeats" deve ser um inteiro ≥ 0.');
  const changesData = data.meterChanges ?? [];
  if (!Array.isArray(changesData)) return fail('"meterChanges" deve ser uma lista.');
  const meterChanges = changesData.map((c, i) => {
    if (!isObject(c) || !isNonNegativeInteger(c.measure) || c.measure === 0) {
      return fail(`Mudança de compasso ${i + 1} inválida: "measure" deve ser um inteiro ≥ 1.`);
    }
    if (typeof c.timeSignature !== "string" || !SIGNATURE.test(c.timeSignature)) {
      return fail(`Mudança de compasso ${i + 1} inválida: "timeSignature" deve ser uma fórmula como "3/4".`);
    }
    return { measure: c.measure, timeSignature: c.timeSignature };
  });
  for (let i = 1; i < meterChanges.length; i++) {
    if (meterChanges[i].measure <= meterChanges[i - 1].measure) fail('"meterChanges" deve estar em ordem de compasso, sem repetir.');
  }
  const freeData = data.freeMeasures ?? [];
  if (!Array.isArray(freeData) || !freeData.every(isNonNegativeInteger)) {
    return fail('"freeMeasures" deve listar compassos (inteiros ≥ 0).');
  }
  if (!Array.isArray(data.parts)) return fail('"parts" deve ser uma lista.');
  const parts = data.parts.map((p, i) => {
    if (!isObject(p) || typeof p.label !== "string" || p.label === "" || !isNonNegativeInteger(p.startMeasure)) {
      return fail(`Parte ${i + 1} inválida: precisa de "label" e "startMeasure".`);
    }
    if (p.length === void 0) return { label: p.label, startMeasure: p.startMeasure };
    if (!isNonNegativeInteger(p.length) || p.length === 0) return fail(`Parte ${i + 1} inválida: "length" deve ser um inteiro ≥ 1.`);
    return { label: p.label, startMeasure: p.startMeasure, length: p.length };
  });
  if (!Array.isArray(data.chords)) return fail('"chords" deve ser uma lista.');
  const chords = data.chords.map((c, i) => {
    if (!isObject(c) || !isNonNegativeInteger(c.measure) || !isHalfBeat(c.beat) || typeof c.name !== "string") {
      return fail(`Acorde ${i + 1} inválido: precisa de "measure", "beat" e "name".`);
    }
    return { measure: c.measure, beat: c.beat, name: c.name };
  });
  const endingsData = data.endings ?? [];
  if (!Array.isArray(endingsData)) return fail('"endings" deve ser uma lista.');
  const endings = endingsData.map((e, i) => {
    if (!isObject(e) || !isNonNegativeInteger(e.measure) || !isNonNegativeInteger(e.number) || e.number === 0) {
      return fail(`Casa ${i + 1} inválida: precisa de "measure" e "number" (1, 2...).`);
    }
    return { measure: e.measure, number: e.number };
  });
  const completed = data.completed ?? [];
  if (!Array.isArray(completed) || !completed.every((c) => STAGES.includes(c))) {
    return fail(`"completed" deve listar etapas (${STAGES.join(", ")}).`);
  }
  return {
    title,
    composers,
    artist,
    key,
    start,
    end,
    timeSignature,
    meterChanges,
    freeMeasures: [...new Set(freeData)].sort((a, b) => a - b),
    beats,
    pickupBeats,
    parts,
    chords,
    endings,
    completed
  };
}
function isSeconds(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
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
function gridOf(song) {
  return {
    beats: song.beats,
    beatsPerMeasure: beatsPerMeasure(song.timeSignature),
    pickupBeats: song.pickupBeats,
    changes: song.meterChanges.map((c) => ({ measure: c.measure, beatsPerMeasure: beatsPerMeasure(c.timeSignature) })),
    free: song.freeMeasures
  };
}
function beatsInMeasure(measure, grid) {
  let n = grid.beatsPerMeasure;
  for (const change of grid.changes ?? []) if (change.measure <= measure) n = change.beatsPerMeasure;
  return n;
}
function downbeatIndex(measure, grid) {
  let index = grid.pickupBeats;
  let at = 0;
  let n = grid.beatsPerMeasure;
  for (const change of grid.changes ?? []) {
    if (change.measure >= measure) break;
    index += (change.measure - at) * n;
    at = change.measure;
    n = change.beatsPerMeasure;
  }
  return index + (measure - at) * n;
}
function measureOfBeat(index, grid) {
  let relative = index - grid.pickupBeats;
  let at = 0;
  let n = grid.beatsPerMeasure;
  if (relative >= 0) {
    for (const change of grid.changes ?? []) {
      const span = (change.measure - at) * n;
      if (relative < span) break;
      relative -= span;
      at = change.measure;
      n = change.beatsPerMeasure;
    }
  }
  const whole = Math.floor(relative / n);
  return { measure: at + whole, beat: relative - whole * n };
}
function beatKind(index, grid) {
  if (index < grid.pickupBeats) return "beat";
  const { measure, beat } = measureOfBeat(index, grid);
  if (beat === 0) return "down";
  return grid.free?.includes(measure) ? null : "beat";
}
function measureCount(grid) {
  if (grid.beats.length <= grid.pickupBeats) return 0;
  return measureOfBeat(grid.beats.length - 1, grid).measure + 1;
}
function positionInGrid(time, grid) {
  const position = positionAt(time, grid.beats);
  if (!position) return null;
  const { measure, beat } = measureOfBeat(position.measure + position.progress, grid);
  return { measure, beat: Math.floor(beat), offset: measure + beat / beatsInMeasure(measure, grid) };
}
function timeOfMeasure2(index, grid) {
  return timeOfMeasure(downbeatIndex(index, grid), grid.beats);
}
function bpmOfMeasures(from, to, grid) {
  if (grid.free?.some((m) => m >= from && m <= to)) return null;
  const start = timeOfMeasure2(from, grid);
  const end = timeOfMeasure2(to + 1, grid);
  const beats = downbeatIndex(to + 1, grid) - downbeatIndex(from, grid);
  return start === null || end === null || end <= start ? null : 60 * beats / (end - start);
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
  const { beats } = grid;
  const n = beatsInMeasure(measure, grid);
  const m = beatsInMeasure(measure + 1, grid);
  const first = downbeatIndex(measure, grid);
  const next = first + n;
  const start = beats[first];
  const end = beats[next + m];
  if (start === void 0 || time - start < MIN_BEAT_SECONDS * n) return null;
  if (end !== void 0 && end - time < MIN_BEAT_SECONDS * m) return null;
  const old = beats[next];
  const inside = Array.from({ length: n - 1 }, (_, k) => {
    const fraction = old === void 0 ? (k + 1) / n : (beats[first + 1 + k] - start) / (old - start);
    return round3(start + (time - start) * fraction);
  });
  const after = old === void 0 ? [] : beats.slice(next + 1, next + m).map((b) => round3(end === void 0 ? b + time - old : time + (b - old) * (end - time) / (end - old)));
  return [...beats.slice(0, first + 1), ...inside, round3(time), ...after, ...beats.slice(next + m)];
}
function startMeasureAt(measure, time, grid) {
  if (measure > 0) return startNextMeasureAt(measure - 1, time, grid);
  const { beats } = grid;
  const n = beatsInMeasure(0, grid);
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

// src/chart/chords.ts
function distribute(names, beatsPerMeasure2) {
  const k = names.length;
  if (k <= beatsPerMeasure2) return names.map((name, j) => ({ beat: Math.round(j * beatsPerMeasure2 / k), name }));
  const whole = Math.max(0, 2 * beatsPerMeasure2 - k);
  const slots = Array.from({ length: beatsPerMeasure2 }, (_, b) => b < whole ? [b] : [b, b + 0.5]).flat();
  return slots.map((beat, i) => ({
    beat,
    name: i === slots.length - 1 ? names.slice(i).join(" ") : names[i]
  }));
}
function setEnding(endings, measure, number) {
  const others = endings.filter((e) => e.measure !== measure);
  return number === null ? others : [...others, { measure, number }].sort((a, b) => a.measure - b.measure);
}
function partsFromSong(song, form, startMeasure, measureCount2) {
  const labels = form.length > 0 ? form : song.parts.map((p) => p.label);
  const parts = [];
  const warnings = [];
  const seen = /* @__PURE__ */ new Map();
  let measure = startMeasure;
  for (const label of labels) {
    const occurrence = (seen.get(label) ?? 0) + 1;
    seen.set(label, occurrence);
    const templates = song.parts.filter((p) => p.label === label);
    if (templates.length === 0) {
      warnings.push(`A cifra não tem parte ${label}: as partes a partir dela não foram posicionadas.`);
      break;
    }
    if (measure >= measureCount2) {
      warnings.push(
        `A forma passa do último compasso marcado (${measureCount2}): as partes a partir de ${label} ficaram de fora.`
      );
      break;
    }
    parts.push({ label, startMeasure: measure });
    measure += (templates[occurrence - 1] ?? templates[0]).measures.length;
  }
  return { parts, warnings };
}
function songParts(song) {
  const seen = /* @__PURE__ */ new Map();
  const known = /* @__PURE__ */ new Set();
  const result = [];
  song.parts.forEach((part, index) => {
    const occurrence = (seen.get(part.label) ?? 0) + 1;
    seen.set(part.label, occurrence);
    const key = JSON.stringify([part.label, part.measures.map((m) => [m.chords, m.ending ?? null])]);
    if (known.has(key)) return;
    known.add(key);
    result.push({
      index,
      name: occurrence > 1 ? `${part.label} (${occurrence}ª)` : part.label,
      length: part.measures.length,
      endings: [...new Set(part.measures.flatMap((m) => m.ending ?? []))]
    });
  });
  return result;
}
function nextFreeMeasure(chart) {
  const ends = chart.parts.map((p) => p.length === void 0 ? 0 : p.startMeasure + p.length);
  return Math.max(0, ...ends, ...chart.chords.map((c) => c.measure + 1));
}
function parseForm(text) {
  const trimmed = text.trim();
  if (trimmed === "") return [];
  if (/^[A-Z]+$/.test(trimmed)) return trimmed.split("");
  return trimmed.split(/[\s,;>→-]+/).filter(Boolean);
}

// src/chart/export.ts
function exportedContent(document2) {
  const { version: _version, ...rest } = document2;
  const songs = document2.songs.map(({ completed: _completed, ...song }) => song);
  return JSON.stringify({ ...rest, songs });
}
function nextExport(document2, last) {
  if (last && last.content === exportedContent(document2)) return { version: last.version, unchanged: true };
  return { version: Math.max(document2.version, last?.version ?? 0) + 1, unchanged: false };
}
function exportFileName({ songs, videoId, version }) {
  return `${slug(songs[0]?.title ?? "")}.${videoId}${version > 1 ? `.v${version}` : ""}.chart.json`;
}
function slug(text) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "video";
}

// src/chart/parts.ts
function partSpans(parts, measureCount2) {
  const sorted = [...parts].sort((a, b) => a.startMeasure - b.startMeasure);
  const seen = /* @__PURE__ */ new Map();
  return sorted.map((part, i) => {
    const occurrence = (seen.get(part.label) ?? 0) + 1;
    seen.set(part.label, occurrence);
    const limit = sorted[i + 1]?.startMeasure ?? Math.max(measureCount2, part.startMeasure);
    return {
      label: part.label,
      start: part.startMeasure,
      end: part.length === void 0 ? limit : Math.min(limit, part.startMeasure + part.length),
      occurrence
    };
  });
}
function spanName(span) {
  return span.occurrence > 1 ? `${span.label} (${span.occurrence}ª)` : span.label;
}

// src/reading/lines.ts
var sameMarks = (a, b) => a.length === b.length && a.every((x, k) => x.beat === b[k].beat && x.name === b[k].name);
function readingLines(song, { byPart = true } = {}) {
  const grid = gridOf(song);
  const count = measureCount(grid);
  const parts = byPart ? partSpans(song.parts, count) : [];
  const marks = tempoMarks(Array.from({ length: count }, (_, m) => bpmOfMeasures(m, m, grid)));
  const free = new Set(song.freeMeasures);
  const changes = new Set(song.meterChanges.map((c) => c.measure));
  const endingAt = (m) => song.endings.find((e) => e.measure === m)?.number ?? 0;
  const marksOf = (m) => song.chords.filter((c) => c.measure === m).sort((a, b) => a.beat - b.beat).map(({ beat, name }) => ({ beat, name }));
  const lineOf = (m) => {
    if (!byPart) {
      const meter = meterAt(song, m);
      let from = m;
      while (from > 0 && meterAt(song, from - 1) === meter) from--;
      return { key: `r${from}`, label: meter, part: null };
    }
    const before = parts.filter((p) => p.start <= m).at(-1);
    if (before && m < before.end) return { key: `p${before.start}`, label: spanName(before), part: before.label };
    return { key: `-${before?.start ?? -1}`, label: "—", part: null };
  };
  const changesAfter = (m) => parts.some((p) => p.start === m + 1 || p.end === m + 1);
  const lines = [];
  for (let m = 0; m < count; m++) {
    const line = lineOf(m);
    const first = lines.at(-1)?.key !== line.key;
    if (first) lines.push({ ...line, bars: [] });
    const here = marksOf(m);
    const beats = beatsInMeasure(m, grid);
    const showMeter = m === 0 || changes.has(m) || free.has(m) || free.has(m - 1);
    const ending = endingAt(m);
    lines.at(-1).bars.push({
      index: m,
      start: timeOfMeasure2(m, grid) ?? 0,
      chords: here.map((mark) => mark.name).join(" "),
      bpm: marks[m] ?? null,
      meter: !showMeter ? null : free.has(m) ? "livre" : meterAt(song, m),
      ending,
      endingStart: ending > 0 && endingAt(m - 1) !== ending,
      beats,
      marks: here,
      barline: m === count - 1 ? "final" : changesAfter(m) ? "double" : null,
      repeat: !first && here.length > 0 && beats === beatsInMeasure(m - 1, grid) && sameMarks(here, marksOf(m - 1))
    });
  }
  return lines.map(({ key: _key, ...line }) => line);
}

// src/reading/compact.ts
var MIN_SHARED = 0.5;
var sameBar = (a, b) => a.beats === b.beats && a.marks.length === b.marks.length && a.marks.every((mark, k) => mark.beat === b.marks[k].beat && mark.name === b.marks[k].name);
var startsWith = (b, a) => a.length <= b.length && a.every((bar, k) => sameBar(bar, b[k]));
function fullLines(lines) {
  return lines.map((line) => ({ ...line, bars: line.bars.map((bar) => ({ ...bar, indices: [bar.index] })) }));
}
function foldRepeat(bars) {
  const length = bars.length;
  if (length < 4 || length % 2 !== 0) return null;
  const half = length / 2;
  let shared = 0;
  while (shared < half && sameBar(bars[shared], bars[half + shared])) shared++;
  if (shared < Math.ceil(half * MIN_SHARED)) return null;
  const plain = (bar) => ({ ...bar, ending: 0, endingStart: false, barline: null, repeatStart: false, repeatEnd: false });
  const both = bars.slice(0, shared).map((bar, k) => ({ ...plain(bar), indices: [bar.index, bars[half + k].index] }));
  const casa = (list, number) => list.map((bar, k) => ({ ...plain(bar), indices: [bar.index], ending: number, endingStart: k === 0 }));
  const first = casa(bars.slice(shared, half), 1);
  const second = casa(bars.slice(half + shared), 2);
  const shown = [...both, ...first, ...second];
  shown[0].repeatStart = true;
  shown[shared + first.length - 1].repeatEnd = true;
  shown.at(-1).barline = bars.at(-1).barline;
  return shown;
}
function withRepeats(bars) {
  return bars.map((bar, k) => ({ ...bar, repeat: k > 0 && !bar.endingStart && bar.marks.length > 0 && sameBar(bar, bars[k - 1]) }));
}
function compactLines(lines) {
  const shown = [];
  const written = [];
  for (const line of lines) {
    const same = line.part !== null ? written.find((other) => other.line.part === line.part && startsWith(other.line.bars, line.bars)) : void 0;
    if (same) {
      const bars2 = line.bars.map((bar) => bar.index);
      const of = same.line.bars.slice(0, bars2.length).map((bar) => bar.index);
      shown.push({ label: line.label, part: line.part, bars: [], ref: { line: same.at, label: same.line.label, bars: bars2, of, partial: bars2.length < same.line.bars.length } });
      continue;
    }
    const folded = foldRepeat(line.bars);
    const bars = folded ?? line.bars.map((bar) => ({ ...bar, indices: [bar.index] }));
    written.push({ line, at: shown.length });
    shown.push({ ...line, bars: withRepeats(bars), repeated: folded !== null });
  }
  return shown;
}
function formOf(shown) {
  return shown.filter((line) => line.part !== null).map((line) => line.repeated ? `‖: ${line.part} :‖` : line.part).join(" ");
}

// src/reading/slots.ts
var SLOT_PX = 40;
var MIN_MEASURE_PX = 88;
var MAX_MEASURE_PX = 220;
var CHAR_PX = 10;
var SLOT_PADDING_PX = 14;
function slotsOf(beats, chords) {
  const step = chords.some((c) => !Number.isInteger(c.beat)) ? 0.5 : 1;
  return Array.from({ length: Math.round(beats / step) }, (_, k) => {
    const beat = k * step;
    return { beat, name: chords.find((c) => c.beat === beat)?.name ?? "" };
  });
}
function measureWidth(slotLists, slotPx = 0) {
  const slotWidth = ({ name }) => name ? Math.max(SLOT_PX, slotPx, name.length * CHAR_PX + SLOT_PADDING_PX) : SLOT_PX;
  const needed = slotLists.map((slots) => slots.length * Math.max(SLOT_PX, ...slots.map(slotWidth)));
  return Math.min(Math.max(MAX_MEASURE_PX, slotPx * 2), Math.max(MIN_MEASURE_PX, ...needed));
}

// src/reading/dom.ts
function el(tag, className, text, parent) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== void 0) node.textContent = text;
  parent?.append(node);
  return node;
}
var KNOWN_PARTS = /* @__PURE__ */ new Set(["A", "B", "C", "D", "E", "Intro", "Coda"]);
function partKey(label) {
  return label !== null && KNOWN_PARTS.has(label) ? label : "other";
}
function signature(meter, className, parent) {
  const box = el("span", meter === "livre" ? `${className} ${className}--free` : className, void 0, parent);
  if (meter === "livre") box.textContent = "livre";
  else for (const number of meter.split("/")) el("span", "", number, box);
}

// src/reading/chord.ts
var musical = (accidental) => accidental === "b" || accidental === "♭" ? "♭" : accidental === "" ? "" : "♯";
function chordParts(name) {
  const match = name.trim().match(/^([A-G])([#b♯♭]?)(\S*?)(?:\/([A-G])([#b♯♭]?))?$/);
  if (!match) return null;
  const [, root, accidental, quality, bassRoot, bassAccidental] = match;
  return {
    root,
    accidental: musical(accidental),
    // Na extensão, b e # antes de um número são bemol e sustenido: 7(b9) → 7(♭9), #11 → ♯11.
    quality: quality.replace(/b(?=\d)/g, "♭").replace(/#(?=\d)/g, "♯"),
    bass: bassRoot ? `${bassRoot}${musical(bassAccidental ?? "")}` : ""
  };
}
function chordNode(name, className = "") {
  const parts = chordParts(name);
  const node = el("span", `cby-chord ${className}`.trim());
  node.setAttribute("aria-label", name);
  if (!parts) {
    node.classList.add("cby-chord--text");
    node.textContent = name;
    return node;
  }
  el("span", "cby-chord__root", parts.root, node).setAttribute("aria-hidden", "true");
  if (parts.accidental || parts.quality) {
    const floors = parts.accidental && parts.quality ? "two" : parts.accidental ? "upper" : "lower";
    const column = el("span", `cby-chord__col cby-chord__col--${floors}`, void 0, node);
    column.setAttribute("aria-hidden", "true");
    if (parts.accidental) el("span", "cby-chord__acc", parts.accidental, column);
    if (parts.quality) qualityNode(parts.quality, column);
  }
  if (parts.bass) el("span", "cby-chord__bass", `/${parts.bass}`, node).setAttribute("aria-hidden", "true");
  return node;
}
function qualityNode(quality, parent) {
  const node = el("span", "cby-chord__quality", void 0, parent);
  const diminished = /^[°º]/.test(quality);
  if (diminished) el("span", "cby-chord__dim", void 0, node);
  node.append(diminished ? quality.slice(1) : quality);
}

// src/reading/sheet.ts
var REVEAL_MARGIN_PX = 40;
var ReadingSheet = class {
  /** `element`: onde desenhar (um novo, se não vier); ganha as classes da grade. */
  constructor(onMeasure, element = document.createElement("div")) {
    this.element = element;
    element.classList.add("cby-reading", "cby-sheet");
    this.element.addEventListener("click", (event) => {
      const target = event.target.closest("[data-measures]");
      if (!target) return;
      const at = this.current ?? 0;
      const measures = target.dataset.measures.split(" ").map(Number);
      onMeasure(measures.reduce((best, m) => Math.abs(m - at) < Math.abs(best - at) ? m : best));
    });
  }
  places = /* @__PURE__ */ new Map();
  current = null;
  draw(lines, compact) {
    this.places = /* @__PURE__ */ new Map();
    this.current = null;
    const shown = compact ? compactLines(lines) : fullLines(lines);
    const form = formOf(shown);
    const rows = shown.map((line) => line.ref ? this.refRow(line) : this.barRow(line));
    this.element.replaceChildren(...compact && form ? [el("p", "cby-sheet__form", `Forma: ${form}`)] : [], ...rows);
  }
  barRow(line) {
    const row = el("div", "cby-row");
    row.dataset.part = partKey(line.part);
    el("span", "cby-row__label", line.label, row).title = line.label;
    const bars = el("div", "cby-row__bars", void 0, row);
    for (const bar of line.bars) {
      const cell = barNode(bar);
      bars.append(cell);
      for (const m of bar.indices) this.places.set(m, { cell, row: null });
    }
    return row;
  }
  /** "A — como acima": a vez de uma parte já escrita; acende junto com os compassos de lá. */
  refRow(line) {
    const ref = line.ref;
    const row = el("div", "cby-row cby-row--ref");
    row.dataset.part = partKey(line.part);
    el("span", "cby-row__label", line.label, row);
    const first = ref.bars[0];
    const until = ref.partial ? `, até o compasso ${ref.of.at(-1) + 1}` : "";
    const link = el("button", "cby-row__ref", `como o ${ref.label} acima${until} · compassos ${first + 1}–${ref.bars.at(-1) + 1}`, row);
    link.type = "button";
    link.dataset.measures = String(first);
    ref.bars.forEach((m, k) => this.places.set(m, { cell: this.places.get(ref.of[k])?.cell ?? null, row }));
    return row;
  }
  /** A cada quadro, com o compasso da agulha (null fora dos compassos). */
  follow(measure) {
    if (measure === this.current) return;
    this.light(this.current, false);
    this.light(measure, true);
    this.current = measure;
    const place = measure === null ? void 0 : this.places.get(measure);
    const shown = place?.cell ?? place?.row;
    if (shown && this.element.offsetParent !== null) this.reveal(shown);
  }
  /** Acende ou apaga; aceso, o número embaixo é o do compasso de verdade. */
  light(measure, on) {
    const place = measure === null ? void 0 : this.places.get(measure);
    if (!place) return;
    place.row?.classList.toggle("cby-row--current", on);
    const { cell } = place;
    if (!cell) return;
    cell.classList.toggle("cby-cell--current", on);
    const number = cell.querySelector(".cby-cell__num");
    if (number) number.textContent = String((on ? measure : Number(cell.dataset.measures.split(" ")[0])) + 1);
  }
  /** Rola a grade (só ela, não a página) para o compasso aceso não ficar escondido. */
  reveal(node) {
    const box = this.element.getBoundingClientRect();
    const { top, bottom } = node.getBoundingClientRect();
    if (top >= box.top && bottom <= box.bottom) return;
    this.element.scrollTo({ top: this.element.scrollTop + top - box.top - REVEAL_MARGIN_PX, behavior: "smooth" });
  }
};
function barNode(bar) {
  const cell = el("button", "cby-cell");
  cell.type = "button";
  cell.dataset.measures = bar.indices.join(" ");
  if (bar.ending) el("span", bar.endingStart ? "cby-cell__bracket cby-cell__bracket--start" : "cby-cell__bracket", void 0, cell);
  if (bar.repeatStart) cell.classList.add("cby-cell--repeat-start");
  if (bar.repeatEnd) cell.classList.add("cby-cell--repeat-end");
  if (bar.barline && !bar.repeatEnd) cell.classList.add(`cby-cell--${bar.barline}`);
  if (bar.meter) signature(bar.meter, "cby-cell__meter", cell);
  const body = el("span", "cby-cell__body", void 0, cell);
  el("strong", "cby-cell__ending", bar.endingStart ? `${bar.ending}.` : "", body);
  const chords = el("span", bar.chords ? "cby-cell__chords" : "cby-cell__chords cby-cell__chords--empty", bar.chords ? "" : "·", body);
  if (bar.repeat) {
    chords.classList.add("cby-cell__chords--repeat");
    chords.textContent = "%";
  } else {
    const slots = bar.chords ? slotsOf(bar.beats, bar.marks) : [];
    for (const { name } of slots) chords.append(name ? chordNode(name, "cby-cell__chord") : el("span", "cby-cell__chord", ""));
    if (slots.filter((slot) => slot.name).length > 1) chords.classList.add("cby-cell__chords--many");
  }
  const foot = el("span", "cby-cell__foot", void 0, body);
  el("span", "cby-cell__bpm", bar.bpm ? `♩ ${bar.bpm}` : "", foot);
  el("span", "cby-cell__num", String(bar.index + 1), foot);
  const numbers = bar.indices.map((m) => m + 1).join(" e ");
  const what = [`Compasso ${numbers}`, bar.meter, bar.ending ? `casa ${bar.ending}` : ""].filter(Boolean).join(", ");
  cell.title = bar.chords ? `${what}: ${bar.chords}` : what;
  cell.setAttribute("aria-label", `${cell.title}. Ir para este compasso.`);
  return cell;
}

// src/reading/strip.ts
var NEEDLE_AT = 0.3;
var MIN_LEAD_PX = 120;
var ReadingStrip = class {
  /** `element`: onde desenhar (um novo, se não vier); ganha as classes da faixa. */
  constructor(element = document.createElement("div")) {
    this.element = element;
    element.classList.add("cby-reading", "cby-lin");
    this.track = el("div", "cby-lin__track", void 0, element);
    this.parts = el("div", "cby-lin__parts", void 0, this.track);
    this.measures = el("div", "cby-lin__measures", void 0, this.track);
    this.needle = el("span", "cby-lin__needle", void 0, this.track);
    this.needle.hidden = true;
    element.addEventListener("scroll", () => this.scroll = Math.round(element.scrollLeft), { passive: true });
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(([entry]) => {
        this.view = entry.contentRect.width;
        this.layout();
      }).observe(element);
    }
  }
  track;
  parts;
  measures;
  needle;
  bars = [];
  cells = [];
  slotNodes = [];
  width = 0;
  lead = 0;
  /** A largura visível e a rolagem, guardadas para não medir a cada quadro. */
  view = 0;
  scroll = 0;
  /** Quanto a faixa está deslocada (transform) além da rolagem de verdade, enquanto segue o vídeo. */
  shift = 0;
  offset = null;
  lit = { measure: null, slot: null };
  /** Os compassos desenhados, na ordem (o índice é o do compasso). */
  get shown() {
    return this.bars;
  }
  /**
   * Desenha a música (`lines` de readingLines). `drawingOf(nome)`: o desenho de um acorde, ou null;
   * sem ele, só os nomes. Devolve se algum acorde ganhou desenho (a faixa fica mais alta).
   */
  draw(lines, drawingOf) {
    this.bars = lines.flatMap(
      (line) => line.bars.map((bar, k) => ({ ...bar, part: line.part, partStart: k === 0 && line.part !== null, slots: slotsOf(bar.beats, bar.marks) }))
    );
    const drawings = /* @__PURE__ */ new Map();
    for (const name of new Set(this.bars.flatMap((bar) => bar.marks.map((mark) => mark.name)))) {
      const drawing = drawingOf?.(name);
      if (drawing) drawings.set(name, drawing);
    }
    const widest = Math.max(0, ...[...drawings.values()].map((d) => d.width));
    this.width = measureWidth(
      this.bars.map((bar) => bar.slots),
      widest
    );
    this.element.classList.toggle("cby-lin--diagrams", drawings.size > 0);
    this.parts.replaceChildren(...lines.filter((line) => line.part !== null).map((line) => this.band(line)));
    this.drawMeasures(drawings);
    this.lead = -1;
    this.view = this.element.clientWidth;
    this.scroll = Math.round(this.element.scrollLeft);
    this.shiftBy(0);
    this.layout();
    this.offset = null;
    this.lit = { measure: null, slot: null };
    return drawings.size > 0;
  }
  band({ label, part, bars }) {
    const first = bars[0].index;
    const last = bars.at(-1).index;
    const band = el("button", "cby-band");
    band.type = "button";
    band.dataset.part = partKey(part);
    band.dataset.start = String(first);
    Object.assign(band.style, { left: `${first * this.width}px`, width: `${(last - first + 1) * this.width - 2}px` });
    el("strong", "", label, band);
    el("span", "cby-band__range", last > first ? `${first + 1}–${last + 1}` : `${first + 1}`, band);
    band.setAttribute("aria-label", `Parte ${label}, compassos ${first + 1} a ${last + 1}`);
    return band;
  }
  drawMeasures(drawings) {
    let previous = null;
    this.slotNodes = [];
    this.cells = this.bars.map((bar, k) => {
      if (bar.partStart) previous = null;
      const cell = el("button", "cby-m");
      cell.type = "button";
      cell.dataset.index = String(bar.index);
      cell.dataset.part = partKey(bar.part);
      cell.style.left = `${k * this.width}px`;
      if (bar.part !== null) cell.classList.add("cby-m--in-part");
      if (bar.partStart) cell.classList.add("cby-m--part-start");
      if (bar.barline) cell.classList.add(`cby-m--${bar.barline}`);
      if (bar.ending) cell.classList.add("cby-m--ending");
      const head = el("span", "cby-m__head", void 0, cell);
      el("span", "cby-m__num", String(bar.index + 1), head);
      if (bar.endingStart) el("strong", "cby-m__ending", `${bar.ending}.`, head);
      if (bar.bpm) el("span", "cby-m__bpm", `♩ ${bar.bpm}`, head);
      const body = el("span", "cby-m__body", void 0, cell);
      if (bar.meter) signature(bar.meter, "cby-m__sig", body);
      const row = el("span", bar.slots[1]?.beat === 0.5 ? "cby-m__slots cby-m__slots--eighths" : "cby-m__slots", void 0, body);
      this.slotNodes.push(
        bar.slots.map((slot) => {
          const node = slotNode(slot, slot.name && slot.name !== previous ? drawings.get(slot.name)?.node : void 0);
          if (slot.name) previous = slot.name;
          row.append(node);
          return node;
        })
      );
      cell.setAttribute("aria-label", `Compasso ${bar.index + 1}${bar.ending ? `, casa ${bar.ending}` : ""}: ${bar.chords || "sem acorde"}`);
      return cell;
    });
    this.element.style.setProperty("--cby-m-width", `${this.width}px`);
    this.measures.replaceChildren(...this.cells);
  }
  /** O espaço antes do compasso 1 e a largura da faixa, pela largura visível (que muda ao mostrar). */
  layout() {
    const { view } = this;
    if (view === 0) return;
    const lead = Math.max(MIN_LEAD_PX, Math.round(view * NEEDLE_AT));
    if (lead === this.lead) return;
    this.lead = lead;
    this.element.style.setProperty("--cby-lead", `${lead}px`);
    this.track.style.width = `${lead + this.bars.length * this.width + view * (1 - NEEDLE_AT)}px`;
  }
  /** O compasso desenhado com o índice `index`. */
  cell(index) {
    return this.cells[index];
  }
  /** A casa do tempo `beat` do compasso `index`. */
  slotAt(index, beat) {
    const k = this.bars[index]?.slots.findIndex((slot) => slot.beat === beat) ?? -1;
    return this.slotNodes[index]?.[k];
  }
  /** O compasso sob a posição `clientX` da tela (o primeiro, antes dele); null sem compassos. */
  indexAtX(clientX) {
    if (this.bars.length === 0) return null;
    const x = clientX - this.measures.getBoundingClientRect().left;
    return Math.min(this.bars.length - 1, Math.max(0, Math.floor(x / this.width)));
  }
  /**
   * A cada quadro: `offset` é a posição contínua em compassos (null fora deles). `keepInView`: a
   * faixa rola para a agulha ficar a 30% (seguindo o vídeo); sem ele, só se a agulha mudou de lugar e
   * saiu da vista (quem usa pode rolar à mão com o vídeo parado).
   */
  follow(offset, keepInView) {
    if (this.bars.length === 0) return;
    if (this.lead < 0) {
      this.view = this.element.clientWidth;
      this.layout();
      if (this.lead < 0) return;
    }
    const measure = offset === null ? null : Math.min(this.bars.length - 1, Math.floor(offset));
    const outside = measure === null || measure < 0;
    if (this.needle.hidden !== outside) this.needle.hidden = outside;
    if (outside) {
      this.light(null, null);
      return;
    }
    const x = this.lead + offset * this.width;
    this.needle.style.transform = `translateX(${x}px)`;
    const { view } = this;
    const target = Math.max(0, x - view * NEEDLE_AT);
    const moved = offset !== this.offset;
    this.offset = offset;
    if (keepInView) {
      this.shiftBy(target - this.scroll);
    } else {
      if (this.shift !== 0) this.scrollTo(Math.round(this.scroll + this.shift));
      if (moved && (x < this.scroll || x > this.scroll + view)) this.scrollTo(Math.round(target));
    }
    const slots = this.slotNodes[measure];
    this.light(measure, Math.min(slots.length - 1, Math.max(0, Math.floor((offset - measure) * slots.length))));
  }
  /** Rola de verdade (sem deslocamento), só quando muda de pixel. */
  scrollTo(left) {
    this.shiftBy(0);
    const target = Math.max(0, left);
    if (target === this.scroll) return;
    this.scroll = target;
    this.element.scrollLeft = target;
  }
  shiftBy(shift) {
    if (shift === this.shift) return;
    this.shift = shift;
    this.track.style.transform = shift === 0 ? "" : `translateX(${-shift}px)`;
  }
  light(measure, slot) {
    if (measure === this.lit.measure && slot === this.lit.slot) return;
    this.toggleLit(false);
    this.lit = { measure, slot };
    this.toggleLit(true);
  }
  toggleLit(on) {
    const { measure, slot } = this.lit;
    if (measure === null) return;
    this.cells[measure]?.classList.toggle("cby-m--current", on);
    if (slot !== null) this.slotNodes[measure]?.[slot]?.classList.toggle("cby-m__slot--now", on);
  }
};
function slotNode({ beat, name }, drawing) {
  const node = el("span", name ? "cby-m__slot" : "cby-m__slot cby-m__slot--empty");
  node.dataset.beat = String(beat);
  if (name) node.append(chordNode(name, "cby-m__chord"));
  else el("span", "cby-m__chord", "·", node);
  if (drawing) node.append(drawing.cloneNode(true));
  if (name) node.title = name;
  return node;
}
export {
  CHART_SCHEMA_VERSION,
  ReadingSheet,
  ReadingStrip,
  TIME_SIGNATURES,
  beatKind,
  beatsInMeasure,
  beatsPerMeasure,
  bpmOfMeasures,
  chartOf,
  cleanModelBeats,
  compactLines,
  creditText,
  decodeFloats,
  distribute,
  doubtfulMeasures,
  downbeatIndex,
  emptyDocument,
  emptySong,
  exportFileName,
  exportedContent,
  fitMeter,
  fitRange,
  foldRepeat,
  formOf,
  fullLines,
  gridOf,
  hasFixedMeter,
  irregularBeats,
  measureCount,
  measureWidth,
  meterAt,
  nextExport,
  nextFreeMeasure,
  normalizeKey,
  parseChart,
  parseForm,
  parseSong,
  partSpans,
  partsFromSong,
  positionInGrid,
  readingLines,
  regionsOf,
  repairRange,
  setEnding,
  shiftAnalysis,
  slotsOf,
  songAt,
  songParts,
  spanName,
  startMeasureAt,
  tempoMarks,
  timeOfMeasure2 as timeOfMeasure,
  uncertainMeasures,
  withChart,
  withReviser,
  withoutMeasures
};
