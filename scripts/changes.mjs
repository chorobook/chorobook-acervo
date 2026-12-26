// O que um envio muda em relação à transcrição publicada do mesmo vídeo, para quem modera.
// "Só dados" quer dizer que os tempos e as cifras continuam iguais: muda só título, compositores,
// quem toca, tom ou créditos. Aí não é preciso ouvir a música toda de novo.

/** Os dados de cada música, com o nome para a lista do que mudou. */
const SONG_DATA = [
  ['title', 'nome'],
  ['composers', 'compositores'],
  ['performers', 'quem toca'],
  ['arrangers', 'arranjo'],
  ['source', 'origem da transcrição'],
  ['key', 'tom'],
];
/** Campos da música que não são tempos nem cifras. `completed` são as etapas do editor. */
const NOT_MUSIC = new Set([...SONG_DATA.map(([field]) => field), 'completed']);

const text = (value) => {
  // Quem toca: { name, instrument? } como se lê.
  if (Array.isArray(value)) return value.length ? value.map((item) => (typeof item === 'object' && item ? (item.instrument ? `${item.name} (${item.instrument})` : item.name) : item)).join(', ') : '—';
  return value === undefined || value === null || value === '' ? '—' : String(value);
};
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Campos opcionais em que vazio é o mesmo que não ter: um lado pode vir lido (com []) e o outro não. */
const OPTIONAL_LISTS = new Set(['marks']);
const kept = ([field, value]) => !NOT_MUSIC.has(field) && !(OPTIONAL_LISTS.has(field) && Array.isArray(value) && value.length === 0);
/** A música sem os dados: só tempos, compassos, partes, acordes e marcas. */
const musicOf = (song) => JSON.stringify(Object.fromEntries(Object.entries(song).filter(kept)));

/**
 * O que mudou: { dataOnly, data: ["nome: "A | B" → "A"", …], music: ["Ingênuo", …] }. `music` lista as
 * músicas com tempos ou cifras diferentes (ou "o número de músicas"). null sem versão publicada.
 */
export function chartChanges(published, submitted) {
  if (!published) return null;
  const data = [];
  if (!same(published.transcriber, submitted.transcriber)) data.push(`quem transcreveu: ${text(published.transcriber)} → ${text(submitted.transcriber)}`);
  if (!same(published.revisers ?? [], submitted.revisers ?? [])) data.push(`correções: ${text(published.revisers ?? [])} → ${text(submitted.revisers ?? [])}`);
  const music = [];
  if (published.songs.length !== submitted.songs.length) music.push(`o número de músicas (${published.songs.length} → ${submitted.songs.length})`);
  const many = submitted.songs.length > 1;
  submitted.songs.forEach((song, i) => {
    const before = published.songs[i];
    if (!before) return;
    const prefix = many ? `${song.title || `música ${i + 1}`}, ` : '';
    for (const [field, name] of SONG_DATA) {
      if (!same(before[field], song[field])) data.push(`${prefix}${name}: ${text(before[field])} → ${text(song[field])}`);
    }
    if (musicOf(before) !== musicOf(song)) music.push(song.title || `música ${i + 1}`);
  });
  return { dataOnly: music.length === 0, data, music };
}

/** As linhas do que mudou, para o comentário e o PR. */
export function changesText(changes) {
  if (!changes) return ['Transcrição nova: não há versão publicada deste vídeo.'];
  const lines = [];
  if (changes.dataOnly) lines.push('**Só dados:** tempos e cifras iguais aos da versão publicada. Basta conferir os dados abaixo.');
  else lines.push(`**Tempos ou cifras mudaram** em: ${changes.music.join(', ')}. Ouça essas músicas no editor.`);
  if (changes.data.length) lines.push('', 'Dados que mudaram:', ...changes.data.map((line) => `- ${line}`));
  else if (changes.dataOnly) lines.push('', 'Nenhum dado mudou: o arquivo é igual ao publicado, a não ser pela versão.');
  return lines;
}
