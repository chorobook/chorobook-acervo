// Gerado pela extensão (npm run acervo:schema). Não edite à mão.

// src/beats/messages.ts
function decodeFloats(text2) {
  const binary = atob(text2);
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
var CHART_SCHEMA_VERSION = 3;
var STAGES = ["tempo", "chart", "review"];
var TIME_SIGNATURES = ["2/4", "3/4", "4/4"];
var NO_CHORD = "N.C.";
var MARK_TYPES = ["breque"];
var TRACK_INSTRUMENTS = { guitar_7: 7, guitar_6: 6, cavaquinho: 4 };
function emptySong(title = "", timeSignature = "2/4") {
  return {
    title,
    composers: [],
    performers: [],
    arrangers: [],
    source: "",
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
    marks: [],
    endings: [],
    tracks: [],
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
function normalizeKey(text2) {
  const key = text2.trim().replace("♭", "b").replace("♯", "#");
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
  const key = (text2) => text2.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  const seen = /* @__PURE__ */ new Set([key(transcriber)]);
  const out = [];
  for (const raw of [...revisers, ...name === null ? [] : [name]]) {
    const text2 = raw.trim().replace(/\s+/g, " ");
    if (text2 === "" || seen.has(key(text2))) continue;
    seen.add(key(text2));
    out.push(text2);
  }
  return out;
}
function listText(list) {
  return list.length < 2 ? list[0] ?? "" : `${list.slice(0, -1).join(", ")} e ${list.at(-1)}`;
}
function performersText(performers) {
  return listText(performers.map(({ name, instrument }) => instrument ? `${name} (${instrument})` : name));
}
function chordsFor(song, instrument) {
  const track = song.tracks.find((item) => item.instrument === instrument);
  if (!track) return song.chords;
  const at = (measure, beat) => `${measure}:${beat}`;
  const changes = new Map(track.chords.map((chord) => [at(chord.measure, chord.beat), chord]));
  const merged = song.chords.map((chord) => {
    const change = changes.get(at(chord.measure, chord.beat));
    if (!change) return chord;
    changes.delete(at(chord.measure, chord.beat));
    return { ...chord, ...change.name !== void 0 && { name: change.name }, ...change.shape !== void 0 && { shape: change.shape } };
  });
  for (const change of changes.values()) {
    if (change.name !== void 0) merged.push({ measure: change.measure, beat: change.beat, name: change.name, ...change.shape !== void 0 && { shape: change.shape } });
  }
  return merged.sort((a, b) => a.measure - b.measure || a.beat - b.beat);
}
function creditText({ transcriber, revisers }) {
  const names = listText;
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
  const performersData = data.performers ?? [];
  if (!Array.isArray(performersData)) return fail('"performers" deve ser uma lista.');
  const performers = performersData.map((p, i) => {
    if (!isObject(p) || typeof p.name !== "string" || p.name.trim() === "") return fail(`Intérprete ${i + 1} inválido: precisa de "name".`);
    if (p.instrument === void 0) return { name: p.name.trim() };
    if (typeof p.instrument !== "string" || p.instrument.trim() === "") return fail(`Intérprete ${i + 1} inválido: "instrument" deve ser texto.`);
    return { name: p.name.trim(), instrument: p.instrument.trim() };
  });
  const arrangersData = data.arrangers ?? [];
  if (!Array.isArray(arrangersData) || !arrangersData.every((name) => typeof name === "string" && name.trim() !== "")) {
    return fail('"arrangers" deve ser uma lista de nomes.');
  }
  const arrangers = [...new Set(arrangersData.map((name) => name.trim()))];
  const source = data.source ?? "";
  if (typeof source !== "string") return fail('"source" deve ser texto.');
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
  const marks = parseMarks(data.marks ?? [], fail);
  const endingsData = data.endings ?? [];
  if (!Array.isArray(endingsData)) return fail('"endings" deve ser uma lista.');
  const endings = endingsData.map((e, i) => {
    if (!isObject(e) || !isNonNegativeInteger(e.measure) || !isNonNegativeInteger(e.number) || e.number === 0) {
      return fail(`Casa ${i + 1} inválida: precisa de "measure" e "number" (1, 2...).`);
    }
    return { measure: e.measure, number: e.number };
  });
  const tracks = parseTracks(data.tracks ?? [], fail);
  const completed = data.completed ?? [];
  if (!Array.isArray(completed) || !completed.every((c) => STAGES.includes(c))) {
    return fail(`"completed" deve listar etapas (${STAGES.join(", ")}).`);
  }
  return {
    title,
    composers,
    performers,
    arrangers,
    source: source.trim(),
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
    marks,
    endings,
    tracks,
    completed
  };
}
function parseMarks(data, fail) {
  if (!Array.isArray(data)) return fail('"marks" deve ser uma lista.');
  const marks = data.map((m, i) => {
    const where = `Marca ${i + 1} inválida: `;
    if (!isObject(m) || !isNonNegativeInteger(m.measure) || !isHalfBeat(m.beat)) return fail(`${where}precisa de "measure" e "beat".`);
    if (!MARK_TYPES.includes(m.type)) return fail(`${where}"type" deve ser um de ${MARK_TYPES.join(", ")}.`);
    if (!isHalfBeat(m.beats) || m.beats === 0) return fail(`${where}"beats" deve ser um número de tempos maior que 0.`);
    return { measure: m.measure, beat: m.beat, type: m.type, beats: m.beats };
  });
  marks.sort((a, b) => a.measure - b.measure || a.beat - b.beat);
  for (let i = 1; i < marks.length; i++) {
    if (marks[i].measure === marks[i - 1].measure && marks[i].beat === marks[i - 1].beat) fail("Duas marcas no mesmo tempo.");
  }
  return marks;
}
function parseTracks(data, fail) {
  if (!Array.isArray(data)) return fail('"tracks" deve ser uma lista.');
  const seen = /* @__PURE__ */ new Set();
  return data.map((t, i) => {
    const where = `Linha ${i + 1}: `;
    if (!isObject(t) || typeof t.instrument !== "string" || !Object.hasOwn(TRACK_INSTRUMENTS, t.instrument)) {
      return fail(`${where}"instrument" deve ser um de ${Object.keys(TRACK_INSTRUMENTS).join(", ")}.`);
    }
    const instrument = t.instrument;
    if (seen.has(instrument)) return fail(`${where}já há uma linha de ${instrument}.`);
    seen.add(instrument);
    if (!Array.isArray(t.chords)) return fail(`${where}"chords" deve ser uma lista.`);
    const points = /* @__PURE__ */ new Set();
    const chords = t.chords.map((c, j) => {
      const what = `${where}ponto ${j + 1} `;
      if (!isObject(c) || !isNonNegativeInteger(c.measure) || !isHalfBeat(c.beat)) return fail(`${what}inválido: precisa de "measure" e "beat".`);
      if (c.name === void 0 && c.shape === void 0) return fail(`${what}inválido: precisa de "name", "shape" ou dos dois.`);
      if (c.name !== void 0 && (typeof c.name !== "string" || c.name.trim() === "")) return fail(`${what}inválido: "name" deve ser texto.`);
      if (c.shape !== void 0 && !isShape(c.shape, TRACK_INSTRUMENTS[instrument])) {
        return fail(`${what}inválido: "shape" deve ter a casa de cada uma das ${TRACK_INSTRUMENTS[instrument]} cordas, como "x02020".`);
      }
      const point = `${c.measure}:${c.beat}`;
      if (points.has(point)) return fail(`${what}repete o compasso ${c.measure}, tempo ${c.beat}.`);
      points.add(point);
      return { measure: c.measure, beat: c.beat, ...c.name !== void 0 && { name: c.name.trim() }, ...c.shape !== void 0 && { shape: c.shape } };
    });
    return { instrument, chords: chords.sort((a, b) => a.measure - b.measure || a.beat - b.beat) };
  });
}
function isShape(value, strings) {
  if (typeof value !== "string") return false;
  const [frets, fingers, ...rest] = value.split(" ");
  if (rest.length > 0 || frets === void 0 || frets.length !== strings || !/^[0-9a-vx]+$/.test(frets)) return false;
  return fingers === void 0 || fingers.length === strings && /^[0-4]+$/.test(fingers);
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
function parseForm(text2) {
  const trimmed = text2.trim();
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
function slug(text2) {
  return text2.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "video";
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
function spanIndexAt(measure, spans) {
  for (let i = spans.length - 1; i >= 0; i--) {
    const span = spans[i];
    if (span.start <= measure) return measure < span.end ? i : -1;
  }
  return -1;
}
function spanName(span) {
  return span.occurrence > 1 ? `${span.label} (${span.occurrence}ª)` : span.label;
}

// src/reading/rests.ts
var RESTS = [
  [1, "𝄻"],
  [1 / 2, "𝄼"],
  [1 / 4, "𝄽"],
  [1 / 8, "𝄾"],
  [1 / 16, "𝄿"]
];
var EPSILON = 1e-6;
function restText(beats, unit, wholeMeasure = false) {
  if (wholeMeasure) return RESTS[0][1];
  let left = beats / unit;
  const dotted = RESTS.find(([value]) => Math.abs(left - value * 1.5) < EPSILON);
  if (dotted) return `${dotted[1]}.`;
  let text2 = "";
  for (const [value, symbol] of RESTS) {
    while (left >= value - EPSILON) {
      text2 += symbol;
      left -= value;
    }
  }
  return text2 || RESTS.at(-1)[1];
}

// src/reading/lines.ts
var unitOf = (meter) => {
  const unit = Number(meter.split("/")[1]);
  return Number.isInteger(unit) && unit > 0 ? unit : 4;
};
var BREQUE = "breque";
var sameMarks = (a, b) => a.length === b.length && a.every((x, k) => x.beat === b[k].beat && x.name === b[k].name);
function readingLines(song, { byPart = true } = {}) {
  const grid = gridOf(song);
  const count = measureCount(grid);
  const parts = byPart ? partSpans(song.parts, count) : [];
  const marks = tempoMarks(Array.from({ length: count }, (_, m) => bpmOfMeasures(m, m, grid)));
  const free = new Set(song.freeMeasures);
  const changes = new Set(song.meterChanges.map((c) => c.measure));
  const endingAt = (m) => song.endings.find((e) => e.measure === m)?.number ?? 0;
  const breques = (song.marks ?? []).filter((mark) => mark.type === "breque");
  const marksOf = (m) => {
    const stops = breques.filter((mark) => mark.measure === m).map(({ beat }) => ({ beat, name: BREQUE }));
    const chords = song.chords.filter((c) => c.measure === m && !stops.some((stop) => stop.beat === c.beat)).map(({ beat, name }) => ({ beat, name }));
    return [...chords, ...stops].sort((a, b) => a.beat - b.beat);
  };
  const silentOf = /* @__PURE__ */ new Map();
  for (const mark of breques) {
    let measure = mark.measure;
    let from = mark.beat;
    let left = mark.beats;
    while (left > 0 && measure < count) {
      const to = Math.min(beatsInMeasure(measure, grid), from + left);
      if (to > from) silentOf.set(measure, [...silentOf.get(measure) ?? [], { from, to }]);
      left -= to - from;
      measure++;
      from = 0;
    }
  }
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
      repeat: !first && here.length > 0 && beats === beatsInMeasure(m - 1, grid) && sameMarks(here, marksOf(m - 1)),
      rests: (silentOf.get(m) ?? []).map(({ from, to }) => ({ beat: from, text: restText(to - from, unitOf(meterAt(song, m)), from === 0 && to === beats) }))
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
function beatLineBefore(slots, index, columns) {
  if (slots.filter((slot) => slot.name).length < 2) return false;
  return index % columns !== 0 && Number.isInteger(slots[index].beat);
}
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
function el(tag, className, text2, parent) {
  const node2 = document.createElement(tag);
  node2.className = className;
  if (text2 !== void 0) node2.textContent = text2;
  parent?.append(node2);
  return node2;
}
var KNOWN_PARTS = /* @__PURE__ */ new Set(["A", "B", "C", "D", "E", "Intro", "Coda"]);
function partKey(label) {
  return label !== null && KNOWN_PARTS.has(label) ? label : "other";
}
function fillTag(tag, fill) {
  const state = fill >= 1 ? "played" : fill > 0 ? "now" : "";
  if (tag.dataset.fill !== state) {
    tag.dataset.fill = state;
    tag.classList.toggle("cby-part-tag--played", state === "played");
    tag.classList.toggle("cby-part-tag--now", state === "now");
  }
  const percent = state === "now" ? `${Math.round(fill * 100)}%` : "";
  if (tag.style.getPropertyValue("--cby-fill") !== percent) tag.style.setProperty("--cby-fill", percent);
}
function insideCenter(center, width, hostWidth) {
  if (width >= hostWidth) return hostWidth / 2;
  return Math.min(Math.max(center, width / 2), hostWidth - width / 2);
}
function keepInside(node2, host, left) {
  const hostWidth = host.clientWidth;
  const center = hostWidth ? insideCenter(left / 100 * hostWidth, node2.offsetWidth, hostWidth) : null;
  node2.style.left = `${center === null ? left : center / hostWidth * 100}%`;
}
function signature(meter, className, parent) {
  const box = el("span", meter === "livre" ? `${className} ${className}--free` : className, void 0, parent);
  if (meter === "livre") box.textContent = "livre";
  else for (const number of meter.split("/")) el("span", "", number, box);
}
function icon(d) {
  const svgNamespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNamespace, "svg");
  svg.setAttribute("class", "cby-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svgNamespace, "path");
  path.setAttribute("d", d);
  svg.append(path);
  return svg;
}

// src/chart/loop.ts
var MIN_LOOP_S = 0.2;
var LOOP_FALLBACK_MEASURES = 4;
var END_SLACK_S = 0.75;
var START_SLACK_S = 0.5;
var ON_MEASURE_S = 0.04;
function partLoop(measure, spans, count, grid) {
  if (count <= 0) return null;
  const at = Math.min(Math.max(measure ?? 0, 0), count - 1);
  const span = spans[spanIndexAt(at, spans)];
  const [first, last] = span && span.end > span.start ? [span.start, Math.min(span.end, count) - 1] : [at, Math.min(at + LOOP_FALLBACK_MEASURES, count) - 1];
  const from = timeOfMeasure2(first, grid);
  const to = timeOfMeasure2(last + 1, grid);
  return from === null || to === null || to <= from ? null : { from, to };
}
function loopBetween(a, b, span) {
  const clamp = (t) => Math.min(Math.max(t, span.from), span.to);
  const from = clamp(Math.min(a, b));
  const to = clamp(Math.max(a, b));
  return to - from >= MIN_LOOP_S ? { from, to } : null;
}
function loopStep(time, loop) {
  if (time >= loop.to && time < loop.to + END_SLACK_S) return "wrap";
  if (time < loop.from - START_SLACK_S || time >= loop.to) return "leave";
  return "stay";
}
var inLoop = (time, loop) => time >= loop.from - START_SLACK_S && time < loop.to;
function loopMeasure(loop, grid, count) {
  for (let m = 0; m < count; m++) {
    const start = timeOfMeasure2(m, grid);
    if (start === null) continue;
    if (Math.abs(start - loop.from) <= ON_MEASURE_S) return m;
    if (start > loop.from) break;
  }
  return null;
}
function clockText(seconds, decimals = 1) {
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${minutes}:${rest.toFixed(decimals).padStart(decimals > 0 ? 3 + decimals : 2, "0").replace(".", ",")}`;
}
function loopLabel(loop, spans, grid) {
  const near = (a, b) => a !== null && Math.abs(a - b) <= ON_MEASURE_S;
  const span = spans.find((s) => near(timeOfMeasure2(s.start, grid), loop.from) && near(timeOfMeasure2(s.end, grid), loop.to));
  if (span) return `a parte ${spanName(span)}`;
  return `${clockText(loop.from)}–${clockText(loop.to)}`;
}

// src/reading/loopbadge.ts
function badgeButton(className, onClick, parent) {
  const node2 = el("button", className, void 0, parent);
  node2.type = "button";
  node2.addEventListener("mousedown", (event) => event.preventDefault());
  node2.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return node2;
}
function typing(target) {
  const node2 = target;
  return !!node2 && (node2.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(node2.tagName));
}
var LoopBadge = class {
  constructor(handlers, { escape = false } = {}) {
    this.handlers = handlers;
    this.element.hidden = true;
    this.countToggle = badgeButton("cby-loop__count", () => this.snap ? handlers.onSnapCountIn?.() : handlers.onToggleCountIn?.(), this.element);
    this.countToggle.textContent = "1234";
    this.clear = badgeButton("cby-loop__clear", () => this.dismiss(), this.element);
    this.clear.append(icon("M6 6l12 12 M18 6L6 18"));
    if (escape) {
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || event.defaultPrevented || typing(event.target)) return;
        if (!this.counting && !this.looping) return;
        this.dismiss();
      });
    }
  }
  element = el("span", "cby-loop");
  text = el("span", "cby-loop__text", void 0, this.element);
  beats = el("span", "cby-loop__beats", void 0, this.element);
  countToggle;
  clear;
  counting = false;
  looping = false;
  /** O trecho não começa num compasso: "1234" ajusta em vez de ligar. */
  snap = false;
  /** O ×: durante a contagem, começa já; senão apaga o loop. */
  dismiss() {
    if (this.counting && this.handlers.onSkipCount) this.handlers.onSkipCount();
    else this.handlers.onClear();
  }
  render({ loop, count = null, countIn = false }) {
    this.counting = count !== null;
    this.looping = loop !== null;
    this.element.classList.remove("cby-loop--drag");
    this.element.hidden = !count && !loop;
    this.clear.hidden = false;
    this.beats.hidden = !count;
    this.snap = !!loop && !loop.counted && !!this.handlers.onSnapCountIn;
    this.countToggle.hidden = !!count || !loop || !this.handlers.onToggleCountIn || !loop.counted && !this.snap;
    this.countToggle.classList.toggle("cby-loop__count--snap", this.snap);
    this.countToggle.setAttribute("aria-pressed", String(countIn && !this.snap));
    const countText = this.snap ? "A pré-contagem é para trecho que começa no início de um compasso. Clique para ajustar o começo ao compasso mais próximo e ligar." : countIn ? "Pré-contagem ligada: 4 tempos antes de cada volta. Clique para desligar." : "Pré-contagem desligada. Clique para contar 4 tempos antes de cada volta.";
    this.countToggle.title = countText;
    this.countToggle.setAttribute("aria-label", countText);
    const clearText = count ? "Começar sem contagem (Esc)" : "Apagar o loop (Esc)";
    this.clear.title = clearText;
    this.clear.setAttribute("aria-label", clearText);
    if (count) {
      this.text.textContent = `${loop ? "↻ " : ""}Contagem para o compasso ${count.measure + 1}`;
      const dots = Array.from({ length: count.beats }, (_, i) => {
        const dot = el("b", i === count.current ? "cby-loop__beat cby-loop__beat--on" : "cby-loop__beat", String(i % count.perMeasure + 1));
        if (i > 0 && i % count.perMeasure === 0) dot.classList.add("cby-loop__beat--bar");
        return dot;
      });
      this.beats.replaceChildren(...dots);
      this.element.title = "";
    } else if (loop) {
      this.text.textContent = `↻ Repetindo ${loop.label}`;
      this.element.title = "Para mudar o trecho: as alças na régua de tempo (Ctrl: fino)";
    }
  }
  /** Durante um arraste: o trecho que vai ficar ao soltar. */
  renderDrag(range) {
    this.element.hidden = false;
    this.element.classList.add("cby-loop--drag");
    this.clear.hidden = true;
    this.countToggle.hidden = true;
    this.beats.hidden = true;
    this.text.textContent = `↻ Solte para repetir ${clockText(range.from)}–${clockText(range.to)} · Esc cancela`;
  }
};

// src/reading/rulerlayers.ts
function loadChoice(key) {
  if (!key) return {};
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}
var RulerLayers = class {
  constructor(options) {
    this.options = options;
    const saved = loadChoice(options.storageKey);
    if (options.label) el("span", "cby-layers__label", options.label, this.element);
    for (const layer of options.layers) {
      const stored = saved[layer.id];
      this.state.set(layer.id, typeof stored === "boolean" ? stored : layer.on ?? true);
      const button = el("button", options.buttonClass ?? "cby-layer", void 0, this.element);
      button.type = "button";
      button.dataset.layer = layer.id;
      if (layer.icon) button.append(layer.icon);
      el("span", "cby-layer__name", layer.label, button);
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => this.set(layer.id, !this.is(layer.id)));
      this.buttons.set(layer.id, button);
      this.draw(layer);
    }
  }
  element = el("span", "cby-layers");
  state = /* @__PURE__ */ new Map();
  buttons = /* @__PURE__ */ new Map();
  /** Se a camada está ligada. */
  is(id) {
    return this.state.get(id) ?? false;
  }
  /** Liga ou desliga, guarda e avisa (só se mudou). */
  set(id, on) {
    const layer = this.options.layers.find((l) => l.id === id);
    if (!layer || this.is(id) === on) return;
    this.state.set(id, on);
    this.draw(layer);
    this.save();
    this.options.onChange(id, on);
  }
  /** Se todas estão ligadas (o botão que abre as camadas avisa quando alguma está escondida). */
  get allOn() {
    return [...this.state.values()].every(Boolean);
  }
  /** O botão da camada, para pôr algo ao lado (um selo) ou escondê-lo onde a camada não existe. */
  button(id) {
    return this.buttons.get(id);
  }
  draw(layer) {
    const on = this.is(layer.id);
    const button = this.buttons.get(layer.id);
    button.setAttribute("aria-pressed", String(on));
    button.title = layer.title?.(on) ?? `${on ? "Esconder" : "Mostrar"} ${layer.label.toLowerCase()}`;
  }
  save() {
    if (!this.options.storageKey) return;
    try {
      localStorage.setItem(this.options.storageKey, JSON.stringify(Object.fromEntries(this.state)));
    } catch {
    }
  }
};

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
function restNode(text2, className = "") {
  const node2 = el("span", `cby-chord cby-chord--rest ${className}`.trim(), text2);
  node2.setAttribute("aria-label", "breque (pausa)");
  return node2;
}
function chordNode(name, className = "") {
  const parts = chordParts(name);
  const node2 = el("span", `cby-chord ${className}`.trim());
  node2.setAttribute("aria-label", name);
  if (name === BREQUE) {
    node2.classList.add("cby-chord--rest");
    node2.textContent = "𝄽";
    return node2;
  }
  if (name === NO_CHORD) {
    node2.classList.add("cby-chord--nc");
    node2.textContent = NO_CHORD;
    return node2;
  }
  if (!parts) {
    node2.classList.add("cby-chord--text");
    node2.textContent = name;
    return node2;
  }
  el("span", "cby-chord__root", parts.root, node2).setAttribute("aria-hidden", "true");
  if (parts.accidental || parts.quality) {
    const floors = parts.accidental && parts.quality ? "two" : parts.accidental ? "upper" : "lower";
    const column = el("span", `cby-chord__col cby-chord__col--${floors}`, void 0, node2);
    column.setAttribute("aria-hidden", "true");
    if (parts.accidental) el("span", "cby-chord__acc", parts.accidental, column);
    if (parts.quality) qualityNode(parts.quality, column);
  }
  if (parts.bass) el("span", "cby-chord__bass", `/${parts.bass}`, node2).setAttribute("aria-hidden", "true");
  return node2;
}
function qualityNode(quality, parent) {
  const node2 = el("span", "cby-chord__quality", void 0, parent);
  const diminished = /^[°º]/.test(quality);
  if (diminished) el("span", "cby-chord__dim", void 0, node2);
  node2.append(diminished ? quality.slice(1) : quality);
}

// src/reading/content.ts
function measureContent(bar, wrap = false) {
  if (!bar.chords && bar.rests.length === 0) return { kind: "empty" };
  if (bar.repeat) return { kind: "repeat" };
  const slots = slotsOf(bar.beats, bar.marks);
  const named = slots.filter((slot) => slot.name).length;
  const columns = wrap && named > 2 && slots.length > 4 ? Math.ceil(slots.length / 2) : slots.length;
  return {
    kind: "slots",
    named,
    columns,
    slots: slots.map((slot, k) => {
      const rest = bar.rests.find((r) => r.beat === slot.beat);
      return { ...slot, rest: rest && (slot.name === BREQUE || !slot.name) ? rest.text : null, beatLine: beatLineBefore(slots, k, columns) };
    })
  };
}
function slotContent({ name, rest }, className) {
  if (rest) return restNode(rest, className);
  return name ? chordNode(name, className) : el("span", className, "");
}
function measureText(bar, numbers) {
  const where = [`Compasso ${numbers.map((m) => m + 1).join(" e ")}`, bar.meter, bar.ending ? `casa ${bar.ending}` : ""].filter(Boolean).join(", ");
  const what = !bar.chords ? "sem acorde" : bar.repeat ? `o anterior de novo (${bar.chords})` : bar.chords;
  return `${where}: ${what}`;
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
      const at = this.followed ?? 0;
      const measures = target.dataset.measures.split(" ").map(Number);
      onMeasure(measures.reduce((best, m) => Math.abs(m - at) < Math.abs(best - at) ? m : best));
    });
  }
  places = /* @__PURE__ */ new Map();
  /** O compasso aceso (só tocando) e o da agulha (tocando ou parado). */
  current = null;
  followed = null;
  /** A agulha: a mesma linha da linear, dentro da célula do compasso de agora. */
  needle = el("span", "cby-cell__needle");
  draw(lines, compact) {
    this.places = /* @__PURE__ */ new Map();
    this.current = null;
    this.followed = null;
    this.needle.hidden = true;
    const shown = compact ? compactLines(lines) : fullLines(lines);
    const form = formOf(shown);
    const rows = shown.map((line) => line.ref ? this.refRow(line) : this.barRow(line));
    this.element.replaceChildren(...compact && form ? [el("p", "cby-sheet__form", `Forma: ${form}`)] : [], ...rows);
  }
  barRow(line) {
    const row = el("div", "cby-row");
    row.dataset.part = partKey(line.part);
    rowLabel(line, row);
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
    rowLabel(line, row);
    const first = ref.bars[0];
    const until = ref.partial ? `, até o compasso ${ref.of.at(-1) + 1}` : "";
    const link = el("button", "cby-row__ref", `como o ${ref.label} acima${until} · compassos ${first + 1}–${ref.bars.at(-1) + 1}`, row);
    link.type = "button";
    link.dataset.measures = String(first);
    ref.bars.forEach((m, k) => this.places.set(m, { cell: this.places.get(ref.of[k])?.cell ?? null, row }));
    return row;
  }
  /**
   * A cada quadro, com a posição contínua em compassos (null fora deles). A agulha (a mesma linha da
   * linear) anda dentro da célula do compasso; o laranja do compasso de agora, só tocando (`playing`).
   */
  follow(offset, playing = true) {
    const measure = offset === null || offset < 0 ? null : Math.floor(offset);
    const place = measure === null ? void 0 : this.places.get(measure);
    if (place?.cell) {
      if (this.needle.parentElement !== place.cell) place.cell.append(this.needle);
      this.needle.style.left = `${(offset - measure) * 100}%`;
      this.needle.hidden = false;
    } else this.needle.hidden = true;
    const lit = playing ? measure : null;
    if (lit !== this.current) {
      this.light(this.current, false);
      this.light(lit, true);
      this.current = lit;
    }
    if (measure === this.followed) return;
    this.followed = measure;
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
  reveal(node2) {
    const box = this.element.getBoundingClientRect();
    const { top, bottom } = node2.getBoundingClientRect();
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
  const content = measureContent(bar, true);
  const chords = el("span", "cby-cell__chords", void 0, body);
  if (content.kind === "empty") {
    chords.classList.add("cby-cell__chords--empty");
    chords.textContent = "·";
  } else if (content.kind === "repeat") {
    chords.classList.add("cby-cell__chords--repeat");
    chords.textContent = "%";
  } else {
    for (const slot of content.slots) {
      const node2 = slotContent(slot, "cby-cell__chord");
      if (slot.beatLine) node2.classList.add("cby-cell__chord--beat");
      chords.append(node2);
    }
    if (content.named > 1) chords.classList.add("cby-cell__chords--many");
    if (content.named > 2) {
      chords.classList.add("cby-cell__chords--rows");
      chords.style.setProperty("--cby-columns", String(content.columns));
    }
  }
  const foot = el("span", "cby-cell__foot", void 0, body);
  el("span", "cby-cell__bpm", bar.bpm ? `♩ ${bar.bpm}` : "", foot);
  el("span", "cby-cell__num", String(bar.index + 1), foot);
  cell.title = measureText(bar, bar.indices);
  cell.setAttribute("aria-label", `${cell.title}. Ir para este compasso.`);
  return cell;
}
function rowLabel(line, row) {
  const box = el("span", "cby-row__label", void 0, row);
  box.title = line.label;
  if (line.part === null) {
    box.textContent = line.label;
    return;
  }
  el("span", "cby-part-tag cby-part-tag--on", line.part, box);
  const nth = line.label.slice(line.part.length).trim().replace(/^\((.*)\)$/, "$1");
  if (nth) el("span", "cby-row__nth", nth, box);
}

// src/chart/follow.ts
var EASE = 0.2;
var MAX_STEP = 0.04;
var SNAP_PX = 1;
var JUMP = 0.25;
var NeedleFollow = class {
  locked = true;
  /** Ainda não seguiu desde o reset: o primeiro quadro decide se está no lugar. */
  fresh = true;
  /** Esperando a agulha (que estava atrás) chegar ao lugar. */
  waiting = false;
  lastX = null;
  /** À frente: quanto falta tirar (px), que só diminui (a agulha andando não aumenta). */
  left = null;
  /**
   * A rolagem do quadro. `scroll`: a de agora (px); `target`: a que põe a agulha no lugar dela;
   * `x`: onde está a agulha (px, no conteúdo); `view`: a largura à vista.
   */
  step(scroll, target, x, view) {
    const jumped = this.lastX !== null && Math.abs(x - this.lastX) > view * JUMP;
    this.lastX = x;
    const offset = target - scroll;
    if (x < scroll || x > scroll + view) return this.lock(target);
    if (this.fresh || jumped) {
      this.fresh = false;
      this.locked = Math.abs(offset) <= SNAP_PX;
      this.waiting = false;
      this.left = null;
    }
    if (this.locked) return target;
    if (offset <= 0) {
      this.waiting = true;
      return scroll;
    }
    if (this.waiting || offset <= SNAP_PX) return this.lock(target);
    const before = Math.min(this.left ?? offset, offset);
    const left = Math.max(before * (1 - EASE), before - view * MAX_STEP);
    this.left = left;
    return left <= SNAP_PX ? this.lock(target) : target - left;
  }
  lock(target) {
    this.locked = true;
    this.fresh = false;
    this.waiting = false;
    this.left = null;
    return target;
  }
  /** Parou (ou a faixa foi redesenhada): o próximo quadro tocando decide de novo. */
  reset() {
    this.fresh = true;
    this.lastX = null;
  }
};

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
  /** Tocando, a faixa vai atrás da agulha sem pulos (veja NeedleFollow). */
  follower = new NeedleFollow();
  offset = null;
  /** O compasso aceso (só tocando). */
  lit = null;
  /** Os compassos desenhados, na ordem (o índice é o do compasso). */
  get shown() {
    return this.bars;
  }
  /**
   * Desenha a música (`lines` de readingLines). `drawingOf(nome)`: o desenho de um acorde, ou null;
   * sem ele, só os nomes. Devolve se algum acorde ganhou desenho (a faixa fica mais alta).
   */
  draw(lines, drawingOf2) {
    this.bars = lines.flatMap(
      (line) => line.bars.map((bar, k) => ({ ...bar, part: line.part, partStart: k === 0 && line.part !== null, slots: slotsOf(bar.beats, bar.marks) }))
    );
    const drawings = /* @__PURE__ */ new Map();
    for (const name of new Set(this.bars.flatMap((bar) => bar.marks.map((mark) => mark.name)))) {
      const drawing = drawingOf2?.(name);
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
    this.lit = null;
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
      if (bar.partStart) cell.classList.add("cby-m--part-start");
      else if (k === 0) cell.classList.add("cby-m--first");
      if (bar.barline) cell.classList.add(`cby-m--${bar.barline}`);
      if (bar.ending) cell.classList.add("cby-m--ending");
      const head = el("span", "cby-m__head", void 0, cell);
      el("span", "cby-m__num", String(bar.index + 1), head);
      if (bar.endingStart) el("strong", "cby-m__ending", `${bar.ending}.`, head);
      const body = el("span", "cby-m__body", void 0, cell);
      if (bar.meter) signature(bar.meter, "cby-m__sig", body);
      const row = el("span", "cby-m__slots", void 0, body);
      if (bar.bpm) el("span", "cby-m__bpm", `♩ ${bar.bpm}`, row);
      cell.setAttribute("aria-label", measureText(bar, [bar.index]));
      const content = measureContent(bar);
      if (content.kind === "empty") {
        const node2 = el("span", "cby-m__slot cby-m__slot--empty", void 0, row);
        el("span", "cby-m__chord", "·", node2);
        this.slotNodes.push([node2]);
      } else if (content.kind === "repeat") {
        const node2 = el("span", "cby-m__slot cby-m__slot--repeat", "%", row);
        node2.title = `O compasso anterior de novo: ${bar.chords}`;
        this.slotNodes.push([node2]);
      } else {
        this.slotNodes.push(
          content.slots.map((slot) => {
            const node2 = slotNode(slot, slot.name && !slot.rest && slot.name !== previous ? drawings.get(slot.name)?.node : void 0);
            if (slot.name) previous = slot.name;
            row.append(node2);
            return node2;
          })
        );
      }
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
  /** A largura de um compasso (px). */
  get barWidth() {
    return this.width;
  }
  /** Os compassos à vista (do primeiro ao último, mesmo que só um pedaço apareça); null sem compassos. */
  visibleRange() {
    if (this.bars.length === 0 || this.lead < 0 || this.width <= 0) return null;
    const left = this.scroll + this.shift - this.lead;
    const last = this.bars.length - 1;
    const from = Math.min(last, Math.max(0, Math.floor(left / this.width)));
    const to = Math.min(last, Math.max(from, Math.floor((left + this.view - 1) / this.width)));
    return { from, to };
  }
  /** Rola para o compasso `index` ficar na borda esquerda (com um pouco antes à vista). */
  scrollToMeasure(index) {
    if (this.lead < 0) return;
    this.scrollTo(Math.round(this.lead + index * this.width - this.width * 0.25));
  }
  /** Rola `dx` px a partir de onde a faixa está agora. */
  scrollBy(dx) {
    this.scrollTo(Math.round(this.scroll + this.shift + dx));
  }
  /**
   * A cada quadro: `offset` é a posição contínua em compassos (null fora deles). `keepInView`: a
   * faixa rola para a agulha ficar a 30% (seguindo o vídeo); sem ele, só se a agulha mudou de lugar e
   * saiu da vista (quem usa pode rolar à mão com o vídeo parado). `hold`: não rola de jeito nenhum.
   * `playing`: o laranja do tempo de agora só tocando; parado, só a agulha (como na grade).
   */
  follow(offset, keepInView, hold = false, playing = true) {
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
      this.light(null);
      return;
    }
    const x = this.lead + offset * this.width;
    this.needle.style.transform = `translateX(${x}px)`;
    const { view } = this;
    const target = Math.max(0, x - view * NEEDLE_AT);
    const moved = offset !== this.offset;
    this.offset = offset;
    if (hold) {
      if (this.shift !== 0) this.scrollTo(Math.round(this.scroll + this.shift));
    } else if (keepInView) {
      this.shiftBy(Math.round(this.follower.step(this.scroll + this.shift, target, x, view)) - this.scroll);
    } else {
      this.follower.reset();
      if (this.shift !== 0) this.scrollTo(Math.round(this.scroll + this.shift));
      if (moved && (x < this.scroll || x > this.scroll + view)) this.scrollTo(Math.round(target));
    }
    this.light(playing ? measure : null);
  }
  /** Rola de verdade (sem deslocamento), só quando muda de pixel. */
  scrollTo(left) {
    this.shiftBy(0);
    const target = Math.max(0, left);
    if (target === this.scroll) return;
    this.element.scrollLeft = target;
    this.scroll = Math.round(this.element.scrollLeft);
  }
  shiftBy(shift) {
    if (shift === this.shift) return;
    this.shift = shift;
    this.track.style.transform = shift === 0 ? "" : `translateX(${-shift}px)`;
  }
  light(measure) {
    if (measure === this.lit) return;
    if (this.lit !== null) this.cells[this.lit]?.classList.remove("cby-m--current");
    if (measure !== null) this.cells[measure]?.classList.add("cby-m--current");
    this.lit = measure;
  }
};
function slotNode(slot, drawing) {
  const { beat, name, rest, beatLine } = slot;
  const node2 = el("span", name || rest ? "cby-m__slot" : "cby-m__slot cby-m__slot--empty");
  node2.dataset.beat = String(beat);
  if (beatLine) node2.classList.add("cby-m__slot--beat");
  if (name || rest) node2.append(slotContent(slot, "cby-m__chord"));
  if (drawing) node2.append(drawing.cloneNode(true));
  if (name && !rest) node2.title = name;
  return node2;
}

// src/chords/diagrams.json
var diagrams_default = {
  guitar_6: {
    C: "x32010 032010 1",
    "C#": "x43121 043121 1",
    D: "xx0232 000132 1",
    "D#": "xx1343 001243 1",
    E: "022100 023100 1",
    F: "133211 134211 1 1:0-5",
    "F/E": "002210 002310 1",
    "F#": "244322 134211 1",
    G: "320003 210003 1",
    "G#": "43111x 321110 1",
    A: "x02220 001230 1",
    "A#": "x13331 012341 1 1:1-5",
    B: "224442 112341 1",
    Cm: "x31013 032014 1",
    "C#m": "x4212x 042130 1",
    Dm: "xx0231 000231 1",
    "D#m": "xx1342 001342 1",
    Em: "022000 023000 1",
    Fm: "133111 134111 1",
    "F#m": "244222 134111 1",
    Gm: "310033 210034 1",
    "G#m": "466444 134111 4",
    Am: "x02210 002310 1",
    "Am/E": "002210 002310 1",
    "A#m": "x13321 013421 1",
    Bm: "224432 113421 1 2:0-5",
    C7: "x32310 032410 1",
    "C7/E": "x75556 031112 5 5:2-4",
    "C#7": "x4342x 032410 1",
    "C#7/F": "x86667 031112 5 6:2-4",
    D7: "xx0212 000213 1",
    "D7/F#": "200212 200314 1",
    "D#7": "xx1323 001324 1",
    "D#7/G": "xa8889 031112 7 8:2-4",
    E7: "020100 020100 1",
    "E7/G#": "xb999a 031112 9 9:2-4",
    F7: "131211 131211 1",
    "F7/A": "xcaaab 031112 9 10:2-4",
    "F#7": "242322 131211 1",
    G7: "320001 320001 1",
    "G#7": "xx1112 001112 1",
    "G#7/C": "x31112 031112 1 1:2-4",
    A7: "x02020 002030 1",
    "A7/C#": "x42223 031112 1 2:2-4",
    "A#7": "x13131 013141 1",
    "A#7/D": "x53334 031112 3 3:2-4",
    B7: "x21202 021304 1",
    "B7/D#": "x64445 031112 3 4:2-4",
    Cm7: "x3134x 021340 1",
    "C#m7": "x46454 013121 4",
    Dm7: "xx0211 000312 1",
    "D#m7": "xx1322 001423 1",
    Em7: "020000 020000 1",
    Fm7: "131111 131111 1",
    "F#m7": "242222 131111 1",
    Gm7: "353333 131111 3",
    "G#m7": "464444 131111 4",
    Am7: "x02010 002010 1",
    "A#m7": "x13121 013121 1",
    Bm7: "224232 113121 1 2:0-5",
    Cadd9: "x32030 021030 1",
    "C#add9": "x43141 032141 1",
    Dadd9: "x54252 032141 2",
    "D#add9": "x65363 032141 3",
    Eadd9: "022102 023104 1",
    Fadd9: "xx3213 003214 1",
    "F#add9": "21x122 310244 1",
    Gadd9: "xx3214 003214 1",
    "G#add9": "43x34x 310240 1",
    Aadd9: "x02420 001320 1",
    "A#add9": "x10311 010423 1",
    Badd9: "x21x22 021034 1",
    "C#5": "x46xxx 013000 4",
    "D#5": "x68xxx 013000 6",
    "F#5": "24xxxx 130000 1",
    "G#5": "46xxxx 130000 4",
    "A#5": "x13xxx 013000 1",
    C6: "x32210 042310 1",
    "C6/C#": "x42223 031112 1 2:2-4",
    "C6/E": "002210 002310 1",
    "C#6": "x4332x 042310 1",
    D6: "xx0202 000203 1",
    "D6/D#": "x64445 031112 3 4:2-4",
    "D#6": "xx1313 001314 1",
    E6: "022120 023140 1",
    F6: "1x3231 103241 1",
    "F6/F#": "200212 200314 1",
    "F#6": "2x132x 201430 1",
    G6: "320000 210000 1",
    "G#6": "x31111 031111 1",
    A6: "x02222 001111 1",
    "A#6": "x13333 013333 1",
    B6: "x2110x 031200 1",
    C69: "x32233 031134 1",
    "C#69": "x41321 041321 1",
    D69: "x54200 043100 2",
    "D#69": "xx1011 002034 1",
    E69: "022122 022134 1",
    F69: "100011 100023 1",
    "F#69": "211122 211134 1",
    G69: "322233 211134 1",
    "G#69": "x11111 011111 1",
    A69: "x04422 003411 1",
    "A#69": "x10011 010023 1",
    B69: "x21122 021134 1",
    Cmaj7: "332000 231000 1",
    "C#maj7": "x43111 043111 1",
    Dmaj7: "xx0222 000111 1",
    "D#maj7": "x11333 011333 1",
    Emaj7: "021100 031200 1",
    Fmaj7: "xx3210 003210 1",
    "Fmaj7/E": "002210 002310 1",
    "F#maj7": "243322 142311 1",
    Gmaj7: "320002 320001 1",
    "G#maj7": "465544 142311 4",
    Amaj7: "x02120 002130 1",
    "A#maj7": "x13231 013241 1",
    Bmaj7: "224342 113241 1",
    "Cmaj7#5": "x32100 032100 1",
    "C#maj7#5": "143211 143211 1",
    "Dmaj7#5": "xx0322 000423 1",
    "D#maj7#5": "365433 143211 3",
    "Emaj7#5": "032144 032144 1",
    "Fmaj7#5": "102220 102340 1",
    "F#maj7#5": "2x333x 102340 1",
    "Gmaj7#5": "xx1002 001003 1",
    "G#maj7#5": "432010 432010 1",
    "Amaj7#5": "x03121 003121 1",
    "A#maj7#5": "x10232 010243 1",
    "Bmaj7#5": "x21303 021304 1",
    "Fmaj79/C#": "x42223 031112 1 2:2-4",
    "Gmaj79/D#": "x64445 031112 3 4:2-4",
    "A#maj79/F#": "200212 200314 1",
    C11: "x32311 032411 1",
    "C#11": "x43004 021003 1",
    D11: "xx0012 000012 1",
    "D#11": "111123 111123 1",
    E11: "000100 000100 1",
    F11: "111211 111211 1",
    "F#11": "212100 314200 1",
    G11: "320011 320011 1",
    "G#11": "444544 111211 4",
    A11: "x00020 000020 1",
    "A#11": "x11131 011131 1",
    B11: "x21200 021300 1",
    Cmadd9: "x31033 021034 1",
    "C#madd9": "x4214x 032140 1",
    Dmadd9: "x53230 042130 2",
    "D#madd9": "xx4341 003241 1",
    Emadd9: "xx3113 003114 1",
    Fmadd9: "xx3113 003114 1",
    "F#madd9": "xx4224 003114 1",
    Gmadd9: "310233 310244 1",
    "G#madd9": "42x34x 310240 1",
    Amadd9: "x02410 002410 1",
    "A#madd9": "x4331x 042310 1",
    Bmadd9: "x5442x 042310 2",
    Cm6: "x31213 031214 1",
    "C#m6": "x42324 031214 1",
    Dm6: "xx0201 000201 1",
    "D#m6": "x11312 011312 1",
    Em6: "022020 012030 1",
    Fm6: "1x0111 100234 1",
    "F#m6": "2x1222 201334 1",
    Gm6: "3x2333 201344 1",
    "G#m6": "4x344x 201340 1",
    Am6: "x02212 002314 1",
    "A#m6": "x13x23 013024 1",
    Bm6: "220102 230104 1",
    Cm69: "x31233 031244 1",
    "C#m69": "x41320 041320 1",
    Dm69: "x53200 042100 2",
    "D#m69": "2x1311 201311 1",
    Em69: "022022 011023 1",
    Fm69: "133133 122134 1",
    "F#m69": "201122 201134 1",
    Gm69: "310230 310240 1",
    "G#m69": "4x3446 201334 3",
    Am69: "x04500 002400 4",
    "A#m69": "6x5668 201334 5",
    Bm69: "x20122 020134 1",
    Cm9: "x31333 021344 1",
    "C#m9": "x42444 021344 1",
    Dm9: "100210 100320 1",
    "D#m9": "x64666 021344 4",
    Em9: "020002 020004 1",
    Fm9: "131113 131114 1",
    "F#m9": "202120 203140 1",
    Gm9: "300331 200341 1",
    "G#m9": "411102 411203 1",
    Am9: "x02413 002413 1",
    "A#m9": "xx3524 002413 2",
    Bm9: "x20222 010234 1",
    Cm7b5: "x3434x 013240 1",
    "C#m7b5": "x4545x 013240 4",
    Dm7b5: "xx0111 000111 1",
    "D#m7b5": "xx1222 001222 1",
    Em7b5: "012333 012333 1",
    Fm7b5: "1x110x 102300 1",
    "F#m7b5": "202210 203410 1",
    "F#m7b5/E": "002210 002310 1",
    Gm7b5: "3xx321 300421 1",
    "G#m7b5": "xx0102 000103 1",
    Am7b5: "x0101x 002030 1",
    "A#m7b5": "x1212x 013240 1",
    Bm7b5: "x2323x 013240 1",
    Cmmaj7: "x3100x 031000 1",
    "C#mmaj7": "x4211x 042110 1",
    Dmmaj7: "xx0221 000231 1",
    "D#mmaj7": "xx1332 001342 1",
    Emmaj7: "021000 021000 1",
    Fmmaj7: "132111 132111 1",
    "F#mmaj7": "243222 132111 1",
    Gmmaj7: "310032 310042 1",
    "G#mmaj7": "x21143 021143 1",
    Ammaj7: "x02110 003120 1",
    "A#mmaj7": "x13221 014231 1",
    Bmmaj7: "x20302 010302 1",
    C9: "032030 023040 1",
    "C#9": "443444 221334 1",
    D9: "554555 221334 4",
    "D#9": "xx1021 001032 1",
    E9: "020102 020103 1",
    F9: "131213 131214 1",
    "F#9": "242324 131214 1",
    G9: "300001 300001 1",
    "G#9": "43434x 213140 1",
    A9: "x02423 001312 1",
    "A#9": "x10111 010234 1",
    B9: "x21222 021334 1",
    C7b9: "x32323 021314 1",
    "C#7b9": "x43434 021314 1",
    D7b9: "xx0542 000431 2",
    "D#7b9": "xx1020 002040 1",
    E7b9: "020101 030102 1",
    F7b9: "131212 141213 1",
    "F#7b9": "212020 213040 1",
    G7b9: "320131 320141 1",
    "G#7b9": "x01112 001112 1",
    A7b9: "x02323 001213 1",
    "A#7b9": "x10101 010203 1",
    B7b9: "x21212 021314 1",
    "C7#9": "x3234x 021340 1",
    "C#7#9": "x43420 032410 1",
    "D7#9": "x5456x 021340 4",
    "D#7#9": "xx1022 002034 1",
    "E7#9": "020103 020104 1",
    "F7#9": "131214 131214 1",
    "F#7#9": "212222 213334 1",
    "G7#9": "320301 320401 1",
    "G#7#9": "434444 213334 1",
    "A7#9": "575688 131244 5",
    "A#7#9": "x1012x 010230 1",
    "B7#9": "x2123x 021340 1",
    Cdim: "x31x12 041023 1",
    "C#dim": "x42x23 041023 1",
    Ddim: "xx01x1 000102 1",
    "D#dim": "xx12x2 001203 1",
    Edim: "xx23x3 001203 1",
    Fdim: "xx34x4 001203 1",
    "F#dim": "20x21x 200310 1",
    Gdim: "31x32x 310420 1",
    "G#dim": "42x43x 310420 1",
    Adim: "x0121x 001320 1",
    "A#dim": "x1232x 012430 1",
    Bdim: "x20x01 030002 1",
    Csus4: "x33011 034011 1",
    "C#sus4": "x4412x 034120 1",
    Dsus4: "xx0233 000123 1",
    "D#sus4": "xx1344 001234 1",
    Esus4: "022200 023400 1",
    Fsus4: "133311 123411 1",
    "F#sus4": "244422 123411 1",
    Gsus4: "330013 230014 1",
    "G#sus4": "xx1124 001124 1",
    Asus4: "x02230 001230 1",
    "A#sus4": "x13341 012341 1",
    Bsus4: "224452 112341 2",
    Csus2: "x30013 030014 1",
    "C#sus2": "446644 113411 4",
    Dsus2: "xx0230 000230 1",
    "D#sus2": "111341 111341 1",
    Esus2: "222452 111341 2",
    Fsus2: "133x13 123014 1",
    "F#sus2": "2xx122 200134 1",
    Gsus2: "300033 100023 1",
    "G#sus2": "4xx344 200134 1",
    Asus2: "x02200 002300 1",
    "A#sus2": "113311 113411 1",
    Bsus2: "224422 113411 1",
    C7sus4: "x33311 023411 1",
    "C#7sus4": "x44422 023411 1",
    D7sus4: "xx0213 000214 1",
    "D#7sus4": "xx1324 001324 1",
    E7sus4: "020200 020300 1",
    F7sus4: "131311 131411 1",
    "F#7sus4": "242422 131411 1",
    G7sus4: "330011 230011 1",
    "G#7sus4": "xx1122 001122 1",
    A7sus4: "x02030 002030 1",
    "A#7sus4": "x13141 013141 1",
    B7sus4: "x22200 012300 1",
    Caug: "x3211x 032110 1",
    "C#aug": "x44422 023411 1",
    Daug: "xx0332 000231 1",
    "D#aug": "xx5443 004231 3",
    Eaug: "032110 043120 1",
    Faug: "xx3221 004231 1",
    "F#aug": "xx4332 004231 1",
    Gaug: "32100x 321000 1",
    "G#aug": "43211x 432110 1",
    Aaug: "x03221 004231 1",
    "A#aug": "x1433x 014230 1",
    Baug: "x2100x 021000 1",
    Cdim7: "xx1212 001324 1",
    "C#dim7": "xx2323 001324 1",
    Ddim7: "xx0101 000203 1",
    "D#dim7": "xx1212 001324 1",
    Edim7: "012020 012030 1",
    Fdim7: "1x0101 100203 1",
    "F#dim7": "2x121x 201310 1",
    Gdim7: "31x320 310420 1",
    "G#dim7": "xx0101 000102 1",
    Adim7: "x01212 001324 1",
    "A#dim7": "x12020 012030 1",
    Bdim7: "x23131 023141 1",
    C13: "x32355 021344 2",
    "C#13": "x43302 042301 1",
    D13: "xx0412 000412 1",
    "D#13": "x65688 021344 5",
    E13: "000122 000123 1",
    F13: "111233 111234 1",
    "F#13": "221300 231400 1",
    G13: "302001 302001 1",
    "G#13": "413112 413112 1",
    A13: "x02022 001023 1",
    "A#13": "x10133 010244 1",
    B13: "x21244 021344 1",
    Cm11: "x31331 021341 1",
    "C#m11": "x42422 021311 1",
    Dm11: "xx0011 000011 1",
    "D#m11": "xx1122 001134 1",
    Em11: "000002 000001 1",
    Fm11: "111113 111114 1",
    "F#m11": "202100 203100 1",
    Gm11: "3x331x 203410 1",
    "G#m11": "424322 314211 1",
    Am11: "x00010 000010 1",
    "A#m11": "646544 314211 4",
    Bm11: "x20220 010230 1",
    C5: "x35xxx 013000 3",
    D5: "x57xxx 013000 5",
    E5: "022xxx 023000 1",
    F5: "13xxxx 130000 1",
    G5: "35xxxx 130000 3",
    A5: "x02xxx 001000 1",
    B5: "x24xxx 013000 1",
    C7b5: "xx2312 002413 1",
    "C#7b5": "x43001 043001 1",
    D7b5: "xx0112 000112 1",
    "D#7b5": "xx1223 001234 1",
    E7b5: "010130 010240 1",
    F7b5: "101201 102403 1",
    "F#7b5": "2x231x 203410 1",
    G7b5: "3x342x 203410 1",
    "G#7b5": "4x453x 203410 3",
    A7b5: "x01223 001234 1",
    "A#7b5": "x1213x 012130 1",
    B7b5: "x21201 031402 1",
    C9b5: "x32332 021341 1",
    "C#9b5": "x43443 021341 1",
    D9b5: "x54554 021341 4",
    "D#9b5": "x65665 021341 5",
    E9b5: "012132 012143 1",
    F9b5: "101001 102003 1",
    "F#9b5": "212110 213110 1",
    G9b5: "323223 213114 1",
    "G#9b5": "4303x2 420301 1",
    A9b5: "x01423 001423 1",
    "A#9b5": "x10110 010230 1",
    B9b5: "x21221 021341 1",
    Cmaj9: "33243x 221430 1",
    "C#maj9": "x41111 041111 1",
    Dmaj9: "x52222 041111 2",
    "D#maj9": "x63333 041111 3",
    Emaj9: "021102 031204 1",
    Fmaj9: "102010 103020 1",
    "Fmaj9/C#": "x42223 031112 1 2:2-4",
    "F#maj9": "213121 214131 1",
    Gmaj9: "300002 200001 1",
    "Gmaj9/D#": "x64445 031112 3 4:2-4",
    "G#maj9": "x11113 011114 1",
    Amaj9: "x02424 001314 1",
    "A#maj9": "11021x 110320 1",
    "A#maj9/F#": "200212 200314 1",
    Bmaj9: "22132x 221430 1",
    Cmaj11: "x32001 032001 1",
    "C#maj11": "x43522 032411 2",
    Dmaj11: "xx0022 000011 1",
    "D#maj11": "xx1133 001134 1",
    Emaj11: "001100 001200 1",
    Fmaj11: "112211 112311 1",
    "F#maj11": "223322 112311 1",
    Gmaj11: "320012 420013 1",
    "G#maj11": "43102x 431020 1",
    Amaj11: "x00120 000120 1",
    "A#maj11": "x11231 011231 1",
    Bmaj11: "x21300 021300 1",
    Cmaj13: "x32201 042301 1",
    "C#maj13": "x41311 042301 1",
    Dmaj13: "xx0422 000311 1",
    "D#maj13": "x3103x 031040 1",
    Emaj13: "021122 021134 1",
    Fmaj13: "100010 100020 1",
    "F#maj13": "211121 211131 1",
    Gmaj13: "322232 311131 1",
    "G#maj13": "433343 211131 1",
    Amaj13: "x02122 002134 1",
    "A#maj13": "x11233 011234 1",
    Bmaj13: "x22344 011234 1",
    Cmmaj9: "x3143x 021430 1",
    "C#mmaj9": "x41110 041110 1",
    Dmmaj9: "x53650 021430 3",
    "D#mmaj9": "x6476x 021430 4",
    Emmaj9: "021002 021003 1",
    Fmmaj9: "132113 132114 1",
    "F#mmaj9": "20312x 204130 1",
    Gmmaj9: "300332 200341 1",
    "G#mmaj9": "4x5304 204103 3",
    Ammaj9: "536400 314200 3",
    "A#mmaj9": "64x565 310242 4",
    Bmmaj9: "x20322 010423 1",
    "C/C#": "x4x020 030010 1",
    "C/D": "x5x553 020341 3",
    "C/E": "032010 032010 1",
    "C/G": "332010 342010 1",
    "C/A": "x02210 002310 1",
    "C/A#": "x12010 013020 1",
    "C/B": "x22000 023000 1",
    "C#/F": "143121 143121 1 1:0-5",
    "C#/G#": "446664 112341 3 4:0-5",
    "C#/A": "5x7665 104231 5 5:0-5",
    "D/E": "070775 020341 5",
    "D/F#": "2x0232 100243 1",
    "D/A": "x00232 000132 1",
    "D/B": "x24432 014321 1 2:1-5",
    "D#/F": "x8x886 020341 5",
    "D#/G": "365343 143121 3 3:0-5",
    "D#/A#": "6x5343 403121 3 3:3-5",
    "D#/B": "x2x443 010342 1",
    "E/D": "x56454 024131 3 4:3-5",
    "E/G#": "4xx100 400100 1",
    "E/A": "x02100 002100 1",
    "E/B": "x22100 023100 1",
    "F/G": "3x3565 101243 3 3:0-2",
    "F/A": "x03211 003211 1 1:4-5",
    "F#/C#": "x44322 034211 1 2:4-5",
    "F#/D": "xx0332 000231 1",
    "F#/A#": "6x467x 201340 4",
    "G/F": "1x0003 100004 1",
    "G/F#": "2x4432 103421 1 2:0-5",
    "G/A": "5x543x 304210 3",
    "G/B": "x20033 010034 1",
    "G#/C": "x3111x 031110 1 1:2-4",
    "G#/D#": "x66544 034211 3 4:4-5",
    "G#/E": "0x2110 003120 1",
    "G#/G": "335543 113421 3 3:0-5",
    "A/E": "0x2220 002340 1",
    "A/F": "1x3221 104231 1 1:0-5",
    "A/G": "3x2020 402030 1",
    "A/B": "7x765x 304210 5",
    "A#/D": "x5333x 031110 3 3:2-4",
    "A#/F": "113331 113331 1 1:0-5",
    "A#/G": "355333 134111 3 3:0-5",
    "A#/A": "557765 113421 5 5:0-5",
    "B/F#": "2x4442 102341 1 2:0-5",
    "B/G": "32100x 321000 1",
    "B/A": "x04242 003141 1 2:3-5",
    "Cm/D#": "xx1013 001024 1",
    "Cm/G": "335543 113421 3 3:0-5",
    "Cm/A": "x05543 003421 3",
    "Cm/A#": "635343 413121 3 3:1-5",
    "Cm/B": "x2x443 010342 1",
    "C#m/E": "07665x 042310 5",
    "C#m/G": "3x2020 402030 1",
    "C#m/G#": "446654 113421 3 4:0-5",
    "C#m/A": "x02220 002340 1",
    "C#m/A#": "6x665x 203410 3",
    "C#m/B": "x22454 011243 2 2:1-2",
    "Dm/F": "xx3231 003241 1",
    "Dm/A": "x00231 000241 1",
    "Dm/B": "x20231 020341 1",
    "D#m/D": "xx0332 000231 1",
    "D#m/F#": "2x4342 103241 1 2:0-5",
    "D#m/A": "x04242 003141 1 2:3-5",
    "D#m/A#": "668876 113421 5 6:0-5",
    "D#m/B": "x24442 012341 1 2:1-5",
    "Em/C#": "x4x020 030010 1",
    "Em/G": "322000 423000 1",
    "Em/A": "x02000 002000 1",
    "Em/B": "x22000 023000 1",
    "Fm/D": "x5x564 020341 3",
    "Fm/E": "0x2110 003120 1",
    "Fm/G#": "43x111 430111 1 1:3-5",
    "F#m/C#": "x44222 034111 1 2:3-5",
    "F#m/E": "002220 001230 1",
    "F#m/F": "1x3221 104231 1 1:0-5",
    "F#m/A": "5x7675 103241 5 5:0-5",
    "Gm/E": "0x2333 001234 1",
    "Gm/F": "113331 113331 1 1:0-5",
    "Gm/A#": "x10033 010034 1",
    "G#m/D#": "x66444 034111 3 4:3-5",
    "G#m/E": "022100 023100 1",
    "G#m/F": "xx3444 001234 1",
    "G#m/G": "32100x 321000 1",
    "G#m/B": "7x9897 103241 7 7:0-5",
    "Am/F": "133211 134211 1 1:0-5",
    "Am/F#": "2x221x 203410 1",
    "Am/G": "3x2210 402310 1",
    "A#m/F": "1x3321 103421 1 1:0-5",
    "A#m/G": "3x332x 203410 1",
    "A#m/A": "5x7665 104231 5 5:0-5",
    "Bm/F#": "2x4432 103421 1 2:0-5",
    "Bm/G": "320003 210003 1",
    "Bm/G#": "4x443x 203410 1",
    "Bm/A": "x04432 003421 1",
    "C7/G": "3x2310 302410 1",
    "C7/A#": "x12010 013020 1",
    "C#7/D": "xx0101 000102 1",
    "C#7/G#": "446464 113141 3 4:0-5",
    "C#7/B": "7x666x 201110 5 6:2-4",
    "D7/A": "x00212 000213 1",
    "D#7/C#": "x45343 024131 3 3:3-5",
    "D#7/E": "0x5653 002431 3",
    "D#7/A": "5x564x 203410 3",
    "D#7/A#": "6x564x 302410 3",
    "E7/F": "1x3131 103141 1 1:0-5",
    "E7/B": "x22130 023140 1",
    "F7/F#": "2x4242 103141 1 2:0-5",
    "F7/B": "7x786x 203410 5",
    "F#7/C#": "9x897x 302410 7",
    "F#7/A#": "6x8976 103421 6 6:0-5",
    "G7/F": "1x0003 100004 1",
    "G7/G#": "456464 123141 3 4:0-5",
    "G7/B": "7x9a87 103421 7 7:0-5",
    "G#7/D#": "x64574 031241 4 4:2-5",
    "G#7/A": "5x7575 103141 5 5:0-5",
    "A7/E": "0x2020 002030 1",
    "A7/G": "3x2020 402030 1",
    "A#7/F": "1x3131 103141 1 1:0-5",
    "A#7/B": "x2x134 020134 1",
    "B7/F#": "2x4242 103141 1 2:0-5",
    "B7/A": "x04242 003141 1 2:3-5",
    "Cm7/F": "111341 111341 1 1:0-5",
    "Cm7/A#": "635343 413121 3 3:1-5",
    "Cm7/B": "7xx886 200341 5",
    "C#m7/D": "x56454 024131 3 4:3-5",
    "C#m7/E": "022100 023100 1",
    "C#m7/F#": "2x4452 102341 2 2:0-5",
    "C#m7/G": "322000 423000 1",
    "C#m7/G#": "4xx100 400100 1",
    "C#m7/A": "x02200 002300 1",
    "C#m7/B": "x22454 011243 2 2:1-2",
    "Dm7/F": "133211 134211 1 1:0-5",
    "Dm7/G": "333563 111341 3 3:0-5",
    "Dm7/G#": "43x111 430111 1 1:3-5",
    "Dm7/A": "557565 113121 5 5:0-5",
    "D#m7/C#": "968676 413121 6 6:1-5",
    "D#m7/D": "x54322 043211 2 2:4-5",
    "D#m7/A": "5x7675 103241 5 5:0-5",
    "D#m7/B": "x24422 013411 1 2:1-5",
    "Em7/F": "1x0003 100004 1",
    "Em7/G": "320003 210003 1",
    "Em7/A": "5xx785 100341 5 5:0-5",
    "Em7/A#": "x10033 010034 1",
    "Em7/B": "x20033 010034 1",
    "Fm7/C": "x33544 011423 3 3:1-2",
    "Fm7/B": "7x9897 103241 7 7:0-5",
    "F#m7/E": "002220 001230 1",
    "F#m7/A": "x02220 002340 1",
    "F#m7/B": "x24252 013141 2 2:1-5",
    "Gm7/F": "1x033x 100340 1",
    "G#m7/D#": "x64447 031114 4 4:2-4",
    "G#m7/E": "024100 024100 1",
    "G#m7/G": "32x442 210341 1 2:1-5",
    "G#m7/A": "5x444x 201110 3 4:2-4",
    "G#m7/B": "x24442 012341 1 2:1-5",
    "Am7/E": "032010 032010 1",
    "Am7/F": "13x213 130214 1 1:0-4",
    "Am7/G": "3x2210 402310 1",
    "Am7/A#": "x12010 013020 1",
    "A#m7/E": "07665x 042310 5",
    "A#m7/G#": "413121 413121 1 1:1-5",
    "A#m7/A": "x0x664 000341 3",
    "Bm7/E": "022435 011324 2 2:1-2",
    "Bm7/F": "100231 100243 1",
    "Bm7/F#": "2x0232 100243 1",
    "Bm7/G": "3x020x 300200 1",
    "Bm7/A": "x04432 003421 1",
    "Cadd9/D": "x5x553 020341 3",
    "Cadd9/G#": "4x6754 103421 4 4:0-5",
    "Cadd9/A": "x0223x 002340 1",
    "Cadd9/A#": "x10030 010040 1",
    "C#add9/C": "x33544 011423 3 3:1-2",
    "C#add9/A": "5x7865 103421 5 5:0-5",
    "Dadd9/E": "070775 020341 5",
    "Dadd9/B": "799977 123411 7 7:0-5",
    "D#add9/F": "x8x886 020341 5",
    "D#add9/B": "7x9a87 103421 7 7:0-5",
    "Fadd9/G": "3x3565 101243 3 3:0-2",
    "Gadd9/E": "02x200 020300 1",
    "Gadd9/A": "5x543x 304210 3",
    "G#add9/E": "032310 032410 1",
    "G#add9/F": "133311 123411 1 1:0-5",
    "Aadd9/B": "7x765x 304210 5",
    "A#add9/F#": "2x4532 103421 2 2:0-5",
    "A#add9/G": "355533 123411 3 3:0-5",
    "A#add9/A": "557565 113121 5 5:0-5",
    "C#5/E": "0x2110 003120 1",
    "C#5/F": "13211x 132110 1 1:0-4",
    "C#5/A": "576555 132111 5 5:0-5",
    "C#5/B": "x22454 011243 2 2:1-2",
    "C##5/F": "1x3221 104231 1 1:0-5",
    "C##5/A": "5x7665 104231 5 5:0-5",
    "D#5/G": "35433x 132110 3 3:0-4",
    "D#5/B": "x24332 014231 1 2:1-5",
    "D##5/D": "x55433 034211 3 3:4-5",
    "D##5/E": "022000 023000 1",
    "D##5/G": "32100x 321000 1",
    "D##5/A": "5x544x 203110 3 4:3-4",
    "D##5/B": "x2x443 010342 1",
    "E#5": "0x2110 003120 1",
    "E#5/F": "133111 134111 1 1:0-5",
    "E#5/A": "576555 132111 5 5:0-5",
    "F#5/E": "002220 001230 1",
    "F#5/A": "5x7665 104231 5 5:0-5",
    "F##5": "2x4332 104231 1 2:0-5",
    "F##5/D": "xx0332 000231 1",
    "F##5/F": "113331 113331 1 1:0-5",
    "F##5/G": "355333 134111 3 3:0-5",
    "F##5/B": "x24332 014231 1 2:1-5",
    "G#5/E": "021000 021000 1",
    "G#5/A": "5x544x 203110 3 4:3-4",
    "G#5/B": "x2x443 010342 1",
    "G##5": "4x6554 104231 3 4:0-5",
    "G##5/E": "0x2110 003120 1",
    "G##5/F": "13211x 132110 1 1:0-4",
    "G##5/G": "332010 342010 1",
    "G##5/A": "x02210 002310 1",
    "A#5/F": "1x3221 104231 1 1:0-5",
    "A##5": "6x8776 104231 5 6:0-5",
    "A##5/D": "xx0332 000231 1",
    "A##5/G": "35433x 132110 3 3:0-4",
    "A##5/A": "557775 112341 5 5:0-5",
    "A##5/B": "x24432 014321 1 2:1-5",
    "B#5": "x2x443 010342 1",
    "B#5/E": "021000 021000 1",
    "B#5/G": "32100x 321000 1",
    "B#5/A": "5x544x 203110 3 4:3-4",
    "C6/F": "xx3210 003210 1",
    "C6/G": "3x2210 402310 1",
    "C6/A": "x02210 002310 1",
    "C#6/G": "3x332x 203410 1",
    "D6/E": "077777 011111 5 7:1-5",
    "D6/F#": "2x4432 103421 1 2:0-5",
    "D6/G": "3x443x 103420 1",
    "D6/A": "x04432 003421 1",
    "D6/B": "x24432 014321 1 2:1-5",
    "D#6/E": "032010 032010 1",
    "D#6/F": "x88888 011111 5 8:1-5",
    "D#6/G": "335543 113421 3 3:0-5",
    "D#6/A": "5x554x 203410 3",
    "D#6/A#": "635343 413121 3 3:1-5",
    "E6/A": "x02120 002130 1",
    "F6/A": "557765 113421 5 5:0-5",
    "F6/B": "x20231 020341 1",
    "F#6/F": "111341 111341 1 1:0-5",
    "F#6/B": "x24342 013241 1 2:1-5",
    "G6/F#": "2x4452 102341 2 2:0-5",
    "G6/G#": "4xx100 400100 1",
    "G6/A": "x02200 002300 1",
    "G6/B": "x22000 023000 1",
    "G#6/D": "x5x564 020341 3",
    "G#6/G": "333563 111341 3 3:0-5",
    "G#6/A": "x03211 003211 1 1:4-5",
    "A6/D": "xx0222 000111 1 2:3-5",
    "A6/B": "x24422 013411 1 2:1-5",
    "A#6/E": "0x2333 001234 1",
    "A#6/G": "355333 134111 3 3:0-5",
    "A#6/A": "5xx785 100341 5 5:0-5",
    "A#6/B": "x20033 010034 1",
    "B6/E": "076444 043111 4 4:3-5",
    "B6/F": "xx3444 001234 1",
    "C69/E": "07x785 020341 5",
    "C69/F": "1x3230 103240 1",
    "C69/A": "x0223x 002340 1",
    "C69/B": "x20230 020340 1",
    "C#69/F": "111341 111341 1 1:0-5",
    "C#69/B": "7x886x 203410 5",
    "D69/E": "077777 011111 5 7:1-5",
    "D69/F#": "2x4452 102341 2 2:0-5",
    "D69/G": "3x4453 102341 3 3:0-5",
    "D69/A": "x04200 003100 1",
    "D69/B": "799977 123411 7 7:0-5",
    "D#69/D": "x5x563 020341 3",
    "D#69/F": "x88888 011111 5 8:1-5",
    "D#69/G": "3x331x 203410 1",
    "E69/A": "x02122 002134 1",
    "E69/B": "x2x122 020134 1",
    "F69/E": "07x785 020341 5",
    "F69/A": "5xx785 100341 5 5:0-5",
    "F#69/F": "x8x896 020341 6",
    "F#69/B": "x2x344 010234 1",
    "G69/D": "x50455 020134 3",
    "G69/E": "02x200 020300 1",
    "G69/F": "1x3200 103200 1",
    "G69/A": "x02200 002300 1",
    "G69/B": "x20230 020340 1",
    "G#69/F": "133311 123411 1 1:0-5",
    "G#69/G": "3x331x 203410 1",
    "A69/D": "x5x677 010234 5",
    "A69/E": "x7x677 020134 5",
    "A69/G": "3x442x 203410 1",
    "A69/B": "x24422 013411 1 2:1-5",
    "A#69/D": "x5x563 020341 3",
    "A#69/F": "x8x788 020134 5",
    "A#69/G": "355533 123411 3 3:0-5",
    "A#69/A": "557585 113141 5 5:0-5",
    "B69/A": "5x664x 203410 3",
    "Cmaj7/F#": "2x4452 102341 2 2:0-5",
    "Cmaj7/G": "322000 423000 1",
    "Cmaj7/G#": "4xx100 400100 1",
    "Cmaj7/A": "x02200 002300 1",
    "Cmaj7/B": "x22000 023000 1",
    "C#maj7/D": "x5x564 020341 3",
    "C#maj7/G": "333563 111341 3 3:0-5",
    "C#maj7/G#": "43x111 430111 1 1:3-5",
    "C#maj7/A": "x03211 003211 1 1:4-5",
    "Dmaj7/A": "5x7675 103241 5 5:0-5",
    "Dmaj7/B": "x24422 013411 1 2:1-5",
    "D#maj7/E": "0x2333 001234 1",
    "D#maj7/G": "355333 134111 3 3:0-5",
    "D#maj7/A": "5xx785 100341 5 5:0-5",
    "D#maj7/A#": "x10033 010034 1",
    "D#maj7/B": "x20033 010034 1",
    "Emaj7/F": "xx3444 001234 1",
    "Emaj7/B": "7x9897 103241 7 7:0-5",
    "Fmaj7/G": "3x2210 402310 1",
    "Fmaj7/A": "x02210 002310 1",
    "F#maj7/G": "3x332x 203410 1",
    "Gmaj7/D#": "x64447 031114 4 4:2-4",
    "Gmaj7/E": "024000 014000 1",
    "Gmaj7/F#": "2x4432 103421 1 2:0-5",
    "Gmaj7/A": "x04432 003421 1",
    "Gmaj7/B": "x24432 014321 1 2:1-5",
    "G#maj7/E": "032010 032010 1",
    "G#maj7/F": "1x3113 103114 1 1:0-4",
    "G#maj7/G": "335543 113421 3 3:0-5",
    "G#maj7/A": "5x554x 203410 3",
    "G#maj7/A#": "635343 413121 3 3:1-5",
    "Amaj7/E": "07665x 042310 5",
    "A#maj7/F": "100231 100243 1",
    "A#maj7/F#": "2x0232 100243 1",
    "A#maj7/G": "35x335 130114 3 3:0-4",
    "A#maj7/A": "557765 113421 5 5:0-5",
    "A#maj7/B": "x20231 020341 1",
    "Bmaj7/E": "0xx446 000114 3 4:3-4",
    "Bmaj7/F": "111341 111341 1 1:0-5",
    "Cmaj7#5/D": "x56454 024131 3 4:3-5",
    "Cmaj7#5/E": "022100 023100 1",
    "Cmaj7#5/G#": "4xx100 400100 1",
    "Cmaj7#5/A": "x02100 002100 1",
    "Cmaj7#5/B": "x22454 011243 2 2:1-2",
    "C#maj7#5/F": "133211 134211 1 1:0-5",
    "C#maj7#5/G": "3x3565 101243 3 3:0-2",
    "C#maj7#5/A": "x03211 003211 1 1:4-5",
    "D#maj7#5/D": "x55433 034211 3 3:4-5",
    "D#maj7#5/E": "020030 020040 1",
    "D#maj7#5/F": "1x0003 100004 1",
    "D#maj7#5/G": "320003 210003 1",
    "D#maj7#5/A": "5x543x 304210 3",
    "D#maj7#5/B": "x20033 010034 1",
    "Emaj7#5/F": "131111 131111 1 1:0-5",
    "Fmaj7#5/E": "002220 001230 1",
    "Fmaj7#5/A": "x02220 002340 1",
    "Fmaj7#5/B": "7x765x 304210 5",
    "F#maj7#5/F": "113331 113331 1 1:0-5",
    "F#maj7#5/G": "353333 131111 3 3:0-5",
    "Gmaj7#5/D#": "x64447 031114 4 4:2-4",
    "Gmaj7#5/E": "02x042 010042 1",
    "Gmaj7#5/A": "5x444x 201110 3 4:2-4",
    "Gmaj7#5/B": "x24442 012341 1 2:1-5",
    "G#maj7#5/D": "x5x553 020341 3",
    "G#maj7#5/E": "032010 032010 1",
    "G#maj7#5/G": "332010 342010 1",
    "G#maj7#5/A": "x02010 002010 1",
    "G#maj7#5/A#": "x12010 013020 1",
    "A#maj7#5/E": "070775 020341 5",
    "A#maj7#5/F#": "2x0232 100243 1",
    "A#maj7#5/A": "557775 112341 5 5:0-5",
    "A#maj7#5/B": "x24232 013121 1 2:1-5",
    "Bmaj7#5/F": "x8x886 020341 5",
    "Cmaj713/D": "x50455 020134 3",
    "Cmaj713/E": "02x200 020300 1",
    "Cmaj713/F": "1x3200 103200 1",
    "Cmaj713/G": "3xx455 100234 3",
    "Cmaj713/A": "x02200 002300 1",
    "C#maj713": "x4x566 010234 3",
    "C#maj713/F": "133311 123411 1 1:0-5",
    "C#maj713/G": "3x331x 203410 1",
    Dmaj713: "x5x677 010234 5",
    "Dmaj713/E": "x7x677 020134 5",
    "Dmaj713/G": "3x442x 203410 1",
    "Dmaj713/A": "5xx677 100234 5",
    "Dmaj713/B": "x24422 013411 1 2:1-5",
    "D#maj713": "x6x788 010234 5",
    "D#maj713/F": "x8x788 020134 5",
    "D#maj713/G": "355533 123411 3 3:0-5",
    "D#maj713/A": "557585 113141 5 5:0-5",
    Emaj713: "77x899 110234 7 7:0-1",
    "Emaj713/A": "5x664x 203410 3",
    "Emaj713/B": "x2112x 031240 1",
    Fmaj713: "1x3230 103240 1",
    "Fmaj713/A": "x0223x 002340 1",
    "Fmaj713/B": "x20230 020340 1",
    "F#maj713": "2x3342 102341 1 2:0-5",
    "F#maj713/F": "111341 111341 1 1:0-5",
    "F#maj713/B": "7x886x 203410 5",
    Gmaj713: "3x4453 102341 3 3:0-5",
    "Gmaj713/D": "x5445x 021130 3 4:2-3",
    "Gmaj713/E": "024000 014000 1",
    "Gmaj713/F#": "2x4452 102341 2 2:0-5",
    "Gmaj713/A": "x04200 003100 1",
    "Gmaj713/B": "799977 123411 7 7:0-5",
    "G#maj713": "4x556x 102340 3",
    "G#maj713/D": "x5x563 020341 3",
    "G#maj713/F": "1x3113 103114 1 1:0-4",
    "G#maj713/G": "333563 111341 3 3:0-5",
    Amaj713: "x02122 002134 1",
    "Amaj713/E": "0x2122 002134 1",
    "Amaj713/B": "x2x122 020134 1",
    "A#maj713": "6x778x 102340 5",
    "A#maj713/E": "07x785 020341 5",
    "A#maj713/F": "1xx233 100234 1",
    "A#maj713/G": "35x335 130114 3 3:0-4",
    "A#maj713/A": "5xx785 100341 5 5:0-5",
    Bmaj713: "x2x344 010234 1",
    "Bmaj713/F": "x8x896 020341 6",
    "Cmaj79/E": "020030 020040 1",
    "Cmaj79/G": "3x2430 201430 1",
    "Cmaj79/G#": "4x0100 400100 1",
    "Cmaj79/A": "x00000 000000 1",
    "C#maj79": "x4354x 021430 3",
    "C#maj79/C": "x33544 011423 3 3:1-2",
    "C#maj79/F": "131111 131111 1 1:0-5",
    "C#maj79/A": "x01211 001211 1 1:2-5",
    "Dmaj79/A": "x02222 001111 1 2:2-5",
    "Dmaj79/B": "x22222 011111 1 2:1-5",
    "D#maj79": "x6576x 021430 5",
    "D#maj79/G": "353333 131111 3 3:0-5",
    Emaj79: "0xx142 000142 1",
    "Emaj79/B": "7x687x 201430 5",
    "Fmaj79/G": "3x2210 402310 1",
    "Fmaj79/A": "x02010 002010 1",
    "F#maj79": "x98a9x 021430 7",
    Gmaj79: "324232 214131 1 2:1-5",
    "Gmaj79/E": "077777 011111 5 7:1-5",
    "Gmaj79/A": "x04432 003421 1",
    "Gmaj79/B": "x24232 013121 1 2:1-5",
    "G#maj79/F": "x88888 011111 5 8:1-5",
    "G#maj79/A#": "635343 413121 3 3:1-5",
    Amaj79: "x02100 002100 1",
    "Amaj79/E": "022120 023140 1",
    "A#maj79": "x1021x 021430 1",
    "A#maj79/A": "557565 113121 5 5:0-5",
    Bmaj79: "x2132x 021430 1",
    "Cmaj7#11/D": "x5445x 021130 3 4:2-3",
    "Cmaj7#11/E": "024000 014000 1",
    "Cmaj7#11/F#": "2x4452 102341 2 2:0-5",
    "Cmaj7#11/G": "3x4453 102341 3 3:0-5",
    "Cmaj7#11/A": "x04200 003100 1",
    "Cmaj7#11/B": "799977 123411 7 7:0-5",
    "C#maj7#11": "445564 112341 3 4:0-5",
    "C#maj7#11/D": "x5x563 020341 3",
    "C#maj7#11/F": "1x3113 103114 1 1:0-4",
    "C#maj7#11/G": "333563 111341 3 3:0-5",
    "Dmaj7#11": "556675 112341 5 5:0-5",
    "Dmaj7#11/E": "0x2122 002134 1",
    "Dmaj7#11/A": "5x667x 102340 5",
    "Dmaj7#11/B": "x2x122 020134 1",
    "D#maj7#11": "667786 112341 5 6:0-5",
    "D#maj7#11/E": "07x785 020341 5",
    "D#maj7#11/F": "1xx233 100234 1",
    "D#maj7#11/G": "35x335 130114 3 3:0-4",
    "D#maj7#11/A": "5xx785 100341 5 5:0-5",
    "Emaj7#11": "0xx446 000114 3 4:3-4",
    "Emaj7#11/F": "x8x896 020341 6",
    "Emaj7#11/B": "x2x344 010234 1",
    "Fmaj7#11": "1x3200 103200 1",
    "Fmaj7#11/D": "x50455 020134 3",
    "Fmaj7#11/E": "02x200 020300 1",
    "Fmaj7#11/G": "3xx455 100234 3",
    "Fmaj7#11/A": "x02200 002300 1",
    "F#maj7#11": "2x331x 203410 1",
    "F#maj7#11/F": "133311 123411 1 1:0-5",
    "F#maj7#11/G": "3x331x 203410 1",
    "Gmaj7#11": "3x442x 203410 1",
    "Gmaj7#11/D": "x5x677 010234 5",
    "Gmaj7#11/E": "x7x677 020134 5",
    "Gmaj7#11/A": "5xx677 100234 5",
    "Gmaj7#11/B": "x24422 013411 1 2:1-5",
    "G#maj7#11": "4x553x 203410 3",
    "G#maj7#11/F": "x8x788 020134 5",
    "G#maj7#11/G": "355533 123411 3 3:0-5",
    "G#maj7#11/A": "557585 113141 5 5:0-5",
    "Amaj7#11": "5x664x 203410 3",
    "Amaj7#11/B": "x2112x 031240 1",
    "A#maj7#11": "6x775x 203410 5",
    "A#maj7#11/F": "1x3230 103240 1",
    "A#maj7#11/A": "x0223x 002340 1",
    "A#maj7#11/B": "x20230 020340 1",
    "Bmaj7#11": "7x886x 203410 5",
    "Bmaj7#11/F": "111341 111341 1 1:0-5",
    "C11/D": "x53550 021340 3",
    "D11/E": "07577x 021340 5",
    "D#11/F": "x8688x 021340 5",
    "E11/A": "x02100 002100 1",
    "A11/B": "x2022x 020340 1",
    "C#madd9/B": "77x899 110234 7 7:0-1",
    "Dmadd9/F": "1x3230 103240 1",
    "Emadd9/G": "3x4453 102341 3 3:0-5",
    "F#madd9/A": "5x667x 102340 5",
    "G#madd9/E": "0xx446 000114 3 4:3-4",
    "G#madd9/B": "x2x344 010234 1",
    "Bmadd9/D": "x5x677 010234 5",
    "Bmadd9/A": "557675 113241 5 5:0-5",
    "Cm6/F#": "2x4242 103141 1 2:0-5",
    "Cm6/A": "5x554x 203410 3",
    "Cm6/B": "x21203 021304 1",
    "Dm6/G": "320001 320001 1",
    "Dm6/G#": "456464 123141 3 4:0-5",
    "Dm6/B": "x20231 020341 1",
    "D#m6/A": "5x7575 103141 5 5:0-5",
    "Em6/C#": "x4x020 030010 1",
    "Em6/G": "3x2020 402030 1",
    "Em6/A": "x02020 002030 1",
    "Fm6/D": "x5x564 020341 3",
    "Fm6/B": "x2x134 020134 1",
    "F#m6/A": "x04242 003141 1 2:3-5",
    "F#m6/B": "x21202 031204 1",
    "Gm6/E": "0x2333 001234 1",
    "Gm6/A#": "x10030 010040 1",
    "G#m6/D": "xx0101 000102 1",
    "G#m6/F": "xx3444 001234 1",
    "A#m6/E": "0x5653 002431 3",
    "A#m6/G": "3x332x 203410 1",
    "A#m6/A": "5x5665 101231 3 5:0-5",
    "Bm6/E": "020100 020100 1",
    "Bm6/F": "1x3131 103141 1 1:0-5",
    "Cm69/F": "131231 131241 1 1:0-5",
    "Cm69/B": "x2123x 021340 1",
    "C#m69/G": "3x234x 201340 1",
    "Dm69/F": "1x3200 103200 1",
    "Dm69/G": "323000 324000 1",
    "D#m69/D": "x5456x 021340 3",
    "D#m69/A": "5x456x 201340 3",
    "Em69/G": "3x442x 203410 1",
    "Em69/A": "x02022 002034 1",
    "Fm69/E": "07678x 021340 5",
    "F#m69/F": "1x1244 101234 1 1:0-2",
    "F#m69/A": "5x664x 203410 3",
    "F#m69/B": "x2x244 010134 1 2:1-3",
    "G#m69/G": "3x3466 101211 3 3:0-2",
    "G#m69/B": "7x886x 203410 5",
    "Am69/D": "x5x577 010134 5 5:1-3",
    "A#m69/E": "07x688 020134 5",
    "A#m69/A": "5x5688 101244 5 5:0-2",
    "Bm69/F": "x8x799 020134 7",
    "Bm69/A": "556675 112341 5 5:0-5",
    "C#m9/E": "076444 043111 4 4:3-5",
    "C#m9/B": "77x899 110234 7 7:0-1",
    "Dm9/F": "xx3210 003210 1",
    "Dm9/G": "353553 121341 3 3:0-5",
    "Em9/G": "3x443x 103420 1",
    "F#m9/A": "x02120 002130 1",
    "G#m9/B": "x24342 013241 1 2:1-5",
    "Bm9/D": "xx0222 000111 1 2:3-5",
    "Bm9/A": "557675 113241 5 5:0-5",
    "Cm7b5/B": "x24342 013241 1 2:1-5",
    "C#m7b5/E": "022000 023000 1",
    "C#m7b5/G": "322000 423000 1",
    "C#m7b5/A": "x02000 002000 1",
    "C#m7b5/B": "x22000 023000 1",
    "Dm7b5/F": "133111 134111 1 1:0-5",
    "Dm7b5/G#": "43x111 430111 1 1:3-5",
    "D#m7b5/D": "xx0222 000111 1 2:3-5",
    "D#m7b5/A": "5x7675 103241 5 5:0-5",
    "Em7b5/G": "355333 134111 3 3:0-5",
    "Em7b5/A#": "x10033 010034 1",
    "Fm7b5/E": "076444 043111 4 4:3-5",
    "Fm7b5/B": "7x9897 103241 7 7:0-5",
    "F#m7b5/F": "xx3210 003210 1",
    "F#m7b5/G": "3x2210 402310 1",
    "F#m7b5/A": "x02210 002310 1",
    "G#m7b5/E": "020132 020143 1",
    "G#m7b5/F#": "2x4432 103421 1 2:0-5",
    "G#m7b5/G": "3x443x 103420 1",
    "G#m7b5/A": "x04432 003421 1",
    "G#m7b5/B": "x24432 014321 1 2:1-5",
    "Am7b5/G": "335543 113421 3 3:0-5",
    "Am7b5/A#": "635343 413121 3 3:1-5",
    "A#m7b5/E": "07665x 042310 5",
    "A#m7b5/A": "x02120 002130 1",
    "Bm7b5/F": "100231 100243 1",
    "Bm7b5/A": "557765 113421 5 5:0-5",
    "Cm711/F": "111341 111341 1 1:0-5",
    "Cm711/B": "7x886x 203410 5",
    "C#m711": "x4x452 020341 2",
    "C#m711/D": "x5445x 021130 3 4:2-3",
    "C#m711/E": "024100 024100 1",
    "C#m711/F#": "2x4452 102341 2 2:0-5",
    "C#m711/G": "3x4453 102341 3 3:0-5",
    "C#m711/A": "x04200 003100 1",
    "C#m711/B": "799977 123411 7 7:0-5",
    Dm711: "x5x563 020341 3",
    "Dm711/F": "13x213 130214 1 1:0-4",
    "Dm711/G": "333563 111341 3 3:0-5",
    "D#m711": "x6x674 020341 4",
    "D#m711/E": "0x2122 002134 1",
    "D#m711/A": "5x667x 102340 5",
    "D#m711/B": "x21122 021134 1 1:2-3",
    Em711: "07x785 020341 5",
    "Em711/F": "1xx233 100234 1",
    "Em711/G": "3x020x 300200 1",
    "Em711/A": "5xx785 100341 5 5:0-5",
    Fm711: "111341 111341 1 1:0-5",
    "Fm711/B": "x2x344 010234 1",
    "F#m711": "222452 111341 2 2:0-5",
    "F#m711/D": "x54200 043100 2",
    "F#m711/E": "02x200 020300 1",
    "F#m711/F": "1x3200 103200 1",
    "F#m711/G": "3xx455 100234 3",
    "F#m711/A": "x02200 002300 1",
    "F#m711/B": "x24252 013141 2 2:1-5",
    Gm711: "3x331x 203410 1",
    "Gm711/F": "133311 123411 1 1:0-5",
    "G#m711": "4xx674 100341 4 4:0-5",
    "G#m711/D": "x5x677 010234 5",
    "G#m711/E": "x7x677 020134 5",
    "G#m711/G": "3x442x 203410 1",
    "G#m711/A": "5xx677 100234 5",
    "G#m711/B": "x24422 013411 1 2:1-5",
    Am711: "5x5530 203410 3",
    "Am711/F": "x8x788 020134 5",
    "Am711/G": "355533 123411 3 3:0-5",
    "A#m711": "6xx896 100341 6 6:0-5",
    "A#m711/A": "5x664x 203410 3",
    "A#m711/B": "x2112x 031240 1",
    Bm711: "x20230 020340 1",
    "Bm711/E": "022435 011324 2 2:1-2",
    "Bm711/F": "1x3230 103240 1",
    "Bm711/G": "32223x 211130 1 2:1-3",
    "Bm711/A": "x0223x 002340 1",
    "Cmmaj7/E": "021000 021000 1",
    "Cmmaj7/G": "32100x 321000 1",
    "Cmmaj7/A": "5x544x 203110 3 4:3-4",
    "Cmmaj7/B": "x2x443 010342 1",
    "C#mmaj7/E": "0x2110 003120 1",
    "C#mmaj7/F": "13211x 132110 1 1:0-4",
    "C#mmaj7/G": "332010 342010 1",
    "C#mmaj7/A": "x02210 002310 1",
    "Dmmaj7/F": "1x3221 104231 1 1:0-5",
    "Dmmaj7/A": "5x7665 104231 5 5:0-5",
    "D#mmaj7/D": "xx0332 000231 1",
    "D#mmaj7/G": "35433x 132110 3 3:0-4",
    "D#mmaj7/A": "557775 112341 5 5:0-5",
    "D#mmaj7/B": "x24432 014321 1 2:1-5",
    "Emmaj7/G": "32100x 321000 1",
    "Emmaj7/A": "5x544x 203110 3 4:3-4",
    "Emmaj7/B": "x2x443 010342 1",
    "Fmmaj7/E": "0x2110 003120 1",
    "Fmmaj7/A": "576555 132111 5 5:0-5",
    "Fmmaj7/B": "x22454 011243 2 2:1-2",
    "F#mmaj7/F": "1x3221 104231 1 1:0-5",
    "F#mmaj7/A": "5x7665 104231 5 5:0-5",
    "Gmmaj7/D": "xx0332 000231 1",
    "Gmmaj7/B": "x24332 014231 1 2:1-5",
    "G#mmaj7/D": "x55433 034211 3 3:4-5",
    "G#mmaj7/E": "022000 023000 1",
    "G#mmaj7/G": "32100x 321000 1",
    "G#mmaj7/A": "5x544x 203110 3 4:3-4",
    "G#mmaj7/B": "x2x443 010342 1",
    "Ammaj7/E": "0x2110 003120 1",
    "Ammaj7/F": "133111 134111 1 1:0-5",
    "A#mmaj7/E": "002220 001230 1",
    "A#mmaj7/F": "1x3221 104231 1 1:0-5",
    "A#mmaj7/A": "5x7665 104231 5 5:0-5",
    "Bmmaj7/D": "xx0332 000231 1",
    "Bmmaj7/F": "113331 113331 1 1:0-5",
    "Bmmaj7/G": "355333 134111 3 3:0-5",
    "C#mmaj79": "x4254x 021430 2",
    "D#mmaj79": "x6476x 021430 4",
    Emmaj79: "02x042 010042 1",
    "Emmaj79/G": "32x442 210341 1 2:1-5",
    Fmmaj79: "132113 132114 1 1:0-4",
    "F#mmaj79": "243224 132114 1 2:0-4",
    "F#mmaj79/A": "x0x664 000341 3",
    Gmmaj79: "354335 132114 3 3:0-4",
    "G#mmaj79": "465446 132114 3 4:0-4",
    "G#mmaj79/B": "7xx886 200341 5",
    Ammaj79: "x06557 002114 5 5:3-4",
    "A#mmaj79": "687668 132114 5 6:0-4",
    Bmmaj79: "x2032x 020430 1",
    "Bmmaj79/D": "x54322 043211 2 2:4-5",
    "C#79,#11": "343443 121341 1 3:0-5",
    "C#79,#11/G": "3x3443 101231 1 3:0-5",
    "D79,#11": "454554 121341 3 4:0-5",
    "D79,#11/G#": "454554 121341 3 4:0-5",
    "D#79,#11": "565665 121341 3 5:0-5",
    "D#79,#11/A": "5x5665 101231 3 5:0-5",
    "E79,#11": "076776 021341 5 6:2-5",
    "F79,#11": "x87887 021341 5 7:2-5",
    "F79,#11/A": "5x544x 203110 3 4:3-4",
    "F79,#11/B": "x21203 021304 1",
    "F#79,#11": "x98998 021341 7 8:2-5",
    "G79,#11": "3x322x 203110 1 2:3-4",
    "G#79,#11": "4x433x 203110 1 3:3-4",
    "A79,#11": "5x544x 203110 3 4:3-4",
    "A#79,#11": "6x655x 203110 3 5:3-4",
    "B79,#11": "x21221 021341 1 1:2-5",
    "B79,#11/F": "1x1221 101231 1 1:0-5",
    "C7#11": "8x897x 203410 7",
    "C#7#11": "9x9a8x 203410 7",
    "C#7#11/B": "7x9a87 103421 7 7:0-5",
    "D7#11": "axab9x 203410 9",
    "D#7#11": "bxbcax 203410 9",
    "D#7#11/E": "002020 002030 1",
    "D#7#11/A": "5x564x 203410 3",
    "E7#11": "0x01xx 203410 1",
    "F7#11": "1x120x 203410 1",
    "F7#11/B": "7x786x 203410 5",
    "F#7#11": "2x231x 203410 1",
    "F#7#11/E": "032310 032410 1",
    "F#7#11/G": "3x2310 302410 1",
    "G7#11": "3x342x 203410 1",
    "G#7#11": "4x453x 203410 3",
    "G#7#11/F#": "2x4532 103421 2 2:0-5",
    "G#7#11/A": "5x453x 302410 3",
    "A7#11": "5x564x 203410 3",
    "A#7#11": "6x675x 203410 5",
    "A#7#11/G#": "4x6754 103421 4 4:0-5",
    "A#7#11/B": "x22130 023140 1",
    "B7#11": "7x786x 203410 5",
    "B7#11/A": "5x7865 103421 5 5:0-5",
    "C#7#5/G": "3x3201 304201 1",
    "D#7#5/E": "022020 023040 1",
    "E7#5/F": "1x011x 100230 1",
    "F7#5": "1x1221 101231 1 1:0-5",
    "F7#5/B": "x21221 021341 1 1:2-5",
    "F#7#5": "2x2332 101231 1 2:0-5",
    "F#7#5/G": "3x233x 201340 1",
    "G7#5": "3x3443 101231 1 3:0-5",
    "G#7#5": "4x4554 101231 3 4:0-5",
    "G#7#5/D": "x5455x 021340 3",
    "G#7#5/A": "x02212 002314 1",
    "A7#5": "5x5665 101231 3 5:0-5",
    "A#7#5": "6x6776 101231 5 6:0-5",
    "A#7#5/E": "076776 021341 5 6:2-5",
    "A#7#5/B": "x2x132 020143 1",
    "B7#5": "x21203 021304 1",
    "B7#5/F": "x87887 021341 5 7:2-5",
    "B7#5/A": "5x544x 203110 3 4:3-4",
    "C713/G": "3xx355 100134 3 3:0-3",
    "C#713": "x4x466 010134 3 4:1-3",
    "C#713/G": "3x3466 101211 3 3:0-2",
    D713: "x5x577 010134 5 5:1-3",
    "D713/A": "x0x412 000412 1",
    "D#713": "x6x688 010134 5 6:1-3",
    "D#713/E": "07x688 020134 5",
    "D#713/A": "5x5688 101244 5 5:0-2",
    E713: "x7x799 010134 7 7:1-3",
    "E713/F": "x8x799 020134 7",
    "E713/B": "x2012x 030240 1",
    F713: "131231 131241 1 1:0-5",
    "F713/B": "x2123x 021340 1",
    "F#713": "242342 131241 1 2:0-5",
    "F#713/G": "3x234x 201340 1",
    G713: "323000 324000 1",
    "G#713": "464564 131241 3 4:0-5",
    "G#713/D": "x5456x 021340 3",
    "G#713/A": "5x456x 201340 3",
    A713: "x02022 002034 1",
    "A713/E": "07567x 031240 5",
    "A#713": "686786 131241 5 6:0-5",
    "A#713/E": "07678x 021340 5",
    "A#713/F": "1x3133 102134 1 1:0-3",
    B713: "x2x244 010134 1 2:1-3",
    "B713/F": "1x1244 101234 1 1:0-2",
    "C9/E": "0x2333 001234 1",
    "C9/G": "3x233x 201340 1",
    "C9/A#": "x10030 010040 1",
    "C#9/F": "xx3444 001234 1",
    "C#9/G": "3x3443 101231 1 3:0-5",
    "D9/G#": "454554 121341 3 4:0-5",
    "D9/A": "x02212 002314 1",
    "D#9/G": "3x332x 203410 1",
    "D#9/A": "5x5665 101231 3 5:0-5",
    "E9/B": "x2x132 020143 1",
    "F9/A": "5x554x 203410 3",
    "F9/B": "x21203 021304 1",
    "G9/B": "x20231 020341 1",
    "A9/E": "022020 023040 1",
    "A#9/D": "x5x564 020341 3",
    "A#9/F": "1x011x 100230 1",
    "B9/F": "1x1221 101231 1 1:0-5",
    "C7b9/E": "0x2323 001324 1",
    "C7b9/G": "3x232x 201310 1 2:2-4",
    "C7b9/A": "5x5320 304210 2",
    "C#7b9/D": "xx0101 000102 1",
    "C#7b9/E": "02x131 020141 1 1:3-5",
    "C#7b9/G": "320001 320001 1",
    "C#7b9/G#": "456464 123141 3 4:0-5",
    "C#7b9/B": "x2313x 023140 1",
    "D7b9/F": "1x1212 101213 1 1:0-4",
    "D7b9/A": "x07878 001324 5",
    "D7b9/B": "7x7878 101213 5 7:0-4",
    "D#7b9/C#": "x4x020 030010 1",
    "D#7b9/E": "0x5653 002431 3",
    "D#7b9/G": "3x2020 402030 1",
    "D#7b9/A": "x02020 002030 1",
    "E7b9/D": "xx0101 000102 1",
    "E7b9/F": "1x3131 103141 1 1:0-5",
    "E7b9/G": "3x3434 101213 1 3:0-4",
    "E7b9/G#": "456464 123141 3 4:0-5",
    "E7b9/B": "x2313x 023140 1",
    "F7b9/F#": "2x4242 103141 1 2:0-5",
    "F7b9/A": "x07878 001324 5",
    "F7b9/B": "x21202 031204 1",
    "F#7b9/E": "0x2323 001324 1",
    "F#7b9/A": "5x5320 304210 2",
    "G7b9/D": "xx0101 000102 1",
    "G7b9/E": "02x131 020141 1 1:3-5",
    "G7b9/G#": "456464 123141 3 4:0-5",
    "G7b9/B": "x2313x 023140 1",
    "G#7b9/F": "1x1212 101213 1 1:0-4",
    "G#7b9/A": "5x7575 103141 5 5:0-5",
    "G#7b9/B": "7x7878 101213 5 7:0-4",
    "A7b9/E": "0x2323 001324 1",
    "A7b9/G": "3x232x 201310 1 2:2-4",
    "A#7b9/D": "xx0101 000102 1",
    "A#7b9/E": "020100 020100 1",
    "A#7b9/G": "3x3434 101213 1 3:0-4",
    "A#7b9/G#": "456464 123141 3 4:0-5",
    "A#7b9/B": "x2x134 020134 1",
    "B7b9/F": "xx3545 001324 3",
    "B7b9/A": "x07878 001324 5",
    "C7#9/G": "3x234x 201340 1",
    "C#7#9/G": "323000 324000 1",
    "D7#9/A": "5x456x 201340 3",
    "D#7#9/E": "07567x 031240 5",
    "E7#9/F": "1x3133 102134 1 1:0-3",
    "F7#9/B": "x2x244 010134 1 2:1-3",
    "F#7#9/G": "3xx355 100134 3 3:0-3",
    "G7#9/G#": "45x466 120134 3 4:0-3",
    "G#7#9/D": "x5x577 010134 5 5:1-3",
    "G#7#9/A": "x0x412 000412 1",
    "A7#9/E": "07x688 020134 5",
    "A#7#9/F": "x8x799 020134 7",
    "A#7#9/B": "x2012x 030240 1",
    "C#711": "446474 113141 4 4:0-5",
    "D#711": "668696 113141 6 6:0-5",
    E711: "022435 011324 2 2:1-2",
    F711: "xx3546 001324 3",
    "F#711": "xx4657 001324 4",
    G711: "3535xx 131400 3 3:0-2",
    "G#711": "4646xx 131400 3 4:0-2",
    A711: "x02030 002040 1",
    "A#711": "6868xx 131400 5 6:0-2",
    B711: "x24252 013141 2 2:1-5",
    "C74,9/F": "113331 113331 1 1:0-5",
    "C74,9/G": "353333 131111 3 3:0-5",
    "C#74,9": "x4x442 020341 1",
    "C#74,9/D#": "x64447 031114 4 4:2-4",
    "C#74,9/G": "32x442 210341 1 2:1-5",
    "C#74,9/A": "5x444x 201110 3 4:2-4",
    "C#74,9/B": "x24442 012341 1 2:1-5",
    "D74,9": "x5x553 020341 3",
    "D74,9/E": "032010 032010 1",
    "D74,9/G": "3x2210 402310 1",
    "D74,9/A": "x02010 002010 1",
    "D74,9/A#": "x12010 013020 1",
    "D#74,9": "x6x664 020341 3",
    "D#74,9/A": "x0x664 000341 3",
    "E74,9": "077777 011111 5 7:1-5",
    "E74,9/F#": "2x0232 100243 1",
    "E74,9/A": "x04432 003421 1",
    "E74,9/B": "x24232 013121 1 2:1-5",
    "F74,9": "x88888 011111 5 8:1-5",
    "F74,9/A#": "635343 413121 3 3:1-5",
    "F74,9/B": "7xx886 200341 5",
    "F#74,9": "x99999 011111 7 9:1-5",
    "F#74,9/D": "x56454 024131 3 4:3-5",
    "F#74,9/E": "022100 023100 1",
    "F#74,9/G#": "4xx100 400100 1",
    "F#74,9/A": "x02100 002100 1",
    "F#74,9/B": "x22454 011243 2 2:1-2",
    "G74,9": "3x3565 101243 3 3:0-2",
    "G74,9/F": "133211 134211 1 1:0-5",
    "G74,9/A": "557565 113121 5 5:0-5",
    "G#74,9": "4x4676 101243 4 4:0-2",
    "G#74,9/D": "x54322 043211 2 2:4-5",
    "A74,9": "x00000 000000 1",
    "A74,9/E": "020030 020040 1",
    "A74,9/F": "1x0003 100004 1",
    "A74,9/G": "320003 210003 1",
    "A74,9/B": "x20033 010034 1",
    "A#74,9": "x11111 011111 1 1:1-5",
    "A#74,9/C": "x33544 011423 3 3:1-2",
    "A#74,9/F": "131111 131111 1 1:0-5",
    "B74,9": "x22222 011111 1 2:1-5",
    "B74,9/E": "002220 001230 1",
    "B74,9/A": "x02220 002340 1",
    "C#79,11": "9x987x 304210 7",
    "D79,11": "axa98x 304210 7",
    "D#79,11": "x6x664 020341 3",
    "E79,11": "070775 020341 5",
    "F79,11": "x8x886 020341 5",
    "F#79,11": "x9x997 020341 7",
    "G79,11": "3x321x 304210 1",
    "G#79,11": "4x432x 304210 1",
    "A79,11": "5x543x 304210 3",
    "A#79,11": "6x654x 304210 3",
    "B79,11": "x21220 021340 1",
    "Cdim/F": "x8787x 031420 5",
    "Cdim/F#": "2x4242 103141 1 2:0-5",
    "Cdim/A": "x07878 001324 5",
    "Cdim/B": "x21202 031204 1",
    "C#dim/E": "0x2323 001324 1",
    "C#dim/A": "5x5320 304210 2",
    "Ddim/E": "02x131 020141 1 1:3-5",
    "Ddim/G": "3x310x 304100 1",
    "Ddim/G#": "456464 123141 3 4:0-5",
    "Ddim/B": "x2313x 023140 1",
    "D#dim/F": "1x1212 101213 1 1:0-4",
    "D#dim/A": "5x7575 103141 5 5:0-5",
    "D#dim/B": "7x7878 101213 5 7:0-4",
    "Edim/G": "3x232x 201310 1 2:2-4",
    "Edim/A": "5x5320 304210 2",
    "Fdim/D": "xx0101 000102 1",
    "Fdim/E": "020100 020100 1",
    "Fdim/G": "3x3434 101213 1 3:0-4",
    "Fdim/G#": "456464 123141 3 4:0-5",
    "Fdim/B": "x2x134 020134 1",
    "F#dim/F": "xx3545 001324 3",
    "F#dim/A": "x07878 001324 5",
    "F#dim/B": "x2121x 031420 1",
    "Gdim/E": "0x2323 001324 1",
    "Gdim/A": "5x5320 304210 2",
    "G#dim/D": "xx0101 000102 1",
    "G#dim/E": "02x131 020141 1 1:3-5",
    "G#dim/G": "320001 320001 1",
    "G#dim/B": "x2313x 023140 1",
    "Adim/D": "x5454x 031420 3",
    "Adim/F": "1x1212 101213 1 1:0-4",
    "Adim/B": "7x7878 101213 5 7:0-4",
    "A#dim/C#": "x4x020 030010 1",
    "A#dim/E": "0x5653 002431 3",
    "A#dim/G": "3x2020 402030 1",
    "A#dim/A": "x02020 002030 1",
    "Bdim/D": "xx0101 000102 1",
    "Bdim/E": "02x131 020141 1 1:3-5",
    "Bdim/F": "1x3131 103141 1 1:0-5",
    "Bdim/G": "3x3434 101213 1 3:0-4",
    "Bdim/G#": "456464 123141 3 4:0-5",
    "Cdimb13/B": "797897 131241 7 7:0-5",
    "C#dimb13": "34x355 120134 3 3:0-3",
    "C#dimb13/G": "3xx355 100134 3 3:0-3",
    "C#dimb13/A": "5x5320 304210 2",
    Ddimb13: "45x466 120134 3 4:0-3",
    "Ddimb13/G#": "45x466 120134 3 4:0-3",
    "D#dimb13": "56x577 120134 5 5:0-3",
    "D#dimb13/A": "x0x412 000412 1",
    "D#dimb13/B": "7x7878 101213 5 7:0-4",
    Edimb13: "07x688 020134 5",
    Fdimb13: "x8x799 020134 7",
    "Fdimb13/B": "x2012x 030240 1",
    "F#dimb13": "x9x8aa 020134 7",
    "F#dimb13/F": "131231 131241 1 1:0-5",
    Gdimb13: "3x234x 201340 1",
    "G#dimb13": "4x345x 201340 3",
    "G#dimb13/E": "02x131 020141 1 1:3-5",
    "G#dimb13/G": "353453 131241 3 3:0-5",
    Adimb13: "5x456x 201340 3",
    "Adimb13/F": "1x1212 101213 1 1:0-4",
    "A#dimb13": "6x567x 201340 5",
    "A#dimb13/E": "07567x 031240 5",
    "A#dimb13/A": "x02022 002034 1",
    Bdimb13: "7x678x 201340 5",
    "Bdimb13/F": "1x3133 102134 1 1:0-3",
    "Bdimb13/G": "3x3434 101213 1 3:0-4",
    "C#m79,11": "242442 121341 1 2:0-5",
    "Dm79,11": "353553 121341 3 3:0-5",
    "Dm79,11/G": "353553 121341 3 3:0-5",
    "D#m79,11": "464664 121341 3 4:0-5",
    "Em79,11": "075775 021341 5 5:2-5",
    "Fm79,11": "x86886 021341 5 6:2-5",
    "F#m79,11": "x97997 021341 7 7:2-5",
    "F#m79,11/A": "x02100 002100 1",
    "Gm79,11": "xa8aa8 021341 7 8:2-5",
    "G#m79,11": "xb9bb9 021341 9 9:2-5",
    "Am79,11": "xcacca 021341 9 10:2-5",
    "Am79,11/G": "32001x 320010 1",
    "Bm79,11": "x20220 020340 1",
    "Csus4/D": "x5x563 020341 3",
    "Csus4/G": "333563 111341 3 3:0-5",
    "Csus4/G#": "43x111 430111 1 1:3-5",
    "Csus4/A": "x03211 003211 1 1:4-5",
    "Csus4/B": "7x9a87 103421 7 7:0-5",
    "C#sus4/E": "0x2122 002134 1",
    "C#sus4/A": "5x7675 103241 5 5:0-5",
    "C#sus4/B": "x24422 013411 1 2:1-5",
    "Dsus4/E": "07x785 020341 5",
    "Dsus4/F": "1xx233 100234 1",
    "Dsus4/A": "5xx785 100341 5 5:0-5",
    "Dsus4/A#": "x10033 010034 1",
    "Dsus4/B": "x20033 010034 1",
    "D#sus4/F": "x8x896 020341 6",
    "D#sus4/B": "7x9897 103241 7 7:0-5",
    "Esus4/F": "1x3200 103200 1",
    "Esus4/G": "3xx455 100234 3",
    "Esus4/A": "x02200 002300 1",
    "Fsus4/E": "032310 032410 1",
    "Fsus4/G": "3x331x 203410 1",
    "F#sus4/D#": "x64447 031114 4 4:2-4",
    "F#sus4/G": "3x442x 203410 1",
    "F#sus4/A": "5xx677 100234 5",
    "F#sus4/B": "x24422 013411 1 2:1-5",
    "Gsus4/E": "032010 032010 1",
    "Gsus4/F#": "2x4532 103421 2 2:0-5",
    "Gsus4/A": "557585 113141 5 5:0-5",
    "G#sus4/E": "07665x 042310 5",
    "G#sus4/A": "5x664x 203410 3",
    "G#sus4/B": "x2112x 031240 1",
    "Asus4/F": "100231 100243 1",
    "Asus4/F#": "2x0232 100243 1",
    "Asus4/G#": "4x6754 103421 4 4:0-5",
    "Asus4/B": "x20230 020340 1",
    "A#sus4/F": "111341 111341 1 1:0-5",
    "A#sus4/A": "5x7865 103421 5 5:0-5",
    "A#sus4/B": "7x886x 203410 5",
    "Bsus4/D": "x5445x 021130 3 4:2-3",
    "Bsus4/F#": "2x4452 102341 2 2:0-5",
    "Bsus4/G": "322000 423000 1",
    "Bsus4/G#": "4xx100 400100 1",
    "Bsus4/A": "x02200 002300 1",
    "C#7b13/G": "3x3201 304201 1",
    "D#7b13/E": "022020 023040 1",
    "E7b13/F": "1x011x 100230 1",
    F7b13: "1x1221 101231 1 1:0-5",
    "F7b13/B": "x21221 021341 1 1:2-5",
    "F#7b13/G": "3x233x 201340 1",
    G7b13: "3x3443 101231 1 3:0-5",
    "G#7b13/D": "x5455x 021340 3",
    "G#7b13/A": "x02212 002314 1",
    A7b13: "5x5665 101231 3 5:0-5",
    "A#7b13/E": "076776 021341 5 6:2-5",
    "A#7b13/B": "x2x132 020143 1",
    B7b13: "x21203 021304 1",
    "B7b13/F": "x87887 021341 5 7:2-5",
    "B7b13/A": "5x544x 203110 3 4:3-4",
    "C7sus4/F": "133311 123411 1 1:0-5",
    "C7sus4/G": "3x331x 203410 1",
    "C#7sus4/D#": "x64447 031114 4 4:2-4",
    "C#7sus4/E": "024100 024100 1",
    "C#7sus4/G": "3x442x 203410 1",
    "C#7sus4/A": "5xx677 100234 5",
    "C#7sus4/B": "x24422 013411 1 2:1-5",
    "D7sus4/E": "032010 032010 1",
    "D7sus4/F": "13x213 130214 1 1:0-4",
    "D7sus4/G": "355533 123411 3 3:0-5",
    "D7sus4/A": "557585 113141 5 5:0-5",
    "D#7sus4/E": "07665x 042310 5",
    "D#7sus4/A": "5x664x 203410 3",
    "D#7sus4/B": "x2112x 031240 1",
    "E7sus4/F": "100231 100243 1",
    "E7sus4/F#": "2x0232 100243 1",
    "E7sus4/G": "3x020x 300200 1",
    "E7sus4/A": "x0223x 002340 1",
    "E7sus4/B": "x20230 020340 1",
    "F7sus4/B": "7x886x 203410 5",
    "F#7sus4/D": "x5445x 021130 3 4:2-3",
    "F#7sus4/G": "322000 423000 1",
    "F#7sus4/G#": "4xx100 400100 1",
    "F#7sus4/A": "x02200 002300 1",
    "F#7sus4/B": "799977 123411 7 7:0-5",
    "G7sus4/D": "x5x563 020341 3",
    "G7sus4/G#": "43x111 430111 1 1:3-5",
    "G7sus4/A": "557565 113121 5 5:0-5",
    "G#7sus4/E": "0x2122 002134 1",
    "G#7sus4/A": "5x7675 103241 5 5:0-5",
    "G#7sus4/B": "x24422 013411 1 2:1-5",
    "A7sus4/E": "07x785 020341 5",
    "A7sus4/F": "1xx233 100234 1",
    "A7sus4/A#": "x10033 010034 1",
    "A7sus4/B": "x20033 010034 1",
    "A#7sus4/C": "x33544 011423 3 3:1-2",
    "A#7sus4/F": "x8x896 020341 6",
    "A#7sus4/B": "7x9897 103241 7 7:0-5",
    "B7sus4/E": "02x200 020300 1",
    "B7sus4/F": "1x3200 103200 1",
    "B7sus4/G": "3xx455 100234 3",
    "B7sus4/A": "x02200 002300 1",
    "Caug/E": "0x2110 003120 1",
    "Caug/F": "13211x 132110 1 1:0-4",
    "Caug/A": "576555 132111 5 5:0-5",
    "Caug/B": "x22454 011243 2 2:1-2",
    "C#aug/F": "1x3221 104231 1 1:0-5",
    "C#aug/A": "5x7665 104231 5 5:0-5",
    "Daug/G": "35433x 132110 3 3:0-4",
    "Daug/B": "x24332 014231 1 2:1-5",
    "D#aug/D": "x55433 034211 3 3:4-5",
    "D#aug/E": "022000 023000 1",
    "D#aug/G": "32100x 321000 1",
    "D#aug/A": "5x544x 203110 3 4:3-4",
    "D#aug/B": "x2x443 010342 1",
    "Eaug/F": "133111 134111 1 1:0-5",
    "Eaug/A": "576555 132111 5 5:0-5",
    "Faug/E": "002220 001230 1",
    "Faug/A": "5x7665 104231 5 5:0-5",
    "F#aug/D": "xx0332 000231 1",
    "F#aug/F": "113331 113331 1 1:0-5",
    "F#aug/G": "355333 134111 3 3:0-5",
    "F#aug/B": "x24332 014231 1 2:1-5",
    "Gaug/E": "021000 021000 1",
    "Gaug/A": "5x544x 203110 3 4:3-4",
    "Gaug/B": "x2x443 010342 1",
    "G#aug/E": "0x2110 003120 1",
    "G#aug/F": "13211x 132110 1 1:0-4",
    "G#aug/G": "332010 342010 1",
    "G#aug/A": "x02210 002310 1",
    "Aaug/F": "1x3221 104231 1 1:0-5",
    "A#aug/D": "xx0332 000231 1",
    "A#aug/G": "35433x 132110 3 3:0-4",
    "A#aug/A": "557775 112341 5 5:0-5",
    "A#aug/B": "x24432 014321 1 2:1-5",
    "Baug/E": "021000 021000 1",
    "Baug/G": "32100x 321000 1",
    "Baug/A": "5x544x 203110 3 4:3-4",
    "Cdim7/F": "x8787x 031420 5",
    "Cdim7/F#": "2x4242 103141 1 2:0-5",
    "Cdim7/A": "x07878 001324 5",
    "Cdim7/B": "x21202 031204 1",
    "C#dim7/E": "0x2323 001324 1",
    "C#dim7/A": "5x5320 304210 2",
    "Ddim7/E": "02x131 020141 1 1:3-5",
    "Ddim7/G": "3x310x 304100 1",
    "Ddim7/G#": "456464 123141 3 4:0-5",
    "Ddim7/B": "x2313x 023140 1",
    "D#dim7/F": "1x1212 101213 1 1:0-4",
    "D#dim7/A": "5x7575 103141 5 5:0-5",
    "D#dim7/B": "7x7878 101213 5 7:0-4",
    "Edim7/G": "3x232x 201310 1 2:2-4",
    "Edim7/A": "5x5320 304210 2",
    "Fdim7/D": "xx0101 000102 1",
    "Fdim7/E": "020100 020100 1",
    "Fdim7/G": "3x3434 101213 1 3:0-4",
    "Fdim7/G#": "456464 123141 3 4:0-5",
    "Fdim7/B": "x2x134 020134 1",
    "F#dim7/F": "xx3545 001324 3",
    "F#dim7/A": "x07878 001324 5",
    "F#dim7/B": "x2121x 031420 1",
    "Gdim7/E": "0x2323 001324 1",
    "Gdim7/A": "5x5320 304210 2",
    "G#dim7/D": "xx0101 000102 1",
    "G#dim7/E": "02x131 020141 1 1:3-5",
    "G#dim7/G": "320001 320001 1",
    "G#dim7/B": "x2313x 023140 1",
    "Adim7/D": "x5454x 031420 3",
    "Adim7/F": "1x1212 101213 1 1:0-4",
    "Adim7/B": "7x7878 101213 5 7:0-4",
    "A#dim7/C#": "x4x020 030010 1",
    "A#dim7/E": "0x5653 002431 3",
    "A#dim7/G": "3x2020 402030 1",
    "A#dim7/A": "x02020 002030 1",
    "Bdim7/D": "xx0101 000102 1",
    "Bdim7/E": "02x131 020141 1 1:3-5",
    "Bdim7/F": "1x3131 103141 1 1:0-5",
    "Bdim7/G": "3x3434 101213 1 3:0-4",
    "Bdim7/G#": "456464 123141 3 4:0-5",
    "C#13/B": "7x886x 203410 5",
    "D13/A": "x04500 003400 3",
    "E13/A": "556675 112341 5 5:0-5",
    "G13/D": "x53200 042100 2",
    "G13/F": "1x3200 103200 1",
    "A13/E": "02x022 020034 1",
    "A13/G": "3x442x 203410 1",
    "B13/A": "5x664x 203410 3",
    "Dm11/G": "353553 121341 3 3:0-5",
    "F#m11/A": "x02100 002100 1",
    "Am11/G": "32001x 320010 1",
    "Cmaj9/E": "020030 020040 1",
    "Cmaj9/G": "3x2430 201430 1",
    "Cmaj9/G#": "4x0100 400100 1",
    "Cmaj9/A": "x00000 000000 1",
    "C#maj9/C": "x33544 011423 3 3:1-2",
    "C#maj9/F": "131111 131111 1 1:0-5",
    "C#maj9/A": "x01211 001211 1 1:2-5",
    "Dmaj9/A": "x02222 001111 1 2:2-5",
    "Dmaj9/B": "x22222 011111 1 2:1-5",
    "D#maj9/G": "353333 131111 3 3:0-5",
    "Emaj9/B": "7x687x 201430 5",
    "Fmaj9/G": "3x2210 402310 1",
    "Fmaj9/A": "x02010 002010 1",
    "Gmaj9/E": "077777 011111 5 7:1-5",
    "Gmaj9/A": "x04432 003421 1",
    "Gmaj9/B": "x24232 013121 1 2:1-5",
    "G#maj9/F": "x88888 011111 5 8:1-5",
    "G#maj9/A#": "635343 413121 3 3:1-5",
    "Amaj9/E": "022120 023140 1",
    "A#maj9/A": "557565 113121 5 5:0-5",
    "Emmaj9/G": "32x442 210341 1 2:1-5",
    "F#mmaj9/A": "x0x664 000341 3",
    "G#mmaj9/B": "7xx886 200341 5",
    "Bmmaj9/D": "x54322 043211 2 2:4-5"
  },
  guitar_7: {
    C: "0332010 0342010 1",
    "C/C#": "xx4x020 0030010 1",
    "C/D": "xx5x553 0020341 3",
    "C/E": "x032010 0032010 1",
    "C/F": "5333553 2111341 3 3:1-6",
    "C/G": "x332010 0342010 1",
    "C/A": "xx02210 0002310 1",
    "C/A#": "xx12010 0013020 1",
    "C/B": "xx22000 0023000 1",
    "C#": "1143121 1143121 1 1:0-6",
    "C#/C": "0133111 0134111 1 1:1-6",
    "C#/F": "x143121 0143121 1 1:1-6",
    "C#/G#": "x446664 0112341 3 4:1-6",
    "C#/A": "x5x7665 0104231 5 5:1-6",
    D: "2xx0232 1000243 1",
    "D/C": "0x30212 0040213 1",
    "D/D#": "3xx4242 2003141 1 2:4-6",
    "D/E": "x070775 0020341 5",
    "D/F#": "x2x0232 0100243 1",
    "D/G": "7555775 2111341 5 5:1-6",
    "D/A": "xx00232 0000132 1",
    "D/B": "xx24432 0014321 1 2:2-6",
    "D#": "3365343 1143121 3 3:0-6",
    "D#/C": "0335543 0113421 3 3:1-6",
    "D#/D": "2xx0333 1000234 1",
    "D#/F": "xx8x886 0020341 5",
    "D#/G": "x365343 0143121 3 3:1-6",
    "D#/A#": "x6x5343 0403121 3 3:4-6",
    "D#/B": "xx2x443 0010342 1",
    E: "x022100 0023100 1",
    "E/C": "0x3211x 0032110 1 1:4-5",
    "E/D": "xx56454 0024131 3 4:4-6",
    "E/G#": "x4xx100 0400100 1",
    "E/A": "xx02100 0002100 1",
    "E/B": "xx22100 0023100 1",
    F: "x133211 0134211 1 1:1-6",
    "F/C": "0133211 0134211 1 1:1-6",
    "F/D": "2xx323x 1003240 1",
    "F/D#": "31x1211 3101211 1 1:1-6",
    "F/E": "x00xx10 0000010 1",
    "F/G": "x3x3565 0101243 3 3:1-3",
    "F/A": "xx03211 0003211 1 1:5-6",
    "F#": "x244322 0134211 1 2:1-6",
    "F#/C#": "xx44322 0034211 1 2:5-6",
    "F#/D": "xxx0332 0000231 1",
    "F#/A#": "x6x467x 0201340 4",
    G: "x320003 0210003 1",
    "G/D": "2320003 1320004 1",
    "G/E": "40x2450 2001340 2",
    "G/F": "x1x0003 0100004 1",
    "G/F#": "x2x4432 0103421 1 2:1-6",
    "G/A": "x5x543x 0304210 3",
    "G/B": "xx20033 0010034 1",
    "G#": "x466544 0134211 3 4:1-6",
    "G#/C": "xx3111x 0031110 1 1:3-5",
    "G#/D#": "xx66544 0034211 3 4:5-6",
    "G#/E": "x0x2110 0003120 1",
    "G#/F": "5xx356x 2001340 3",
    "G#/G": "x335543 0113421 3 3:1-6",
    A: "xx02220 0002340 1",
    "A/C#": "1xx2220 1002340 1",
    "A/D": "2xx0220 1000230 1",
    "A/E": "x0x2220 0002340 1",
    "A/F": "x1x3221 0104231 1 1:1-6",
    "A/G": "x3x2020 0402030 1",
    "A/B": "x7x765x 0304210 5",
    "A#": "x113331 0113331 1 1:1-6",
    "A#/C": "0x30331 0020341 1",
    "A#/D": "xx5333x 0031110 3 3:3-5",
    "A#/F": "x113331 0113331 1 1:1-6",
    "A#/G": "x355333 0134111 3 3:1-6",
    "A#/A": "x557765 0113421 5 5:1-6",
    B: "xx24442 0012341 1 2:2-6",
    "B/D#": "3xx444x 1002340 1",
    "B/F#": "x2x4442 0102341 1 2:1-6",
    "B/G": "x32100x 0321000 1",
    "B/A": "xx04242 0003141 1 2:4-6",
    Cm: "0xx1013 0001024 1",
    "Cm/D#": "xxx1013 0001024 1",
    "Cm/G": "x335543 0113421 3 3:1-6",
    "Cm/A": "xx05543 0003421 3",
    "Cm/A#": "x635343 0413121 3 3:2-6",
    "Cm/B": "xx2x443 0010342 1",
    "C#m": "1xx212x 1003240 1",
    "C#m/C": "0x3211x 0032110 1 1:4-5",
    "C#m/E": "x07665x 0042310 5",
    "C#m/G": "x3x2020 0402030 1",
    "C#m/G#": "x446654 0113421 3 4:1-6",
    "C#m/A": "xx02220 0002340 1",
    "C#m/A#": "x6x665x 0203410 3",
    "C#m/B": "xx22454 0011243 2 2:2-3",
    Dm: "x100231 0100243 1",
    "Dm/C": "0x30231 0030241 1",
    "Dm/F": "xxx3231 0003241 1",
    "Dm/A": "xx00231 0000241 1",
    "Dm/B": "xx20231 0020341 1",
    "D#m": "3xx434x 1003240 1",
    "D#m/C": "08x887x 0203410 5",
    "D#m/D": "xxx0332 0000231 1",
    "D#m/F#": "x2x4342 0103241 1 2:1-6",
    "D#m/A": "xx04242 0003141 1 2:4-6",
    "D#m/A#": "x668876 0113421 5 6:1-6",
    "D#m/B": "xx24442 0012341 1 2:2-6",
    Em: "x022000 0023000 1",
    "Em/C": "0332010 0342010 1",
    "Em/C#": "xx4x020 0030010 1",
    "Em/D": "2x20000 2030000 1",
    "Em/G": "x322000 0423000 1",
    "Em/A": "xx02000 0002000 1",
    "Em/B": "xx22000 0023000 1",
    Fm: "x133111 0134111 1 1:1-6",
    "Fm/C": "0133111 0134111 1 1:1-6",
    "Fm/D": "xx5x564 0020341 3",
    "Fm/D#": "31x1111 3101111 1 1:1-6",
    "Fm/E": "x0x2110 0003120 1",
    "Fm/G#": "x43x111 0430111 1 1:4-6",
    "F#m": "x244222 0134111 1 2:1-6",
    "F#m/C#": "xx44222 0034111 1 2:4-6",
    "F#m/D": "2254232 1143121 2 2:0-6",
    "F#m/D#": "3xx4242 2003141 1 2:4-6",
    "F#m/E": "x002220 0001230 1",
    "F#m/F": "x1x3221 0104231 1 1:1-6",
    "F#m/A": "x5x7675 0103241 5 5:1-6",
    Gm: "x3x033x 0200340 1",
    "Gm/D": "2xx0333 1000234 1",
    "Gm/E": "x0x2333 0001234 1",
    "Gm/F": "x113331 0113331 1 1:1-6",
    "Gm/A#": "xx10033 0010034 1",
    "G#m": "x466444 0134111 3 4:1-6",
    "G#m/D#": "xx66444 0034111 3 4:4-6",
    "G#m/E": "x022100 0023100 1",
    "G#m/F": "xxx3444 0001234 1",
    "G#m/F#": "6xx444x 3001110 3 4:3-5",
    "G#m/G": "x32100x 0321000 1",
    "G#m/B": "x7x9897 0103241 7 7:1-6",
    Am: "xx02210 0002310 1",
    "Am/C": "0x32210 0042310 1",
    "Am/E": "x00xx10 0000010 1",
    "Am/F": "x133211 0134211 1 1:1-6",
    "Am/F#": "x2x221x 0203410 1",
    "Am/G": "x3x2210 0402310 1",
    "A#m": "xx13321 0014321 1 1:2-6",
    "A#m/C#": "1xx3321 1003421 1 1:0-6",
    "A#m/F": "x1x3321 0103421 1 1:1-6",
    "A#m/G": "x3x332x 0203410 1",
    "A#m/A": "x5x7665 0104231 5 5:1-6",
    Bm: "xx24432 0014321 1 2:2-6",
    "Bm/D": "2xx4432 1003421 1 2:0-6",
    "Bm/F#": "x2x4432 0103421 1 2:1-6",
    "Bm/G": "x320003 0210003 1",
    "Bm/G#": "x4x443x 0203410 1",
    "Bm/A": "xx04432 0003421 1",
    C7: "0x32310 0032410 1",
    "C7/E": "x032310 0032410 1",
    "C7/G": "x3x2310 0302410 1",
    "C7/A#": "xx12010 0013020 1",
    "C#7": "11x3421 1103421 1 1:0-6",
    "C#7/D": "xxx0101 0000102 1",
    "C#7/F": "5446464 2113141 3 4:1-6",
    "C#7/G": "7xx9a87 1003421 7 7:0-6",
    "C#7/G#": "x446464 0113141 3 4:1-6",
    "C#7/B": "x7x666x 0201110 5 6:3-5",
    D7: "2xx0212 2000314 1",
    "D7/C": "0x30212 0040213 1",
    "D7/F#": "x2x0212 0200314 1",
    "D7/A": "xx00212 0000213 1",
    "D#7": "33x5643 1103421 3 3:0-6",
    "D#7/C#": "xx45343 0024131 3 3:4-6",
    "D#7/E": "x0x5653 0002431 3",
    "D#7/G": "x3x5643 0103421 3 3:1-6",
    "D#7/A": "x5x564x 0203410 3",
    "D#7/A#": "x6x564x 0302410 3",
    E7: "x020100 0020100 1",
    "E7/D": "2xx0100 2000100 1",
    "E7/F": "x1x3131 0103141 1 1:1-6",
    "E7/G#": "x4x0100 0400100 1",
    "E7/B": "xx22130 0023140 1",
    F7: "x1x121x 0102430 1",
    "F7/C": "0131241 0131241 1 1:1-6",
    "F7/D#": "31x1211 3101211 1 1:1-6",
    "F7/F#": "x2x4242 0103141 1 2:1-6",
    "F7/A": "xx01211 0001211 1 1:3-6",
    "F7/B": "x7x786x 0203410 5",
    "F#7": "66x8976 1103421 6 6:0-6",
    "F#7/C": "0x32310 0032410 1",
    "F#7/C#": "x9x897x 0302410 7",
    "F#7/E": "42x2322 3101211 1 2:1-6",
    "F#7/G": "7xx898x 1002430 7",
    "F#7/A#": "x6x8976 0103421 6 6:1-6",
    G7: "x320001 0320001 1",
    "G7/D": "2xx0001 2000001 1",
    "G7/F": "x1x0003 0100004 1",
    "G7/G#": "x456464 0123141 3 4:1-6",
    "G7/B": "x7x9a87 0103421 7 7:1-6",
    "G#7": "x464574 0131241 4 4:1-6",
    "G#7/C": "x8xab98 0103421 8 8:1-6",
    "G#7/D": "22x4532 1103421 2 2:0-6",
    "G#7/D#": "xx64574 0031241 4 4:3-6",
    "G#7/F#": "6xx4544 3001211 3 4:3-6",
    "G#7/A": "x5x7575 0103141 5 5:1-6",
    A7: "xx02020 0002030 1",
    "A7/C#": "1xx2020 1002030 1",
    "A7/E": "x0x2020 0002030 1",
    "A7/G": "x3x2020 0402030 1",
    "A#7": "x686796 0131241 6 6:1-6",
    "A#7/D": "2xx3131 2003141 1 1:4-6",
    "A#7/E": "4xx6754 1003421 4 4:0-6",
    "A#7/F": "x1x3131 0103141 1 1:1-6",
    "A#7/G#": "8xx6766 3001211 5 6:3-6",
    "A#7/B": "xx2x134 0020134 1",
    B7: "xx21202 0031204 1",
    "B7/C": "0x3x245 0020134 2",
    "B7/D#": "3x21202 2011304 1",
    "B7/F": "55x7865 1103421 5 5:0-6",
    "B7/F#": "x2x4242 0103141 1 2:1-6",
    "B7/A": "xx04242 0003141 1 2:4-6",
    Cm7: "0335343 0113121 3 3:1-6",
    "Cm7/F": "x111341 0111341 1 1:1-6",
    "Cm7/A#": "x635343 0413121 3 3:2-6",
    "Cm7/B": "x7xx886 0200341 5",
    "C#m7": "x446454 0113121 3 4:1-6",
    "C#m7/C": "0x3210x 0032100 1",
    "C#m7/D": "xx56454 0024131 3 4:4-6",
    "C#m7/E": "x022100 0023100 1",
    "C#m7/F#": "x2x4452 0102341 2 2:1-6",
    "C#m7/G": "x322000 0423000 1",
    "C#m7/G#": "x4xx100 0400100 1",
    "C#m7/A": "xx02200 0002300 1",
    "C#m7/B": "xx22454 0011243 2 2:2-3",
    Dm7: "xxx0211 0000211 1 1:5-6",
    "Dm7/C": "0x30231 0030241 1",
    "Dm7/D#": "31x1211 3101211 1 1:1-6",
    "Dm7/F": "x133211 0134211 1 1:1-6",
    "Dm7/G": "x333563 0111341 3 3:1-6",
    "Dm7/G#": "x43x111 0430111 1 1:4-6",
    "Dm7/A": "x557565 0113121 5 5:1-6",
    "D#m7": "3xx4322 2004311 1 2:5-6",
    "D#m7/C#": "x968676 0413121 6 6:2-6",
    "D#m7/D": "xx54322 0043211 2 2:5-6",
    "D#m7/A": "x5x7675 0103241 5 5:1-6",
    "D#m7/B": "xx24422 0013411 1 2:2-6",
    Em7: "x020030 0020040 1",
    "Em7/C": "0x32030 0032040 1",
    "Em7/D": "2x20000 2030000 1",
    "Em7/F": "x1x0003 0100004 1",
    "Em7/G": "x320003 0210003 1",
    "Em7/A": "x5xx785 0100341 5 5:1-6",
    "Em7/A#": "xx10033 0010034 1",
    "Em7/B": "xx20033 0010034 1",
    Fm7: "x131111 0131111 1 1:1-6",
    "Fm7/C": "xx33544 0011423 3 3:2-3",
    "Fm7/D#": "31x1111 3101111 1 1:1-6",
    "Fm7/E": "4476544 1143211 4 4:0-6",
    "Fm7/B": "x7x9897 0103241 7 7:1-6",
    "F#m7": "x242222 0131111 1 2:1-6",
    "F#m7/C": "0002210 0003210 1",
    "F#m7/C#": "1xx2220 1002340 1",
    "F#m7/D": "2xx0230 1000240 1",
    "F#m7/E": "x002220 0001230 1",
    "F#m7/F": "5587655 1143211 5 5:0-6",
    "F#m7/G": "7xx5655 3001211 5 5:3-6",
    "F#m7/A": "xx02220 0002340 1",
    "F#m7/B": "xx24252 0013141 2 2:2-6",
    Gm7: "x31x331 0210341 1 1:2-6",
    "Gm7/C": "0335363 0113141 3 3:1-6",
    "Gm7/F": "x1x033x 0100340 1",
    "G#m7": "x464444 0131111 3 4:1-6",
    "G#m7/D": "2xx4432 1003421 1 2:0-6",
    "G#m7/D#": "xx64447 0031114 4 4:3-5",
    "G#m7/E": "x024100 0024100 1",
    "G#m7/F#": "6xx444x 3001110 3 4:3-5",
    "G#m7/G": "x32x442 0210341 1 2:2-6",
    "G#m7/A": "x5x444x 0201110 3 4:3-5",
    "G#m7/B": "xx24442 0012341 1 2:2-6",
    Am7: "xx02010 0002010 1",
    "Am7/C": "0332010 0342010 1",
    "Am7/D": "2xx0213 2000314 1",
    "Am7/D#": "3335543 1113421 3 3:0-6",
    "Am7/E": "x032010 0032010 1",
    "Am7/F": "x13x213 0130214 1 1:1-5",
    "Am7/G": "x3x2210 0402310 1",
    "Am7/A#": "xx12010 0013020 1",
    "A#m7": "x686666 0131111 5 6:1-6",
    "A#m7/E": "x07665x 0042310 5",
    "A#m7/G#": "x413121 0413121 1 1:2-6",
    "A#m7/A": "xx0x664 0000341 3",
    Bm7: "xx24232 0013121 1 2:2-6",
    "Bm7/C": "0x30212 0040213 1",
    "Bm7/D": "2254232 1143121 2 2:0-6",
    "Bm7/E": "x022435 0011324 2 2:2-3",
    "Bm7/F": "x100231 0100243 1",
    "Bm7/F#": "x2x0232 0100243 1",
    "Bm7/G": "x3x020x 0300200 1",
    "Bm7/A": "xx04432 0003421 1",
    Cadd9: "0x32030 0032040 1",
    "Cadd9/D": "xx5x553 0020341 3",
    "Cadd9/G#": "x4x6754 0103421 4 4:1-6",
    "Cadd9/A": "xx0223x 0002340 1",
    "Cadd9/A#": "xx10030 0010040 1",
    "C#add9": "xx46644 0013411 3 4:2-6",
    "C#add9/C": "xx33544 0011423 3 3:2-3",
    "C#add9/A": "x5x7865 0103421 5 5:1-6",
    Dadd9: "2xx0230 1000240 1",
    "Dadd9/E": "x070775 0020341 5",
    "Dadd9/B": "x799977 0123411 7 7:1-6",
    "D#add9": "xx68866 0013411 5 6:2-6",
    "D#add9/C": "0335563 0112341 3 3:1-6",
    "D#add9/F": "xx8x886 0020341 5",
    "D#add9/B": "x7x9a87 0103421 7 7:1-6",
    Eadd9: "x022102 0023104 1",
    Fadd9: "x13x213 0130214 1 1:1-5",
    "Fadd9/D": "2x00233 1000234 1",
    "Fadd9/G": "x3x3565 0101243 3 3:1-3",
    "F#add9": "x24x324 0130214 1 2:1-5",
    Gadd9: "x3x020x 0300200 1",
    "Gadd9/E": "x02x200 0020300 1",
    "Gadd9/A": "x5x543x 0304210 3",
    "G#add9": "x46x546 0130214 3 4:1-5",
    "G#add9/E": "x032310 0032410 1",
    "G#add9/F": "x133311 0123411 1 1:1-6",
    Aadd9: "xx02200 0002300 1",
    "Aadd9/B": "x7x765x 0304210 5",
    "A#add9": "xx13311 0013411 1 1:2-6",
    "A#add9/C": "0x30331 0020341 1",
    "A#add9/F#": "x2x4532 0103421 2 2:1-6",
    "A#add9/G": "x355533 0123411 3 3:1-6",
    "A#add9/A": "x557565 0113121 5 5:1-6",
    Badd9: "xx24422 0013411 1 2:2-6",
    "C#5": "0x3211x 0032110 1 1:4-5",
    "C#5/E": "x0x2110 0003120 1",
    "C#5/F": "x13211x 0132110 1 1:1-5",
    "C#5/A": "x576555 0132111 5 5:1-6",
    "C#5/B": "xx22454 0011243 2 2:2-3",
    "C##5": "11x3221 1104231 1 1:0-6",
    "C##5/C": "0133211 0134211 1 1:1-6",
    "C##5/D": "2xx323x 1003240 1",
    "C##5/F": "x1x3221 0104231 1 1:1-6",
    "C##5/A": "x5x7665 0104231 5 5:1-6",
    "D#5": "xxx0332 0000231 1",
    "D#5/G": "x35433x 0132110 3 3:1-5",
    "D#5/B": "xx24332 0014231 1 2:2-6",
    "D##5": "33x5443 1104231 3 3:0-6",
    "D##5/C": "08a988x 0132110 7 8:1-5",
    "D##5/D": "xx55433 0034211 3 3:5-6",
    "D##5/E": "x022000 0023000 1",
    "D##5/G": "x32100x 0321000 1",
    "D##5/A": "x5x544x 0203110 3 4:4-5",
    "D##5/B": "xx2x443 0010342 1",
    "E#5": "x0x2110 0003120 1",
    "E#5/C": "0x3211x 0032110 1 1:4-5",
    "E#5/F": "x133111 0134111 1 1:1-6",
    "E#5/A": "x576555 0132111 5 5:1-6",
    "F#5": "x1x3221 0104231 1 1:1-6",
    "F#5/D": "2xxx221 2000341 1",
    "F#5/E": "x002220 0001230 1",
    "F#5/A": "x5x7665 0104231 5 5:1-6",
    "F##5": "x2x4332 0104231 1 2:1-6",
    "F##5/D": "xxx0332 0000231 1",
    "F##5/F": "x113331 0113331 1 1:1-6",
    "F##5/G": "x355333 0134111 3 3:1-6",
    "F##5/B": "xx24332 0014231 1 2:2-6",
    "G#5": "x32100x 0321000 1",
    "G#5/C": "08a988x 0132110 7 8:1-5",
    "G#5/E": "x021000 0021000 1",
    "G#5/F#": "6xx444x 3001110 3 4:3-5",
    "G#5/A": "x5x544x 0203110 3 4:4-5",
    "G#5/B": "xx2x443 0010342 1",
    "G##5": "x4x6554 0104231 3 4:1-6",
    "G##5/C": "0x3211x 0032110 1 1:4-5",
    "G##5/E": "x0x2110 0003120 1",
    "G##5/F": "x13211x 0132110 1 1:1-5",
    "G##5/G": "x332010 0342010 1",
    "G##5/A": "xx02210 0002310 1",
    "A#5": "x5x7665 0104231 5 5:1-6",
    "A#5/D": "2xxx221 2000341 1",
    "A#5/F": "x1x3221 0104231 1 1:1-6",
    "A##5": "x6x8776 0104231 5 6:1-6",
    "A##5/D": "xxx0332 0000231 1",
    "A##5/G": "x35433x 0132110 3 3:1-5",
    "A##5/A": "x557775 0112341 5 5:1-6",
    "A##5/B": "xx24432 0014321 1 2:2-6",
    "B#5": "xx2x443 0010342 1",
    "B#5/C": "0335543 0113421 3 3:1-6",
    "B#5/E": "x021000 0021000 1",
    "B#5/G": "x32100x 0321000 1",
    "B#5/A": "x5x544x 0203110 3 4:4-5",
    C6: "0x32210 0042310 1",
    "C6/C#": "100x020 1000020 1",
    "C6/D": "2xx0230 1000240 1",
    "C6/E": "x00xx10 0000010 1",
    "C6/F": "xxx3210 0003210 1",
    "C6/G": "x3x2210 0402310 1",
    "C6/A": "xx02210 0002310 1",
    "C#6": "x9x8a9x 0201430 7",
    "C#6/G": "x3x332x 0203410 1",
    D6: "2xx0202 1000203 1",
    "D6/D#": "3x21202 2011304 1",
    "D6/E": "x077777 0011111 5 7:2-6",
    "D6/F#": "x2x4432 0103421 1 2:1-6",
    "D6/G": "x3x443x 0103420 1",
    "D6/A": "xx04432 0003421 1",
    "D6/B": "xx24432 0014321 1 2:2-6",
    "D#6": "3335543 1113421 3 3:0-6",
    "D#6/C": "0335543 0113421 3 3:1-6",
    "D#6/E": "x032010 0032010 1",
    "D#6/F": "xx88888 0011111 5 8:2-6",
    "D#6/G": "x335543 0113421 3 3:1-6",
    "D#6/A": "x5x554x 0203410 3",
    "D#6/A#": "x635343 0413121 3 3:2-6",
    E6: "x022120 0023140 1",
    "E6/A": "xx02120 0002130 1",
    F6: "x1x3231 0103241 1 1:1-6",
    "F6/C": "0x30231 0030241 1",
    "F6/D": "2xx323x 1003240 1",
    "F6/F#": "x200x12 0100023 1",
    "F6/A": "x557765 0113421 5 5:1-6",
    "F6/B": "xx20231 0020341 1",
    "F#6": "x2x4342 0103241 1 2:1-6",
    "F#6/C": "08x887x 0203410 5",
    "F#6/F": "x111341 0111341 1 1:1-6",
    "F#6/B": "xx24342 0013241 1 2:2-6",
    G6: "x320000 0210000 1",
    "G6/C": "0x32000 0032000 1",
    "G6/D": "2x20000 2030000 1",
    "G6/E": "40x2450 2001340 2",
    "G6/F#": "x2x4452 0102341 2 2:1-6",
    "G6/G#": "x4xx100 0400100 1",
    "G6/A": "xx02200 0002300 1",
    "G6/B": "xx22000 0023000 1",
    "G#6": "x43x111 0430111 1 1:4-6",
    "G#6/C": "0133111 0134111 1 1:1-6",
    "G#6/D": "xx5x564 0020341 3",
    "G#6/D#": "31x1111 3101111 1 1:1-6",
    "G#6/F": "5xx356x 2001340 3",
    "G#6/G": "x333563 0111341 3 3:1-6",
    "G#6/A": "xx03211 0003211 1 1:5-6",
    A6: "xx02222 0001111 1 2:3-6",
    "A6/D": "xxx0222 0000111 1 2:4-6",
    "A6/B": "xx24422 0013411 1 2:2-6",
    "A#6": "xx10033 0010034 1",
    "A#6/C": "0333333 0111111 1 3:1-6",
    "A#6/D": "2xx0333 1000234 1",
    "A#6/E": "x0x2333 0001234 1",
    "A#6/G": "x355333 0134111 3 3:1-6",
    "A#6/A": "x5xx785 0100341 5 5:1-6",
    "A#6/B": "xx20033 0010034 1",
    B6: "xx2x444 0010234 1",
    "B6/E": "x076444 0043111 4 4:4-6",
    "B6/F": "xxx3444 0001234 1",
    C69: "0x30233 0020134 1",
    "C69/D": "2xx0230 1000240 1",
    "C69/E": "x07x785 0020341 5",
    "C69/F": "x1x3230 0103240 1",
    "C69/A": "xx0223x 0002340 1",
    "C69/B": "xx20230 0020340 1",
    "C#69": "xx4334x 0021130 1 3:3-4",
    "C#69/C": "08x886x 0203410 5",
    "C#69/F": "x111341 0111341 1 1:1-6",
    "C#69/B": "x7x886x 0203410 5",
    D69: "2xx4200 1004200 1",
    "D69/E": "x077777 0011111 5 7:2-6",
    "D69/F#": "x2x4452 0102341 2 2:1-6",
    "D69/G": "x3x4453 0102341 3 3:1-6",
    "D69/A": "xx04200 0003100 1",
    "D69/B": "x799977 0123411 7 7:1-6",
    "D#69": "xx6556x 0021130 3 5:3-4",
    "D#69/C": "0335563 0112341 3 3:1-6",
    "D#69/D": "xx5x563 0020341 3",
    "D#69/F": "xx88888 0011111 5 8:2-6",
    "D#69/G": "x3x331x 0203410 1",
    E69: "x0x2122 0002134 1",
    "E69/A": "xx02122 0002134 1",
    "E69/B": "xx2x122 0020134 1",
    F69: "x1xx233 0100234 1",
    "F69/C": "0x30233 0020134 1",
    "F69/D": "2x00233 1000234 1",
    "F69/E": "x07x785 0020341 5",
    "F69/A": "x5xx785 0100341 5 5:1-6",
    "F#69": "x2xx344 0100234 1",
    "F#69/F": "xx8x896 0020341 6",
    "F#69/B": "xx2x344 0010234 1",
    G69: "x32223x 0211130 1 2:2-4",
    "G69/C": "0x3x455 0010234 3",
    "G69/D": "xx50455 0020134 3",
    "G69/E": "x02x200 0020300 1",
    "G69/F": "x1x3200 0103200 1",
    "G69/A": "xx02200 0002300 1",
    "G69/B": "xx20230 0020340 1",
    "G#69": "x4xx566 0100234 3",
    "G#69/C": "08x886x 0203410 5",
    "G#69/F": "x133311 0123411 1 1:1-6",
    "G#69/G": "x3x331x 0203410 1",
    A69: "xx04200 0003100 1",
    "A69/D": "xx5x677 0010234 5",
    "A69/E": "xx7x677 0020134 5",
    "A69/G": "x3x442x 0203410 1",
    "A69/B": "xx24422 0013411 1 2:2-6",
    "A#69": "x6xx788 0100234 5",
    "A#69/C": "0333333 0111111 1 3:1-6",
    "A#69/D": "xx5x563 0020341 3",
    "A#69/F": "xx8x788 0020134 5",
    "A#69/G": "x355533 0123411 3 3:1-6",
    "A#69/A": "x557585 0113141 5 5:1-6",
    B69: "xx2x122 0020134 1",
    "B69/A": "x5x664x 0203410 3",
    Cmaj7: "0x32000 0032000 1",
    "Cmaj7/D": "2x20000 2030000 1",
    "Cmaj7/E": "40x2450 2001340 2",
    "Cmaj7/F#": "x2x4452 0102341 2 2:1-6",
    "Cmaj7/G": "x322000 0423000 1",
    "Cmaj7/G#": "x4xx100 0400100 1",
    "Cmaj7/A": "xx02200 0002300 1",
    "Cmaj7/B": "xx22000 0023000 1",
    "C#maj7": "1143111 1143111 1 1:0-6",
    "C#maj7/C": "0133111 0134111 1 1:1-6",
    "C#maj7/D": "xx5x564 0020341 3",
    "C#maj7/D#": "31x1111 3101111 1 1:1-6",
    "C#maj7/F": "5xx356x 2001340 3",
    "C#maj7/G": "x333563 0111341 3 3:1-6",
    "C#maj7/G#": "x43x111 0430111 1 1:4-6",
    "C#maj7/A": "xx03211 0003211 1 1:5-6",
    Dmaj7: "xxx0222 0000111 1 2:4-6",
    "Dmaj7/A": "x5x7675 0103241 5 5:1-6",
    "Dmaj7/B": "xx24422 0013411 1 2:2-6",
    "D#maj7": "3365333 1143111 3 3:0-6",
    "D#maj7/C": "0x3103x 0031040 1",
    "D#maj7/D": "2xx0333 1000234 1",
    "D#maj7/E": "x0x2333 0001234 1",
    "D#maj7/G": "x355333 0134111 3 3:1-6",
    "D#maj7/A": "x5xx785 0100341 5 5:1-6",
    "D#maj7/A#": "xx10033 0010034 1",
    "D#maj7/B": "xx20033 0010034 1",
    Emaj7: "x0x110x 0001200 1",
    "Emaj7/F": "xxx3444 0001234 1",
    "Emaj7/B": "x7x9897 0103241 7 7:1-6",
    Fmaj7: "x1x2210 0103420 1",
    "Fmaj7/C": "0002210 0003210 1",
    "Fmaj7/C#": "1xx2220 1002340 1",
    "Fmaj7/D": "2xx0230 1000240 1",
    "Fmaj7/E": "x00xx10 0000010 1",
    "Fmaj7/G": "x3x2210 0402310 1",
    "Fmaj7/A": "xx02210 0002310 1",
    "F#maj7": "6698666 1143111 6 6:0-6",
    "F#maj7/G": "x3x332x 0203410 1",
    Gmaj7: "x3xx432 0200431 1",
    "Gmaj7/D": "2xx4432 1003421 1 2:0-6",
    "Gmaj7/D#": "xx64447 0031114 4 4:3-5",
    "Gmaj7/E": "x024000 0014000 1",
    "Gmaj7/F#": "x2x4432 0103421 1 2:1-6",
    "Gmaj7/A": "xx04432 0003421 1",
    "Gmaj7/B": "xx24432 0014321 1 2:2-6",
    "G#maj7": "x4x554x 0103420 3",
    "G#maj7/C": "0335543 0113421 3 3:1-6",
    "G#maj7/D#": "3335543 1113421 3 3:0-6",
    "G#maj7/E": "x032010 0032010 1",
    "G#maj7/F": "x1x3113 0103114 1 1:1-5",
    "G#maj7/G": "x335543 0113421 3 3:1-6",
    "G#maj7/A": "x5x554x 0203410 3",
    "G#maj7/A#": "x635343 0413121 3 3:2-6",
    Amaj7: "xx02120 0002130 1",
    "Amaj7/E": "x07665x 0042310 5",
    "A#maj7": "x6x776x 0103420 5",
    "A#maj7/C": "0x30231 0030241 1",
    "A#maj7/D": "2xx323x 1003240 1",
    "A#maj7/F": "x100231 0100243 1",
    "A#maj7/F#": "x2x0232 0100243 1",
    "A#maj7/G": "x35x335 0130114 3 3:1-5",
    "A#maj7/A": "x557765 0113421 5 5:1-6",
    "A#maj7/B": "xx20231 0020341 1",
    Bmaj7: "xx24342 0013241 1 2:2-6",
    "Bmaj7/C": "08x887x 0203410 5",
    "Bmaj7/E": "x0xx446 0000114 3 4:4-5",
    "Bmaj7/F": "x111341 0111341 1 1:1-6",
    "Cmaj7#5": "0x3210x 0032100 1",
    "Cmaj7#5/D": "xx56454 0024131 3 4:4-6",
    "Cmaj7#5/E": "x022100 0023100 1",
    "Cmaj7#5/G#": "x4xx100 0400100 1",
    "Cmaj7#5/A": "xx02100 0002100 1",
    "Cmaj7#5/B": "xx22454 0011243 2 2:2-3",
    "C#maj7#5": "xx43211 0043211 1 1:5-6",
    "C#maj7#5/C": "0133211 0134211 1 1:1-6",
    "C#maj7#5/D": "2xx3211 2004311 1 1:5-6",
    "C#maj7#5/D#": "31x1211 3101211 1 1:1-6",
    "C#maj7#5/F": "x133211 0134211 1 1:1-6",
    "C#maj7#5/G": "x3x3565 0101243 3 3:1-3",
    "C#maj7#5/A": "xx03211 0003211 1 1:5-6",
    "Dmaj7#5": "xx54322 0043211 2 2:5-6",
    "D#maj7#5": "xx65433 0043211 3 3:5-6",
    "D#maj7#5/D": "xx55433 0034211 3 3:5-6",
    "D#maj7#5/E": "x020030 0020040 1",
    "D#maj7#5/F": "x1x0003 0100004 1",
    "D#maj7#5/G": "x320003 0210003 1",
    "D#maj7#5/A": "x5x543x 0304210 3",
    "D#maj7#5/B": "xx20033 0010034 1",
    "Emaj7#5": "4476544 1143211 4 4:0-6",
    "Emaj7#5/F": "x131111 0131111 1 1:1-6",
    "Fmaj7#5": "5587655 1143211 5 5:0-6",
    "Fmaj7#5/C#": "1xx2220 1002340 1",
    "Fmaj7#5/D": "2xx0220 1000230 1",
    "Fmaj7#5/E": "x002220 0001230 1",
    "Fmaj7#5/G": "7xx5655 3001211 5 5:3-6",
    "Fmaj7#5/A": "xx02220 0002340 1",
    "Fmaj7#5/B": "x7x765x 0304210 5",
    "F#maj7#5": "6698766 1143211 6 6:0-6",
    "F#maj7#5/C": "0x30331 0020341 1",
    "F#maj7#5/F": "x113331 0113331 1 1:1-6",
    "F#maj7#5/G": "x353333 0131111 3 3:1-6",
    "Gmaj7#5": "x32x442 0210341 1 2:2-6",
    "Gmaj7#5/D#": "xx64447 0031114 4 4:3-5",
    "Gmaj7#5/E": "x02x042 0010042 1",
    "Gmaj7#5/F#": "6xx444x 3001110 3 4:3-5",
    "Gmaj7#5/A": "x5x444x 0201110 3 4:3-5",
    "Gmaj7#5/B": "xx24442 0012341 1 2:2-6",
    "G#maj7#5": "x43x553 0210341 3 3:2-6",
    "G#maj7#5/C": "0332010 0342010 1",
    "G#maj7#5/D": "xx5x553 0020341 3",
    "G#maj7#5/E": "x032010 0032010 1",
    "G#maj7#5/F": "5333553 2111341 3 3:1-6",
    "G#maj7#5/G": "x332010 0342010 1",
    "G#maj7#5/A": "xx02010 0002010 1",
    "G#maj7#5/A#": "xx12010 0013020 1",
    "Amaj7#5": "xx0x664 0000341 3",
    "A#maj7#5": "x6xx775 0200341 5",
    "A#maj7#5/C": "0x30212 0040213 1",
    "A#maj7#5/D": "2254232 1143121 2 2:0-6",
    "A#maj7#5/E": "x070775 0020341 5",
    "A#maj7#5/F#": "x2x0232 0100243 1",
    "A#maj7#5/G": "7555775 2111341 5 5:1-6",
    "A#maj7#5/A": "x557775 0112341 5 5:1-6",
    "A#maj7#5/B": "xx24232 0013121 1 2:2-6",
    "Bmaj7#5": "x7xx886 0200341 5",
    "Bmaj7#5/C": "0335343 0113121 3 3:1-6",
    "Bmaj7#5/F": "xx8x886 0020341 5",
    Cmaj713: "0x3x455 0010234 3",
    "Cmaj713/D": "xx50455 0020134 3",
    "Cmaj713/E": "x02x200 0020300 1",
    "Cmaj713/F": "x1x3200 0103200 1",
    "Cmaj713/G": "x3xx455 0100234 3",
    "Cmaj713/A": "xx02200 0002300 1",
    "C#maj713": "xx4x566 0010234 3",
    "C#maj713/F": "x133311 0123411 1 1:1-6",
    "C#maj713/G": "x3x331x 0203410 1",
    Dmaj713: "xx5x677 0010234 5",
    "Dmaj713/E": "xx7x677 0020134 5",
    "Dmaj713/G": "x3x442x 0203410 1",
    "Dmaj713/A": "x5xx677 0100234 5",
    "Dmaj713/B": "xx24422 0013411 1 2:2-6",
    "D#maj713": "xx6x788 0010234 5",
    "D#maj713/C": "0x3103x 0031040 1",
    "D#maj713/F": "xx8x788 0020134 5",
    "D#maj713/G": "x355533 0123411 3 3:1-6",
    "D#maj713/A": "x557585 0113141 5 5:1-6",
    Emaj713: "x77x899 0110234 7 7:1-2",
    "Emaj713/A": "x5x664x 0203410 3",
    "Emaj713/B": "xx2112x 0031240 1",
    Fmaj713: "x1x3230 0103240 1",
    "Fmaj713/C": "0x32230 0031240 1",
    "Fmaj713/D": "2xx0230 1000240 1",
    "Fmaj713/A": "xx0223x 0002340 1",
    "Fmaj713/B": "xx20230 0020340 1",
    "F#maj713": "x2x3342 0102341 1 2:1-6",
    "F#maj713/C": "08x886x 0203410 5",
    "F#maj713/F": "x111341 0111341 1 1:1-6",
    "F#maj713/B": "x7x886x 0203410 5",
    Gmaj713: "x3x4453 0102341 3 3:1-6",
    "Gmaj713/C": "0334453 0112341 3 3:1-6",
    "Gmaj713/D": "xx5445x 0021130 3 4:3-4",
    "Gmaj713/E": "x024000 0014000 1",
    "Gmaj713/F#": "x2x4452 0102341 2 2:1-6",
    "Gmaj713/A": "xx04200 0003100 1",
    "Gmaj713/B": "x799977 0123411 7 7:1-6",
    "G#maj713": "x4x556x 0102340 3",
    "G#maj713/C": "0335563 0112341 3 3:1-6",
    "G#maj713/D": "xx5x563 0020341 3",
    "G#maj713/F": "x1x3113 0103114 1 1:1-5",
    "G#maj713/G": "x333563 0111341 3 3:1-6",
    Amaj713: "xx02122 0002134 1",
    "Amaj713/E": "x0x2122 0002134 1",
    "Amaj713/B": "xx2x122 0020134 1",
    "A#maj713": "x6x778x 0102340 5",
    "A#maj713/C": "0x30233 0020134 1",
    "A#maj713/D": "2x00233 1000234 1",
    "A#maj713/E": "x07x785 0020341 5",
    "A#maj713/F": "x1xx233 0100234 1",
    "A#maj713/G": "x35x335 0130114 3 3:1-5",
    "A#maj713/A": "x5xx785 0100341 5 5:1-6",
    Bmaj713: "xx2x344 0010234 1",
    "Bmaj713/F": "xx8x896 0020341 6",
    Cmaj79: "0x32430 0021430 1",
    "Cmaj79/D": "2x20000 2030000 1",
    "Cmaj79/E": "x020030 0020040 1",
    "Cmaj79/G": "x3x2430 0201430 1",
    "Cmaj79/G#": "x4x0100 0400100 1",
    "Cmaj79/A": "xx00000 0000000 1",
    "C#maj79": "xx4354x 0021430 3",
    "C#maj79/C": "xx33544 0011423 3 3:2-3",
    "C#maj79/D#": "31x1111 3101111 1 1:1-6",
    "C#maj79/F": "x131111 0131111 1 1:1-6",
    "C#maj79/A": "xx01211 0001211 1 1:3-6",
    Dmaj79: "2xx0220 1000230 1",
    "Dmaj79/A": "xx02222 0001111 1 2:3-6",
    "Dmaj79/B": "xx22222 0011111 1 2:2-6",
    "D#maj79": "xx6576x 0021430 5",
    "D#maj79/C": "0333333 0111111 1 3:1-6",
    "D#maj79/G": "x353333 0131111 3 3:1-6",
    Emaj79: "x0xx142 0000142 1",
    "Emaj79/B": "x7x687x 0201430 5",
    Fmaj79: "5333553 2111341 3 3:1-6",
    "Fmaj79/C": "033x555 0110234 3 3:1-2",
    "Fmaj79/C#": "100x020 1000020 1",
    "Fmaj79/G": "x3x2210 0402310 1",
    "Fmaj79/A": "xx02010 0002010 1",
    "F#maj79": "xx98a9x 0021430 7",
    Gmaj79: "x324232 0214131 1 2:2-6",
    "Gmaj79/D": "2xx0202 1000203 1",
    "Gmaj79/D#": "3x21202 2011304 1",
    "Gmaj79/E": "x077777 0011111 5 7:2-6",
    "Gmaj79/A": "xx04432 0003421 1",
    "Gmaj79/B": "xx24232 0013121 1 2:2-6",
    "G#maj79": "8666886 2111341 5 6:1-6",
    "G#maj79/C": "0335343 0113121 3 3:1-6",
    "G#maj79/E": "4335353 2113141 3 3:1-6",
    "G#maj79/F": "xx88888 0011111 5 8:2-6",
    "G#maj79/A#": "x635343 0413121 3 3:2-6",
    Amaj79: "xx02100 0002100 1",
    "Amaj79/E": "x022120 0023140 1",
    "A#maj79": "xx1021x 0021430 1",
    "A#maj79/C": "0x30231 0030241 1",
    "A#maj79/D": "2xx3211 2004311 1 1:5-6",
    "A#maj79/F#": "x200x12 0100023 1",
    "A#maj79/A": "x557565 0113121 5 5:1-6",
    Bmaj79: "xx2132x 0021430 1",
    "Cmaj7#11": "0334453 0112341 3 3:1-6",
    "Cmaj7#11/D": "xx5445x 0021130 3 4:3-4",
    "Cmaj7#11/E": "x024000 0014000 1",
    "Cmaj7#11/F#": "x2x4452 0102341 2 2:1-6",
    "Cmaj7#11/G": "x3x4453 0102341 3 3:1-6",
    "Cmaj7#11/A": "xx04200 0003100 1",
    "Cmaj7#11/B": "x799977 0123411 7 7:1-6",
    "C#maj7#11": "x445564 0112341 3 4:1-6",
    "C#maj7#11/C": "0335563 0112341 3 3:1-6",
    "C#maj7#11/D": "xx5x563 0020341 3",
    "C#maj7#11/F": "x1x3113 0103114 1 1:1-5",
    "C#maj7#11/G": "x333563 0111341 3 3:1-6",
    "Dmaj7#11": "x556675 0112341 5 5:1-6",
    "Dmaj7#11/E": "x0x2122 0002134 1",
    "Dmaj7#11/A": "x5x667x 0102340 5",
    "Dmaj7#11/B": "xx2x122 0020134 1",
    "D#maj7#11": "x667786 0112341 5 6:1-6",
    "D#maj7#11/C": "0x30233 0020134 1",
    "D#maj7#11/D": "2x00233 1000234 1",
    "D#maj7#11/E": "x07x785 0020341 5",
    "D#maj7#11/F": "x1xx233 0100234 1",
    "D#maj7#11/G": "x35x335 0130114 3 3:1-5",
    "D#maj7#11/A": "x5xx785 0100341 5 5:1-6",
    "Emaj7#11": "x0xx446 0000114 3 4:4-5",
    "Emaj7#11/F": "xx8x896 0020341 6",
    "Emaj7#11/B": "xx2x344 0010234 1",
    "Fmaj7#11": "x1x3200 0103200 1",
    "Fmaj7#11/C": "0x3x455 0010234 3",
    "Fmaj7#11/D": "xx50455 0020134 3",
    "Fmaj7#11/E": "x02x200 0020300 1",
    "Fmaj7#11/G": "x3xx455 0100234 3",
    "Fmaj7#11/A": "xx02200 0002300 1",
    "F#maj7#11": "x2x331x 0203410 1",
    "F#maj7#11/F": "x133311 0123411 1 1:1-6",
    "F#maj7#11/G": "x3x331x 0203410 1",
    "Gmaj7#11": "x3x442x 0203410 1",
    "Gmaj7#11/D": "xx5x677 0010234 5",
    "Gmaj7#11/E": "xx7x677 0020134 5",
    "Gmaj7#11/A": "x5xx677 0100234 5",
    "Gmaj7#11/B": "xx24422 0013411 1 2:2-6",
    "G#maj7#11": "x4x553x 0203410 3",
    "G#maj7#11/C": "0x3103x 0031040 1",
    "G#maj7#11/F": "xx8x788 0020134 5",
    "G#maj7#11/G": "x355533 0123411 3 3:1-6",
    "G#maj7#11/A": "x557585 0113141 5 5:1-6",
    "Amaj7#11": "x5x664x 0203410 3",
    "Amaj7#11/B": "xx2112x 0031240 1",
    "A#maj7#11": "x6x775x 0203410 5",
    "A#maj7#11/C": "0x32230 0031240 1",
    "A#maj7#11/D": "2xx0230 1000240 1",
    "A#maj7#11/F": "x1x3230 0103240 1",
    "A#maj7#11/A": "xx0223x 0002340 1",
    "A#maj7#11/B": "xx20230 0020340 1",
    "Bmaj7#11": "x7x886x 0203410 5",
    "Bmaj7#11/C": "08x886x 0203410 5",
    "Bmaj7#11/F": "x111341 0111341 1 1:1-6",
    C11: "0335563 0112341 3 3:1-6",
    "C11/D": "xx53550 0021340 3",
    "C11/F": "5333553 2111341 3 3:1-6",
    "C#11": "x4x6674 0102341 4 4:1-6",
    D11: "2x00233 1000234 1",
    "D11/E": "x07577x 0021340 5",
    "D11/G": "7555775 2111341 5 5:1-6",
    "D#11": "x6x8896 0102341 6 6:1-6",
    "D#11/F": "xx8688x 0021340 5",
    E11: "x02x200 0020300 1",
    "E11/A": "xx02100 0002100 1",
    F11: "x133311 0123411 1 1:1-6",
    "F#11": "x244422 0123411 1 2:1-6",
    G11: "x32001x 0320010 1",
    "G#11": "x466644 0123411 3 4:1-6",
    A11: "xx0223x 0002340 1",
    "A11/D": "2xx0220 1000230 1",
    "A11/B": "xx2022x 0020340 1",
    "A#11": "x688866 0123411 5 6:1-6",
    "A#11/C": "0x3133x 0021340 1",
    B11: "x2x4452 0102341 2 2:1-6",
    Cmadd9: "0x3103x 0031040 1",
    "C#madd9": "x9bx99b 0130114 9 9:1-5",
    "C#madd9/B": "x77x899 0110234 7 7:1-2",
    Dmadd9: "2xx0230 1000240 1",
    "Dmadd9/F": "x1x3230 0103240 1",
    Emadd9: "x022002 0023004 1",
    "Emadd9/C": "0334453 0112341 3 3:1-6",
    "Emadd9/G": "x3x4453 0102341 3 3:1-6",
    Fmadd9: "x1x3113 0103114 1 1:1-5",
    "F#madd9": "x2x4224 0103114 1 2:1-5",
    "F#madd9/A": "x5x667x 0102340 5",
    Gmadd9: "x35x335 0130114 3 3:1-5",
    "G#madd9": "x46x446 0130114 3 4:1-5",
    "G#madd9/E": "x0xx446 0000114 3 4:4-5",
    "G#madd9/B": "xx2x344 0010234 1",
    Amadd9: "xx02410 0002410 1",
    "Amadd9/C": "0x3x455 0010234 3",
    "A#madd9": "x68x668 0130114 5 6:1-5",
    Bmadd9: "x79x779 0130114 7 7:1-5",
    "Bmadd9/D": "xx5x677 0010234 5",
    "Bmadd9/A": "x557675 0113241 5 5:1-6",
    Cm6: "0x3x243 0020143 1",
    "Cm6/F": "55x7865 1103421 5 5:0-6",
    "Cm6/F#": "x2x4242 0103141 1 2:1-6",
    "Cm6/A": "x5x554x 0203410 3",
    "Cm6/B": "xx21203 0021304 1",
    "C#m6": "x9x899x 0201340 7",
    "C#m6/C": "0x32310 0032410 1",
    "C#m6/G": "7xx898x 1002430 7",
    Dm6: "2xx0201 2000301 1",
    "Dm6/G": "x320001 0320001 1",
    "Dm6/G#": "x456464 0123141 3 4:1-6",
    "Dm6/B": "xx20231 0020341 1",
    "D#m6": "xx6x576 0020143 5",
    "D#m6/C": "08x887x 0203410 5",
    "D#m6/D": "22x4532 1103421 2 2:0-6",
    "D#m6/A": "x5x7575 0103141 5 5:1-6",
    Em6: "x022020 0023040 1",
    "Em6/C#": "xx4x020 0030010 1",
    "Em6/G": "x3x2020 0402030 1",
    "Em6/A": "xx02020 0002030 1",
    Fm6: "x1x011x 0100230 1",
    "Fm6/D": "xx5x564 0020341 3",
    "Fm6/E": "4xx6754 1003421 4 4:0-6",
    "Fm6/B": "xx2x134 0020134 1",
    "F#m6": "x2x4242 0103141 1 2:1-6",
    "F#m6/C": "0x3x245 0020134 2",
    "F#m6/D#": "3xx4242 2003141 1 2:4-6",
    "F#m6/F": "55x7865 1103421 5 5:0-6",
    "F#m6/A": "xx04242 0003141 1 2:4-6",
    "F#m6/B": "xx21202 0031204 1",
    Gm6: "x3x233x 0201340 1",
    "Gm6/C": "0x32310 0032410 1",
    "Gm6/E": "x0x2333 0001234 1",
    "Gm6/A#": "xx10030 0010040 1",
    "G#m6": "x4x344x 0201340 1",
    "G#m6/D": "xxx0101 0000102 1",
    "G#m6/F": "xxx3444 0001234 1",
    "G#m6/G": "7xx9a87 1003421 7 7:0-6",
    Am6: "xx02212 0002314 1",
    "Am6/D": "2xx0212 2000314 1",
    "A#m6": "x6x566x 0201340 3",
    "A#m6/E": "x0x5653 0002431 3",
    "A#m6/G": "x3x332x 0203410 1",
    "A#m6/A": "x5x5665 0101231 3 5:1-6",
    Bm6: "xx2x132 0020143 1",
    "Bm6/E": "x020100 0020100 1",
    "Bm6/F": "x1x3131 0103141 1 1:1-6",
    Cm69: "0x3123x 0031240 1",
    "Cm69/F": "x131231 0131241 1 1:1-6",
    "Cm69/B": "xx2123x 0021340 1",
    "C#m69": "1xx234x 1002340 1",
    "C#m69/C": "0x3234x 0021340 1",
    "C#m69/G": "x3x234x 0201340 1",
    Dm69: "2xx3200 1003200 1",
    "Dm69/F": "x1x3200 0103200 1",
    "Dm69/G": "x323000 0324000 1",
    "D#m69": "3xx456x 1002340 3",
    "D#m69/D": "xx5456x 0021340 3",
    "D#m69/A": "x5x456x 0201340 3",
    Em69: "x02x022 0020034 1",
    "Em69/G": "x3x442x 0203410 1",
    "Em69/A": "xx02022 0002034 1",
    Fm69: "x1x3133 0102134 1 1:1-4",
    "Fm69/E": "x07678x 0021340 5",
    "F#m69": "x2x4244 0102134 1 2:1-4",
    "F#m69/C": "023x244 0120134 1 2:1-4",
    "F#m69/F": "x1x1244 0101234 1 1:1-3",
    "F#m69/A": "x5x664x 0203410 3",
    "F#m69/B": "xx2x244 0010134 1 2:2-4",
    Gm69: "x3xx355 0100134 3 3:1-4",
    "Gm69/C": "08a89a8 0131241 7 8:1-6",
    "G#m69": "x4xx466 0100134 3 4:1-4",
    "G#m69/G": "x3x3466 0101211 3 3:1-3",
    "G#m69/B": "x7x886x 0203410 5",
    Am69: "xx0x412 0000412 1",
    "Am69/D": "xx5x577 0010134 5 5:2-4",
    "A#m69": "x6xx688 0100134 5 6:1-4",
    "A#m69/E": "x07x688 0020134 5",
    "A#m69/A": "x5x5688 0101244 5 5:1-3",
    Bm69: "xx2012x 0030240 1",
    "Bm69/F": "xx8x799 0020134 7",
    "Bm69/A": "x556675 0112341 5 5:1-6",
    Cm9: "0x3133x 0021340 1",
    "C#m9": "1xx2444 1002111 1 4:4-6",
    "C#m9/E": "x076444 0043111 4 4:4-6",
    "C#m9/B": "x77x899 0110234 7 7:1-2",
    Dm9: "2xx3555 1002111 2 5:4-6",
    "Dm9/F": "xxx3210 0003210 1",
    "Dm9/G": "x353553 0121341 3 3:1-6",
    "D#m9": "3xx4666 1002111 3 6:4-6",
    Em9: "x020032 0020043 1",
    "Em9/G": "x3x443x 0103420 1",
    Fm9: "x131143 0121143 1 1:1-4",
    "F#m9": "x242254 0121143 2 2:1-4",
    "F#m9/A": "xx02120 0002130 1",
    Gm9: "x353365 0121143 3 3:1-4",
    "G#m9": "x464476 0121143 4 4:1-4",
    "G#m9/B": "xx24342 0013241 1 2:2-6",
    Am9: "xx02413 0002413 1",
    "Am9/C": "0x32000 0032000 1",
    "A#m9": "x686698 0121143 6 6:1-4",
    Bm9: "xx2022x 0020340 1",
    "Bm9/D": "xxx0222 0000111 1 2:4-6",
    "Bm9/A": "x557675 0113241 5 5:1-6",
    Cm7b5: "0x3x342 0020341 1",
    "Cm7b5/B": "xx24342 0013241 1 2:2-6",
    "C#m7b5": "xx4x453 0020341 3",
    "C#m7b5/C": "0x32000 0032000 1",
    "C#m7b5/D": "2x20000 2030000 1",
    "C#m7b5/E": "x022000 0023000 1",
    "C#m7b5/G": "x322000 0423000 1",
    "C#m7b5/A": "xx02000 0002000 1",
    "C#m7b5/B": "xx22000 0023000 1",
    Dm7b5: "2xx0111 2000111 1 1:4-6",
    "Dm7b5/C": "0133111 0134111 1 1:1-6",
    "Dm7b5/D#": "31x1111 3101111 1 1:1-6",
    "Dm7b5/F": "x133111 0134111 1 1:1-6",
    "Dm7b5/G#": "x43x111 0430111 1 1:4-6",
    "D#m7b5": "xx6x675 0020341 5",
    "D#m7b5/D": "xxx0222 0000111 1 2:4-6",
    "D#m7b5/A": "x5x7675 0103241 5 5:1-6",
    Em7b5: "x0x2333 0001234 1",
    "Em7b5/D": "2xx0333 1000234 1",
    "Em7b5/G": "x355333 0134111 3 3:1-6",
    "Em7b5/A#": "xx10033 0010034 1",
    Fm7b5: "xxx3444 0001234 1",
    "Fm7b5/E": "x076444 0043111 4 4:4-6",
    "Fm7b5/B": "x7x9897 0103241 7 7:1-6",
    "F#m7b5": "xxx4555 0001234 3",
    "F#m7b5/C": "0002210 0003210 1",
    "F#m7b5/E": "x00xx10 0000010 1",
    "F#m7b5/F": "xxx3210 0003210 1",
    "F#m7b5/G": "x3x2210 0402310 1",
    "F#m7b5/A": "xx02210 0002310 1",
    Gm7b5: "x3x332x 0203410 1",
    "G#m7b5": "x4x443x 0203410 1",
    "G#m7b5/D": "2xx4432 1003421 1 2:0-6",
    "G#m7b5/E": "x020132 0020143 1",
    "G#m7b5/F#": "x2x4432 0103421 1 2:1-6",
    "G#m7b5/G": "x3x443x 0103420 1",
    "G#m7b5/A": "xx04432 0003421 1",
    "G#m7b5/B": "xx24432 0014321 1 2:2-6",
    Am7b5: "xx05543 0003421 3",
    "Am7b5/C": "0335543 0113421 3 3:1-6",
    "Am7b5/D#": "3335543 1113421 3 3:0-6",
    "Am7b5/G": "x335543 0113421 3 3:1-6",
    "Am7b5/A#": "x635343 0413121 3 3:2-6",
    "A#m7b5": "x6x665x 0203410 3",
    "A#m7b5/E": "x07665x 0042310 5",
    "A#m7b5/A": "xx02120 0002130 1",
    Bm7b5: "xx20231 0020341 1",
    "Bm7b5/C": "0x30231 0030241 1",
    "Bm7b5/D": "2xx323x 1003240 1",
    "Bm7b5/F": "x100231 0100243 1",
    "Bm7b5/A": "x557765 0113421 5 5:1-6",
    Cm711: "0x3x341 0020341 1",
    "Cm711/F": "x111341 0111341 1 1:1-6",
    "Cm711/B": "x7x886x 0203410 5",
    "C#m711": "xx4x452 0020341 2",
    "C#m711/D": "xx5445x 0021130 3 4:3-4",
    "C#m711/E": "x024100 0024100 1",
    "C#m711/F#": "x2x4452 0102341 2 2:1-6",
    "C#m711/G": "x3x4453 0102341 3 3:1-6",
    "C#m711/A": "xx04200 0003100 1",
    "C#m711/B": "x799977 0123411 7 7:1-6",
    Dm711: "xx5x563 0020341 3",
    "Dm711/C": "0335563 0112341 3 3:1-6",
    "Dm711/F": "x13x213 0130214 1 1:1-5",
    "Dm711/G": "x333563 0111341 3 3:1-6",
    "D#m711": "xx6x674 0020341 4",
    "D#m711/E": "x0x2122 0002134 1",
    "D#m711/A": "x5x667x 0102340 5",
    "D#m711/B": "xx21122 0021134 1 1:3-4",
    Em711: "x07x785 0020341 5",
    "Em711/C": "0x30233 0020134 1",
    "Em711/D": "2x00233 1000234 1",
    "Em711/F": "x1xx233 0100234 1",
    "Em711/G": "x3x020x 0300200 1",
    "Em711/A": "x5xx785 0100341 5 5:1-6",
    Fm711: "x111341 0111341 1 1:1-6",
    "Fm711/B": "xx2x344 0010234 1",
    "F#m711": "x222452 0111341 2 2:1-6",
    "F#m711/C": "0x3x455 0010234 3",
    "F#m711/D": "xx54200 0043100 2",
    "F#m711/E": "x02x200 0020300 1",
    "F#m711/F": "x1x3200 0103200 1",
    "F#m711/G": "x3xx455 0100234 3",
    "F#m711/A": "xx02200 0002300 1",
    "F#m711/B": "xx24252 0013141 2 2:2-6",
    Gm711: "x3x331x 0203410 1",
    "Gm711/C": "0335363 0113141 3 3:1-6",
    "Gm711/F": "x133311 0123411 1 1:1-6",
    "G#m711": "x4xx674 0100341 4 4:1-6",
    "G#m711/D": "xx5x677 0010234 5",
    "G#m711/E": "xx7x677 0020134 5",
    "G#m711/G": "x3x442x 0203410 1",
    "G#m711/A": "x5xx677 0100234 5",
    "G#m711/B": "xx24422 0013411 1 2:2-6",
    Am711: "x5x5530 0203410 3",
    "Am711/C": "0x32030 0032040 1",
    "Am711/D": "2xx0213 2000314 1",
    "Am711/F": "xx8x788 0020134 5",
    "Am711/G": "x355533 0123411 3 3:1-6",
    "A#m711": "x6xx896 0100341 6 6:1-6",
    "A#m711/A": "x5x664x 0203410 3",
    "A#m711/B": "xx2112x 0031240 1",
    Bm711: "xx20230 0020340 1",
    "Bm711/C": "0x32230 0031240 1",
    "Bm711/D": "2xx0230 1000240 1",
    "Bm711/E": "x022435 0011324 2 2:2-3",
    "Bm711/F": "x1x3230 0103240 1",
    "Bm711/G": "x32223x 0211130 1 2:2-4",
    "Bm711/A": "xx0223x 0002340 1",
    Cmmaj7: "0335443 0114231 3 3:1-6",
    "Cmmaj7/E": "x021000 0021000 1",
    "Cmmaj7/F#": "6xx444x 3001110 3 4:3-5",
    "Cmmaj7/G": "x32100x 0321000 1",
    "Cmmaj7/A": "x5x544x 0203110 3 4:4-5",
    "Cmmaj7/B": "xx2x443 0010342 1",
    "C#mmaj7": "1xxx110 2000341 1",
    "C#mmaj7/C": "0x3211x 0032110 1 1:4-5",
    "C#mmaj7/E": "x0x2110 0003120 1",
    "C#mmaj7/F": "x13211x 0132110 1 1:1-5",
    "C#mmaj7/G": "x332010 0342010 1",
    "C#mmaj7/A": "xx02210 0002310 1",
    Dmmaj7: "xxx0221 0000231 1",
    "Dmmaj7/F": "x1x3221 0104231 1 1:1-6",
    "Dmmaj7/A": "x5x7665 0104231 5 5:1-6",
    "D#mmaj7": "3xxx332 2000341 1",
    "D#mmaj7/D": "xxx0332 0000231 1",
    "D#mmaj7/G": "x35433x 0132110 3 3:1-5",
    "D#mmaj7/A": "x557775 0112341 5 5:1-6",
    "D#mmaj7/B": "xx24432 0014321 1 2:2-6",
    Emmaj7: "x021000 0021000 1",
    "Emmaj7/C": "0335543 0113421 3 3:1-6",
    "Emmaj7/G": "x32100x 0321000 1",
    "Emmaj7/A": "x5x544x 0203110 3 4:4-5",
    "Emmaj7/B": "xx2x443 0010342 1",
    Fmmaj7: "x13211x 0132110 1 1:1-5",
    "Fmmaj7/C": "0x3211x 0032110 1 1:4-5",
    "Fmmaj7/E": "x0x2110 0003120 1",
    "Fmmaj7/A": "x576555 0132111 5 5:1-6",
    "Fmmaj7/B": "xx22454 0011243 2 2:2-3",
    "F#mmaj7": "x24322x 0132110 1 2:1-5",
    "F#mmaj7/C": "0133211 0134211 1 1:1-6",
    "F#mmaj7/D": "2xx323x 1003240 1",
    "F#mmaj7/F": "x1x3221 0104231 1 1:1-6",
    "F#mmaj7/A": "x5x7665 0104231 5 5:1-6",
    Gmmaj7: "x3xx332 0200341 1",
    "Gmmaj7/D": "xxx0332 0000231 1",
    "Gmmaj7/B": "xx24332 0014231 1 2:2-6",
    "G#mmaj7": "x465444 0132111 3 4:1-6",
    "G#mmaj7/C": "08a988x 0132110 7 8:1-5",
    "G#mmaj7/D": "xx55433 0034211 3 3:5-6",
    "G#mmaj7/E": "x022000 0023000 1",
    "G#mmaj7/G": "x32100x 0321000 1",
    "G#mmaj7/A": "x5x544x 0203110 3 4:4-5",
    "G#mmaj7/B": "xx2x443 0010342 1",
    Ammaj7: "xx02110 0003120 1",
    "Ammaj7/C": "0x3211x 0032110 1 1:4-5",
    "Ammaj7/E": "x0x2110 0003120 1",
    "Ammaj7/F": "x133111 0134111 1 1:1-6",
    "A#mmaj7": "x687666 0132111 5 6:1-6",
    "A#mmaj7/D": "2xxx221 2000341 1",
    "A#mmaj7/E": "x002220 0001230 1",
    "A#mmaj7/F": "x1x3221 0104231 1 1:1-6",
    "A#mmaj7/A": "x5x7665 0104231 5 5:1-6",
    Bmmaj7: "xx24332 0014231 1 2:2-6",
    "Bmmaj7/D": "xxx0332 0000231 1",
    "Bmmaj7/F": "x113331 0113331 1 1:1-6",
    "Bmmaj7/G": "x355333 0134111 3 3:1-6",
    Cmmaj79: "0x3143x 0021430 1",
    "C#mmaj79": "xx4254x 0021430 2",
    "C#mmaj79/E": "4476544 1143211 4 4:0-6",
    Dmmaj79: "2xx322x 1002110 1 2:0-5",
    "Dmmaj79/F": "5587655 1143211 5 5:0-6",
    "D#mmaj79": "xx6476x 0021430 4",
    Emmaj79: "x02x042 0010042 1",
    "Emmaj79/G": "x32x442 0210341 1 2:2-6",
    Fmmaj79: "x132113 0132114 1 1:1-5",
    "F#mmaj79": "x243224 0132114 1 2:1-5",
    "F#mmaj79/A": "xx0x664 0000341 3",
    Gmmaj79: "x354335 0132114 3 3:1-5",
    "G#mmaj79": "x465446 0132114 3 4:1-5",
    "G#mmaj79/B": "x7xx886 0200341 5",
    Ammaj79: "xx06557 0002114 5 5:4-5",
    "Ammaj79/C": "0x3210x 0032100 1",
    "A#mmaj79": "x687668 0132114 5 6:1-5",
    Bmmaj79: "xx2032x 0020430 1",
    "Bmmaj79/D": "xx54322 0043211 2 2:5-6",
    "C79,#11": "0232332 0121341 1 2:1-6",
    "C#79,#11": "x343443 0121341 1 3:1-6",
    "C#79,#11/G": "x3x3443 0101231 1 3:1-6",
    "D79,#11": "x454554 0121341 3 4:1-6",
    "D79,#11/G#": "x454554 0121341 3 4:1-6",
    "D#79,#11": "x565665 0121341 3 5:1-6",
    "D#79,#11/A": "x5x5665 0101231 3 5:1-6",
    "E79,#11": "x076776 0021341 5 6:3-6",
    "F79,#11": "xx87887 0021341 5 7:3-6",
    "F79,#11/A": "x5x544x 0203110 3 4:4-5",
    "F79,#11/B": "xx21203 0021304 1",
    "F#79,#11": "xx98998 0021341 7 8:3-6",
    "F#79,#11/C": "08x8998 0101231 7 8:1-6",
    "G79,#11": "x3x322x 0203110 1 2:4-5",
    "G#79,#11": "x4x433x 0203110 1 3:4-5",
    "G#79,#11/D": "2xxx312 2000413 1",
    "A79,#11": "x5x544x 0203110 3 4:4-5",
    "A#79,#11": "x6x655x 0203110 3 5:4-5",
    "B79,#11": "xx21221 0021341 1 1:3-6",
    "B79,#11/F": "x1x1221 0101231 1 1:1-6",
    "C7#11": "x8x897x 0203410 7",
    "C#7#11": "x9x9a8x 0203410 7",
    "C#7#11/D": "2xx0001 2000001 1",
    "C#7#11/G": "7xx9a87 1003421 7 7:0-6",
    "C#7#11/B": "x7x9a87 0103421 7 7:1-6",
    "D7#11": "xaxab9x 0203410 9",
    "D#7#11": "xbxbcax 0203410 9",
    "D#7#11/E": "x002020 0002030 1",
    "D#7#11/A": "x5x564x 0203410 3",
    "E7#11": "x0x01xx 0203410 1",
    "F7#11": "x1x120x 0203410 1",
    "F7#11/B": "x7x786x 0203410 5",
    "F#7#11": "x2x231x 0203410 1",
    "F#7#11/C": "0x32310 0032410 1",
    "F#7#11/E": "x032310 0032410 1",
    "F#7#11/G": "x3x2310 0302410 1",
    "G7#11": "x3x342x 0203410 1",
    "G#7#11": "x4x453x 0203410 3",
    "G#7#11/D": "22x4532 1103421 2 2:0-6",
    "G#7#11/F#": "x2x4532 0103421 2 2:1-6",
    "G#7#11/A": "x5x453x 0302410 3",
    "A7#11": "x5x564x 0203410 3",
    "A#7#11": "x6x675x 0203410 5",
    "A#7#11/E": "4xx6754 1003421 4 4:0-6",
    "A#7#11/G#": "x4x6754 0103421 4 4:1-6",
    "A#7#11/B": "xx22130 0023140 1",
    "B7#11": "x7x786x 0203410 5",
    "B7#11/C": "0131241 0131241 1 1:1-6",
    "B7#11/F": "55x7865 1103421 5 5:0-6",
    "B7#11/A": "x5x7865 0103421 5 5:1-6",
    "C7#5": "08x8998 0101231 7 8:1-6",
    "C#7#5": "1xxx201 2000413 1",
    "C#7#5/D": "2xx0201 2000301 1",
    "C#7#5/G": "x3x3201 0304201 1",
    "D7#5": "2xxx312 2000413 1",
    "D#7#5": "3xxx423 2000413 1",
    "D#7#5/E": "x022020 0023040 1",
    "E7#5": "4xxx534 2000413 3",
    "E7#5/F": "x1x011x 0100230 1",
    "F7#5": "x1x1221 0101231 1 1:1-6",
    "F7#5/B": "xx21221 0021341 1 1:3-6",
    "F#7#5": "x2x2332 0101231 1 2:1-6",
    "F#7#5/C": "0232332 0121341 1 2:1-6",
    "F#7#5/G": "x3x233x 0201340 1",
    "G7#5": "x3x3443 0101231 1 3:1-6",
    "G#7#5": "x4x4554 0101231 3 4:1-6",
    "G#7#5/D": "xx5455x 0021340 3",
    "G#7#5/A": "xx02212 0002314 1",
    "A7#5": "x5x5665 0101231 3 5:1-6",
    "A#7#5": "x6x6776 0101231 5 6:1-6",
    "A#7#5/E": "x076776 0021341 5 6:3-6",
    "A#7#5/B": "xx2x132 0020143 1",
    "B7#5": "xx21203 0021304 1",
    "B7#5/C": "0x3x243 0020143 1",
    "B7#5/F": "xx87887 0021341 5 7:3-6",
    "B7#5/A": "x5x544x 0203110 3 4:4-5",
    C713: "033x355 0110134 3 3:1-4",
    "C713/G": "x3xx355 0100134 3 3:1-4",
    "C#713": "xx4x466 0010134 3 4:2-4",
    "C#713/G": "x3x3466 0101211 3 3:1-3",
    D713: "xx5x577 0010134 5 5:2-4",
    "D713/A": "xx0x412 0000412 1",
    "D#713": "xx6x688 0010134 5 6:2-4",
    "D#713/E": "x07x688 0020134 5",
    "D#713/A": "x5x5688 0101244 5 5:1-3",
    E713: "xx7x799 0010134 7 7:2-4",
    "E713/F": "xx8x799 0020134 7",
    "E713/B": "xx2012x 0030240 1",
    F713: "x131231 0131241 1 1:1-6",
    "F713/C": "0x3123x 0031240 1",
    "F713/B": "xx2123x 0021340 1",
    "F#713": "x242342 0131241 1 2:1-6",
    "F#713/C": "0x3234x 0021340 1",
    "F#713/G": "x3x234x 0201340 1",
    G713: "x323000 0324000 1",
    "G#713": "x464564 0131241 3 4:1-6",
    "G#713/D": "xx5456x 0021340 3",
    "G#713/A": "x5x456x 0201340 3",
    A713: "xx02022 0002034 1",
    "A713/E": "x07567x 0031240 5",
    "A#713": "x686786 0131241 5 6:1-6",
    "A#713/E": "x07678x 0021340 5",
    "A#713/F": "x1x3133 0102134 1 1:1-4",
    B713: "xx2x244 0010134 1 2:2-4",
    "B713/C": "023x244 0120134 1 2:1-4",
    "B713/F": "x1x1244 0101234 1 1:1-3",
    C9: "0x32330 0021340 1",
    "C9/E": "x0x2333 0001234 1",
    "C9/G": "x3x233x 0201340 1",
    "C9/A#": "xx10030 0010040 1",
    "C#9": "xx4344x 0021340 1",
    "C#9/F": "xxx3444 0001234 1",
    "C#9/G": "x3x3443 0101231 1 3:1-6",
    D9: "2xx455x 1002340 2",
    "D9/G#": "x454554 0121341 3 4:1-6",
    "D9/A": "xx02212 0002314 1",
    "D#9": "xx6566x 0021340 3",
    "D#9/G": "x3x332x 0203410 1",
    "D#9/A": "x5x5665 0101231 3 5:1-6",
    E9: "x020132 0020143 1",
    "E9/B": "xx2x132 0020143 1",
    F9: "x1x1243 0101243 1 1:1-3",
    "F9/C": "0x3x243 0020143 1",
    "F9/A": "x5x554x 0203410 3",
    "F9/B": "xx21203 0021304 1",
    "F#9": "x2x2354 0101243 2 2:1-3",
    "F#9/C": "08x8998 0101231 7 8:1-6",
    G9: "x3x3201 0304201 1",
    "G9/D": "2xx0201 2000301 1",
    "G9/B": "xx20231 0020341 1",
    "G#9": "8xxabbx 1002340 8",
    "G#9/C": "08x887x 0203410 5",
    "G#9/D": "2xxx312 2000413 1",
    A9: "xx02000 0002000 1",
    "A9/E": "x022020 0023040 1",
    "A#9": "xx1011x 0021340 1",
    "A#9/D": "xx5x564 0020341 3",
    "A#9/F": "x1x011x 0100230 1",
    B9: "xx2122x 0021340 1",
    "B9/F": "x1x1221 0101231 1 1:1-6",
    C7b9: "0x32320 0031420 1",
    "C7b9/E": "x0x2323 0001324 1",
    "C7b9/G": "x3x232x 0201310 1 2:3-5",
    "C7b9/A": "x5x5320 0304210 2",
    "C#7b9": "xx4343x 0031420 1",
    "C#7b9/D": "xxx0101 0000102 1",
    "C#7b9/E": "x02x131 0020141 1 1:4-6",
    "C#7b9/F": "5xx643x 3004210 3",
    "C#7b9/G": "x320001 0320001 1",
    "C#7b9/G#": "x456464 0123141 3 4:1-6",
    "C#7b9/B": "xx2313x 0023140 1",
    D7b9: "2xx454x 1002430 2",
    "D7b9/C": "0234242 0123141 1 2:1-6",
    "D7b9/F": "x1x1212 0101213 1 1:1-5",
    "D7b9/A": "xx07878 0001324 5",
    "D7b9/B": "x7x7878 0101213 5 7:1-5",
    "D#7b9": "xx6565x 0031420 3",
    "D#7b9/C": "08x8989 0101213 7 8:1-5",
    "D#7b9/C#": "xx4x020 0030010 1",
    "D#7b9/E": "x0x5653 0002431 3",
    "D#7b9/G": "x3x2020 0402030 1",
    "D#7b9/A": "xx02020 0002030 1",
    E7b9: "x02x131 0020141 1 1:4-6",
    "E7b9/D": "xxx0101 0000102 1",
    "E7b9/F": "x1x3131 0103141 1 1:1-6",
    "E7b9/G": "x3x3434 0101213 1 3:1-5",
    "E7b9/G#": "x456464 0123141 3 4:1-6",
    "E7b9/B": "xx2313x 0023140 1",
    F7b9: "x1x1212 0101213 1 1:1-5",
    "F7b9/C": "0234242 0123141 1 2:1-6",
    "F7b9/D#": "3xx4242 2003141 1 2:4-6",
    "F7b9/F#": "x2x4242 0103141 1 2:1-6",
    "F7b9/A": "xx07878 0001324 5",
    "F7b9/B": "xx21202 0031204 1",
    "F#7b9": "xx9898x 0031420 7",
    "F#7b9/C": "0335353 0113141 3 3:1-6",
    "F#7b9/E": "x0x2323 0001324 1",
    "F#7b9/G": "7xx898x 1002430 7",
    "F#7b9/A": "x5x5320 0304210 2",
    G7b9: "x3x310x 0304100 1",
    "G7b9/D": "xxx0101 0000102 1",
    "G7b9/E": "x02x131 0020141 1 1:4-6",
    "G7b9/F": "5xx643x 3004210 3",
    "G7b9/G#": "x456464 0123141 3 4:1-6",
    "G7b9/B": "xx2313x 0023140 1",
    "G#7b9": "x4x4545 0101213 3 4:1-5",
    "G#7b9/C": "0234242 0123141 1 2:1-6",
    "G#7b9/D": "2xx0212 2000314 1",
    "G#7b9/F": "x1x1212 0101213 1 1:1-5",
    "G#7b9/A": "x5x7575 0103141 5 5:1-6",
    "G#7b9/B": "x7x7878 0101213 5 7:1-5",
    A7b9: "xx05320 0004210 2",
    "A7b9/C": "08x8989 0101213 7 8:1-5",
    "A7b9/E": "x0x2323 0001324 1",
    "A7b9/G": "x3x232x 0201310 1 2:3-5",
    "A#7b9": "xx1010x 0031420 1",
    "A#7b9/D": "xxx0101 0000102 1",
    "A#7b9/E": "x020100 0020100 1",
    "A#7b9/F": "5xx643x 3004210 3",
    "A#7b9/G": "x3x3434 0101213 1 3:1-5",
    "A#7b9/G#": "x456464 0123141 3 4:1-6",
    "A#7b9/B": "xx2x134 0020134 1",
    B7b9: "xx2121x 0031420 1",
    "B7b9/C": "0x3x245 0020134 2",
    "B7b9/F": "xxx3545 0001324 3",
    "B7b9/A": "xx07878 0001324 5",
    "C7#9": "0x3234x 0021340 1",
    "C7#9/G": "x3x234x 0201340 1",
    "C#7#9": "xx4345x 0021340 3",
    "C#7#9/G": "x323000 0324000 1",
    "D7#9": "xx5456x 0021340 3",
    "D7#9/A": "x5x456x 0201340 3",
    "D#7#9": "xx6567x 0021340 5",
    "D#7#9/E": "x07567x 0031240 5",
    "E7#9": "x0x0133 0000134 1",
    "E7#9/F": "x1x3133 0102134 1 1:1-4",
    "F7#9": "x1x1244 0101234 1 1:1-3",
    "F7#9/B": "xx2x244 0010134 1 2:2-4",
    "F#7#9": "x2x2355 0101234 2 2:1-3",
    "F#7#9/G": "x3xx355 0100134 3 3:1-4",
    "G7#9": "x3x3466 0101211 3 3:1-3",
    "G7#9/G#": "x45x466 0120134 3 4:1-4",
    "G#7#9": "x4x4577 0101244 4 4:1-3",
    "G#7#9/D": "xx5x577 0010134 5 5:2-4",
    "G#7#9/A": "xx0x412 0000412 1",
    "A7#9": "x5x5688 0101244 5 5:1-3",
    "A7#9/E": "x07x688 0020134 5",
    "A#7#9": "x6x6799 0101244 6 6:1-3",
    "A#7#9/F": "xx8x799 0020134 7",
    "A#7#9/B": "xx2012x 0030240 1",
    "B7#9": "xx2123x 0021340 1",
    "B7#9/C": "0x3123x 0031240 1",
    C711: "0335363 0113141 3 3:1-6",
    "C#711": "x446474 0113141 4 4:1-6",
    D711: "2xx0213 2000314 1",
    "D#711": "x668696 0113141 6 6:1-6",
    E711: "x022435 0011324 2 2:2-3",
    F711: "xxx3546 0001324 3",
    "F#711": "xxx4657 0001324 4",
    G711: "x3535xx 0131400 3 3:1-3",
    "G#711": "x4646xx 0131400 3 4:1-3",
    A711: "xx02030 0002040 1",
    "A#711": "x6868xx 0131400 5 6:1-3",
    B711: "xx24252 0013141 2 2:2-6",
    "C74,9": "0333333 0111111 1 3:1-6",
    "C74,9/F": "x113331 0113331 1 1:1-6",
    "C74,9/G": "x353333 0131111 3 3:1-6",
    "C#74,9": "xx4x442 0020341 1",
    "C#74,9/D#": "xx64447 0031114 4 4:3-5",
    "C#74,9/F#": "6xx444x 3001110 3 4:3-5",
    "C#74,9/G": "x32x442 0210341 1 2:2-6",
    "C#74,9/A": "x5x444x 0201110 3 4:3-5",
    "C#74,9/B": "xx24442 0012341 1 2:2-6",
    "D74,9": "xx5x553 0020341 3",
    "D74,9/C": "0332010 0342010 1",
    "D74,9/E": "x032010 0032010 1",
    "D74,9/F": "5333553 2111341 3 3:1-6",
    "D74,9/G": "x3x2210 0402310 1",
    "D74,9/A": "xx02010 0002010 1",
    "D74,9/A#": "xx12010 0013020 1",
    "D#74,9": "xx6x664 0020341 3",
    "D#74,9/A": "xx0x664 0000341 3",
    "E74,9": "x077777 0011111 5 7:2-6",
    "E74,9/C": "0x30212 0040213 1",
    "E74,9/D": "2254232 1143121 2 2:0-6",
    "E74,9/F#": "x2x0232 0100243 1",
    "E74,9/G": "7555775 2111341 5 5:1-6",
    "E74,9/A": "xx04432 0003421 1",
    "E74,9/B": "xx24232 0013121 1 2:2-6",
    "F74,9": "xx88888 0011111 5 8:2-6",
    "F74,9/C": "0335343 0113121 3 3:1-6",
    "F74,9/A#": "x635343 0413121 3 3:2-6",
    "F74,9/B": "x7xx886 0200341 5",
    "F#74,9": "xx99999 0011111 7 9:2-6",
    "F#74,9/C": "0x3210x 0032100 1",
    "F#74,9/D": "xx56454 0024131 3 4:4-6",
    "F#74,9/E": "x022100 0023100 1",
    "F#74,9/G#": "x4xx100 0400100 1",
    "F#74,9/A": "xx02100 0002100 1",
    "F#74,9/B": "xx22454 0011243 2 2:2-3",
    "G74,9": "x3x3565 0101243 3 3:1-3",
    "G74,9/C": "0x30231 0030241 1",
    "G74,9/D": "2xx3211 2004311 1 1:5-6",
    "G74,9/D#": "31x1211 3101211 1 1:1-6",
    "G74,9/F": "x133211 0134211 1 1:1-6",
    "G74,9/A": "x557565 0113121 5 5:1-6",
    "G#74,9": "x4x4676 0101243 4 4:1-3",
    "G#74,9/D": "xx54322 0043211 2 2:5-6",
    "A74,9": "xx00000 0000000 1",
    "A74,9/C": "087x787 0210131 5 7:2-6",
    "A74,9/D": "2x20000 2030000 1",
    "A74,9/E": "x020030 0020040 1",
    "A74,9/F": "x1x0003 0100004 1",
    "A74,9/G": "x320003 0210003 1",
    "A74,9/B": "xx20033 0010034 1",
    "A#74,9": "xx11111 0011111 1 1:2-6",
    "A#74,9/C": "xx33544 0011423 3 3:2-3",
    "A#74,9/D#": "31x1111 3101111 1 1:1-6",
    "A#74,9/E": "4476544 1143211 4 4:0-6",
    "A#74,9/F": "x131111 0131111 1 1:1-6",
    "B74,9": "xx22222 0011111 1 2:2-6",
    "B74,9/C#": "1xx2220 1002340 1",
    "B74,9/D": "2xx0220 1000230 1",
    "B74,9/E": "x002220 0001230 1",
    "B74,9/F": "5587655 1143211 5 5:0-6",
    "B74,9/G": "7xx5655 3001211 5 5:3-6",
    "B74,9/A": "xx02220 0002340 1",
    "C79,11": "0x30331 0020341 1",
    "C#79,11": "x9x987x 0304210 7",
    "D79,11": "xaxa98x 0304210 7",
    "D#79,11": "xx6x664 0020341 3",
    "E79,11": "x070775 0020341 5",
    "F79,11": "xx8x886 0020341 5",
    "F#79,11": "xx9x997 0020341 7",
    "G79,11": "x3x321x 0304210 1",
    "G#79,11": "x4x432x 0304210 1",
    "A79,11": "x5x543x 0304210 3",
    "A#79,11": "x6x654x 0304210 3",
    "B79,11": "xx21220 0021340 1",
    Cdim: "0x3424x 0023140 1",
    "Cdim/D#": "3xx4242 2003141 1 2:4-6",
    "Cdim/F": "xx8787x 0031420 5",
    "Cdim/F#": "x2x4242 0103141 1 2:1-6",
    "Cdim/A": "xx07878 0001324 5",
    "Cdim/B": "xx21202 0031204 1",
    "C#dim": "x0x2323 0001324 1",
    "C#dim/C": "0335353 0113141 3 3:1-6",
    "C#dim/E": "x0x2323 0001324 1",
    "C#dim/G": "7xx898x 1002430 7",
    "C#dim/A": "x5x5320 0304210 2",
    Ddim: "xxx0101 0000102 1",
    "Ddim/E": "x02x131 0020141 1 1:4-6",
    "Ddim/F": "5xx643x 3004210 3",
    "Ddim/G": "x3x310x 0304100 1",
    "Ddim/G#": "x456464 0123141 3 4:1-6",
    "Ddim/B": "xx2313x 0023140 1",
    "D#dim": "xx07878 0001324 5",
    "D#dim/C": "0234242 0123141 1 2:1-6",
    "D#dim/D": "2xx0212 2000314 1",
    "D#dim/F": "x1x1212 0101213 1 1:1-5",
    "D#dim/A": "x5x7575 0103141 5 5:1-6",
    "D#dim/B": "x7x7878 0101213 5 7:1-5",
    Edim: "x0x2323 0001324 1",
    "Edim/C": "08x8989 0101213 7 8:1-5",
    "Edim/G": "x3x232x 0201310 1 2:3-5",
    "Edim/A": "x5x5320 0304210 2",
    Fdim: "x1x010x 0100200 1",
    "Fdim/D": "xxx0101 0000102 1",
    "Fdim/E": "x020100 0020100 1",
    "Fdim/G": "x3x3434 0101213 1 3:1-5",
    "Fdim/G#": "x456464 0123141 3 4:1-6",
    "Fdim/B": "xx2x134 0020134 1",
    "F#dim": "xx07878 0001324 5",
    "F#dim/C": "0x3x245 0020134 2",
    "F#dim/F": "xxx3545 0001324 3",
    "F#dim/A": "xx07878 0001324 5",
    "F#dim/B": "xx2121x 0031420 1",
    Gdim: "x3x232x 0201310 1 2:3-5",
    "Gdim/C": "0x32320 0031420 1",
    "Gdim/E": "x0x2323 0001324 1",
    "Gdim/A": "x5x5320 0304210 2",
    "G#dim": "xx2313x 0023140 1",
    "G#dim/D": "xxx0101 0000102 1",
    "G#dim/E": "x02x131 0020141 1 1:4-6",
    "G#dim/F": "5xx643x 3004210 3",
    "G#dim/G": "x320001 0320001 1",
    "G#dim/B": "xx2313x 0023140 1",
    Adim: "xx01212 0001324 1",
    "Adim/C": "0234242 0123141 1 2:1-6",
    "Adim/D": "xx5454x 0031420 3",
    "Adim/F": "x1x1212 0101213 1 1:1-5",
    "Adim/B": "x7x7878 0101213 5 7:1-5",
    "A#dim": "x0x2323 0001324 1",
    "A#dim/C": "08x8989 0101213 7 8:1-5",
    "A#dim/C#": "xx4x020 0030010 1",
    "A#dim/E": "x0x5653 0002431 3",
    "A#dim/G": "x3x2020 0402030 1",
    "A#dim/A": "xx02020 0002030 1",
    Bdim: "xx2313x 0023140 1",
    "Bdim/D": "xxx0101 0000102 1",
    "Bdim/E": "x02x131 0020141 1 1:4-6",
    "Bdim/F": "x1x3131 0103141 1 1:1-6",
    "Bdim/G": "x3x3434 0101213 1 3:1-5",
    "Bdim/G#": "x456464 0123141 3 4:1-6",
    Cdimb13: "023x244 0120134 1 2:1-4",
    "Cdimb13/B": "x797897 0131241 7 7:1-6",
    "C#dimb13": "x34x355 0120134 3 3:1-4",
    "C#dimb13/C": "08a89a8 0131241 7 8:1-6",
    "C#dimb13/G": "x3xx355 0100134 3 3:1-4",
    "C#dimb13/A": "x5x5320 0304210 2",
    Ddimb13: "x45x466 0120134 3 4:1-4",
    "Ddimb13/G#": "x45x466 0120134 3 4:1-4",
    "D#dimb13": "x56x577 0120134 5 5:1-4",
    "D#dimb13/A": "xx0x412 0000412 1",
    "D#dimb13/B": "x7x7878 0101213 5 7:1-5",
    Edimb13: "x07x688 0020134 5",
    "Edimb13/C": "08x8989 0101213 7 8:1-5",
    Fdimb13: "xx8x799 0020134 7",
    "Fdimb13/B": "xx2012x 0030240 1",
    "F#dimb13": "xx9x8aa 0020134 7",
    "F#dimb13/C": "0x3123x 0031240 1",
    "F#dimb13/F": "x131231 0131241 1 1:1-6",
    Gdimb13: "x3x234x 0201340 1",
    "G#dimb13": "x4x345x 0201340 3",
    "G#dimb13/E": "x02x131 0020141 1 1:4-6",
    "G#dimb13/G": "x353453 0131241 3 3:1-6",
    Adimb13: "x5x456x 0201340 3",
    "Adimb13/F": "x1x1212 0101213 1 1:1-5",
    "A#dimb13": "x6x567x 0201340 5",
    "A#dimb13/E": "x07567x 0031240 5",
    "A#dimb13/A": "xx02022 0002034 1",
    Bdimb13: "x7x678x 0201340 5",
    "Bdimb13/F": "x1x3133 0102134 1 1:1-4",
    "Bdimb13/G": "x3x3434 0101213 1 3:1-5",
    "Cm79,11": "0131331 0121341 1 1:1-6",
    "C#m79,11": "x242442 0121341 1 2:1-6",
    "Dm79,11": "x353553 0121341 3 3:1-6",
    "Dm79,11/F": "5333553 2111341 3 3:1-6",
    "Dm79,11/G": "x353553 0121341 3 3:1-6",
    "D#m79,11": "x464664 0121341 3 4:1-6",
    "Em79,11": "x075775 0021341 5 5:3-6",
    "Em79,11/G": "7555775 2111341 5 5:1-6",
    "Fm79,11": "xx86886 0021341 5 6:3-6",
    "F#m79,11": "xx97997 0021341 7 7:3-6",
    "F#m79,11/A": "xx02100 0002100 1",
    "Gm79,11": "xxa8aa8 0021341 7 8:3-6",
    "G#m79,11": "xxb9bb9 0021341 9 9:3-6",
    "Am79,11": "xxcacca 0021341 9 10:3-6",
    "Am79,11/C": "087x787 0210131 5 7:2-6",
    "Am79,11/G": "x32001x 0320010 1",
    "Bm79,11": "xx20220 0020340 1",
    "Bm79,11/D": "2xx0220 1000230 1",
    Csus4: "0335563 0112341 3 3:1-6",
    "Csus4/D": "xx5x563 0020341 3",
    "Csus4/F": "5xx356x 2001340 3",
    "Csus4/G": "x333563 0111341 3 3:1-6",
    "Csus4/G#": "x43x111 0430111 1 1:4-6",
    "Csus4/A": "xx03211 0003211 1 1:5-6",
    "Csus4/B": "x7x9a87 0103421 7 7:1-6",
    "C#sus4/E": "x0x2122 0002134 1",
    "C#sus4/A": "x5x7675 0103241 5 5:1-6",
    "C#sus4/B": "xx24422 0013411 1 2:2-6",
    Dsus4: "2x00233 1000234 1",
    "Dsus4/C": "0x30233 0020134 1",
    "Dsus4/E": "x07x785 0020341 5",
    "Dsus4/F": "x1xx233 0100234 1",
    "Dsus4/A": "x5xx785 0100341 5 5:1-6",
    "Dsus4/A#": "xx10033 0010034 1",
    "Dsus4/B": "xx20033 0010034 1",
    "D#sus4/F": "xx8x896 0020341 6",
    "D#sus4/B": "x7x9897 0103241 7 7:1-6",
    Esus4: "x02x200 0020300 1",
    "Esus4/C": "0002210 0003210 1",
    "Esus4/C#": "1xx2220 1002340 1",
    "Esus4/D": "2xx0230 1000240 1",
    "Esus4/F": "x1x3200 0103200 1",
    "Esus4/G": "x3xx455 0100234 3",
    "Esus4/A": "xx02200 0002300 1",
    Fsus4: "x133311 0123411 1 1:1-6",
    "Fsus4/E": "x032310 0032410 1",
    "Fsus4/G": "x3x331x 0203410 1",
    "F#sus4/D": "2xx4432 1003421 1 2:0-6",
    "F#sus4/D#": "xx64447 0031114 4 4:3-5",
    "F#sus4/E": "40x2450 2001340 2",
    "F#sus4/G": "x3x442x 0203410 1",
    "F#sus4/A": "x5xx677 0100234 5",
    "F#sus4/B": "xx24422 0013411 1 2:2-6",
    Gsus4: "x355533 0123411 3 3:1-6",
    "Gsus4/D#": "3335543 1113421 3 3:0-6",
    "Gsus4/E": "x032010 0032010 1",
    "Gsus4/F": "5xx356x 2001340 3",
    "Gsus4/F#": "x2x4532 0103421 2 2:1-6",
    "Gsus4/A": "x557585 0113141 5 5:1-6",
    "G#sus4/E": "x07665x 0042310 5",
    "G#sus4/A": "x5x664x 0203410 3",
    "G#sus4/B": "xx2112x 0031240 1",
    Asus4: "xx0223x 0002340 1",
    "Asus4/C": "0x32230 0031240 1",
    "Asus4/D": "2xx0230 1000240 1",
    "Asus4/F": "x100231 0100243 1",
    "Asus4/F#": "x2x0232 0100243 1",
    "Asus4/G#": "x4x6754 0103421 4 4:1-6",
    "Asus4/B": "xx20230 0020340 1",
    "A#sus4/C": "08x886x 0203410 5",
    "A#sus4/F": "x111341 0111341 1 1:1-6",
    "A#sus4/A": "x5x7865 0103421 5 5:1-6",
    "A#sus4/B": "x7x886x 0203410 5",
    Bsus4: "x799977 0123411 7 7:1-6",
    "Bsus4/D": "xx5445x 0021130 3 4:3-4",
    "Bsus4/E": "40x2450 2001340 2",
    "Bsus4/F#": "x2x4452 0102341 2 2:1-6",
    "Bsus4/G": "x322000 0423000 1",
    "Bsus4/G#": "x4xx100 0400100 1",
    "Bsus4/A": "xx02200 0002300 1",
    C7b13: "08x8998 0101231 7 8:1-6",
    "C#7b13/D": "2xx0201 2000301 1",
    "C#7b13/G": "x3x3201 0304201 1",
    D7b13: "2xxx312 2000413 1",
    "D#7b13/E": "x022020 0023040 1",
    "E7b13/F": "x1x011x 0100230 1",
    F7b13: "x1x1221 0101231 1 1:1-6",
    "F7b13/B": "xx21221 0021341 1 1:3-6",
    "F#7b13/C": "0232332 0121341 1 2:1-6",
    "F#7b13/G": "x3x233x 0201340 1",
    G7b13: "x3x3443 0101231 1 3:1-6",
    "G#7b13/D": "xx5455x 0021340 3",
    "G#7b13/A": "xx02212 0002314 1",
    A7b13: "x5x5665 0101231 3 5:1-6",
    "A#7b13/E": "x076776 0021341 5 6:3-6",
    "A#7b13/B": "xx2x132 0020143 1",
    B7b13: "xx21203 0021304 1",
    "B7b13/C": "0x3x243 0020143 1",
    "B7b13/F": "xx87887 0021341 5 7:3-6",
    "B7b13/A": "x5x544x 0203110 3 4:4-5",
    C7sus4: "0335363 0113141 3 3:1-6",
    "C7sus4/F": "x133311 0123411 1 1:1-6",
    "C7sus4/G": "x3x331x 0203410 1",
    "C#7sus4/D": "2xx4432 1003421 1 2:0-6",
    "C#7sus4/D#": "xx64447 0031114 4 4:3-5",
    "C#7sus4/E": "x024100 0024100 1",
    "C#7sus4/G": "x3x442x 0203410 1",
    "C#7sus4/A": "x5xx677 0100234 5",
    "C#7sus4/B": "xx24422 0013411 1 2:2-6",
    D7sus4: "2xx0213 2000314 1",
    "D7sus4/C": "0x30233 0020134 1",
    "D7sus4/D#": "3335543 1113421 3 3:0-6",
    "D7sus4/E": "x032010 0032010 1",
    "D7sus4/F": "x13x213 0130214 1 1:1-5",
    "D7sus4/G": "x355533 0123411 3 3:1-6",
    "D7sus4/A": "x557585 0113141 5 5:1-6",
    "D#7sus4/E": "x07665x 0042310 5",
    "D#7sus4/A": "x5x664x 0203410 3",
    "D#7sus4/B": "xx2112x 0031240 1",
    E7sus4: "x022435 0011324 2 2:2-3",
    "E7sus4/C": "0x32230 0031240 1",
    "E7sus4/D": "2xx0230 1000240 1",
    "E7sus4/F": "x100231 0100243 1",
    "E7sus4/F#": "x2x0232 0100243 1",
    "E7sus4/G": "x3x020x 0300200 1",
    "E7sus4/A": "xx0223x 0002340 1",
    "E7sus4/B": "xx20230 0020340 1",
    F7sus4: "x111341 0111341 1 1:1-6",
    "F7sus4/C": "08x886x 0203410 5",
    "F7sus4/B": "x7x886x 0203410 5",
    "F#7sus4": "x2x4452 0102341 2 2:1-6",
    "F#7sus4/D": "xx5445x 0021130 3 4:3-4",
    "F#7sus4/E": "40x2450 2001340 2",
    "F#7sus4/G": "x322000 0423000 1",
    "F#7sus4/G#": "x4xx100 0400100 1",
    "F#7sus4/A": "xx02200 0002300 1",
    "F#7sus4/B": "x799977 0123411 7 7:1-6",
    G7sus4: "x333563 0111341 3 3:1-6",
    "G7sus4/C": "0335563 0112341 3 3:1-6",
    "G7sus4/D": "xx5x563 0020341 3",
    "G7sus4/F": "5xx356x 2001340 3",
    "G7sus4/G#": "x43x111 0430111 1 1:4-6",
    "G7sus4/A": "x557565 0113121 5 5:1-6",
    "G#7sus4/E": "x0x2122 0002134 1",
    "G#7sus4/A": "x5x7675 0103241 5 5:1-6",
    "G#7sus4/B": "xx24422 0013411 1 2:2-6",
    A7sus4: "x5xx785 0100341 5 5:1-6",
    "A7sus4/C": "0x32030 0032040 1",
    "A7sus4/D": "2x00233 1000234 1",
    "A7sus4/E": "x07x785 0020341 5",
    "A7sus4/F": "x1xx233 0100234 1",
    "A7sus4/A#": "xx10033 0010034 1",
    "A7sus4/B": "xx20033 0010034 1",
    "A#7sus4/C": "xx33544 0011423 3 3:2-3",
    "A#7sus4/F": "xx8x896 0020341 6",
    "A#7sus4/B": "x7x9897 0103241 7 7:1-6",
    B7sus4: "xx24252 0013141 2 2:2-6",
    "B7sus4/C": "0002210 0003210 1",
    "B7sus4/C#": "1xx2220 1002340 1",
    "B7sus4/D": "2xx0230 1000240 1",
    "B7sus4/E": "x02x200 0020300 1",
    "B7sus4/F": "x1x3200 0103200 1",
    "B7sus4/G": "x3xx455 0100234 3",
    "B7sus4/A": "xx02200 0002300 1",
    Caug: "0x3211x 0032110 1 1:4-5",
    "Caug/E": "x0x2110 0003120 1",
    "Caug/F": "x13211x 0132110 1 1:1-5",
    "Caug/A": "x576555 0132111 5 5:1-6",
    "Caug/B": "xx22454 0011243 2 2:2-3",
    "C#aug/C": "0133211 0134211 1 1:1-6",
    "C#aug/D": "2xx323x 1003240 1",
    "C#aug/F": "x1x3221 0104231 1 1:1-6",
    "C#aug/A": "x5x7665 0104231 5 5:1-6",
    Daug: "xxx0332 0000231 1",
    "Daug/G": "x35433x 0132110 3 3:1-5",
    "Daug/B": "xx24332 0014231 1 2:2-6",
    "D#aug/C": "08a988x 0132110 7 8:1-5",
    "D#aug/D": "xx55433 0034211 3 3:5-6",
    "D#aug/E": "x022000 0023000 1",
    "D#aug/G": "x32100x 0321000 1",
    "D#aug/A": "x5x544x 0203110 3 4:4-5",
    "D#aug/B": "xx2x443 0010342 1",
    Eaug: "x0x2110 0003120 1",
    "Eaug/C": "0x3211x 0032110 1 1:4-5",
    "Eaug/F": "x133111 0134111 1 1:1-6",
    "Eaug/A": "x576555 0132111 5 5:1-6",
    Faug: "x1x3221 0104231 1 1:1-6",
    "Faug/D": "2xxx221 2000341 1",
    "Faug/E": "x002220 0001230 1",
    "Faug/A": "x5x7665 0104231 5 5:1-6",
    "F#aug/D": "xxx0332 0000231 1",
    "F#aug/F": "x113331 0113331 1 1:1-6",
    "F#aug/G": "x355333 0134111 3 3:1-6",
    "F#aug/B": "xx24332 0014231 1 2:2-6",
    Gaug: "x32100x 0321000 1",
    "Gaug/C": "08a988x 0132110 7 8:1-5",
    "Gaug/E": "x021000 0021000 1",
    "Gaug/F#": "6xx444x 3001110 3 4:3-5",
    "Gaug/A": "x5x544x 0203110 3 4:4-5",
    "Gaug/B": "xx2x443 0010342 1",
    "G#aug/C": "0x3211x 0032110 1 1:4-5",
    "G#aug/E": "x0x2110 0003120 1",
    "G#aug/F": "x13211x 0132110 1 1:1-5",
    "G#aug/G": "x332010 0342010 1",
    "G#aug/A": "xx02210 0002310 1",
    Aaug: "x5x7665 0104231 5 5:1-6",
    "Aaug/D": "2xxx221 2000341 1",
    "Aaug/F": "x1x3221 0104231 1 1:1-6",
    "A#aug/D": "xxx0332 0000231 1",
    "A#aug/G": "x35433x 0132110 3 3:1-5",
    "A#aug/A": "x557775 0112341 5 5:1-6",
    "A#aug/B": "xx24432 0014321 1 2:2-6",
    Baug: "xx2x443 0010342 1",
    "Baug/C": "0335543 0113421 3 3:1-6",
    "Baug/E": "x021000 0021000 1",
    "Baug/G": "x32100x 0321000 1",
    "Baug/A": "x5x544x 0203110 3 4:4-5",
    Cdim7: "xx07878 0001324 5",
    "Cdim7/D#": "3xx4242 2003141 1 2:4-6",
    "Cdim7/F": "xx8787x 0031420 5",
    "Cdim7/F#": "x2x4242 0103141 1 2:1-6",
    "Cdim7/A": "xx07878 0001324 5",
    "Cdim7/B": "xx21202 0031204 1",
    "C#dim7": "x0x2323 0001324 1",
    "C#dim7/C": "0335353 0113141 3 3:1-6",
    "C#dim7/E": "x0x2323 0001324 1",
    "C#dim7/G": "7xx898x 1002430 7",
    "C#dim7/A": "x5x5320 0304210 2",
    Ddim7: "xx2313x 0023140 1",
    "Ddim7/E": "x02x131 0020141 1 1:4-6",
    "Ddim7/F": "5xx643x 3004210 3",
    "Ddim7/G": "x3x310x 0304100 1",
    "Ddim7/G#": "x456464 0123141 3 4:1-6",
    "Ddim7/B": "xx2313x 0023140 1",
    "D#dim7": "xx07878 0001324 5",
    "D#dim7/C": "0234242 0123141 1 2:1-6",
    "D#dim7/D": "2xx0212 2000314 1",
    "D#dim7/F": "x1x1212 0101213 1 1:1-5",
    "D#dim7/A": "x5x7575 0103141 5 5:1-6",
    "D#dim7/B": "x7x7878 0101213 5 7:1-5",
    Edim7: "x0x2323 0001324 1",
    "Edim7/C": "08x8989 0101213 7 8:1-5",
    "Edim7/G": "x3x232x 0201310 1 2:3-5",
    "Edim7/A": "x5x5320 0304210 2",
    Fdim7: "xx2313x 0023140 1",
    "Fdim7/D": "xxx0101 0000102 1",
    "Fdim7/E": "x020100 0020100 1",
    "Fdim7/G": "x3x3434 0101213 1 3:1-5",
    "Fdim7/G#": "x456464 0123141 3 4:1-6",
    "Fdim7/B": "xx2x134 0020134 1",
    "F#dim7": "xx07878 0001324 5",
    "F#dim7/C": "0x3x245 0020134 2",
    "F#dim7/F": "xxx3545 0001324 3",
    "F#dim7/A": "xx07878 0001324 5",
    "F#dim7/B": "xx2121x 0031420 1",
    Gdim7: "x0x2323 0001324 1",
    "Gdim7/C": "0x32320 0031420 1",
    "Gdim7/E": "x0x2323 0001324 1",
    "Gdim7/A": "x5x5320 0304210 2",
    "G#dim7": "xx2313x 0023140 1",
    "G#dim7/D": "xxx0101 0000102 1",
    "G#dim7/E": "x02x131 0020141 1 1:4-6",
    "G#dim7/F": "5xx643x 3004210 3",
    "G#dim7/G": "x320001 0320001 1",
    "G#dim7/B": "xx2313x 0023140 1",
    Adim7: "xx07878 0001324 5",
    "Adim7/C": "0234242 0123141 1 2:1-6",
    "Adim7/D": "xx5454x 0031420 3",
    "Adim7/F": "x1x1212 0101213 1 1:1-5",
    "Adim7/B": "x7x7878 0101213 5 7:1-5",
    "A#dim7": "x0x2323 0001324 1",
    "A#dim7/C": "08x8989 0101213 7 8:1-5",
    "A#dim7/C#": "xx4x020 0030010 1",
    "A#dim7/E": "x0x5653 0002431 3",
    "A#dim7/G": "x3x2020 0402030 1",
    "A#dim7/A": "xx02020 0002030 1",
    Bdim7: "xx2313x 0023140 1",
    "Bdim7/D": "xxx0101 0000102 1",
    "Bdim7/E": "x02x131 0020141 1 1:4-6",
    "Bdim7/F": "x1x3131 0103141 1 1:1-6",
    "Bdim7/G": "x3x3434 0101213 1 3:1-5",
    "Bdim7/G#": "x456464 0123141 3 4:1-6",
    "C#13/B": "x7x886x 0203410 5",
    "D13/A": "xx04500 0003400 3",
    "E13/A": "x556675 0112341 5 5:1-6",
    "G13/D": "xx53200 0042100 2",
    "G13/F": "x1x3200 0103200 1",
    "A13/E": "x02x022 0020034 1",
    "A13/G": "x3x442x 0203410 1",
    "B13/A": "x5x664x 0203410 3",
    Cm11: "0131331 0121341 1 1:1-6",
    "Dm11/F": "5333553 2111341 3 3:1-6",
    "Dm11/G": "x353553 0121341 3 3:1-6",
    Em11: "x075775 0021341 5 5:3-6",
    "Em11/G": "7555775 2111341 5 5:1-6",
    Fm11: "xx86886 0021341 5 6:3-6",
    "F#m11/A": "xx02100 0002100 1",
    "Am11/C": "087x787 0210131 5 7:2-6",
    "Am11/G": "x32001x 0320010 1",
    Bm11: "xx20220 0020340 1",
    "Bm11/D": "2xx0220 1000230 1",
    Cmaj9: "0x32430 0021430 1",
    "Cmaj9/D": "2x20000 2030000 1",
    "Cmaj9/E": "x020030 0020040 1",
    "Cmaj9/G": "x3x2430 0201430 1",
    "Cmaj9/G#": "x4x0100 0400100 1",
    "Cmaj9/A": "xx00000 0000000 1",
    "C#maj9/C": "xx33544 0011423 3 3:2-3",
    "C#maj9/D#": "31x1111 3101111 1 1:1-6",
    "C#maj9/F": "x131111 0131111 1 1:1-6",
    "C#maj9/A": "xx01211 0001211 1 1:3-6",
    Dmaj9: "xx5465x 0021430 3",
    "Dmaj9/A": "xx02222 0001111 1 2:3-6",
    "Dmaj9/B": "xx22222 0011111 1 2:2-6",
    "D#maj9/C": "0333333 0111111 1 3:1-6",
    "D#maj9/G": "x353333 0131111 3 3:1-6",
    Emaj9: "x07687x 0021430 5",
    "Emaj9/B": "x7x687x 0201430 5",
    Fmaj9: "xx8798x 0021430 7",
    "Fmaj9/C": "033x555 0110234 3 3:1-2",
    "Fmaj9/C#": "100x020 1000020 1",
    "Fmaj9/G": "x3x2210 0402310 1",
    "Fmaj9/A": "xx02010 0002010 1",
    Gmaj9: "x324232 0214131 1 2:2-6",
    "Gmaj9/D": "2xx0202 1000203 1",
    "Gmaj9/D#": "3x21202 2011304 1",
    "Gmaj9/E": "x077777 0011111 5 7:2-6",
    "Gmaj9/A": "xx04432 0003421 1",
    "Gmaj9/B": "xx24232 0013121 1 2:2-6",
    "G#maj9/C": "0335343 0113121 3 3:1-6",
    "G#maj9/E": "4335353 2113141 3 3:1-6",
    "G#maj9/F": "xx88888 0011111 5 8:2-6",
    "G#maj9/A#": "x635343 0413121 3 3:2-6",
    Amaj9: "xx06657 0002314 5",
    "Amaj9/E": "x022120 0023140 1",
    "A#maj9/C": "0x30231 0030241 1",
    "A#maj9/D": "2xx3211 2004311 1 1:5-6",
    "A#maj9/F#": "x200x12 0100023 1",
    "A#maj9/A": "x557565 0113121 5 5:1-6",
    Bmaj9: "xx2132x 0021430 1",
    Cmmaj9: "0x3143x 0021430 1",
    "C#mmaj9/E": "4476544 1143211 4 4:0-6",
    Dmmaj9: "xx5365x 0021430 3",
    "Dmmaj9/F": "5587655 1143211 5 5:0-6",
    Emmaj9: "x02x042 0010042 1",
    "Emmaj9/G": "x32x442 0210341 1 2:2-6",
    Fmmaj9: "x132113 0132114 1 1:1-5",
    "F#mmaj9/A": "xx0x664 0000341 3",
    Gmmaj9: "x354335 0132114 3 3:1-5",
    "G#mmaj9/B": "x7xx886 0200341 5",
    Ammaj9: "x576557 0132114 5 5:1-5",
    "Ammaj9/C": "0x3210x 0032100 1",
    Bmmaj9: "xx2032x 0020430 1",
    "Bmmaj9/D": "xx54322 0043211 2 2:5-6"
  },
  cavaquinho: {
    C: "2012 1023 1",
    "C/E": "2012 1023 1",
    "C/G": "5555 1111 3 5:0-3",
    "C/G#": "6556 3124 3",
    "C/A": "7555 3111 5 5:1-3",
    "C#": "3123 3124 1",
    "C#/D": "0133 0134 1",
    D: "0234 0123 1",
    "D/F#": "4234 3124 1",
    "D/B": "9777 3111 7 7:1-3",
    "D#": "5345 3124 3",
    "D#/G": "5345 3124 3",
    E: "2102 2103 1",
    F: "3213 3214 1",
    "F/D": "0213 0213 1",
    "F/D#": "1211 1211 1 1:0-3",
    "F/E": "2212 2314 1",
    "F#": "4324 3214 1",
    "F#/E": "2324 1324 1",
    "F#/F": "3323 2314 1",
    G: "0000 0000 1",
    "G/D": "0000 0000 1",
    "G/D#": "1001 2004 1",
    "G/E": "2002 1002 1",
    "G/F": "3433 1211 1 3:0-3",
    "G/F#": "4434 2314 1",
    "G#": "1111 1111 1 1:0-3",
    "G#/D#": "1111 1111 1 1:0-3",
    "G#/E": "2112 3124 1",
    "G#/F": "3113 3124 1",
    "G#/F#": "4544 1211 3 4:0-3",
    "G#/G": "5545 2314 3",
    A: "2222 1111 1 2:0-3",
    "A/E": "2222 1111 1 2:0-3",
    "A/F": "3223 3124 1",
    "A/F#": "4224 3124 1",
    "A/G": "5222 4123 2",
    "A/G#": "6656 2314 3",
    "A#": "x333 0123 1",
    "A#/F": "3333 1111 1 3:0-3",
    "A#/F#": "4334 3124 1",
    "A#/G": "5333 3111 3 3:1-3",
    B: "4444 1111 1 4:0-3",
    "B/F#": "4444 1111 1 4:0-3",
    "B/G": "5445 3124 3",
    "B/G#": "6446 3124 3",
    Cm: "1011 1023 1",
    "Cm/D#": "1011 1023 1",
    "Cm/F#": "4544 1211 3 4:0-3",
    "Cm/G": "5545 2314 3",
    "Cm/A": "7545 4213 4",
    "C#m": "2122 2134 1",
    "C#m/E": "2122 2134 1",
    "C#m/G#": "6656 2314 3",
    Dm: "3230 2130 1",
    "Dm/D#": "1233 1234 1",
    "Dm/F": "3230 2130 1",
    "Dm/A#": "x333 0123 1",
    "D#m": "4344 2134 1",
    "D#m/F#": "4344 2134 1",
    Em: "2002 1002 1",
    "Em/D": "0000 0000 1",
    "Em/D#": "1001 2004 1",
    "Em/F": "3455 1234 3",
    "Em/G": "5455 2134 3",
    Fm: "3113 3124 1",
    "Fm/D": "0133 0134 1",
    "Fm/D#": "1111 1111 1 1:0-3",
    "Fm/E": "2112 3124 1",
    "F#m": "4224 3124 1",
    "F#m/D": "0234 0123 1",
    "F#m/D#": "1224 1234 1",
    "F#m/E": "2222 1111 1 2:0-3",
    "F#m/F": "3223 3124 1",
    "F#m/G": "5677 1234 5",
    Gm: "5335 3124 3",
    "Gm/E": "2335 1234 2",
    "Gm/F": "3333 1111 1 3:0-3",
    "Gm/F#": "4334 3124 1",
    "G#m": "6446 3124 3",
    "G#m/E": "2102 2103 1",
    "G#m/F": "3101 4102 1",
    "G#m/F#": "4444 1111 1 4:0-3",
    "G#m/G": "5445 3124 3",
    Am: "2212 2314 1",
    "Am/D#": "1211 1211 1 1:0-3",
    "Am/E": "2212 2314 1",
    "Am/F": "3213 3214 1",
    "Am/F#": "4557 1234 4",
    "Am/G": "5555 1111 3 5:0-3",
    "Am/G#": "6556 3124 3",
    "A#m": "3323 2314 1",
    "A#m/F": "3323 2314 1",
    "A#m/F#": "4324 3214 1",
    "A#m/G": "5323 4213 2",
    Bm: "4434 2314 1",
    "Bm/F": "3433 1211 1 3:0-3",
    "Bm/F#": "4434 2314 1",
    "Bm/G": "5435 3214 3",
    C7: "2312 2413 1",
    "C7/E": "2312 2413 1",
    "C7/G": "5355 2134 3",
    "C#7": "3423 2413 1",
    "C#7/F": "3423 2413 1",
    D7: "4210 3210 1",
    "D7/D#": "1214 1214 1 1:0-2",
    "D7/F#": "4210 3210 1",
    "D#7": "5645 2413 3",
    "D#7/E": "2325 1214 2 2:0-2",
    "D#7/G": "5645 2413 3",
    E7: "2100 2100 1",
    "E7/F": "3100 3100 1",
    F7: "1213 1324 1",
    "F7/D#": "1211 1211 1 1:0-3",
    "F7/F#": "4244 2134 1",
    "F#7": "2324 1324 1",
    "F#7/E": "2324 1324 1",
    "F#7/G": "5658 1214 5 5:0-2",
    G7: "0003 0001 1",
    "G7/D": "0003 0001 1",
    "G7/F": "3433 1211 1 3:0-3",
    "G#7": "4546 1324 3",
    "G#7/F#": "4544 1211 3 4:0-3",
    A7: "2022 2034 1",
    "A7/E": "2022 2034 1",
    "A7/G": "5222 4123 2",
    "A#7": "3133 2134 1",
    "A#7/D": "0133 0134 1",
    "A#7/E": "2132 2143 1",
    "A#7/F": "3133 2134 1",
    B7: "4244 2134 1",
    "B7/F": "3244 2134 1",
    "B7/F#": "4244 2134 1",
    Cm7: "5345 3124 3",
    "Cm7/F#": "4311 4311 1 1:2-3",
    "Cm7/G": "5345 3124 3",
    "C#m7": "2102 2103 1",
    "C#m7/E": "2102 2103 1",
    "C#m7/F#": "4454 1121 3 4:0-3",
    "C#m7/G": "5455 2134 3",
    Dm7: "0213 0213 1",
    "Dm7/D#": "1213 1324 1",
    "Dm7/F": "3213 3214 1",
    "Dm7/G": "5565 1121 3 5:0-3",
    "Dm7/G#": "6533 4311 3 3:2-3",
    "D#m7": "4644 1311 3 4:0-3",
    "D#m7/E": "2324 1324 1",
    "D#m7/F#": "4644 1311 3 4:0-3",
    Em7: "2000 2000 1",
    "Em7/D": "0000 0000 1",
    "Em7/D#": "1031 1032 1",
    "Em7/F": "3435 1324 3",
    "Em7/G": "5435 3214 3",
    Fm7: "3111 3111 1 1:1-3",
    "Fm7/D#": "1111 1111 1 1:0-3",
    "Fm7/F#": "4546 1324 3",
    "F#m7": "2222 1111 1 2:0-3",
    "F#m7/E": "2222 1111 1 2:0-3",
    "F#m7/G": "5222 4123 2",
    Gm7: "5333 3111 3 3:1-3",
    "Gm7/F": "3333 1111 1 3:0-3",
    "Gm7/A#": "x333 0123 1",
    "G#m7": "4444 1111 1 4:0-3",
    "G#m7/E": "2104 2104 1",
    "G#m7/F#": "4444 1111 1 4:0-3",
    Am7: "7555 3111 5 5:1-3",
    "Am7/D#": "1011 1023 1",
    "Am7/E": "2012 1023 1",
    "Am7/F": "3013 2013 1",
    "Am7/G": "5555 1111 3 5:0-3",
    "A#m7": "8666 3111 5 6:1-3",
    "A#m7/E": "2122 2134 1",
    Bm7: "9777 3111 7 7:1-3",
    "Bm7/D": "0234 0123 1",
    "Bm7/D#": "1200 2300 1",
    "Bm7/E": "2232 1121 1 2:0-3",
    "Bm7/F": "3230 2130 1",
    "Bm7/F#": "4234 3124 1",
    "Bm7/G": "5235 3124 2",
    Cadd9: "2010 2010 1",
    "Cadd9/E": "2010 2010 1",
    "Cadd9/F": "3532 2431 2",
    "Cadd9/G": "5755 1311 5 5:0-3",
    "C#add9": "3121 3121 1 1:1-3",
    Dadd9: "4232 3121 1 2:1-3",
    "Dadd9/F#": "4232 3121 1 2:1-3",
    "D#add9": "5343 3121 3 3:1-3",
    Eadd9: "2104 2104 1",
    Fadd9: "7565 3121 5 5:1-3",
    "F#add9": "8676 3121 5 6:1-3",
    Gadd9: "9787 3121 7 7:1-3",
    "Gadd9/D#": "1200 2300 1",
    "Gadd9/E": "2202 1203 1",
    "Gadd9/F": "3200 3200 1",
    "Gadd9/F#": "4200 3100 1",
    "G#add9": "1311 1311 1 1:0-3",
    "G#add9/E": "2312 2413 1",
    "G#add9/F": "3313 2314 1",
    "G#add9/F#": "4311 4311 1 1:2-3",
    Aadd9: "2422 1311 1 2:0-3",
    "Aadd9/E": "2422 1311 1 2:0-3",
    "Aadd9/F": "3423 2413 1",
    "Aadd9/G": "5422 4311 2 2:2-3",
    "A#add9": "3533 1311 3 3:0-3",
    "A#add9/D#": "1310 1420 1",
    "A#add9/E": "2310 2310 1",
    "A#add9/F#": "4534 2413 3",
    "A#add9/G": "5535 2314 3",
    "A#add9/G#": "6533 4311 3 3:2-3",
    Badd9: "4644 1311 3 4:0-3",
    "Badd9/F#": "4644 1311 3 4:0-3",
    "Badd9/G": "5645 2413 3",
    "C#5": "2112 3124 1",
    "C#5/E": "2112 3124 1",
    "C#5/F": "3112 3112 1 1:1-2",
    "C#5/G#": "6556 3124 3",
    "C##5": "3223 3124 1",
    "C##5/D#": "1223 1234 1",
    "C##5/F": "3223 3124 1",
    "D#5": "4334 3124 1",
    "D#5/F#": "4334 3124 1",
    "D#5/G": "5334 3112 3 3:1-2",
    "D##5": "5445 3124 3",
    "D##5/D": "0000 0000 1",
    "D##5/E": "2002 1002 1",
    "D##5/F": "3445 1234 3",
    "D##5/G": "5445 3124 3",
    "E#5": "6556 3124 3",
    "E#5/D#": "1111 1111 1 1:0-3",
    "E#5/F": "3113 3124 1",
    "E#5/G#": "6556 3124 3",
    "F#5": "3223 3124 1",
    "F#5/D#": "1223 1234 1",
    "F#5/E": "2222 1111 1 2:0-3",
    "F#5/F#": "4224 3124 1",
    "F##5": "4334 3124 1",
    "F##5/F": "3333 1111 1 3:0-3",
    "F##5/G": "5335 3124 3",
    "G#5": "5445 3124 3",
    "G#5/D#": "1001 2004 1",
    "G#5/E": "2001 2001 1",
    "G#5/F": "3445 1234 3",
    "G#5/F#": "4444 1111 1 4:0-3",
    "G#5/G#": "6446 3124 3",
    "G##5": "2112 3124 1",
    "G##5/E": "2112 3124 1",
    "G##5/F": "3112 3112 1 1:1-2",
    "G##5/G": "5555 1111 3 5:0-3",
    "A#5": "3223 3124 1",
    "A#5/D#": "1223 1234 1",
    "A#5/F": "3223 3124 1",
    "A##5": "4334 3124 1",
    "A##5/F#": "4334 3124 1",
    "A##5/G": "5334 3112 3 3:1-2",
    "B#5": "5445 3124 3",
    "B#5/D#": "1001 2004 1",
    "B#5/E": "2001 2001 1",
    "B#5/F": "3445 1234 3",
    "B#5/G": "5445 3124 3",
    C6: "5255 2134 2",
    "C6/E": "2212 2314 1",
    "C6/F": "3212 4213 1",
    "C6/F#": "4557 1234 4",
    "C6/G": "5557 1113 5 5:0-2",
    "C6/A": "7555 3111 5 5:1-3",
    "C#6": "3323 2314 1",
    "C#6/F": "3323 2314 1",
    "C#6/G": "5323 4213 2",
    D6: "4200 3100 1",
    "D6/F#": "4200 3100 1",
    "D6/G": "5434 4213 3",
    "D6/B": "9777 3111 7 7:1-3",
    "D#6": "1011 1023 1",
    "D#6/E": "2012 1023 1",
    "D#6/F": "3013 2013 1",
    "D#6/G": "5545 2314 3",
    "D#6/A": "7545 4213 4",
    E6: "6656 2314 3",
    "E6/G#": "6656 2314 3",
    F6: "3210 3210 1",
    "F6/D": "0213 0213 1",
    "F6/D#": "1233 1234 1",
    "F6/E": "2232 1121 1 2:0-3",
    "F6/F#": "4210 3210 1",
    "F6/G": "5235 3124 2",
    "F#6": "4344 2134 1",
    "F#6/G": "5345 3124 3",
    G6: "5432 4321 2",
    "G6/E": "2002 1002 1",
    "G6/F": "3455 1234 3",
    "G6/F#": "4454 1121 3 4:0-3",
    "G#6": "3113 3124 1",
    "G#6/F": "3113 3124 1",
    "G#6/G": "5565 1121 3 5:0-3",
    A6: "2224 1113 1 2:0-2",
    "A6/D": "0224 0113 1 2:1-2",
    "A6/D#": "1224 1234 1",
    "A6/E": "2224 1113 1 2:0-2",
    "A6/F#": "4224 3124 1",
    "A6/G": "5677 1234 5",
    "A#6": "5333 3111 3 3:1-3",
    "A#6/D#": "1031 1032 1",
    "A#6/E": "2335 1234 2",
    "A#6/G": "5333 3111 3 3:1-3",
    B6: "4446 1113 3 4:0-2",
    "B6/E": "2101 3102 1",
    "B6/F": "3101 4102 1",
    "B6/F#": "4446 1113 3 4:0-2",
    "B6/G#": "6446 3124 3",
    C69: "2235 1124 2 2:0-1",
    "C69/E": "2235 1124 2 2:0-1",
    "C69/F": "3232 3142 1",
    "C69/F#": "4232 3121 1 2:1-3",
    "C#69": "3346 1124 3 3:0-1",
    D69: "4457 1124 4 4:0-1",
    "D69/F#": "4457 1124 4 4:0-1",
    "D#69": "3013 2013 1",
    "D#69/F": "3013 2013 1",
    "D#69/G": "5565 1121 3 5:0-3",
    E69: "2124 2134 1",
    F69: "3235 2134 2",
    "F69/E": "2235 1124 2 2:0-1",
    "F69/G": "5235 3124 2",
    "F#69": "4346 2134 3",
    G69: "5457 2134 4",
    "G69/E": "2202 1203 1",
    "G69/F#": "4457 1124 4 4:0-1",
    "G#69": "3313 2314 1",
    "G#69/F": "3313 2314 1",
    A69: "7679 2134 6",
    "A#69": "5535 2314 3",
    "A#69/D#": "1010 2030 1",
    "A#69/E": "2010 2010 1",
    "A#69/G": "5535 2314 3",
    B69: "1124 1124 1 1:0-1",
    Cmaj7: "5455 2134 3",
    "Cmaj7/E": "2002 1002 1",
    "Cmaj7/F": "3455 1234 3",
    "Cmaj7/F#": "4454 1121 3 4:0-3",
    "Cmaj7/G": "5455 2134 3",
    "C#maj7": "3113 3124 1",
    "C#maj7/F": "3113 3124 1",
    "C#maj7/G": "5565 1121 3 5:0-3",
    Dmaj7: "0224 0113 1 2:1-2",
    "Dmaj7/D#": "1224 1234 1",
    "Dmaj7/E": "2224 1113 1 2:0-2",
    "Dmaj7/F#": "4224 3124 1",
    "Dmaj7/G": "5677 1234 5",
    "D#maj7": "5335 3124 3",
    "D#maj7/E": "2335 1234 2",
    "D#maj7/G": "5335 3124 3",
    Emaj7: "2101 3102 1",
    "Emaj7/F": "3101 4102 1",
    "Emaj7/F#": "4446 1113 3 4:0-2",
    "Emaj7/G#": "6446 3124 3",
    Fmaj7: "3212 4213 1",
    "Fmaj7/E": "2212 2314 1",
    "Fmaj7/F#": "4557 1234 4",
    "Fmaj7/G": "5557 1113 5 5:0-2",
    "F#maj7": "3323 2314 1",
    "F#maj7/F": "3323 2314 1",
    "F#maj7/G": "5323 4213 2",
    Gmaj7: "5434 4213 3",
    "Gmaj7/E": "2004 2004 1",
    "Gmaj7/F#": "4434 2314 1",
    "G#maj7": "1011 1023 1",
    "G#maj7/D#": "1011 1023 1",
    "G#maj7/E": "2012 1023 1",
    "G#maj7/F": "3013 2013 1",
    "G#maj7/G": "5545 2314 3",
    "G#maj7/A": "7545 4213 4",
    Amaj7: "6656 2314 3",
    "Amaj7/E": "2122 2134 1",
    "Amaj7/G#": "6656 2314 3",
    "A#maj7": "3230 2130 1",
    "A#maj7/D#": "1233 1234 1",
    "A#maj7/E": "2232 1121 1 2:0-3",
    "A#maj7/F": "3230 2130 1",
    "A#maj7/F#": "4234 3124 1",
    "A#maj7/G": "5235 3124 2",
    Bmaj7: "4344 2134 1",
    "Bmaj7/F#": "4344 2134 1",
    "Bmaj7/G": "5345 3124 3",
    "Cmaj7#5": "2102 2103 1",
    "Cmaj7#5/E": "2102 2103 1",
    "C#maj7#5": "3213 3214 1",
    "C#maj7#5/D": "0213 0213 1",
    "C#maj7#5/D#": "1213 1324 1",
    "C#maj7#5/F": "3213 3214 1",
    "Dmaj7#5": "4324 3214 1",
    "Dmaj7#5/E": "2324 1324 1",
    "Dmaj7#5/F#": "4324 3214 1",
    "D#maj7#5": "0000 0000 1",
    "D#maj7#5/D": "0000 0000 1",
    "D#maj7#5/E": "2000 2000 1",
    "D#maj7#5/F": "3435 1324 3",
    "D#maj7#5/G": "5435 3214 3",
    "Emaj7#5": "1111 1111 1 1:0-3",
    "Emaj7#5/D#": "1111 1111 1 1:0-3",
    "Emaj7#5/F": "3111 3111 1 1:1-3",
    "Emaj7#5/F#": "4546 1324 3",
    "Fmaj7#5": "2222 1111 1 2:0-3",
    "Fmaj7#5/E": "2222 1111 1 2:0-3",
    "Fmaj7#5/G": "5222 4123 2",
    "F#maj7#5": "x333 0123 1",
    "F#maj7#5/F": "3333 1111 1 3:0-3",
    "F#maj7#5/G": "5333 3111 3 3:1-3",
    "F#maj7#5/A#": "x333 0123 1",
    "Gmaj7#5": "4444 1111 1 4:0-3",
    "Gmaj7#5/F#": "4444 1111 1 4:0-3",
    "G#maj7#5": "2012 1023 1",
    "G#maj7#5/E": "2012 1023 1",
    "G#maj7#5/G": "5555 1111 3 5:0-3",
    "G#maj7#5/A": "7555 3111 5 5:1-3",
    "A#maj7#5": "0234 0123 1",
    "A#maj7#5/D": "0234 0123 1",
    "A#maj7#5/F#": "4234 3124 1",
    "A#maj7#5/B": "9777 3111 7 7:1-3",
    "Bmaj7#5": "5345 3124 3",
    "Bmaj7#5/G": "5345 3124 3",
    Cmaj713: "5457 2134 4",
    "Cmaj713/E": "2202 1203 1",
    "Cmaj713/F#": "4457 1124 4 4:0-1",
    "Cmaj713/G": "5457 2134 4",
    "C#maj713": "3313 2314 1",
    "C#maj713/F": "3313 2314 1",
    Dmaj713: "7679 2134 6",
    "Dmaj713/A": "7679 2134 6",
    "D#maj713": "5535 2314 3",
    "D#maj713/E": "2010 2010 1",
    "D#maj713/G": "5535 2314 3",
    Fmaj713: "2232 1121 1 2:0-3",
    "Fmaj713/E": "2232 1121 1 2:0-3",
    "Fmaj713/F#": "4232 3121 1 2:1-3",
    Gmaj713: "4454 1121 3 4:0-3",
    "Gmaj713/E": "2004 2004 1",
    "Gmaj713/F#": "4454 1121 3 4:0-3",
    "G#maj713": "3013 2013 1",
    "G#maj713/F": "3013 2013 1",
    "G#maj713/G": "5565 1121 3 5:0-3",
    Amaj713: "2124 2134 1",
    "Amaj713/E": "2124 2134 1",
    "A#maj713": "3235 2134 2",
    "A#maj713/E": "2235 1124 2 2:0-1",
    "A#maj713/F": "3235 2134 2",
    "A#maj713/G": "5235 3124 2",
    Cmaj79: "5432 4321 2",
    "Cmaj79/E": "2000 2000 1",
    "Cmaj79/G": "5432 4321 2",
    "C#maj79": "3111 3111 1 1:1-3",
    "C#maj79/F": "3111 3111 1 1:1-3",
    Dmaj79: "2224 1113 1 2:0-2",
    "Dmaj79/E": "2224 1113 1 2:0-2",
    "D#maj79": "5333 3111 3 3:1-3",
    "D#maj79/G": "5333 3111 3 3:1-3",
    Emaj79: "4446 1113 3 4:0-2",
    "Emaj79/F#": "4446 1113 3 4:0-2",
    Fmaj79: "5557 1113 5 5:0-2",
    "Fmaj79/G": "5557 1113 5 5:0-2",
    "Fmaj79/A": "7555 3111 5 5:1-3",
    Gmaj79: "4200 3100 1",
    "Gmaj79/F#": "4200 3100 1",
    "Gmaj79/B": "9777 3111 7 7:1-3",
    "A#maj79": "0213 0213 1",
    "A#maj79/D": "0213 0213 1",
    "A#maj79/F": "3210 3210 1",
    "A#maj79/F#": "4210 3210 1",
    "Cmaj7#11": "4454 1121 3 4:0-3",
    "Cmaj7#11/E": "2004 2004 1",
    "Cmaj7#11/F#": "4454 1121 3 4:0-3",
    "C#maj7#11": "3013 2013 1",
    "C#maj7#11/F": "3013 2013 1",
    "C#maj7#11/G": "5565 1121 3 5:0-3",
    "Dmaj7#11/E": "2124 2134 1",
    "D#maj7#11": "5235 3124 2",
    "D#maj7#11/E": "2235 1124 2 2:0-1",
    "D#maj7#11/F": "3235 2134 2",
    "D#maj7#11/G": "5235 3124 2",
    "Fmaj7#11": "2202 1203 1",
    "Fmaj7#11/E": "2202 1203 1",
    "Fmaj7#11/F#": "4457 1124 4 4:0-1",
    "Fmaj7#11/G": "5457 2134 4",
    "F#maj7#11": "3313 2314 1",
    "F#maj7#11/F": "3313 2314 1",
    "Gmaj7#11/A": "7679 2134 6",
    "G#maj7#11": "5535 2314 3",
    "G#maj7#11/D#": "1010 2030 1",
    "G#maj7#11/E": "2010 2010 1",
    "G#maj7#11/G": "5535 2314 3",
    "A#maj7#11": "2232 1121 1 2:0-3",
    "A#maj7#11/E": "2232 1121 1 2:0-3",
    "A#maj7#11/F": "3232 3142 1",
    "A#maj7#11/F#": "4232 3121 1 2:1-3",
    "D11/E": "2034 2034 1",
    Cmadd9: "1010 2030 1",
    "Cmadd9/D#": "1010 2030 1",
    "C#madd9": "2121 3142 1",
    Dmadd9: "3232 3142 1",
    "Dmadd9/F": "3232 3142 1",
    "D#madd9": "4343 3142 1",
    Emadd9: "2004 2004 1",
    Fmadd9: "6565 3142 3",
    "F#madd9": "7676 3142 5",
    Gmadd9: "8787 3142 5",
    "G#madd9": "9898 3142 7",
    Cm6: "7545 4213 4",
    "Cm6/D#": "1211 1211 1 1:0-3",
    "Cm6/F": "3245 2134 2",
    "Cm6/F#": "4244 2134 1",
    "Cm6/A": "7545 4213 4",
    "C#m6": "8656 4213 5",
    "C#m6/G": "5658 1214 5 5:0-2",
    Dm6: "0203 0102 1",
    "Dm6/F": "3200 3200 1",
    "Dm6/G": "5467 2134 4",
    "D#m6": "4311 4311 1 1:2-3",
    "D#m6/F#": "4311 4311 1 1:2-3",
    "D#m6/A": "7578 2134 5",
    Em6: "2425 1314 2 2:0-2",
    "Em6/G": "5422 4311 2 2:2-3",
    "Em6/A": "7689 2134 6",
    Fm6: "3110 3120 1",
    "Fm6/D": "0133 0134 1",
    "Fm6/E": "2132 2143 1",
    "Fm6/G#": "6533 4311 3 3:2-3",
    "Fm6/B": "979a 2134 7",
    "F#m6": "4244 2134 1",
    "F#m6/D#": "1224 1234 1",
    "F#m6/F": "3244 2134 1",
    Gm6: "5332 4231 2",
    "Gm6/E": "2335 1234 2",
    "G#m6": "3101 4102 1",
    "G#m6/F": "3101 4102 1",
    Am6: "7554 4231 4",
    "Am6/D#": "1214 1214 1 1:0-2",
    "Am6/F#": "4557 1234 4",
    "A#m6": "5323 4213 2",
    "A#m6/E": "2325 1214 2 2:0-2",
    "A#m6/G": "5323 4213 2",
    Bm6: "9776 4231 6",
    "Bm6/E": "2100 2100 1",
    "Bm6/F": "3100 3100 1",
    Em69: "2024 1024 1",
    Cm9: "1031 1032 1",
    "Cm9/D#": "1310 1420 1",
    "C#m9": "2101 3102 1",
    "C#m9/E": "2101 3102 1",
    Dm9: "3532 2431 2",
    "Dm9/F": "3212 4213 1",
    "D#m9": "4643 2431 3",
    Em9: "2034 2034 1",
    "Em9/G": "5434 4213 3",
    Fm9: "6865 2431 5",
    "F#m9": "7976 2431 6",
    Gm9: "8a87 2431 7",
    "G#m9": "9b98 2431 8",
    "A#m9": "x1xx 2431 1",
    Bm9: "0224 0113 1 2:1-2",
    "Bm9/D": "0224 0113 1 2:1-2",
    Cm7b5: "4311 4311 1 1:2-3",
    "Cm7b5/F#": "4311 4311 1 1:2-3",
    "C#m7b5": "5422 4311 2 2:2-3",
    "C#m7b5/E": "2002 1002 1",
    "C#m7b5/F": "3455 1234 3",
    "C#m7b5/G": "5455 2134 3",
    Dm7b5: "6533 4311 3 3:2-3",
    "Dm7b5/F": "3113 3124 1",
    "Dm7b5/G#": "6533 4311 3 3:2-3",
    "D#m7b5": "1224 1234 1",
    "D#m7b5/D": "0224 0113 1 2:1-2",
    "D#m7b5/E": "2224 1113 1 2:0-2",
    "D#m7b5/F#": "4224 3124 1",
    "D#m7b5/G": "5677 1234 5",
    Em7b5: "2335 1234 2",
    "Em7b5/G": "5335 3124 3",
    Fm7b5: "3101 4102 1",
    "Fm7b5/E": "2101 3102 1",
    "Fm7b5/F#": "4446 1113 3 4:0-2",
    "Fm7b5/G#": "6446 3124 3",
    "F#m7b5": "4212 4213 1",
    "F#m7b5/E": "2212 2314 1",
    "F#m7b5/F": "3212 4213 1",
    "F#m7b5/G": "5557 1113 5 5:0-2",
    "F#m7b5/A": "7554 4231 4",
    Gm7b5: "5323 4213 2",
    "Gm7b5/F": "3323 2314 1",
    "G#m7b5": "4434 2314 1",
    "G#m7b5/F#": "4434 2314 1",
    "G#m7b5/G": "5434 4213 3",
    "G#m7b5/B": "9776 4231 6",
    Am7b5: "7545 4213 4",
    "Am7b5/D#": "1011 1023 1",
    "Am7b5/G": "5545 2314 3",
    "A#m7b5": "6656 2314 3",
    "A#m7b5/E": "2122 2134 1",
    "A#m7b5/G#": "6656 2314 3",
    Bm7b5: "3200 3200 1",
    "Bm7b5/D": "0203 0102 1",
    "Bm7b5/D#": "1233 1234 1",
    "Bm7b5/F": "3230 2130 1",
    "C#m711": "4454 1121 3 4:0-3",
    "C#m711/E": "2104 2104 1",
    "C#m711/F#": "4454 1121 3 4:0-3",
    Dm711: "3013 2013 1",
    "Dm711/F": "3013 2013 1",
    "Dm711/G": "5565 1121 3 5:0-3",
    "D#m711/E": "2124 2134 1",
    Em711: "2235 1124 2 2:0-1",
    "Em711/F": "3235 2134 2",
    "Em711/G": "5235 3124 2",
    "F#m711": "4457 1124 4 4:0-1",
    "F#m711/E": "2202 1203 1",
    "F#m711/G": "5457 2134 4",
    Gm711: "3313 2314 1",
    "Gm711/F": "3313 2314 1",
    "G#m711/A": "7679 2134 6",
    Am711: "5535 2314 3",
    "Am711/D#": "1010 2030 1",
    "Am711/E": "2010 2010 1",
    "Am711/G": "5535 2314 3",
    Bm711: "2232 1121 1 2:0-3",
    "Bm711/E": "2232 1121 1 2:0-3",
    "Bm711/F": "3232 3142 1",
    "Bm711/F#": "4232 3121 1 2:1-3",
    Cmmaj7: "1001 2004 1",
    "Cmmaj7/D#": "1001 2004 1",
    "Cmmaj7/E": "2001 2001 1",
    "Cmmaj7/F": "3445 1234 3",
    "Cmmaj7/F#": "4444 1111 1 4:0-3",
    "Cmmaj7/G": "5445 3124 3",
    "Cmmaj7/G#": "6446 3124 3",
    "C#mmaj7": "2112 3124 1",
    "C#mmaj7/E": "2112 3124 1",
    "C#mmaj7/F": "3112 3112 1 1:1-2",
    "C#mmaj7/G": "5555 1111 3 5:0-3",
    "C#mmaj7/G#": "6556 3124 3",
    Dmmaj7: "3223 3124 1",
    "Dmmaj7/D#": "1223 1234 1",
    "Dmmaj7/F": "3223 3124 1",
    "D#mmaj7": "4334 3124 1",
    "D#mmaj7/F#": "4334 3124 1",
    "D#mmaj7/G": "5334 3112 3 3:1-2",
    Emmaj7: "2001 2001 1",
    "Emmaj7/D#": "1001 2004 1",
    "Emmaj7/F": "3445 1234 3",
    "Emmaj7/G": "5445 3124 3",
    Fmmaj7: "3112 3112 1 1:1-2",
    "Fmmaj7/E": "2112 3124 1",
    "Fmmaj7/G#": "6556 3124 3",
    "F#mmaj7": "3223 3124 1",
    "F#mmaj7/D#": "1223 1234 1",
    "F#mmaj7/F": "3223 3124 1",
    Gmmaj7: "5334 3112 3 3:1-2",
    "Gmmaj7/F#": "4334 3124 1",
    "G#mmaj7": "5445 3124 3",
    "G#mmaj7/D": "0000 0000 1",
    "G#mmaj7/D#": "1001 2004 1",
    "G#mmaj7/E": "2002 1002 1",
    "G#mmaj7/F": "3445 1234 3",
    "G#mmaj7/G": "5445 3124 3",
    Ammaj7: "2112 3124 1",
    "Ammaj7/D#": "1111 1111 1 1:0-3",
    "Ammaj7/E": "2112 3124 1",
    "Ammaj7/F": "3113 3124 1",
    "Ammaj7/G#": "6556 3124 3",
    "A#mmaj7": "3223 3124 1",
    "A#mmaj7/D#": "1223 1234 1",
    "A#mmaj7/E": "2222 1111 1 2:0-3",
    "A#mmaj7/F": "3223 3124 1",
    "A#mmaj7/F#": "4224 3124 1",
    Bmmaj7: "4334 3124 1",
    "Bmmaj7/F": "3333 1111 1 3:0-3",
    "Bmmaj7/F#": "4334 3124 1",
    "Bmmaj7/G": "5335 3124 3",
    "C#79,#11": "3445 1234 3",
    "C#79,#11/F": "3445 1234 3",
    "B79,#11": "1223 1234 1",
    "B79,#11/D#": "1223 1234 1",
    "C#7#11/D": "0003 0001 1",
    "F#7#11": "2312 2413 1",
    "F#7#11/E": "2312 2413 1",
    "G7#11": "3423 2413 1",
    "G7#11/F": "3423 2413 1",
    "G#7#11": "4534 2413 3",
    "G#7#11/F#": "4534 2413 3",
    "A7#11": "5645 2413 3",
    "A7#11/G": "5645 2413 3",
    "A#7#11": "2132 2143 1",
    "A#7#11/E": "2132 2143 1",
    "B7#11": "3244 2134 1",
    "B7#11/F": "3244 2134 1",
    "C7#5/G": "5356 2134 3",
    "C#7#5/D": "0203 0102 1",
    "C#7#5/G": "5467 2134 4",
    "D7#5/A": "7578 2134 5",
    "D#7#5/E": "2425 1314 2 2:0-2",
    "D#7#5/A": "7689 2134 6",
    "E7#5/F": "3110 3120 1",
    "E7#5/B": "979a 2134 7",
    "F7#5": "1223 1234 1",
    "F7#5/D#": "1223 1234 1",
    "F#7#5/G": "5332 4231 2",
    "G7#5": "3445 1234 3",
    "G7#5/F": "3445 1234 3",
    "G#7#5/A": "7554 4231 4",
    "A7#5/E": "2023 2034 1",
    "A#7#5/E": "2134 2134 1",
    "A#7#5/B": "9776 4231 6",
    "B7#5/F": "3245 2134 2",
    "B7#5/F#": "4245 2134 2",
    C713: "89aa 1234 7",
    "C#713": "9abb 1234 9",
    D713: "abcc 1234 9",
    "D#713": "x011 1234 1",
    E713: "0122 1234 1",
    F713: "1233 1234 1",
    "F713/D#": "1233 1234 1",
    "F#713": "2344 1234 1",
    G713: "3455 1234 3",
    "G713/F": "3455 1234 3",
    "G#713": "4566 1234 3",
    A713: "2024 1024 1",
    "A713/E": "2024 1024 1",
    "A713/G": "5677 1234 5",
    "A#713": "6788 1234 5",
    B713: "7899 1234 7",
    C9: "2310 2310 1",
    "C9/E": "2335 1234 2",
    "C9/G": "5332 4231 2",
    "C#9": "3101 4102 1",
    "C#9/F": "3101 4102 1",
    D9: "4557 1234 4",
    "D9/F#": "4557 1234 4",
    "D9/A": "7554 4231 4",
    "D#9": "5323 4213 2",
    "D#9/E": "2023 2034 1",
    "D#9/G": "5323 4213 2",
    E9: "2134 2134 1",
    "E9/B": "9776 4231 6",
    F9: "3245 2134 2",
    "F9/F#": "4245 2134 2",
    "F9/A": "7545 4213 4",
    "F#9": "4356 2134 3",
    "F#9/G": "5356 2134 3",
    G9: "5467 2134 4",
    "G9/D": "0203 0102 1",
    "G9/F": "3200 3200 1",
    "G#9": "4311 4311 1 1:2-3",
    "G#9/F#": "4311 4311 1 1:2-3",
    "G#9/A": "7578 2134 5",
    A9: "7689 2134 6",
    "A9/E": "2425 1314 2 2:0-2",
    "A9/G": "5422 4311 2 2:2-3",
    "A#9": "3110 3120 1",
    "A#9/F": "3110 3120 1",
    "A#9/G#": "6533 4311 3 3:2-3",
    "A#9/B": "979a 2134 7",
    B9: "1224 1234 1",
    "B9/D#": "1224 1234 1",
    C7b9: "2325 1214 2 2:0-2",
    "C7b9/E": "2325 1214 2 2:0-2",
    "C7b9/G": "5658 1214 5 5:0-2",
    "C#7b9": "3100 3100 1",
    "C#7b9/F": "3100 3100 1",
    D7b9: "4547 1214 4 4:0-2",
    "D7b9/D#": "1214 1214 1 1:0-2",
    "D7b9/F#": "4544 1211 3 4:0-3",
    "D#7b9": "2325 1214 2 2:0-2",
    "D#7b9/E": "2325 1214 2 2:0-2",
    "D#7b9/G": "5658 1214 5 5:0-2",
    E7b9: "2133 2134 1",
    "E7b9/D": "0133 0134 1",
    "E7b9/F": "3100 3100 1",
    F7b9: "3244 2134 1",
    "F7b9/D#": "1214 1214 1 1:0-2",
    "F7b9/F#": "4244 2134 1",
    "F#7b9": "2325 1214 2 2:0-2",
    "F#7b9/E": "2325 1214 2 2:0-2",
    "F#7b9/G": "5658 1214 5 5:0-2",
    G7b9: "3100 3100 1",
    "G7b9/F": "3100 3100 1",
    "G#7b9": "4547 1214 4 4:0-2",
    "G#7b9/D#": "1214 1214 1 1:0-2",
    "G#7b9/F#": "4547 1214 4 4:0-2",
    A7b9: "2325 1214 2 2:0-2",
    "A7b9/E": "2325 1214 2 2:0-2",
    "A7b9/G": "5658 1214 5 5:0-2",
    "A#7b9": "3100 3100 1",
    "A#7b9/E": "2100 2100 1",
    "A#7b9/F": "3100 3100 1",
    B7b9: "1214 1214 1 1:0-2",
    "B7b9/D#": "1211 1211 1 1:0-3",
    "B7b9/F#": "4547 1214 4 4:0-2",
    "D#7#9/E": "2024 1024 1",
    "B7#9": "1200 2300 1",
    "B7#9/D#": "1200 2300 1",
    "C74,9": "x333 0123 1",
    "C74,9/F": "3333 1111 1 3:0-3",
    "C74,9/G": "5333 3111 3 3:1-3",
    "C74,9/A#": "x333 0123 1",
    "C#74,9": "4444 1111 1 4:0-3",
    "C#74,9/F#": "4444 1111 1 4:0-3",
    "D74,9": "2012 1023 1",
    "D74,9/E": "2012 1023 1",
    "D74,9/G": "5555 1111 3 5:0-3",
    "D74,9/A": "7555 3111 5 5:1-3",
    "E74,9": "0234 0123 1",
    "E74,9/D": "0234 0123 1",
    "E74,9/F#": "4234 3124 1",
    "E74,9/B": "9777 3111 7 7:1-3",
    "F74,9": "5345 3124 3",
    "F74,9/G": "5345 3124 3",
    "F#74,9": "2102 2103 1",
    "F#74,9/E": "2102 2103 1",
    "G74,9": "0213 0213 1",
    "G74,9/D": "0213 0213 1",
    "G74,9/D#": "1213 1324 1",
    "G74,9/F": "3213 3214 1",
    "G#74,9": "4324 3214 1",
    "G#74,9/E": "2324 1324 1",
    "G#74,9/F#": "4324 3214 1",
    "A74,9": "0000 0000 1",
    "A74,9/D": "0000 0000 1",
    "A74,9/E": "2000 2000 1",
    "A74,9/F": "3435 1324 3",
    "A74,9/G": "5435 3214 3",
    "A#74,9": "3111 3111 1 1:1-3",
    "A#74,9/D#": "1111 1111 1 1:0-3",
    "A#74,9/F": "3111 3111 1 1:1-3",
    "A#74,9/F#": "4546 1324 3",
    "B74,9": "2222 1111 1 2:0-3",
    "B74,9/E": "2222 1111 1 2:0-3",
    "B74,9/G": "5222 4123 2",
    Cdim: "4544 1211 3 4:0-3",
    "Cdim/D#": "1214 1214 1 1:0-2",
    "Cdim/F": "3244 2134 1",
    "Cdim/F#": "4244 2134 1",
    "C#dim": "2325 1214 2 2:0-2",
    "C#dim/E": "2325 1214 2 2:0-2",
    "C#dim/G": "5658 1214 5 5:0-2",
    Ddim: "0133 0134 1",
    "Ddim/F": "3100 3100 1",
    "D#dim": "4547 1214 4 4:0-2",
    "D#dim/F#": "4547 1214 4 4:0-2",
    Edim: "2325 1214 2 2:0-2",
    "Edim/G": "5658 1214 5 5:0-2",
    Fdim: "3100 3100 1",
    "Fdim/E": "2100 2100 1",
    "F#dim": "1211 1211 1 1:0-3",
    "F#dim/D#": "1211 1211 1 1:0-3",
    Gdim: "5658 1214 5 5:0-2",
    "Gdim/E": "2325 1214 2 2:0-2",
    "G#dim": "3100 3100 1",
    "G#dim/F": "3100 3100 1",
    Adim: "1211 1211 1 1:0-3",
    "Adim/D#": "1214 1214 1 1:0-2",
    "Adim/F#": "4544 1211 3 4:0-3",
    "A#dim": "2325 1214 2 2:0-2",
    "A#dim/E": "2325 1214 2 2:0-2",
    "A#dim/G": "5658 1214 5 5:0-2",
    Bdim: "3433 1211 1 3:0-3",
    "Bdim/D": "0133 0134 1",
    "Bdim/E": "2133 2134 1",
    "Bdim/F": "3100 3100 1",
    "A#dimb13": "2024 1024 1",
    "A#dimb13/E": "2024 1024 1",
    Csus4: "3013 2013 1",
    "Csus4/F": "3013 2013 1",
    "Csus4/G": "5565 1121 3 5:0-3",
    "C#sus4": "4124 3124 1",
    "C#sus4/E": "2124 2134 1",
    Dsus4: "5235 3124 2",
    "Dsus4/D#": "1031 1032 1",
    "Dsus4/E": "2235 1124 2 2:0-1",
    "Dsus4/F": "3235 2134 2",
    "Dsus4/G": "5235 3124 2",
    "D#sus4": "6346 3124 3",
    Esus4: "2202 1203 1",
    "Esus4/F#": "4457 1124 4 4:0-1",
    "Esus4/G": "5457 2134 4",
    Fsus4: "3313 2314 1",
    "Fsus4/E": "2312 2413 1",
    "F#sus4": "4424 2314 1",
    "F#sus4/E": "2422 1311 1 2:0-3",
    "F#sus4/F": "3423 2413 1",
    "F#sus4/A": "7679 2134 6",
    Gsus4: "5535 2314 3",
    "Gsus4/D#": "1011 1023 1",
    "Gsus4/E": "2012 1023 1",
    "Gsus4/F": "3013 2013 1",
    "Gsus4/F#": "4534 2413 3",
    "G#sus4": "6646 2314 3",
    "G#sus4/E": "2122 2134 1",
    "G#sus4/F#": "4644 1311 3 4:0-3",
    "G#sus4/G": "5645 2413 3",
    Asus4: "2232 1121 1 2:0-3",
    "Asus4/E": "2232 1121 1 2:0-3",
    "Asus4/F": "3230 2130 1",
    "Asus4/F#": "4234 3124 1",
    "Asus4/G": "5235 3124 2",
    "A#sus4": "3343 1121 1 3:0-3",
    "A#sus4/F#": "4344 2134 1",
    "A#sus4/G": "5345 3124 3",
    Bsus4: "4454 1121 3 4:0-3",
    "Bsus4/F#": "4454 1121 3 4:0-3",
    "Bsus4/G": "5455 2134 3",
    C7b13: "5356 2134 3",
    "C7b13/G": "5356 2134 3",
    "C#7b13": "6467 2134 4",
    "C#7b13/D": "0203 0102 1",
    "C#7b13/G": "5467 2134 4",
    D7b13: "7578 2134 5",
    "D7b13/A": "7578 2134 5",
    "D#7b13": "8689 2134 6",
    "D#7b13/E": "2425 1314 2 2:0-2",
    "D#7b13/A": "7689 2134 6",
    E7b13: "979a 2134 7",
    "E7b13/F": "3110 3120 1",
    "E7b13/B": "979a 2134 7",
    F7b13: "1223 1234 1",
    "F7b13/D#": "1223 1234 1",
    "F#7b13": "2334 1234 1",
    "F#7b13/G": "5332 4231 2",
    G7b13: "3445 1234 3",
    "G7b13/F": "3445 1234 3",
    "G#7b13": "4556 1234 3",
    "G#7b13/A": "7554 4231 4",
    A7b13: "2023 2034 1",
    "A7b13/E": "2023 2034 1",
    "A#7b13": "3134 2134 1",
    "A#7b13/E": "2134 2134 1",
    "A#7b13/B": "9776 4231 6",
    B7b13: "4245 2134 2",
    "B7b13/F": "3245 2134 2",
    "B7b13/F#": "4245 2134 2",
    C7sus4: "3313 2314 1",
    "C7sus4/F": "3313 2314 1",
    "C#7sus4/E": "2104 2104 1",
    "C#7sus4/A": "7679 2134 6",
    D7sus4: "5535 2314 3",
    "D7sus4/D#": "1011 1023 1",
    "D7sus4/E": "2012 1023 1",
    "D7sus4/F": "3013 2013 1",
    "D7sus4/G": "5535 2314 3",
    "D#7sus4/E": "2122 2134 1",
    E7sus4: "2232 1121 1 2:0-3",
    "E7sus4/D#": "1200 2300 1",
    "E7sus4/F": "3230 2130 1",
    "E7sus4/F#": "4234 3124 1",
    "E7sus4/G": "5235 3124 2",
    "F7sus4/F#": "4311 4311 1 1:2-3",
    "F7sus4/G": "5345 3124 3",
    "F#7sus4": "4454 1121 3 4:0-3",
    "F#7sus4/E": "2422 1311 1 2:0-3",
    "F#7sus4/G": "5455 2134 3",
    G7sus4: "3013 2013 1",
    "G7sus4/F": "3013 2013 1",
    "G7sus4/G#": "6533 4311 3 3:2-3",
    "G#7sus4": "4644 1311 3 4:0-3",
    "G#7sus4/E": "2124 2134 1",
    "G#7sus4/F#": "4644 1311 3 4:0-3",
    A7sus4: "2235 1124 2 2:0-1",
    "A7sus4/D#": "1031 1032 1",
    "A7sus4/E": "2235 1124 2 2:0-1",
    "A7sus4/F": "3235 2134 2",
    "A7sus4/G": "5235 3124 2",
    B7sus4: "4457 1124 4 4:0-1",
    "B7sus4/E": "2202 1203 1",
    "B7sus4/F#": "4457 1124 4 4:0-1",
    "B7sus4/G": "5457 2134 4",
    Caug: "2112 3124 1",
    "Caug/E": "2112 3124 1",
    "Caug/F": "3112 3112 1 1:1-2",
    "Caug/G#": "6556 3124 3",
    "C#aug": "3223 3124 1",
    "C#aug/D#": "1223 1234 1",
    "C#aug/F": "3223 3124 1",
    Daug: "4334 3124 1",
    "Daug/F#": "4334 3124 1",
    "Daug/G": "5334 3112 3 3:1-2",
    "D#aug": "5445 3124 3",
    "D#aug/D": "0000 0000 1",
    "D#aug/E": "2002 1002 1",
    "D#aug/F": "3445 1234 3",
    "D#aug/G": "5445 3124 3",
    Eaug: "2112 3124 1",
    "Eaug/D#": "1111 1111 1 1:0-3",
    "Eaug/F": "3113 3124 1",
    "Eaug/G#": "6556 3124 3",
    Faug: "3223 3124 1",
    "Faug/D#": "1223 1234 1",
    "Faug/E": "2222 1111 1 2:0-3",
    "Faug/F#": "4224 3124 1",
    "F#aug": "4334 3124 1",
    "F#aug/F": "3333 1111 1 3:0-3",
    "F#aug/G": "5335 3124 3",
    Gaug: "5445 3124 3",
    "Gaug/D#": "1001 2004 1",
    "Gaug/E": "2001 2001 1",
    "Gaug/F": "3445 1234 3",
    "Gaug/F#": "4444 1111 1 4:0-3",
    "Gaug/G#": "6446 3124 3",
    "G#aug": "2112 3124 1",
    "G#aug/E": "2112 3124 1",
    "G#aug/F": "3112 3112 1 1:1-2",
    "G#aug/G": "5555 1111 3 5:0-3",
    Aaug: "3223 3124 1",
    "Aaug/D#": "1223 1234 1",
    "Aaug/F": "3223 3124 1",
    "A#aug": "4334 3124 1",
    "A#aug/F#": "4334 3124 1",
    "A#aug/G": "5334 3112 3 3:1-2",
    Baug: "5445 3124 3",
    "Baug/D#": "1001 2004 1",
    "Baug/E": "2001 2001 1",
    "Baug/F": "3445 1234 3",
    "Baug/G": "5445 3124 3",
    Cdim7: "4244 2134 1",
    "Cdim7/D#": "1214 1214 1 1:0-2",
    "Cdim7/F": "3244 2134 1",
    "Cdim7/F#": "4244 2134 1",
    "C#dim7": "2325 1214 2 2:0-2",
    "C#dim7/E": "2325 1214 2 2:0-2",
    "C#dim7/G": "5658 1214 5 5:0-2",
    Ddim7: "3100 3100 1",
    "Ddim7/F": "3100 3100 1",
    "D#dim7": "4547 1214 4 4:0-2",
    "D#dim7/F#": "4547 1214 4 4:0-2",
    Edim7: "2325 1214 2 2:0-2",
    "Edim7/G": "5658 1214 5 5:0-2",
    Fdim7: "3100 3100 1",
    "Fdim7/E": "2100 2100 1",
    "F#dim7": "1211 1211 1 1:0-3",
    "F#dim7/D#": "1211 1211 1 1:0-3",
    Gdim7: "2325 1214 2 2:0-2",
    "Gdim7/E": "2325 1214 2 2:0-2",
    "G#dim7": "3100 3100 1",
    "G#dim7/F": "3100 3100 1",
    Adim7: "4544 1211 3 4:0-3",
    "Adim7/D#": "1214 1214 1 1:0-2",
    "Adim7/F#": "4544 1211 3 4:0-3",
    "A#dim7": "2325 1214 2 2:0-2",
    "A#dim7/E": "2325 1214 2 2:0-2",
    "A#dim7/G": "5658 1214 5 5:0-2",
    Bdim7: "0133 0134 1",
    "Bdim7/D": "0133 0134 1",
    "Bdim7/E": "2133 2134 1",
    "Bdim7/F": "3100 3100 1",
    Cmaj9: "5432 4321 2",
    "Cmaj9/E": "2000 2000 1",
    "Cmaj9/G": "5432 4321 2",
    "C#maj9": "3111 3111 1 1:1-3",
    "C#maj9/F": "3111 3111 1 1:1-3",
    Dmaj9: "2224 1113 1 2:0-2",
    "Dmaj9/E": "2224 1113 1 2:0-2",
    "D#maj9": "5333 3111 3 3:1-3",
    "D#maj9/G": "5333 3111 3 3:1-3",
    Emaj9: "4446 1113 3 4:0-2",
    "Emaj9/F#": "4446 1113 3 4:0-2",
    Fmaj9: "5557 1113 5 5:0-2",
    "Fmaj9/G": "5557 1113 5 5:0-2",
    "Fmaj9/A": "7555 3111 5 5:1-3",
    Gmaj9: "4200 3100 1",
    "Gmaj9/F#": "4200 3100 1",
    "Gmaj9/B": "9777 3111 7 7:1-3",
    "A#maj9": "0213 0213 1",
    "A#maj9/D": "0213 0213 1",
    "A#maj9/F": "3210 3210 1",
    "A#maj9/F#": "4210 3210 1"
  }
};

// src/chords/diagrams.ts
var INSTRUMENTS = [
  { id: "guitar_7", name: "Violão de 7 cordas", short: "7" },
  { id: "guitar_6", name: "Violão de 6 cordas", short: "6" },
  { id: "cavaquinho", name: "Cavaquinho", short: "Cav" }
];
var NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
var NATURALS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function noteName(text2) {
  const accidental = /[#♯]/.test(text2) ? 1 : /[b♭]/.test(text2) ? -1 : 0;
  return NOTES[(NATURALS[text2[0]] + accidental + 12) % 12];
}
function suffix(quality) {
  let q = quality;
  let m;
  if (m = q.match(/^(?:m7\(b5\)|m7b5|h7?|ø7?)(.*)$/)) q = `m7(b5)${m[1]}`;
  else if (/^7M/.test(q)) q = quality;
  else if (m = q.match(/^(?:maj|M|Δ|\^)(7|9|11|13)?(.*)$/)) q = `${m[1] ?? "7"}M${m[2]}`;
  else if (m = q.match(/^(?:dim|o|°|º)(.*)$/)) q = `dim${m[1]}`;
  else if (m = q.match(/^(?:aug|\+)(.*)$/)) q = `aug${m[1]}`;
  else if (/^[m\-−]/.test(q)) q = `m${q.slice(1)}`;
  else if (m = q.match(/^(?:sus2|2)(.*)$/)) q = `sus2${m[1]}`;
  if (m = q.match(/^(m?)7\(9\)$/)) return `${m[1]}9`;
  if (m = q.match(/^(m?)\(9\)$/)) return `${m[1]}add9`;
  return q.replace(/^(m?)\(?(7|9|11|13)M\)?/, "$1maj$2").replace("6/9", "69").replace(/[()]/g, "");
}
function lookupName(chord) {
  const body = chord.trim().replace(/\s*\((break|corte)\)$/i, "");
  const root = body.match(/^[A-G][#b♯♭]?/)?.[0];
  if (!root || /\s/.test(body)) return null;
  const rest = body.slice(root.length);
  const bass = rest.match(/\/([A-G][#b♯♭]?)$/);
  const quality = bass ? rest.slice(0, bass.index) : rest;
  return { name: noteName(root) + suffix(quality), bass: bass ? noteName(bass[1]) : null };
}
function voicingOf(chord, instrument) {
  const key = lookupName(chord);
  if (!key) return null;
  const voicings = diagrams_default[instrument];
  const exact = voicings[key.bass === null ? key.name : `${key.name}/${key.bass}`];
  if (exact !== void 0) return decodeVoicing(exact);
  const base = key.bass === null ? void 0 : voicings[key.name];
  if (base === void 0) return null;
  const voicing = decodeVoicing(base);
  return instrument === "cavaquinho" ? voicing : { ...voicing, baseChord: chord.replace(/\/[^/]*$/, "") };
}
function decodeVoicing(text2) {
  const [frets = "", fingers = "", base = "1", ...barres] = text2.split(" ");
  return {
    frets: [...frets].map((c) => c === "x" ? -1 : Number.parseInt(c, 32)),
    fingers: [...fingers].map(Number),
    baseFret: Number(base),
    barres: barres.map((b) => {
      const [fret, first, last] = b.split(/[:-]/).map(Number);
      return { fret, first, last };
    })
  };
}

// src/reading/diagram.ts
var SVG = "http://www.w3.org/2000/svg";
var FRET_COUNT = 4;
var FRET_GAP = 14;
var LEFT = 18;
var RIGHT = 7;
var TOP = 13;
var BOTTOM = 3;
var DOT = 5.6;
function diagramWidth(strings) {
  return LEFT + stringGap(strings) * (strings - 1) + RIGHT;
}
function stringGap(strings) {
  return strings >= 6 ? 12 : 16;
}
function drawDiagram(chord, voicing, fontSize) {
  const { frets, fingers, baseFret, barres } = voicing;
  const gap = stringGap(frets.length);
  const width = diagramWidth(frets.length);
  const height = TOP + FRET_GAP * FRET_COUNT + BOTTOM;
  const x = (string) => LEFT + string * gap;
  const y = (fret) => TOP + (fret - baseFret + 0.5) * FRET_GAP;
  const right = x(frets.length - 1);
  const svg = node("svg", { class: "cby-diagram", viewBox: `0 0 ${width} ${height}`, role: "img" });
  svg.setAttribute("aria-label", `Como tocar ${voicing.baseChord ?? chord}`);
  svg.style.width = `${width / fontSize}em`;
  for (let i = 0; i <= FRET_COUNT; i++) {
    const at = TOP + i * FRET_GAP;
    const nut = i === 0 && baseFret === 1;
    svg.append(node("line", { x1: x(0), x2: right, y1: at, y2: at, class: nut ? "cby-diagram__nut" : "cby-diagram__line" }));
  }
  if (baseFret > 1) svg.append(text(`${baseFret}ª`, LEFT / 2 - 2, y(baseFret), "cby-diagram__base"));
  frets.forEach((fret, string) => {
    svg.append(node("line", { x1: x(string), x2: x(string), y1: TOP, y2: TOP + FRET_GAP * FRET_COUNT, class: "cby-diagram__line" }));
    if (fret < 0) svg.append(text("×", x(string), TOP / 2 - 0.5, "cby-diagram__mark"));
    if (fret === 0) svg.append(node("circle", { cx: x(string), cy: TOP / 2 - 0.5, r: 2.8, class: "cby-diagram__open" }));
  });
  for (const barre of barres) {
    svg.append(
      node("rect", {
        x: x(barre.first) - DOT,
        y: y(barre.fret) - DOT,
        width: x(barre.last) - x(barre.first) + DOT * 2,
        height: DOT * 2,
        rx: DOT,
        class: "cby-diagram__dot"
      })
    );
  }
  frets.forEach((fret, string) => {
    if (fret <= 0) return;
    const barred = barres.some((b) => b.fret === fret && string >= b.first && string <= b.last);
    if (!barred) svg.append(node("circle", { cx: x(string), cy: y(fret), r: DOT, class: "cby-diagram__dot" }));
    const finger = fingers[string] ?? 0;
    if (finger > 0) svg.append(text(String(finger), x(string), y(fret), "cby-diagram__finger"));
  });
  return svg;
}
function node(tag, attributes) {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}
function text(content, x, y, className) {
  const element = node("text", { x, y, class: className });
  element.textContent = content;
  return element;
}

// src/reading/linear.ts
var CHORD_FONT_SIZE = 18;
var OUTLINE_INSET = 2.5;
var SPAN = ["cby-span--first", "cby-span--last", "cby-span--before", "cby-span--after"];
var LinearView = class {
  /** A faixa por baixo (o editor escreve os acordes nas casas dela). */
  strip;
  element;
  /** Enquanto quem usa olha outro trecho, a faixa não segue o vídeo. */
  holding = false;
  /** O nome do trecho marcado agora (markRange). */
  markedName = null;
  /** `element`: onde desenhar (um novo, se não vier). */
  constructor(onMeasure, element) {
    this.strip = new ReadingStrip(element);
    this.element = this.strip.element;
    this.element.classList.add("cby-lin--view");
    this.element.addEventListener("click", (event) => {
      const target = event.target.closest("[data-index]");
      const index = Number(target?.dataset.index);
      if (Number.isInteger(index)) onMeasure(index);
    });
  }
  /** Desenha a música; devolve se algum acorde ganhou desenho (a faixa fica mais alta). */
  draw(lines, diagrams) {
    const tall = this.strip.draw(lines, diagrams === "off" ? void 0 : (name) => drawingOf(name, diagrams));
    const width = this.strip.barWidth;
    for (const bar of this.strip.shown) {
      if (!bar.partStart || bar.part === null) continue;
      const tag = el("span", "cby-part-tag cby-part-tag--on cby-lin__tag", bar.part, this.strip.parts);
      tag.dataset.part = partKey(bar.part);
      tag.dataset.start = String(bar.index);
      tag.style.left = `${bar.index * width}px`;
    }
    return tall;
  }
  /**
   * A cada quadro, com a posição contínua em compassos (null fora deles). `keepInView`: segue a agulha
   * (sem ele, só rola se a agulha sair da vista; quem usa pode rolar à mão). `playing`: o laranja do
   * tempo de agora só tocando.
   */
  follow(offset, keepInView = true, playing = true) {
    this.strip.follow(offset, keepInView, this.holding, playing);
  }
  get held() {
    return this.holding;
  }
  /** Para de seguir o vídeo (quem usa vai olhar outro trecho) ou volta a seguir. */
  hold(on) {
    this.holding = on;
  }
  scrollBy(dx) {
    this.hold(true);
    this.strip.scrollBy(dx);
  }
  scrollToMeasure(index) {
    this.hold(true);
    this.strip.scrollToMeasure(index);
  }
  visibleRange() {
    return this.strip.visibleRange();
  }
  /** Onde ficam os compassos (o contorno de um trecho é desenhado aqui e anda junto com eles). */
  get measuresElement() {
    return this.strip.measures;
  }
  /** O compasso `index` desenhado. */
  cell(index) {
    return this.strip.cell(index);
  }
  /**
   * O contorno do trecho: a linha passa no meio do espaço entre os compassos (que abre nas pontas) e na
   * folga de cima e de baixo. Por conta, sem medir os compassos, que podem estar no meio da animação.
   */
  outlineBox(range) {
    const width = this.strip.barWidth;
    const height = this.strip.measures.offsetHeight;
    if (width <= 0 || height <= 0) return null;
    return { left: range.from * width - 1, top: OUTLINE_INSET, width: (range.to - range.from + 1) * width, height: height - 2 * OUTLINE_INSET };
  }
  /**
   * Marca o trecho `range` (um por vez): os compassos dele ganham `name` (e `name--first`/`--last`), e
   * o de cada lado das pontas `name--before`/`--after`; as marcas genéricas cby-span-- abrem o espaço
   * entre eles (com animação) para a linha do contorno passar. Devolve onde desenhar o contorno, ou
   * null (sem trecho, ou a faixa sem tamanho).
   */
  markRange(range, name) {
    const names = (n) => [n, `${n}--first`, `${n}--last`, `${n}--before`, `${n}--after`];
    const old = this.markedName ? names(this.markedName) : [];
    for (const node2 of this.strip.measures.querySelectorAll(".cby-m")) node2.classList.remove(...SPAN, ...old);
    this.markedName = range ? name : null;
    if (!range) return null;
    const mark = (index, ...classes) => this.strip.cell(index)?.classList.add(...classes);
    for (let i = range.from; i <= range.to; i++) mark(i, name);
    mark(range.from, `${name}--first`, "cby-span--first");
    mark(range.to, `${name}--last`, "cby-span--last");
    mark(range.from - 1, `${name}--before`, "cby-span--before");
    mark(range.to + 1, `${name}--after`, "cby-span--after");
    return this.outlineBox(range);
  }
  /** O compasso sob a posição `clientX` da tela, mesmo fora da vista. */
  indexAtX(clientX) {
    return this.strip.indexAtX(clientX);
  }
};
function drawingOf(name, instrument) {
  const voicing = voicingOf(name, instrument);
  if (!voicing) return null;
  const box = el("span", "cby-diagram-box");
  box.append(drawDiagram(name, voicing, CHORD_FONT_SIZE));
  if (voicing.baseChord) {
    const note = el("span", "cby-diagram-box__note", "sem o baixo", box);
    note.title = `O desenho é o de ${voicing.baseChord}, sem o baixo trocado`;
  }
  return { node: box, width: diagramWidth(voicing.frets.length) };
}

// src/chart/overview.ts
var OVERVIEW_GROUP = 4;
var MIN_MEASURE_PX2 = 4;
function overviewSegments(spans, count, group = 1) {
  const segments = [];
  const add = (label, start, end) => {
    if (end <= start) return;
    const cells = [];
    for (let from = start; from < end; from += group) cells.push({ from, to: Math.min(from + group, end) - 1 });
    segments.push({ label, start, end, cells });
  };
  let at = 0;
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const start = Math.max(span.start, at);
    const end = Math.min(span.end, count);
    if (start >= count) break;
    add(null, at, start);
    add(span.label, start, end);
    at = Math.max(at, end);
  }
  add(null, at, count);
  return segments;
}
function overviewGroup(width, count) {
  return count > 0 && width / count < MIN_MEASURE_PX2 ? OVERVIEW_GROUP : 1;
}
function measureInCell(cell, fraction) {
  const size = cell.to - cell.from + 1;
  return cell.from + Math.min(size - 1, Math.max(0, Math.floor(fraction * size)));
}
function tagFill(offset, start, end) {
  if (offset === null || offset < start) return 0;
  if (offset >= end) return 1;
  return Math.min(1, Math.max(0, (offset - start) / Math.max(1, end - start)));
}
function cellTone(tones, cell, order = []) {
  let best = null;
  let rank = Infinity;
  for (let m = cell.from; m <= cell.to; m++) {
    const tone = tones[m] ?? null;
    if (tone === null) continue;
    const at = order.indexOf(tone);
    const value = at < 0 ? order.length : at;
    if (value < rank) {
      best = tone;
      rank = value;
    }
  }
  return best;
}
function extendRange(current, measure) {
  if (!current) return { from: measure, to: measure };
  return measure < current.from ? { from: measure, to: current.to } : { from: current.from, to: Math.max(measure, current.from) };
}

// src/reading/overview.ts
var OverviewView = class {
  element = el("div", "cby-ov");
  bars;
  needle;
  window;
  grip;
  tip;
  spans = [];
  tones = { list: [], order: [] };
  marks = /* @__PURE__ */ new Set();
  count = 0;
  group = 0;
  cells = [];
  segments = [];
  /** A etiqueta está mostrando o trecho de um arraste. */
  dragTip = false;
  state = { measure: null, range: null, dragging: false, window: null };
  constructor(onPart) {
    this.bars = el("div", "cby-ov__segments", void 0, this.element);
    this.window = el("span", "cby-ov__window", void 0, this.element);
    this.grip = el("span", "cby-ov__grip", void 0, this.element);
    this.grip.title = "Arraste para ver outro trecho na faixa";
    this.needle = el("span", "cby-ov__needle", void 0, this.element);
    this.tip = el("span", "cby-ov__tip", void 0, this.element);
    for (const node2 of [this.window, this.grip, this.needle, this.tip]) node2.hidden = true;
    this.element.addEventListener("click", (event) => {
      const label = event.target.closest(".cby-ov__label");
      if (label) onPart(Number(label.dataset.start));
    });
    this.element.addEventListener("pointermove", (event) => this.hover(event));
    this.element.addEventListener("pointerleave", () => {
      if (!this.dragTip) this.tip.hidden = true;
    });
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.layout()).observe(this.element);
  }
  /**
   * O tom de cada compasso (data-tone na caixinha; as cores ficam com o CSS de quem usa). Num grupo de
   * compassos, vale o tom que vem primeiro em `order` (veja cellTone).
   */
  setTones(tones, order = []) {
    this.tones = { list: tones, order };
    this.paintTones();
  }
  /** Os compassos com uma marca (a classe cby-ov__m--mark na caixinha deles), como os travados. */
  setMarks(measures) {
    this.marks = new Set(measures);
    this.paintTones();
  }
  paintTones() {
    const { list, order } = this.tones;
    for (const { cell, node: node2 } of this.cells) {
      const tone = cellTone(list, cell, order);
      if (tone === null) delete node2.dataset.tone;
      else node2.dataset.tone = tone;
      let marked = false;
      for (let m = cell.from; m <= cell.to && !marked; m++) marked = this.marks.has(m);
      node2.classList.toggle("cby-ov__m--mark", marked);
    }
  }
  /** Desenha a música: as partes e o total de compassos. */
  draw(spans, count) {
    this.spans = spans;
    this.count = count;
    this.group = 0;
    this.layout();
  }
  /** Refaz as caixinhas se a largura pedir outro agrupamento, e reposiciona as marcas. */
  layout() {
    const width = this.element.clientWidth;
    if (width === 0 && this.group !== 0) return;
    const group = overviewGroup(width || 1e3, this.count);
    if (group !== this.group) this.build(group);
    this.place();
  }
  build(group) {
    this.group = group;
    this.cells = [];
    const counts = /* @__PURE__ */ new Map();
    this.segments = overviewSegments(this.spans, this.count, group).map((segment) => {
      const node2 = el("div", "cby-ov__segment");
      node2.style.flexGrow = String(segment.end - segment.start);
      if (segment.label !== null) {
        node2.dataset.part = partKey(segment.label);
        const occurrence = (counts.get(segment.label) ?? 0) + 1;
        counts.set(segment.label, occurrence);
        const label = el("button", "cby-part-tag cby-ov__label", segment.label, node2);
        label.type = "button";
        label.dataset.start = String(segment.start);
        label.title = `Ir para ${spanName({ label: segment.label, start: segment.start, end: segment.end, occurrence })} (compasso ${segment.start + 1})`;
      } else {
        el("span", "cby-ov__label cby-ov__label--none", "", node2);
      }
      const tag = node2.querySelector(".cby-ov__label:not(.cby-ov__label--none)");
      const row = el("div", "cby-ov__bars", void 0, node2);
      for (const cell of segment.cells) {
        const box = el("span", "cby-ov__m", void 0, row);
        box.dataset.from = String(cell.from);
        if (cell.from > segment.start && (cell.from - segment.start) % 4 === 0 && group === 1) box.classList.add("cby-ov__m--group");
        this.cells.push({ cell, node: box, part: segment.label });
      }
      return { node: node2, start: segment.start, end: segment.end, tag };
    });
    this.element.classList.toggle("cby-ov--grouped", group > 1);
    this.bars.replaceChildren(...this.segments.map((segment) => segment.node));
    this.paintCells();
    this.paintTones();
  }
  /** O compasso sob a posição `clientX` da tela, preso à música; null sem compassos. */
  measureAtX(clientX) {
    if (this.cells.length === 0) return null;
    for (const { cell, node: node2 } of this.cells) {
      const box = node2.getBoundingClientRect();
      if (clientX < box.right + 1) return measureInCell(cell, (clientX - box.left) / box.width);
    }
    return this.count - 1;
  }
  /** Onde fica (px, a partir da esquerda da visão geral) a borda esquerda (`end` false) ou direita do compasso. */
  xOf(measure, end) {
    const found = this.cells.find(({ cell: cell2 }) => measure >= cell2.from && measure <= cell2.to);
    if (!found) return null;
    const { cell, node: node2 } = found;
    const size = cell.to - cell.from + 1;
    return node2.offsetLeft + (measure - cell.from + (end ? 1 : 0)) / size * node2.offsetWidth;
  }
  /** O compasso da agulha (null fora). Só redesenha quando muda. */
  setMeasure(measure) {
    if (measure === this.state.measure) return;
    this.state.measure = measure;
    this.paintCells();
    this.placeNeedle();
  }
  /**
   * O trecho de compassos, pintado. `moving`: a ponta que está sendo arrastada (aqui, na
   * linear ou na grade); com ela, a etiqueta mostra o trecho ("compassos 33–36") em cima dessa ponta.
   */
  setRange(range, dragging, moving = null) {
    this.state.range = range;
    this.state.dragging = dragging;
    this.paintCells();
    this.dragTip = range !== null && dragging && moving !== null;
    if (!range || !this.dragTip) {
      if (!this.dragTip) this.tip.hidden = true;
      return;
    }
    this.tip.textContent = range.from === range.to ? `compasso ${range.from + 1}` : `compassos ${range.from + 1}–${range.to + 1}`;
    this.showTip(moving);
  }
  /** A etiqueta em cima do compasso `measure`. */
  showTip(measure) {
    const left = this.xOf(measure, false);
    const right = this.xOf(measure, true);
    this.tip.hidden = left === null || right === null;
    if (left !== null && right !== null) this.tip.style.left = `${(left + right) / 2}px`;
  }
  /** Os compassos à vista na linear (o retângulo); null na grade. */
  setWindow(range) {
    const old = this.state.window;
    if (old === range || old && range && old.from === range.from && old.to === range.to) return;
    this.state.window = range;
    this.placeWindow();
  }
  paintCells() {
    const { measure, range, dragging } = this.state;
    for (const { cell, node: node2 } of this.cells) {
      const inside = range !== null && cell.to >= range.from && cell.from <= range.to;
      node2.classList.toggle("cby-ov__m--played", measure !== null && cell.to < measure);
      node2.classList.toggle("cby-ov__m--range", inside);
      node2.classList.toggle("cby-ov__m--drag", inside && dragging);
    }
    for (const { node: node2, start, end, tag } of this.segments) {
      node2.classList.toggle("cby-ov__segment--active", measure !== null && measure >= start && measure < end);
      if (tag) fillTag(tag, tagFill(measure === null ? null : measure + 1, start, end));
    }
    this.element.classList.toggle("cby-ov--range", range !== null);
    this.element.classList.toggle("cby-ov--drag", dragging);
  }
  place() {
    this.placeNeedle();
    this.placeWindow();
  }
  placeNeedle() {
    const { measure } = this.state;
    const left = measure === null ? null : this.xOf(measure, false);
    const right = measure === null ? null : this.xOf(measure, true);
    this.needle.hidden = left === null || right === null;
    if (left !== null && right !== null) this.needle.style.left = `${(left + right) / 2 - 1}px`;
  }
  placeWindow() {
    const range = this.state.window;
    const left = range && this.xOf(range.from, false);
    const right = range && this.xOf(range.to, true);
    const show = left !== null && right !== null && left !== void 0 && right !== void 0;
    this.window.hidden = this.grip.hidden = !show;
    if (!show) return;
    for (const node2 of [this.window, this.grip]) Object.assign(node2.style, { left: `${left - 3}px`, width: `${right - left + 6}px` });
  }
  /** "compasso 87 · C" em cima da caixinha sob o ponteiro. */
  hover(event) {
    if (this.dragTip) return;
    const box = event.target.closest(".cby-ov__m");
    const found = box && this.cells.find(({ node: node2 }) => node2 === box);
    if (!found || (event.buttons & 1) !== 0) {
      this.tip.hidden = true;
      return;
    }
    const rect = box.getBoundingClientRect();
    const measure = measureInCell(found.cell, (event.clientX - rect.left) / rect.width);
    this.tip.textContent = found.part ? `compasso ${measure + 1} · ${found.part}` : `compasso ${measure + 1}`;
    this.showTip(measure);
  }
};

// src/reading/handle.ts
function rangeHandle(edge, parent) {
  const handle = el("span", `cby-handle cby-handle--${edge}`, void 0, parent);
  handle.dataset.edge = edge;
  handle.title = edge === "from" ? "Puxe para mudar o primeiro compasso" : "Puxe para mudar o último compasso";
  return handle;
}
function handleEdge(target) {
  const edge = target?.closest?.(".cby-handle")?.dataset.edge;
  return edge === "from" || edge === "to" ? edge : null;
}

// src/reading/outline.ts
var RangeOutline = class {
  /** `line`: a espessura da linha (px), igual à do CSS da variante `className`. */
  constructor(className, line) {
    this.line = line;
    this.element.classList.add(className);
    this.element.hidden = true;
  }
  element = el("div", "cby-outline");
  handles = [rangeHandle("from"), rangeHandle("to")];
  /** Desenha os pedaços dentro de `container` (que pode ter sido redesenhado); vazio esconde. */
  show(container, boxes, dragging) {
    if (this.element.parentElement !== container) container.append(this.element);
    this.element.hidden = boxes.length === 0;
    this.element.classList.toggle("cby-outline--drag", dragging);
    const pieces = boxes.map((box) => {
      const piece = el("span", "cby-outline__box");
      const half = this.line / 2;
      Object.assign(piece.style, {
        left: `${box.left - half}px`,
        top: `${box.top - half}px`,
        width: `${box.width + this.line}px`,
        height: `${box.height + this.line}px`
      });
      piece.classList.toggle("cby-outline__box--open-left", !!box.openLeft);
      piece.classList.toggle("cby-outline__box--open-right", !!box.openRight);
      return piece;
    });
    this.element.replaceChildren(...pieces, ...this.handles);
    const first = boxes[0];
    const last = boxes.at(-1);
    if (!first || !last) return;
    Object.assign(this.handles[0].style, { left: `${first.left}px`, top: `${first.top + first.height / 2}px` });
    Object.assign(this.handles[1].style, { left: `${last.left + last.width}px`, top: `${last.top + last.height / 2}px` });
  }
  hide() {
    this.element.hidden = true;
  }
};

// src/reading/browse.ts
var OverviewBrowse = class {
  /** Arrastando a pegada: quantos compassos o ponteiro está depois do primeiro à vista. */
  grip = null;
  constructor(linear, overview) {
    overview.element.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.target.closest(".cby-ov__grip")) return;
      event.preventDefault();
      const visible = linear.visibleRange();
      const at = overview.measureAtX(event.clientX);
      if (visible && at !== null) this.grip = { offset: at - visible.from };
    });
    document.addEventListener("pointermove", (event) => {
      if (!this.grip) return;
      const at = overview.measureAtX(event.clientX);
      if (at !== null) linear.scrollToMeasure(Math.max(0, at - this.grip.offset));
    });
    document.addEventListener("pointerup", () => this.grip = null, true);
    wheelBrowse(linear);
  }
};
function wheelBrowse(linear) {
  linear.element.addEventListener("wheel", (event) => {
    const dx = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.shiftKey ? event.deltaY : 0;
    if (dx === 0) return;
    event.preventDefault();
    linear.scrollBy(dx);
  }, { passive: false });
}

// src/reading/overviewselect.ts
var OverviewSelect = class {
  constructor(overview, handlers) {
    this.overview = overview;
    this.handlers = handlers;
    overview.element.addEventListener("pointerdown", (event) => this.down(event));
    document.addEventListener("pointermove", (event) => {
      if (this.drag && (event.buttons & 1) !== 0) this.move(event.clientX);
    });
    document.addEventListener("pointerup", () => this.end(true), true);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.drag?.moved) {
        event.stopPropagation();
        this.end(false);
      }
    }, true);
  }
  drag = null;
  down(event) {
    if (event.button !== 0) return;
    const target = event.target;
    const current = this.handlers.current();
    if (!target.closest(".cby-ov__m")) return;
    const index = this.overview.measureAtX(event.clientX);
    if (index === null) return;
    event.preventDefault();
    if (event.shiftKey) {
      const range = extendRange(current, index);
      this.handlers.onRange(range.from, range.to);
      return;
    }
    this.drag = { anchor: index, to: index, moved: false };
  }
  move(clientX) {
    const drag = this.drag;
    const index = this.overview.measureAtX(clientX);
    if (index === null || !drag.moved && index === drag.anchor || drag.moved && index === drag.to) return;
    drag.moved = true;
    drag.to = index;
    this.preview();
  }
  preview() {
    const range = rangeOf(this.drag);
    this.overview.setRange(range, true, this.drag.to);
    this.handlers.onPreview?.(range);
  }
  end(apply) {
    const done = this.drag;
    this.drag = null;
    if (!done) return;
    if (!done.moved) {
      if (apply) this.handlers.onGoTo(done.anchor);
      return;
    }
    this.handlers.onPreview?.(null);
    const current = this.handlers.current();
    this.overview.setRange(current, false);
    if (!apply) return;
    const range = rangeOf(done);
    this.handlers.onRange(range.from, range.to);
  }
};
var rangeOf = (d) => ({ from: Math.min(d.anchor, d.to), to: Math.max(d.anchor, d.to) });

// src/beats/wave.ts
var LIGHT_PER_SECOND = 50;
function lightWave(wave, perSecond = LIGHT_PER_SECOND) {
  const group = Math.round(wave.perSecond / perSecond);
  if (group <= 1) return wave;
  const slices = wave.peaks.length / 2;
  const count = Math.ceil(slices / group);
  const peaks = new Int8Array(count * 2);
  for (let k = 0; k < count; k++) {
    let lo = 0;
    let hi = 0;
    for (let i = k * group; i < Math.min(slices, (k + 1) * group); i++) {
      lo = Math.min(lo, wave.peaks[2 * i]);
      hi = Math.max(hi, wave.peaks[2 * i + 1]);
    }
    peaks[2 * k] = lo;
    peaks[2 * k + 1] = hi;
  }
  return { start: wave.start, perSecond: wave.perSecond / group, peaks };
}
function waveSpan(wave, from, to) {
  const slices = wave.peaks.length / 2;
  const end = Math.ceil((to - wave.start) * wave.perSecond);
  const a = Math.max(0, Math.floor((from - wave.start) * wave.perSecond));
  if (a >= slices || end <= 0) return null;
  const b = Math.min(slices, Math.max(a + 1, end));
  let lo = 0;
  let hi = 0;
  for (let k = a; k < b; k++) {
    lo = Math.min(lo, wave.peaks[2 * k]);
    hi = Math.max(hi, wave.peaks[2 * k + 1]);
  }
  return { lo: lo / 127, hi: hi / 127 };
}
function encodeWave(wave) {
  const bytes = new Uint8Array(wave.peaks.buffer, wave.peaks.byteOffset, wave.peaks.byteLength);
  let binary = "";
  const STEP = 32768;
  for (let i = 0; i < bytes.length; i += STEP) binary += String.fromCharCode(...bytes.subarray(i, i + STEP));
  return { start: wave.start, perSecond: wave.perSecond, peaks: btoa(binary) };
}
function decodeWave(encoded) {
  const binary = atob(encoded.peaks);
  const peaks = new Int8Array(binary.length);
  for (let i = 0; i < binary.length; i++) peaks[i] = binary.charCodeAt(i) << 24 >> 24;
  return { start: encoded.start, perSecond: encoded.perSecond, peaks };
}

// src/reading/rulerdraw.ts
var WAVE_PITCH = 2;
var WAVE_LINE = 1.4;
function paintWave(canvas, waves, from, to) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = globalThis.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext("2d");
  if (!context || width === 0 || height === 0 || to <= from) return;
  context.scale(ratio, ratio);
  context.fillStyle = getComputedStyle(canvas).color;
  const middle = height / 2;
  const half = height / 2;
  const seconds = (to - from) / width * WAVE_PITCH;
  for (let px = 0; px < width; px += WAVE_PITCH) {
    const a = from + px / WAVE_PITCH * seconds;
    let lo = 0;
    let hi = 0;
    let found = false;
    for (const wave of waves) {
      const span = waveSpan(wave, a, a + seconds);
      if (!span) continue;
      found = true;
      lo = Math.min(lo, span.lo);
      hi = Math.max(hi, span.hi);
    }
    if (found) context.fillRect(px, middle - hi * half, WAVE_LINE, Math.max(1, (hi - lo) * half));
  }
}
function tickNodes(from, to, step, minor, at) {
  const nodes = [];
  const decimals = step < 0.1 - 1e-9 ? 2 : step < 1 ? 1 : 0;
  const first = Math.ceil(from / minor - 1e-6);
  for (let i = first; i * minor <= to + 1e-6; i++) {
    const t = i * minor;
    const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
    const tick = el("span", major ? "cby-ruler__tick cby-ruler__tick--major" : "cby-ruler__tick");
    tick.style.left = `${at(t)}%`;
    if (major) el("span", "cby-ruler__label", clockText(t, decimals), tick);
    nodes.push(tick);
  }
  return nodes;
}

// src/reading/rulerlens.ts
var LENS_SECONDS = 4;
var FINE_FACTOR = 10;
var LENS_MIN_ZOOM = 4;
var LENS_STEPS = [1, 0.5, 0.2, 0.1, 0.05];
function lensStep(seconds) {
  return LENS_STEPS.find((step) => seconds / step >= 4) ?? LENS_STEPS[LENS_STEPS.length - 1];
}
function lensSeconds(visible, hostWidth, lensWidth) {
  if (!(visible > 0 && hostWidth > 0 && lensWidth > 0)) return LENS_SECONDS;
  return Math.min(LENS_SECONDS, visible * lensWidth / hostWidth / LENS_MIN_ZOOM);
}
var RulerLens = class {
  element = el("div", "cby-ruler__lens");
  track = el("div", "cby-ruler__lens-track", void 0, this.element);
  time = el("span", "cby-ruler__lens-time", void 0, this.element);
  wave = el("canvas", "cby-ruler__wave");
  constructor(options = {}) {
    this.element.classList.toggle("cby-ruler__lens--below", options.below === true);
    this.element.hidden = true;
  }
  show({ time, bounds, range, waves, fine, x, hostWidth, visibleSeconds, marks = [] }) {
    this.element.hidden = false;
    const seconds = visibleSeconds === void 0 ? LENS_SECONDS : lensSeconds(visibleSeconds, hostWidth, this.track.clientWidth);
    const half = seconds / 2;
    const from = time - half;
    const at = (t) => (t - from) / seconds * 100;
    const step = lensStep(seconds);
    const nodes = tickNodes(Math.max(bounds.from, from), Math.min(bounds.to, time + half), step, step / 5, at);
    if (range) {
      const band = el("span", "cby-ruler__lens-loop");
      const a = Math.max(0, at(range.from));
      band.style.left = `${a}%`;
      band.style.width = `${Math.min(100, at(range.to)) - a}%`;
      nodes.unshift(band);
    }
    for (const mark of marks) {
      if (mark.time < from || mark.time > time + half) continue;
      const node2 = el("span", `cby-ruler__lens-mark cby-ruler__lens-mark--${mark.kind}`);
      node2.style.left = `${at(mark.time)}%`;
      nodes.push(node2);
    }
    nodes.push(el("span", "cby-ruler__lens-center"));
    if (waves.length) nodes.unshift(this.wave);
    this.track.replaceChildren(...nodes);
    if (waves.length) paintWave(this.wave, waves, from, from + seconds);
    this.time.textContent = `${clockText(time, 2)}${fine ? " · fino" : ""}`;
    this.element.hidden = false;
    const width = this.element.offsetWidth;
    this.element.style.left = `${Math.min(Math.max(0, x - width / 2), Math.max(0, hostWidth - width))}px`;
  }
  hide() {
    this.element.hidden = true;
  }
};

// src/reading/rulerborders.ts
var GRAB_PX = 6;
var SNAP_PX2 = 5;
var DRAG_PX = 3;
var LABEL_PX = 22;
function nearestBorder(xs, x, max = GRAB_PX) {
  let best = null;
  for (const [i, bx] of xs.entries()) {
    const gap = Math.abs(bx - x);
    if (gap <= max && (best === null || gap < Math.abs(xs[best] - x))) best = i;
  }
  return best;
}
function snapTime(time, pulses, tolerance) {
  let best = null;
  for (const pulse of pulses) {
    const gap = Math.abs(pulse.time - time);
    if (gap <= tolerance && (best === null || gap < Math.abs(best - time))) best = pulse.time;
  }
  return best ?? time;
}
function labelEvery(gap) {
  let every = 1;
  while (every < 64 && gap * every < LABEL_PX) every *= 2;
  return every;
}
var RulerBorders = class {
  constructor(track, host, handlers) {
    this.host = host;
    this.handlers = handlers;
    track.append(this.pulsesLayer, this.layer, this.tip);
    this.tip.hidden = true;
  }
  layer = el("div", "cby-ruler__borders");
  pulsesLayer = el("div", "cby-ruler__pulses");
  tip = el("span", "cby-ruler__border-tip");
  view = null;
  pull = null;
  shown = "";
  /** Se a camada está na régua (com bordas). */
  get active() {
    return this.view !== null;
  }
  get dragging() {
    return this.pull?.moved ?? false;
  }
  /** Se o botão está apertado numa borda (puxando ou ainda não). */
  get pulling() {
    return this.pull !== null;
  }
  render(view) {
    this.view = view;
    for (const node2 of [this.layer, this.pulsesLayer]) node2.hidden = !view;
    if (!view) {
      this.tip.hidden = true;
      this.shown = "";
    }
  }
  /** Redesenha o que mudou (a escala, as bordas, as batidas). */
  place() {
    const view = this.view;
    if (!view) return;
    const span = this.host.visible();
    const width = this.host.width();
    const { borders, pulses } = view;
    const key = JSON.stringify([span, width, borders.map((b) => [b.time, b.tone, b.label]), pulses.length, pulses[0]?.time, this.pull?.index ?? null]);
    if (key === this.shown) return;
    this.shown = key;
    const length = span.to - span.from;
    const px = (t) => (t - span.from) / (length || 1) * width;
    let gap = Number.POSITIVE_INFINITY;
    for (let i = 1; i < borders.length; i++) gap = Math.min(gap, px(borders[i].time) - px(borders[i - 1].time));
    const every = labelEvery(gap);
    const nodes = [];
    for (const [i, border] of borders.entries()) {
      if (border.time < span.from - 1e-3 || border.time > span.to + 1e-3) continue;
      const node2 = el("span", "cby-ruler__border");
      node2.dataset.tone = border.tone;
      node2.style.left = `${this.host.percent(border.time)}%`;
      if (i === this.pull?.index) node2.classList.add("cby-ruler__border--pulled");
      const shown = i % every === 0 || i === this.pull?.index;
      if (!shown) node2.classList.add("cby-ruler__border--faint");
      if (shown && border.label) el("span", "cby-ruler__border-label", border.label, node2);
      nodes.push(node2);
    }
    this.layer.replaceChildren(...nodes);
    this.pulsesLayer.replaceChildren(...pulses.filter((p) => p.time >= span.from && p.time <= span.to).map((pulse) => {
      const node2 = el("span", pulse.down ? "cby-ruler__pulse cby-ruler__pulse--down" : "cby-ruler__pulse");
      node2.style.left = `${this.host.percent(pulse.time)}%`;
      return node2;
    }));
  }
  /** As bordas em px na régua, para achar a que o ponteiro pega. */
  borderAt(clientX, box) {
    const view = this.view;
    if (!view?.editable) return null;
    const span = this.host.visible();
    const length = span.to - span.from || 1;
    const xs = view.borders.map((b) => b.time < span.from || b.time > span.to ? Number.NaN : (b.time - span.from) / length * box.width);
    return nearestBorder(xs, clientX - box.left);
  }
  /** Se o ponteiro está sobre uma borda que se puxa (para o cursor). */
  over(event, track) {
    return this.borderAt(event.clientX, track.getBoundingClientRect()) !== null;
  }
  /** Começa a puxar, se o ponteiro pegou uma borda; senão, devolve false (a régua trata o clique). */
  down(event, track) {
    const index = this.borderAt(event.clientX, track.getBoundingClientRect());
    if (index === null || !this.view) return false;
    event.preventDefault();
    this.pull = { index, time: this.view.borders[index].time, x: event.clientX, startX: event.clientX, moved: false };
    return true;
  }
  move(event) {
    const pull = this.pull;
    const view = this.view;
    if (!pull || !view) return;
    if (!pull.moved && Math.abs(event.clientX - pull.startX) < DRAG_PX) return;
    pull.moved = true;
    const span = this.host.visible();
    const length = span.to - span.from;
    const width = this.host.width() || 1;
    let time = event.ctrlKey ? pull.time + (event.clientX - pull.x) / width * (length / FINE_FACTOR) : this.host.timeAt(event.clientX);
    pull.x = event.clientX;
    pull.time = time;
    if (!event.ctrlKey && !event.shiftKey) time = snapTime(time, view.pulses, SNAP_PX2 / width * length);
    this.send(event, time, false);
  }
  /** Solta (`event`) ou desiste (null). Devolve se havia uma borda sendo puxada. */
  up(event) {
    const pull = this.pull;
    if (!pull) return false;
    this.pull = null;
    this.host.hideLens();
    this.tip.hidden = true;
    this.shown = "";
    if (!pull.moved) return false;
    if (!event) {
      this.handlers.onBorderCancel?.();
      this.place();
      return true;
    }
    const view = this.view;
    let time = pull.time;
    if (view && !event.ctrlKey && !event.shiftKey) {
      const span = this.host.visible();
      time = snapTime(time, view.pulses, SNAP_PX2 / (this.host.width() || 1) * (span.to - span.from));
    }
    this.handlers.onBorder?.({ index: pull.index, time, squeeze: !event.altKey, done: true });
    this.place();
    return true;
  }
  send(event, time, done) {
    const pull = this.pull;
    const answer = this.handlers.onBorder?.({ index: pull.index, time, squeeze: !event.altKey, done }) ?? null;
    this.shown = "";
    this.place();
    const text2 = answer?.error ?? answer?.tip ?? "";
    this.tip.hidden = !text2;
    this.tip.textContent = text2;
    this.tip.classList.toggle("cby-ruler__border-tip--error", !!answer?.error);
    this.tip.style.left = `${this.host.percent(time)}%`;
    const view = this.view;
    const marks = [
      ...view.pulses.map((p) => ({ time: p.time, kind: p.down ? "down" : "pulse" })),
      ...view.borders.filter((_, i) => i !== pull.index).map((b) => ({ time: b.time, kind: "border" }))
    ];
    this.host.showLens(time, event.ctrlKey, marks);
  }
};

// src/reading/rulersongs.ts
var SVG2 = "http://www.w3.org/2000/svg";
function lockIcon() {
  const svg = document.createElementNS(SVG2, "svg");
  svg.setAttribute("class", "cby-ruler__lock");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.6");
  svg.setAttribute("aria-hidden", "true");
  const body = document.createElementNS(SVG2, "rect");
  for (const [k, v] of Object.entries({ x: "4", y: "11", width: "16", height: "10", rx: "2" })) body.setAttribute(k, v);
  const shackle = document.createElementNS(SVG2, "path");
  shackle.setAttribute("d", "M8 11V7a4 4 0 0 1 8 0v4");
  svg.append(body, shackle);
  return svg;
}
var movable = (view) => view.editable && !view.songs[view.current]?.confirmed;
var DRAG_PX2 = 4;
var KEY_STEP = 0.1;
var KEY_STEP_BIG = 1;
function songLimits(songs, index, span) {
  const own = songs[index]?.range;
  let min = span.from;
  let max = span.to;
  if (!own) return { min, max };
  for (const [i, song] of songs.entries()) {
    if (i === index || !song.range) continue;
    if (song.range.to <= own.from + 1e-6) min = Math.max(min, song.range.to);
    if (song.range.from >= own.to - 1e-6) max = Math.min(max, song.range.from);
  }
  return { min, max };
}
var RulerSongs = class {
  constructor(track, host, handlers) {
    this.host = host;
    this.handlers = handlers;
    this.layer = el("div", "cby-ruler__songs", void 0, track);
    this.grips = [0, 1].map((k) => {
      const grip = el("span", "cby-ruler__grip", void 0, track);
      grip.tabIndex = 0;
      grip.setAttribute("role", "slider");
      grip.setAttribute("aria-label", k === 0 ? "Começo da música" : "Fim da música");
      grip.title = "Arraste (Ctrl: fino) ou use as setas (Shift: 1 s)";
      grip.hidden = true;
      grip.addEventListener("keydown", (event) => this.key(event, k));
      grip.addEventListener("keyup", (event) => this.keyUp(event));
      grip.addEventListener("blur", () => this.keyUp(null));
      return grip;
    });
  }
  layer;
  grips;
  view = null;
  segments = [];
  drag = null;
  keyRange = null;
  renaming = false;
  /** Se as músicas estão na régua (a régua passa os gestos para cá). */
  get active() {
    return this.view !== null;
  }
  get dragging() {
    return this.drag?.moved ?? false;
  }
  /** Se uma alça está presa ao ponteiro (do toque até soltar). */
  get pulling() {
    return this.drag !== null;
  }
  /** As músicas (null: a régua sem elas). */
  render(view) {
    if (this.renaming) return;
    this.view = view;
    this.layer.hidden = view === null;
    if (!view) {
      this.layer.replaceChildren();
      this.segments = [];
      for (const grip of this.grips) grip.hidden = true;
      return;
    }
    this.segments = view.songs.map((song, index) => {
      if (!song.range) return null;
      const node2 = el("span", "cby-ruler__song");
      node2.classList.toggle("cby-ruler__song--current", index === view.current);
      node2.classList.toggle("cby-ruler__song--confirmed", song.confirmed === true);
      node2.dataset.index = String(index);
      const label = el("span", "cby-ruler__song-label", song.label, node2);
      if (song.confirmed) label.prepend(lockIcon());
      node2.title = index === view.current ? `${song.label}: ${clockText(song.range.from)}–${clockText(song.range.to)}` : `Editar ${song.label}`;
      return node2;
    });
    this.layer.replaceChildren(...this.segments.filter((node2) => node2 !== null));
    this.place();
  }
  /** Tudo o que depende da escala, de novo (o zoom mudou). */
  place() {
    const view = this.view;
    if (!view) return;
    view.songs.forEach((song, index) => {
      const node2 = this.segments[index];
      if (node2 && song.range) this.placeSegment(node2, song.range);
    });
    this.placeGrips(this.current);
  }
  get current() {
    return this.view?.songs[this.view.current]?.range ?? null;
  }
  placeSegment(node2, range) {
    const from = this.host.percent(range.from);
    node2.style.left = `${from}%`;
    node2.style.width = `${this.host.percent(range.to) - from}%`;
  }
  placeGrips(range) {
    const view = this.view;
    const visible = this.host.visible();
    [range?.from, range?.to].forEach((time, k) => {
      const grip = this.grips[k];
      const hide = !view || !movable(view) || time === void 0 || time < visible.from || time > visible.to;
      grip.hidden = hide;
      if (hide) return;
      grip.style.left = `${this.host.percent(time)}%`;
      grip.setAttribute("aria-valuetext", clockText(time));
    });
  }
  /** Um toque na faixa; devolve se é de uma alça da música aberta (senão, a régua trata). */
  down(event) {
    const view = this.view;
    const grip = this.grips.indexOf(event.target);
    if (!view || grip < 0 || !movable(view)) return false;
    const range = this.current;
    this.drag = { grip, startX: event.clientX, x: event.clientX, time: grip === 0 ? range.from : range.to, moved: false };
    return true;
  }
  /**
   * Um clique sem arrastar, fora das alças: noutra música, passa a editar ela (devolve true); senão,
   * a régua leva a agulha.
   */
  click(time) {
    const view = this.view;
    if (!view) return false;
    const index = view.songs.findIndex((song) => song.range && time >= song.range.from && time <= song.range.to);
    if (index < 0 || index === view.current) return false;
    this.handlers.onSongSelect?.(index);
    return true;
  }
  move(event) {
    const drag = this.drag;
    const view = this.view;
    if (!drag || !view) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < DRAG_PX2) return;
    drag.moved = true;
    const span = this.host.span();
    const visible = this.host.visible();
    const time = event.ctrlKey ? Math.min(span.to, Math.max(span.from, drag.time + (event.clientX - drag.x) / (this.host.width() || 1) * (visible.to - visible.from) / FINE_FACTOR)) : this.host.timeAt(event.clientX);
    drag.time = time;
    drag.x = event.clientX;
    const { from, to } = this.current;
    const { min, max } = songLimits(view.songs, view.current, span);
    drag.range = drag.grip === 0 ? { from: Math.max(min, Math.min(time, to - view.minLength)), to } : { from, to: Math.min(max, Math.max(time, from + view.minLength)) };
    const node2 = this.segments[view.current];
    if (node2) this.placeSegment(node2, drag.range);
    this.placeGrips(drag.range);
    this.host.showLens(drag.grip === 0 ? drag.range.from : drag.range.to, drag.range, event.ctrlKey);
  }
  /** Ao soltar (`apply`: false, cancelado com Esc ou pelo navegador). */
  up(event, apply) {
    const drag = this.drag;
    this.drag = null;
    this.host.hideLens();
    if (!drag || !this.view) return;
    if (apply && !drag.moved && event) this.handlers.onSeek(this.host.timeAt(event.clientX));
    else if (apply && drag.range && drag.range.to - drag.range.from >= this.view.minLength) this.handlers.onSongRange?.(drag.range);
    else this.place();
  }
  /** As setas na alça em foco: a ponta anda, e o trecho muda ao soltar a tecla (keyUp). */
  key(event, grip) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    const view = this.view;
    const range = this.keyRange ?? this.current;
    if (!view || !range || !movable(view)) return;
    const step = (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? KEY_STEP_BIG : KEY_STEP);
    const { min, max } = songLimits(view.songs, view.current, this.host.span());
    const round = (t) => Math.round(t * 1e3) / 1e3;
    this.keyRange = grip === 0 ? { from: round(Math.max(min, Math.min(range.from + step, range.to - view.minLength))), to: range.to } : { from: range.from, to: round(Math.min(max, Math.max(range.to + step, range.from + view.minLength))) };
    const node2 = this.segments[view.current];
    if (node2) this.placeSegment(node2, this.keyRange);
    this.placeGrips(this.keyRange);
    this.host.showLens(grip === 0 ? this.keyRange.from : this.keyRange.to, this.keyRange, false);
  }
  keyUp(event) {
    if (event && event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const range = this.keyRange;
    this.keyRange = null;
    if (!range) return;
    this.host.hideLens();
    const old = this.current;
    if (old && (range.from !== old.from || range.to !== old.to)) this.handlers.onSongRange?.(range);
  }
  /** Clique duplo numa música: o nome vira um campo ali mesmo. Devolve se tratou (fora delas, não). */
  rename(event) {
    const view = this.view;
    if (!view || this.renaming || event.target.closest?.("input")) return view !== null;
    const time = this.host.timeAt(event.clientX);
    const index = view.songs.findIndex((song2) => song2.range && time >= song2.range.from && time <= song2.range.to);
    const song = view.songs[index];
    const label = this.segments[index]?.querySelector(".cby-ruler__song-label");
    if (!song) return false;
    if (!label || !this.handlers.onSongRename) return true;
    const input = document.createElement("input");
    input.className = "cby-ruler__rename";
    input.type = "text";
    input.maxLength = 80;
    input.value = song.title;
    input.placeholder = song.label;
    input.setAttribute("aria-label", "Nome da música");
    label.replaceWith(input);
    this.renaming = true;
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      this.renaming = false;
      input.replaceWith(label);
      if (save && input.value.trim() !== song.title) this.handlers.onSongRename?.(index, input.value.trim());
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") finish(true);
      else if (e.key === "Escape") finish(false);
    });
    input.addEventListener("pointerdown", (e) => e.stopPropagation());
    input.addEventListener("blur", () => finish(true));
    input.focus();
    input.select();
    return true;
  }
};

// src/reading/rulertags.ts
var RulerTags = class {
  constructor(onSeek) {
    this.onSeek = onSeek;
  }
  element = el("div", "cby-ruler__tags");
  parts = [];
  shown = "";
  /** As partes na escala: `position(t)` é a posição em % (sem limitar), `visible` a janela à vista. */
  draw(parts, position, visible) {
    const named = parts.filter((p) => p.label !== null);
    const key = `${named.map((p) => `${p.label}:${p.from.toFixed(2)}-${p.to.toFixed(2)}`).join()}|${visible.from}|${visible.to}|${this.element.clientWidth}`;
    if (key === this.shown) return;
    this.shown = key;
    this.parts = named;
    this.element.hidden = named.length === 0;
    this.element.replaceChildren(...named.map((part) => {
      const tag = el("button", "cby-part-tag cby-ruler__tag", part.label ?? "");
      tag.type = "button";
      tag.dataset.part = partKey(part.label);
      tag.title = `Ir para ${part.name ?? part.label} (${clockText(part.from, 0)})`;
      tag.hidden = part.to <= visible.from || part.from >= visible.to;
      tag.addEventListener("mousedown", (event) => event.preventDefault());
      tag.addEventListener("click", (event) => {
        event.stopPropagation();
        this.onSeek(part.from);
      });
      return tag;
    }));
    const width = this.element.clientWidth;
    named.forEach((part, k) => {
      const tag = this.element.children[k];
      const left = Math.max(0, position(part.from)) / 100 * width;
      tag.style.left = width ? `${Math.max(0, Math.min(left, width - tag.offsetWidth))}px` : `${position(part.from)}%`;
    });
  }
  /** A cada quadro: cheias as partes que já começaram (só mexe se mudou). */
  fill(time) {
    this.parts.forEach((part, k) => {
      const tag = this.element.children[k];
      const on = time >= part.from;
      if (tag && tag.classList.contains("cby-part-tag--on") !== on) tag.classList.toggle("cby-part-tag--on", on);
    });
  }
};

// src/reading/rulerzoom.ts
var ZOOMS = [1, 2, 4, 8, 16, 32, 64];
var MIN_VIEW_SECONDS = 6;
var WHEEL_PER_ZOOM = 60;
var RulerZoom = class {
  constructor(options) {
    this.options = options;
    if (options.label) el("span", "cby-zoom__label", options.label, this.element);
    this.out = this.button("−", "Menos zoom", -1);
    this.text = el("span", "cby-zoom__text", "1×", this.element);
    this.text.setAttribute("aria-live", "polite");
    this.in = this.button("+", "Mais zoom", 1);
    this.bar.hidden = true;
    this.bar.addEventListener("pointerdown", (event) => this.barDown(event));
    this.show();
  }
  /** Os botões − N× +, para pôr onde couber (o cabeçalho da faixa, o player). */
  element = el("span", "cby-zoom");
  /**
   * A barra de rolagem da janela (só com zoom): o polegar é a parte à vista; arrastá-lo anda de lado
   * e um clique fora dele leva a janela até lá. A régua a põe embaixo dela; quem usa pode mudá-la de
   * lugar (a etapa Tempo a põe embaixo dos compassos).
   */
  bar = el("div", "cby-zoom-bar");
  thumb = el("div", "cby-zoom-bar__thumb", void 0, this.bar);
  out;
  text;
  in;
  span = { from: 0, to: 0 };
  window = { from: 0, to: 0 };
  zoom = 1;
  wheelSum = 0;
  barDown(event) {
    if (event.button !== 0 || this.zoom === 1) return;
    event.preventDefault();
    const width = this.bar.clientWidth || 1;
    const length = this.window.to - this.window.from;
    if (event.target !== this.thumb) {
      const rect = this.bar.getBoundingClientRect();
      this.move(this.span.from + (event.clientX - rect.left) / width * this.length - length / 2);
    }
    const startX = event.clientX;
    const startFrom = this.window.from;
    this.bar.setPointerCapture?.(event.pointerId);
    this.thumb.classList.add("cby-zoom-bar__thumb--drag");
    const move = (e) => this.move(startFrom + (e.clientX - startX) / width * this.length);
    const up = () => {
      this.thumb.classList.remove("cby-zoom-bar__thumb--drag");
      this.bar.removeEventListener("pointermove", move);
      this.bar.removeEventListener("pointerup", up);
      this.bar.removeEventListener("pointercancel", up);
    };
    this.bar.addEventListener("pointermove", move);
    this.bar.addEventListener("pointerup", up);
    this.bar.addEventListener("pointercancel", up);
  }
  button(glyph, label, direction) {
    const node2 = el("button", "cby-zoom__button", glyph, this.element);
    node2.type = "button";
    node2.setAttribute("aria-label", label);
    node2.title = `${label} (Ctrl+roda sobre a régua; Shift+roda anda de lado)`;
    node2.addEventListener("click", () => this.step(direction));
    return node2;
  }
  /** A parte de `span` à vista. */
  get view() {
    return this.window;
  }
  get level() {
    return this.zoom;
  }
  /**
   * A escala inteira. Se ela só cresceu ou encolheu um pouco (a maior parte é a mesma, como quando um
   * compasso estica), o zoom e a janela ficam; se mudou de verdade (outra música), volta a 1×.
   * Devolve se mudou.
   */
  setSpan(span) {
    if (span.from === this.span.from && span.to === this.span.to) return false;
    const old = this.span;
    const shared = Math.min(old.to, span.to) - Math.max(old.from, span.from);
    const same = this.zoom > 1 && shared >= (old.to - old.from) * 0.5 && shared >= (span.to - span.from) * 0.5;
    this.span = { from: span.from, to: span.to };
    if (same && this.zooms.includes(this.zoom)) {
      const length = Math.min(this.window.to - this.window.from, this.length);
      const start = Math.max(span.from, Math.min(span.to - length, this.window.from));
      this.window = { from: start, to: start + length };
    } else {
      this.window = { ...this.span };
      this.zoom = 1;
    }
    this.show();
    return true;
  }
  get length() {
    return this.span.to - this.span.from;
  }
  /** Os zooms que cabem nesta escala. */
  get zooms() {
    return ZOOMS.filter((z) => z === 1 || this.length / z >= MIN_VIEW_SECONDS);
  }
  /** Um passo (1 aproxima, −1 afasta), com o instante `anchor` parado no mesmo lugar da tela. */
  step(direction, anchor = null) {
    const zooms = this.zooms;
    const next = zooms[Math.max(0, Math.min(zooms.length - 1, zooms.indexOf(this.zoom) + direction))];
    if (next === this.zoom || this.length <= 0) return;
    const { from, to } = this.window;
    const kept = this.options.anchor?.() ?? null;
    const at = anchor ?? (kept !== null && kept >= from && kept <= to ? kept : (from + to) / 2);
    const share = (at - from) / (to - from || 1);
    this.zoom = next;
    const length = this.length / next;
    this.move(at - share * length, length);
  }
  /**
   * Tocando com zoom: se `time` sai da janela (ou chega perto do fim dela), a janela pula para ele
   * ficar a `share` da largura. Sem zoom, nada.
   */
  reveal(time, share = 0.3) {
    if (this.zoom === 1) return;
    const { from, to } = this.window;
    const length = to - from;
    if (time >= from && time <= to - length * 0.08) return;
    this.move(time - share * length, length);
  }
  /**
   * O zoom mais perto de `pxPerSecond` sem passar de pouco (o menor que dá pelo menos isso), com a
   * janela começando em `from`: o zoom de partida de quem abre (a etapa Tempo). `width`: a largura
   * da régua (px).
   */
  fit(pxPerSecond, width, from = this.span.from) {
    if (this.length <= 0 || width <= 0) return;
    const zooms = this.zooms;
    const next = zooms.find((z) => width * z / this.length >= pxPerSecond) ?? zooms.at(-1);
    this.zoom = next;
    this.move(from, this.length / next);
  }
  /** Anda `seconds` de lado (só com zoom). */
  pan(seconds) {
    if (this.zoom === 1) return;
    this.move(this.window.from + seconds);
  }
  move(from, length = this.window.to - this.window.from) {
    const start = Math.max(this.span.from, Math.min(this.span.to - length, from));
    this.window = { from: start, to: start + length };
    this.show();
    this.options.onChange();
  }
  /**
   * A roda sobre a régua (`target`): Ctrl aproxima no ponteiro; Shift+roda ou o trackpad de lado anda.
   * `timeAt` converte o x da tela no instante da régua.
   */
  attach(target, timeAt) {
    target.addEventListener("wheel", (event) => {
      if (this.length <= 0) return;
      if (event.ctrlKey) {
        event.preventDefault();
        this.wheelSum += event.deltaY;
        if (Math.abs(this.wheelSum) < WHEEL_PER_ZOOM) return;
        const direction = this.wheelSum < 0 ? 1 : -1;
        this.wheelSum = 0;
        this.step(direction, timeAt(event.clientX));
        return;
      }
      const sideways = event.shiftKey ? event.deltaY || event.deltaX : event.deltaX;
      if (this.zoom === 1 || !sideways || !event.shiftKey && Math.abs(event.deltaX) < Math.abs(event.deltaY)) return;
      event.preventDefault();
      this.pan(sideways / (target.clientWidth || 1) * (this.window.to - this.window.from));
    }, { passive: false });
  }
  show() {
    this.text.textContent = `${this.zoom}×`;
    this.out.disabled = this.zoom === 1;
    this.in.disabled = this.length <= 0 || this.zoom === this.zooms.at(-1);
    this.bar.hidden = this.zoom === 1 || this.length <= 0;
    if (this.bar.hidden) return;
    this.thumb.style.left = `${(this.window.from - this.span.from) / this.length * 100}%`;
    this.thumb.style.width = `${(this.window.to - this.window.from) / this.length * 100}%`;
  }
};

// src/reading/timeruler.ts
var TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300];
var TICK_MIN_PX = 64;
var MARK_MIN_PX = 6;
var DRAG_PX3 = 3;
var TimeRuler = class {
  constructor(handlers, options = {}) {
    this.handlers = handlers;
    this.lens = new RulerLens({ below: options.lens === "below" });
    this.element.prepend(this.lens.element);
    this.zoom = options.zoom ? new RulerZoom({ label: "Régua", onChange: () => this.redraw(), anchor: () => this.time }) : null;
    this.zoom?.attach(this.track, (x) => this.timeAt(x));
    if (this.zoom) this.element.append(this.zoom.bar);
    this.needleText = options.needleText ?? null;
    this.tags = options.tags ? new RulerTags((time) => handlers.onSeek(time)) : null;
    if (this.tags) this.track.after(this.tags.element);
    this.songs = new RulerSongs(this.track, {
      percent: (t) => this.percent(t),
      timeAt: (x) => this.timeAt(x),
      span: () => this.view.span,
      visible: () => this.scale,
      width: () => this.track.clientWidth,
      showLens: (time, range, fine) => this.lens.show({ time, bounds: this.view.span, range, waves: this.view.waves ?? [], fine, x: this.percent(time) / 100 * this.element.clientWidth, hostWidth: this.element.clientWidth, visibleSeconds: this.scale.to - this.scale.from }),
      hideLens: () => this.lens.hide()
    }, { ...handlers, onSeek: (time) => handlers.onSeek(time) });
    this.borders = new RulerBorders(this.track, {
      percent: (t) => this.percent(t),
      timeAt: (x) => this.timeAt(x),
      visible: () => this.scale,
      width: () => this.track.clientWidth,
      showLens: (time, fine, marks) => this.lens.show({ time, bounds: this.view.span, range: null, waves: this.view.waves ?? [], fine, marks, x: this.percent(time) / 100 * this.element.clientWidth, hostWidth: this.element.clientWidth, visibleSeconds: this.scale.to - this.scale.from }),
      hideLens: () => this.lens.hide()
    }, handlers);
    this.track.append(this.needle, this.badge);
    this.loop.hidden = true;
    this.badge.hidden = true;
    for (const edge of ["from", "to"]) {
      rangeHandle(edge, this.loop).title = edge === "from" ? "Puxe para mudar o começo (Ctrl: fino)" : "Puxe para mudar o fim (Ctrl: fino)";
    }
    this.track.addEventListener("pointerdown", (event) => this.down(event));
    this.track.addEventListener("pointermove", (event) => this.move(event));
    this.track.addEventListener("pointerup", (event) => {
      if (this.borders.pulling) {
        if (!this.borders.up(event)) this.handlers.onSeek(this.timeAt(event.clientX));
      } else if (this.songs.pulling) this.songs.up(event, true);
      else this.up(true);
    });
    this.track.addEventListener("pointercancel", () => {
      if (this.borders.pulling) this.borders.up(null);
      else if (this.songs.pulling) this.songs.up(null, false);
      else this.up(false);
    });
    this.track.addEventListener("dblclick", (event) => this.dblclick(event));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.borders.dragging) {
        event.stopPropagation();
        this.borders.up(null);
      } else if (event.key === "Escape" && this.songs.dragging) {
        event.stopPropagation();
        this.songs.up(null, false);
      } else if (event.key === "Escape" && this.drag?.moved) {
        event.stopPropagation();
        this.up(false);
      }
    }, true);
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => {
        this.drawTicks();
        this.drawParts();
        this.drawLayers();
        this.drawWave();
      }).observe(this.track);
    }
  }
  tags;
  element = el("div", "cby-ruler");
  lens;
  track = el("div", "cby-ruler__track", void 0, this.element);
  wave = el("canvas", "cby-ruler__wave", void 0, this.track);
  ticks = el("div", "cby-ruler__ticks", void 0, this.track);
  dimBefore = el("div", "cby-ruler__dim", void 0, this.track);
  dimAfter = el("div", "cby-ruler__dim", void 0, this.track);
  marks = el("div", "cby-ruler__marks", void 0, this.track);
  parts = el("div", "cby-ruler__parts", void 0, this.track);
  loop = el("div", "cby-ruler__loop", void 0, this.track);
  needle = el("div", "cby-ruler__needle", void 0, this.track);
  badge = el("span", "cby-ruler__badge", void 0, this.track);
  view = { span: { from: 0, to: 0 }, parts: [], editable: false };
  /** O loop marcado (s), ou null, e se está repetindo: guardados aqui, como o tempo da agulha. */
  loopRange = null;
  loopOn = false;
  drag = null;
  shownTicks = "";
  shownParts = "";
  shownLayers = "";
  shownWave = "";
  time = 0;
  /** O zoom, se a régua tem (os botões em `zoom.element`, para pôr onde couber). */
  zoom;
  songs;
  borders;
  shownScale = "";
  /** Onde a agulha estava no quadro anterior (parada, a janela só pula quando ela muda). */
  keptTime = null;
  needleText;
  /**
   * O loop (s) e se está repetindo. A régua o guarda e redesenha só ele (quem usa não precisa
   * redesenhar a régua nem comparar se mudou); durante um arraste, a prévia continua.
   */
  setLoop(loop, on) {
    if (this.loopRange?.from === loop?.from && this.loopRange?.to === loop?.to && this.loopOn === on) return;
    this.loopRange = loop;
    this.loopOn = on;
    if (!this.drag?.moved) this.drawLoop(loop);
  }
  render(view) {
    this.view = view;
    this.zoom?.setSpan(view.span);
    this.element.classList.toggle("cby-ruler--edit", view.editable);
    this.element.classList.toggle("cby-ruler--songs", !!view.songs);
    this.element.classList.toggle("cby-ruler--borders", !!view.borders);
    this.element.classList.toggle("cby-ruler--pulses", (view.borders?.pulses.length ?? 0) > 0);
    this.element.classList.toggle("cby-ruler--metronome", !!view.metronome);
    this.songs.render(view.songs ?? null);
    this.borders.render(view.borders ?? null);
    this.redraw();
  }
  /** Tudo o que depende da escala (cada desenho se pula se nada dele mudou). */
  redraw() {
    this.drawTicks();
    this.drawParts();
    this.drawLayers();
    this.drawWave();
    this.drawLoop(this.drag?.moved ? this.drag.range : this.loopRange);
    if (!this.songs.dragging) this.songs.place();
    this.borders.place();
    this.follow(this.time, this.badge.hidden ? null : this.badge.textContent);
    const scale = `${this.scale.from}|${this.scale.to}`;
    if (scale !== this.shownScale) {
      this.shownScale = scale;
      this.handlers.onScale?.(this.scale);
    }
  }
  /** A parte da escala à vista (com zoom, a janela; senão, `span` todo). */
  get visible() {
    return this.scale;
  }
  /**
   * Com zoom, a janela acompanha a agulha aos saltos: a régua fica parada e a agulha anda por cima
   * dela (para conferir o metrônomo com os compassos parados); perto do fim da janela, ou fora dela,
   * a janela pula. Parada, só pula quando a agulha muda de lugar (dá para olhar outro trecho).
   */
  keepInView(time, playing) {
    const moved = time !== this.keptTime;
    this.keptTime = time;
    if (!this.zoom || this.dragging || !playing && !moved) return;
    this.zoom.reveal(time);
  }
  /** A agulha (a cada quadro) e, se houver, a etiqueta junto dela (o acorde da vez). */
  follow(time, badge = null) {
    this.time = time;
    badge ??= this.needleText?.(time) ?? null;
    const { from, to } = this.scale;
    const out = time < from || time > to;
    if (this.needle.hidden !== out) this.needle.hidden = out;
    this.tags?.fill(time);
    const left = `${this.percent(time)}%`;
    if (this.needle.style.left !== left) {
      this.needle.style.left = left;
      this.badge.style.left = left;
      this.badge.classList.toggle("cby-ruler__badge--left", this.percent(time) > 85);
    }
    const hide = !badge || out;
    if (this.badge.hidden !== hide) this.badge.hidden = hide;
    if (badge && this.badge.textContent !== badge) this.badge.textContent = badge;
  }
  /** Se um arraste está marcando o trecho. */
  get dragging() {
    return (this.drag?.moved ?? false) || this.songs.dragging || this.borders.dragging;
  }
  // --- desenho
  /** A parte da escala à vista: a janela do zoom, ou `span` todo. */
  get scale() {
    return this.zoom ? this.zoom.view : this.view.span;
  }
  get length() {
    return this.scale.to - this.scale.from;
  }
  // --- a escala, a mesma para quem desenha junto (as células do Tempo, as etiquetas do player)
  /** Onde fica `time` na parte à vista, em % da largura; fora dela, além de 0 ou 100. */
  position(time) {
    const length = this.length;
    return length > 0 ? (time - this.scale.from) / length * 100 : 0;
  }
  /** O instante sob `clientX`, dentro da parte à vista. */
  timeAt(clientX) {
    const box = this.track.getBoundingClientRect();
    const span = this.scale;
    if (box.width <= 0) return span.from;
    return Math.min(Math.max(span.from, span.from + (clientX - box.left) / box.width * this.length), span.to);
  }
  /** Quantos px a régua dá a um segundo, no zoom de agora. */
  get pxPerSecond() {
    return (this.track.clientWidth || 1) / (this.length || 1);
  }
  /** A posição presa na régua (0 a 100): o que a régua mesma desenha. */
  percent(time) {
    return Math.min(100, Math.max(0, this.position(time)));
  }
  drawTicks() {
    const span = this.scale;
    const length = this.length;
    const width = this.track.clientWidth;
    const key = `${span.from}|${span.to}|${width}`;
    if (key === this.shownTicks || length <= 0 || width === 0) return;
    this.shownTicks = key;
    const step = TICK_STEPS.find((s) => s / length * width >= TICK_MIN_PX) ?? TICK_STEPS.at(-1);
    this.ticks.replaceChildren(...tickNodes(span.from, span.to, step, step / 5, (t) => this.percent(t)));
  }
  drawParts() {
    const key = this.view.parts.map((p) => `${p.label}:${p.from.toFixed(2)}-${p.to.toFixed(2)}`).join() + `|${this.scale.from}|${this.scale.to}`;
    this.tags?.draw(this.view.parts, (t) => this.position(t), this.scale);
    if (key === this.shownParts) return;
    this.shownParts = key;
    this.parts.replaceChildren(...this.view.parts.map((part) => {
      const node2 = el("span", "cby-ruler__part");
      node2.dataset.part = partKey(part.label);
      node2.style.left = `${this.percent(part.from)}%`;
      node2.style.width = `${this.percent(part.to) - this.percent(part.from)}%`;
      return node2;
    }));
  }
  /** As marcas e a folga apagada: refeitas só quando mudam. */
  drawLayers() {
    const { marks = [], strongMarks = [], dim = null } = this.view;
    const span = this.scale;
    const width = this.track.clientWidth;
    const key = JSON.stringify([marks.length, marks[0], marks.at(-1), strongMarks.length, dim, span, width]);
    if (key === this.shownLayers) return;
    this.shownLayers = key;
    const strong = new Set(strongMarks);
    const shown = marks.filter((t) => t >= span.from && t <= span.to);
    const crowded = width > 0 && shown.length * MARK_MIN_PX > width;
    this.marks.replaceChildren(...shown.filter((t) => !crowded || strong.has(t)).map((t) => {
      const node2 = el("span", strong.has(t) ? "cby-ruler__mark cby-ruler__mark--strong" : "cby-ruler__mark");
      node2.style.left = `${this.percent(t)}%`;
      return node2;
    }));
    this.dimBefore.hidden = !dim || dim.from <= span.from;
    this.dimAfter.hidden = !dim || dim.to >= span.to;
    if (dim) {
      this.dimBefore.style.left = "0";
      this.dimBefore.style.width = `${this.percent(dim.from)}%`;
      this.dimAfter.style.left = `${this.percent(dim.to)}%`;
      this.dimAfter.style.width = `${100 - this.percent(dim.to)}%`;
    }
  }
  /** A onda na escala da régua: refeita quando muda a escala, a largura ou a onda. */
  drawWave() {
    const { waves = [] } = this.view;
    const span = this.scale;
    const color = waves.length ? getComputedStyle(this.wave).color : "";
    const key = `${span.from}|${span.to}|${this.track.clientWidth}|${color}|${waves.map((w) => `${w.start}:${w.peaks.length}`).join()}`;
    if (key === this.shownWave) return;
    this.shownWave = key;
    this.wave.hidden = waves.length === 0;
    paintWave(this.wave, waves, span.from, span.to);
  }
  drawLoop(range) {
    this.loop.hidden = range === null;
    if (!range) return;
    this.loop.style.left = `${this.percent(range.from)}%`;
    this.loop.style.width = `${this.percent(range.to) - this.percent(range.from)}%`;
    this.loop.classList.toggle("cby-ruler__loop--cut-from", range.from < this.scale.from);
    this.loop.classList.toggle("cby-ruler__loop--cut-to", range.to > this.scale.to);
    this.loop.classList.toggle("cby-ruler__loop--on", this.loopOn || this.dragging);
    this.loop.classList.toggle("cby-ruler__loop--drag", this.dragging);
    this.loop.title = this.view.editable ? `${clockText(range.from)}–${clockText(range.to)}: duplo clique na régua apaga` : "";
  }
  /** A lupa em volta da ponta `time` (rulerlens.ts), centrada nela sem sair da régua. */
  drawLens(time, fine) {
    this.lens.show({
      time,
      bounds: this.view.span,
      range: this.drag?.range ?? null,
      waves: this.view.waves ?? [],
      fine,
      x: this.percent(time) / 100 * this.element.clientWidth,
      hostWidth: this.element.clientWidth,
      visibleSeconds: this.scale.to - this.scale.from
    });
  }
  // --- gestos
  down(event) {
    if (event.button !== 0 || this.length <= 0) return;
    if (this.borders.active && this.borders.down(event, this.track)) {
      this.track.setPointerCapture(event.pointerId);
      return;
    }
    if (this.songs.active && this.songs.down(event)) {
      this.track.setPointerCapture(event.pointerId);
      return;
    }
    const edge = this.view.editable && this.loopRange ? handleEdge(event.target) : null;
    const loop = this.loopRange;
    const time = edge && loop ? loop[edge] : this.timeAt(event.clientX);
    const anchor = edge && loop ? loop[edge === "from" ? "to" : "from"] : time;
    this.drag = { anchor, time, x: event.clientX, startX: event.clientX, moved: edge !== null, edge, range: edge ? loop : null };
    this.track.setPointerCapture(event.pointerId);
    if (edge) this.preview(event.ctrlKey);
    event.preventDefault();
  }
  move(event) {
    if (this.borders.pulling) return this.borders.move(event);
    if (this.borders.active && !this.drag) this.element.classList.toggle("cby-ruler--on-border", this.borders.over(event, this.track));
    if (this.songs.pulling) return this.songs.move(event);
    const drag = this.drag;
    if (!drag) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < DRAG_PX3) return;
    if (!this.view.editable) return;
    drag.moved = true;
    const width = this.track.clientWidth || 1;
    const { span } = this.view;
    drag.time = event.ctrlKey ? Math.min(Math.max(span.from, drag.time + (event.clientX - drag.x) / width * this.length / FINE_FACTOR), span.to) : this.timeAt(event.clientX);
    drag.x = event.clientX;
    drag.range = loopBetween(drag.anchor, drag.time, span);
    this.preview(event.ctrlKey);
  }
  preview(fine) {
    const drag = this.drag;
    this.element.classList.add("cby-ruler--dragging");
    this.drawLoop(drag.range);
    this.drawLens(drag.time, fine);
    this.handlers.onPreview?.(drag.range);
  }
  up(apply) {
    const drag = this.drag;
    this.drag = null;
    if (!drag) return;
    this.lens.hide();
    this.element.classList.remove("cby-ruler--dragging");
    if (!drag.moved) {
      if (apply && !(this.songs.active && this.songs.click(drag.anchor))) this.handlers.onSeek(drag.anchor);
      return;
    }
    this.handlers.onPreview?.(null);
    this.drawLoop(this.loopRange);
    if (apply && drag.range) this.handlers.onLoop?.(drag.range);
  }
  dblclick(event) {
    if (this.songs.active && this.songs.rename(event)) return;
    if (!this.view.editable || !this.loopRange || handleEdge(event.target)) return;
    this.handlers.onLoop?.(null);
  }
};
export {
  BREQUE,
  CHART_SCHEMA_VERSION,
  FINE_FACTOR,
  INSTRUMENTS,
  LENS_SECONDS,
  LIGHT_PER_SECOND,
  LinearView,
  LoopBadge,
  MARK_TYPES,
  NO_CHORD,
  NeedleFollow,
  OverviewBrowse,
  OverviewSelect,
  OverviewView,
  RangeOutline,
  ReadingSheet,
  ReadingStrip,
  RulerLayers,
  RulerLens,
  RulerZoom,
  TIME_SIGNATURES,
  TRACK_INSTRUMENTS,
  TimeRuler,
  beatKind,
  beatsInMeasure,
  beatsPerMeasure,
  bpmOfMeasures,
  chartOf,
  chordsFor,
  cleanModelBeats,
  clockText,
  compactLines,
  creditText,
  decodeFloats,
  decodeWave,
  distribute,
  doubtfulMeasures,
  downbeatIndex,
  emptyDocument,
  emptySong,
  encodeWave,
  exportFileName,
  exportedContent,
  fillTag,
  fitMeter,
  fitRange,
  foldRepeat,
  formOf,
  fullLines,
  gridOf,
  handleEdge,
  hasFixedMeter,
  icon,
  inLoop,
  irregularBeats,
  keepInside,
  lightWave,
  listText,
  loopBetween,
  loopLabel,
  loopMeasure,
  loopStep,
  measureCount,
  measureWidth,
  meterAt,
  nextExport,
  nextFreeMeasure,
  normalizeKey,
  paintWave,
  parseChart,
  parseForm,
  parseSong,
  partKey,
  partLoop,
  partSpans,
  partsFromSong,
  performersText,
  positionInGrid,
  rangeHandle,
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
