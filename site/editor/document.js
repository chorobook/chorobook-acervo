// O documento de vídeo (o formato do acervo e da extensão) a partir do que está no editor.

import { emptyDocument, emptySong, parseChart } from '../vendor/chorobook.js';

/** As etapas que o formato conhece, na ordem dele. */
const STAGES = ['tempo', 'chart', 'review'];

/**
 * Monta e valida o documento com as músicas do editor ({ title, composers, performers, key, range,
 * timing, cifra, completed }, em ordem; `cifra` opcional), quem transcreveu, a versão e quem corrigiu;
 * lança erro com o motivo se algo não estiver no formato. O arranjo, a origem e as linhas de
 * instrumentos, que o editor ainda não edita, passam como vieram (de uma transcrição corrigida).
 */
export function chartDocument(videoId, songs, transcriber = '', version = 0, revisers = []) {
  const toSong = ({ title, composers = [], performers = [], arrangers = [], source = '', tracks = [], key = '', range, timing, cifra, completed = [] }) => ({
    ...emptySong(title, timing.timeSignature),
    composers,
    performers,
    arrangers,
    source,
    tracks,
    key,
    start: range.from,
    end: range.to,
    meterChanges: timing.meterChanges ?? [],
    freeMeasures: timing.freeMeasures ?? [],
    beats: timing.beats,
    pickupBeats: timing.pickupBeats,
    ...(cifra && { parts: cifra.parts, chords: cifra.chords, endings: cifra.endings }),
    completed: STAGES.filter((stage) => completed.includes(stage)),
  });
  return parseChart({ ...emptyDocument(videoId), transcriber, revisers, version, songs: songs.map(toSong) });
}

export const documentFileName = (videoId) => `${videoId}.chart.json`;
