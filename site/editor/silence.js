// As músicas de um vídeo sugeridas pela onda do som (a do vídeo inteiro, ouvida só para isso): os
// silêncios separam as músicas. Aplauso e fala não são silêncio: entre duas músicas aplaudidas, a
// sugestão pode juntar as duas, e quem marca separa na faixa.

/** Janelas de meio segundo: o mais alto de cada uma. */
const WINDOW_SECONDS = 0.5;
/** Silêncio: abaixo desta fração do volume típico (a mediana das janelas com som)… */
const QUIET_SHARE = 0.15;
/** …e nunca acima disto (de 0 a 1), para um vídeo quase todo baixo não virar todo silêncio. */
const QUIET_CEILING = 0.12;
/** …e nunca abaixo disto: o chiado de fundo de uma gravação calada é silêncio. */
const QUIET_FLOOR = 0.03;
/** Quanto silêncio separa duas músicas (s). */
const MIN_GAP_SECONDS = 2;
/** Menos que isso com som não é música (uma fala curta, uma afinação). */
const MIN_SONG_SECONDS = 40;

/** O volume (0 a 1) de cada janela de meio segundo, a partir de `wave.start`. */
export function loudness(wave) {
  const slices = wave.peaks.length / 2;
  const perWindow = Math.max(1, Math.round(wave.perSecond * WINDOW_SECONDS));
  const windows = [];
  for (let first = 0; first < slices; first += perWindow) {
    let loudest = 0;
    for (let i = first; i < Math.min(slices, first + perWindow); i++) {
      loudest = Math.max(loudest, (wave.peaks[2 * i + 1] - wave.peaks[2 * i]) / 254);
    }
    windows.push(loudest);
  }
  return windows;
}

/**
 * Os trechos com som separados por silêncios de pelo menos MIN_GAP_SECONDS, sem os curtos demais:
 * [{ from, to }] em segundos do vídeo, em ordem, dentro de [0, duration].
 */
export function suggestRanges(wave, duration) {
  const windows = loudness(wave);
  if (windows.length === 0) return [];
  const sorted = windows.filter((v) => v > 0).sort((a, b) => a - b);
  const typical = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  const quiet = Math.max(QUIET_FLOOR, Math.min(QUIET_CEILING, typical * QUIET_SHARE));
  const timeOf = (index) => Math.min(duration, Math.max(0, wave.start + index * WINDOW_SECONDS));
  const gapWindows = Math.ceil(MIN_GAP_SECONDS / WINDOW_SECONDS);
  const ranges = [];
  let start = null;
  let silent = 0;
  windows.forEach((value, index) => {
    if (value > quiet) {
      if (start === null) start = index;
      silent = 0;
      return;
    }
    silent++;
    if (start !== null && silent === gapWindows) {
      ranges.push({ from: timeOf(start), to: timeOf(index - gapWindows + 1) });
      start = null;
    }
  });
  if (start !== null) ranges.push({ from: timeOf(start), to: timeOf(windows.length - silent) });
  return ranges.filter((range) => range.to - range.from >= MIN_SONG_SECONDS);
}
