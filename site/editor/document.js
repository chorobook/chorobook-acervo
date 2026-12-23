// O documento de vídeo (o formato do acervo e da extensão) a partir do que está no editor.

import { emptyDocument, emptySong, parseChart } from '../vendor/chorobook.js';

/**
 * Monta e valida o documento de um vídeo com uma música; lança erro com o motivo se algo não
 * estiver no formato.
 */
export function chartDocument(videoId, { title, range, timing }) {
  const song = {
    ...emptySong(title, timing.timeSignature),
    start: range.from,
    end: range.to,
    beats: timing.beats,
    pickupBeats: timing.pickupBeats,
  };
  return parseChart({ ...emptyDocument(videoId), songs: [song] });
}

export const documentFileName = (videoId) => `${videoId}.chart.json`;
