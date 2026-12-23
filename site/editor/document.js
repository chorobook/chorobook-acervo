// O documento de vídeo (o formato do acervo e da extensão) a partir do que está no editor.

import { emptyDocument, emptySong, parseChart } from '../vendor/chorobook.js';

/**
 * Monta e valida o documento com as músicas do editor ({ title, range, timing }, em ordem); lança
 * erro com o motivo se algo não estiver no formato.
 */
export function chartDocument(videoId, songs) {
  const toSong = ({ title, range, timing }) => ({
    ...emptySong(title, timing.timeSignature),
    start: range.from,
    end: range.to,
    meterChanges: timing.meterChanges ?? [],
    freeMeasures: timing.freeMeasures ?? [],
    beats: timing.beats,
    pickupBeats: timing.pickupBeats,
  });
  return parseChart({ ...emptyDocument(videoId), songs: songs.map(toSong) });
}

export const documentFileName = (videoId) => `${videoId}.chart.json`;
