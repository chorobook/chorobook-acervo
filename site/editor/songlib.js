// Cifras usadas antes (formato song), guardadas no navegador para escolher de novo sem procurar o
// arquivo: a mais recente primeiro, uma por título.

import { parseSong } from '../vendor/chorobook.js';

const KEY = 'chorobook-editor:cifras';
const MAX_SONGS = 12;

export function recentSongs(storage) {
  let stored;
  try {
    stored = JSON.parse(storage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((song) => {
    try {
      return [parseSong(song)];
    } catch {
      return [];
    }
  });
}

/** Guarda a cifra no topo da lista e devolve a lista nova. */
export function rememberSong(storage, song) {
  const songs = [song, ...recentSongs(storage).filter((other) => other.title !== song.title)].slice(0, MAX_SONGS);
  try {
    storage.setItem(KEY, JSON.stringify(songs));
  } catch {
    // Sem espaço: a lista só não cresce.
  }
  return songs;
}

/** "A A B A" ou "A B C Final": as partes da cifra na ordem. */
export const formOf = (song) => song.parts.map((part) => part.label).join(' ');
