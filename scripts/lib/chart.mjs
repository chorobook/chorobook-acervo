// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// Gerado pela extensão (npm run acervo:schema). Não edite à mão.

// src/schema/song.ts
var SchemaError = class extends Error {
};
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// src/schema/chart.ts
var CHART_SCHEMA_VERSION = 3;
var STAGES = ["tempo", "chart", "review"];
var NO_CHORD = "N.C.";
var MARK_TYPES = ["breque"];
var TRACK_INSTRUMENTS = { guitar_7: 7, guitar_6: 6, cavaquinho: 4 };
function meterAt(song, measure) {
  let meter = song.timeSignature;
  for (const change of song.meterChanges) if (change.measure <= measure) meter = change.timeSignature;
  return meter;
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
var WORK_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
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
  const songs = songsData.map((song, i) => parseSong(song, songsData.length > 1 ? `Música ${i + 1}: ` : ""));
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
function listText(list) {
  return list.length < 2 ? list[0] ?? "" : `${list.slice(0, -1).join(", ")} e ${list.at(-1)}`;
}
function performersText(performers) {
  return listText(performers.map(({ name, instrument }) => instrument ? `${name} (${instrument})` : name));
}
function artistText({ ensemble = "", performers }) {
  const musicians = performersText(performers);
  return ensemble && musicians ? `${ensemble}, com ${musicians}` : ensemble || musicians;
}
function creditText({ transcriber, revisers }) {
  const names = listText;
  const parts = [transcriber ? `transcrição de ${transcriber}` : "", revisers.length ? `${revisers.length > 1 ? "correções" : "correção"} de ${names(revisers)}` : ""];
  return parts.filter(Boolean).join(" · ");
}
function parseSong(data, where) {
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
  const work = data.work ?? "";
  if (typeof work !== "string" || work !== "" && !WORK_ID.test(work)) {
    return fail('"work" deve ser o id de uma obra do acervo, como "cochichando" (letras minúsculas, números e hífens).');
  }
  const ensemble = data.ensemble ?? "";
  if (typeof ensemble !== "string") return fail('"ensemble" deve ser o nome do conjunto, em texto.');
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
    work,
    composers,
    ensemble: ensemble.trim(),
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
function measureCount(grid) {
  if (grid.beats.length <= grid.pickupBeats) return 0;
  return measureOfBeat(grid.beats.length - 1, grid).measure + 1;
}
export {
  CHART_SCHEMA_VERSION,
  NO_CHORD,
  artistText,
  beatsPerMeasure,
  creditText,
  gridOf,
  listText,
  measureCount,
  meterAt,
  parseChart,
  performersText
};
