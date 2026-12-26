// As músicas de um vídeo no editor: em ordem, sem se sobrepor, cada uma com o seu trecho.
// Sem DOM, para ter testes. Uma música é { title, range: { from, to } | null, ... }.

/** Menor trecho aceito para uma música (segundos). */
export const MIN_SONG_SECONDS = 5;

/** O nome para mostrar: o título ou "Música N". */
export const songName = (songs, index) => songs[index]?.title || `Música ${index + 1}`;

/** Os espaços do vídeo sem música, em ordem. */
export function gapsOf(songs, duration) {
  const gaps = [];
  let start = 0;
  for (const { range } of songs) {
    if (!range) continue;
    if (range.from > start) gaps.push({ from: start, to: range.from });
    start = Math.max(start, range.to);
  }
  if (duration > start) gaps.push({ from: start, to: duration });
  return gaps;
}

/**
 * Trecho para uma música nova (o botão "+ Nova música"). Com a agulha em `at`: num espaço livre, de
 * onde ela está até a música seguinte (a agulha marca o começo; perto demais do fim, o espaço todo);
 * dentro de uma música, o primeiro espaço depois dela. Sem `at`, ou sem espaço depois: o espaço
 * depois da última, se couber; senão, o maior. Null se nenhum cabe.
 */
export function newSongRange(songs, duration, at = null) {
  const gaps = gapsOf(songs, duration).filter((gap) => gap.to - gap.from >= MIN_SONG_SECONDS);
  if (gaps.length === 0) return null;
  if (at !== null) {
    const here = gaps.find((gap) => at >= gap.from && at < gap.to);
    if (here) return here.to - at >= MIN_SONG_SECONDS ? { from: at, to: here.to } : here;
    const after = gaps.find((gap) => gap.from >= at);
    if (after) return after;
  }
  const last = gaps.at(-1);
  if (last.to === duration) return last;
  return gaps.reduce((best, gap) => (gap.to - gap.from > best.to - best.from ? gap : best));
}

/** Até onde o trecho da música pode ir: do fim da anterior ao começo da seguinte. */
export function limitsOf(songs, index, duration) {
  const previous = songs.slice(0, index).findLast((song) => song.range);
  const next = songs.slice(index + 1).find((song) => song.range);
  return { min: previous?.range.to ?? 0, max: next?.range.from ?? duration };
}

/** O trecho cabe entre as vizinhas e tem o tamanho mínimo. */
export function fitsBetween(songs, index, range, duration) {
  const { min, max } = limitsOf(songs, index, duration);
  return range.from >= min && range.to <= max && range.to - range.from >= MIN_SONG_SECONDS;
}

/** Põe a música no lugar dela pela ordem de início; devolve as músicas e o índice dela. */
export function insertSong(songs, song) {
  const index = songs.findIndex((other) => other.range && other.range.from > song.range.from);
  const at = index < 0 ? songs.length : index;
  return { songs: [...songs.slice(0, at), song, ...songs.slice(at)], index: at };
}

/** A música em que o instante cai, ou -1 entre músicas. */
export function songIndexAt(songs, time) {
  return songs.findIndex(({ range }) => range && time >= range.from && time < range.to);
}
