// Gerado pela extensão (npm run acervo:schema). Não edite à mão.

// src/chart/grid.ts
function measureCount(grid) {
  const afterPickup = grid.beats.length - grid.pickupBeats;
  return afterPickup > 0 ? Math.ceil(afterPickup / grid.beatsPerMeasure) : 0;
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
export {
  beatsPerMeasure,
  measureCount,
  parseChart
};
