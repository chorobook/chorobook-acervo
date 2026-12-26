// A transcrição do vídeo no acervo, se houver: o índice e os documentos são servidos pelo próprio site.

import { checkWaves, wavesFileName } from './waves.js';
import { parseChart } from '../vendor/chorobook.js';
import { withMarks } from './cifras.js';

/** Os envios ficam em branches envio/<nº da issue> (scripts/envio.mjs); daqui dá para lê-los de outra página. */
export const ENVIO_BASE = 'https://raw.githubusercontent.com/chorobook/chorobook-acervo';

/** As entradas do índice do acervo, uma por música. */
export async function loadAcervoIndex(fetchJson = defaultFetch) {
  const index = await fetchJson('index.json');
  return Array.isArray(index?.charts) ? index.charts : [];
}

/** A entrada do índice para o vídeo, ou null. */
export async function findInAcervo(videoId, fetchJson = defaultFetch) {
  const index = await fetchJson('index.json');
  return index?.charts?.find((entry) => entry.videoId === videoId) ?? null;
}

/**
 * O aviso ao continuar uma correção guardada neste computador. Se a versão publicada passou da que
 * a correção trouxe, os tempos e as cifras do rascunho podem estar atrás dos de lá (a extensão mostra
 * a publicada).
 */
export function resumeText(draftVersion, publishedVersion = draftVersion) {
  if (publishedVersion > draftVersion) {
    return `A versão publicada mudou desde que esta correção começou (era a ${draftVersion}, agora é a ${publishedVersion}): os tempos e as cifras daqui podem estar atrás dos de lá. Para recomeçar da versão publicada, use o botão Acervo.`;
  }
  return 'Continuando a correção guardada neste computador. Para recomeçar da versão publicada, use o botão Acervo.';
}

/** O documento do vídeo no acervo, validado. */
export async function loadFromAcervo(videoId, fetchJson = defaultFetch) {
  return parseChart(await fetchJson(`charts/${encodeURIComponent(videoId)}.chart.json`));
}

/**
 * As ondas do som publicadas para o vídeo (site/editor/waves.js), uma por música, ou null: o arquivo é
 * opcional (transcrições antigas não têm), e uma onda que não confere fica de fora.
 */
export async function loadWaves(videoId, songCount, { issue = null, fetchJson = defaultFetch } = {}) {
  const base = issue === null ? '' : `${ENVIO_BASE}/envio/${issue}/`;
  try {
    const { songs } = await fetchJson(`${base}charts/${encodeURIComponent(wavesFileName(videoId))}`);
    return checkWaves(songs, songCount).length === 0 ? songs : null;
  } catch {
    return null;
  }
}

/** O documento de um envio em moderação, validado. */
export async function loadEnvio(issue, videoId, fetchJson = defaultFetch) {
  return parseChart(await fetchJson(`${ENVIO_BASE}/envio/${issue}/charts/${encodeURIComponent(videoId)}.chart.json`));
}

/**
 * As músicas do documento como o editor guarda. `keepCompleted`: com as etapas que vieram nele (um
 * envio a avaliar, já completo); sem, tudo volta a ficar em edição (uma versão nova).
 */
export function songsFromDocument(document, { keepCompleted = false, waves = null } = {}) {
  return document.songs.map((song, index) => {
    const timing = timingOf(song);
    const { title, composers, performers, arrangers, source, tracks, key } = song;
    return {
      title,
      composers,
      performers,
      arrangers,
      source,
      tracks,
      key,
      range: { from: song.start, to: song.end },
      timeSignature: timing.timeSignature,
      timing,
      model: null,
      cifra: cifraOf(song),
      completed: keepCompleted ? [...song.completed] : [],
      // A onda publicada (leve), se houver; ao calcular de novo, vale a do cálculo.
      wave: waves?.[index] ?? null,
    };
  });
}

/** A parte de tempos de uma música do documento, como o editor guarda. */
export function timingOf(song) {
  const { timeSignature, meterChanges, freeMeasures, beats, pickupBeats } = song;
  return { timeSignature, meterChanges, freeMeasures, beats, pickupBeats };
}

/** As cifras de uma música do documento, ou null se ela não tem partes nem acordes. */
export function cifraOf({ parts, chords, endings = [], marks = [] }) {
  // O breque volta para entre os acordes, como o editor o guarda.
  return parts.length > 0 || chords.length > 0 || marks.length > 0 ? { parts, chords: withMarks(chords, marks), endings } : null;
}

async function defaultFetch(path) {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}
