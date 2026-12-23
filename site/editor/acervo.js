// A transcrição do vídeo no acervo, se houver: o índice e os documentos são servidos pelo próprio site.

import { parseChart } from '../vendor/chorobook.js';

/** A entrada do índice para o vídeo, ou null. */
export async function findInAcervo(videoId, fetchJson = defaultFetch) {
  const index = await fetchJson('index.json');
  return index?.charts?.find((entry) => entry.videoId === videoId) ?? null;
}

/** O documento do vídeo no acervo, validado. */
export async function loadFromAcervo(videoId, fetchJson = defaultFetch) {
  return parseChart(await fetchJson(`charts/${encodeURIComponent(videoId)}.chart.json`));
}

/** A parte de tempos de uma música do documento, como o editor guarda. */
export function timingOf(song) {
  const { timeSignature, meterChanges, freeMeasures, beats, pickupBeats } = song;
  return { timeSignature, meterChanges, freeMeasures, beats, pickupBeats };
}

async function defaultFetch(path) {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}
