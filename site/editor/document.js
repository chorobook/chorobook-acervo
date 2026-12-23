// O documento de vídeo (o formato do acervo e da extensão) a partir do que está no editor.

import { emptyDocument, emptySong, parseChart } from '../vendor/chorobook.js';

/**
 * Monta e valida o documento com as músicas do editor ({ title, artist, key, range, timing, cifra },
 * em ordem; `cifra` opcional) e quem transcreveu; lança erro com o motivo se algo não estiver no
 * formato.
 */
export function chartDocument(videoId, songs, transcriber = '') {
  const toSong = ({ title, artist = '', key = '', range, timing, cifra }) => ({
    ...emptySong(title, timing.timeSignature),
    artist,
    key,
    start: range.from,
    end: range.to,
    meterChanges: timing.meterChanges ?? [],
    freeMeasures: timing.freeMeasures ?? [],
    beats: timing.beats,
    pickupBeats: timing.pickupBeats,
    ...(cifra && { parts: cifra.parts, chords: cifra.chords, endings: cifra.endings }),
  });
  return parseChart({ ...emptyDocument(videoId), transcriber, songs: songs.map(toSong) });
}

export const documentFileName = (videoId) => `${videoId}.chart.json`;
