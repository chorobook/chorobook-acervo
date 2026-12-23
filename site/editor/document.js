// O documento de vídeo (o formato do acervo e da extensão) a partir do que está no editor.

import { emptyChart, parseChart } from '../vendor/chorobook.js';

/** Monta e valida o documento; lança erro com o motivo se algo não estiver no formato. */
export function chartDocument(videoId, title, timing) {
  const chart = { ...emptyChart(videoId, title, timing.timeSignature), beats: timing.beats, pickupBeats: timing.pickupBeats };
  return parseChart(chart);
}

export const documentFileName = (videoId) => `${videoId}.chart.json`;
