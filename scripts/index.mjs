// Monta o índice lido pela extensão e pela página: uma entrada por música.
// A versão continua 1: as entradas só ganharam campos, e a extensão lê apenas videoId e revision.

export const INDEX_SCHEMA_VERSION = 1;

/** @param history revisão e data por nome de arquivo (veja history.mjs) */
export function buildIndex(entries, history) {
  const charts = entries.flatMap(({ name, document }) => {
    const publication = history.get(name);
    if (!publication) throw new Error(`charts/${name} ainda não está num commit.`);
    const { videoId, transcriber, revisers } = document;
    return document.songs.map(({ title, composers, artist, key, timeSignature, start }, song) => ({
      videoId,
      song,
      start,
      title,
      composers,
      artist,
      key,
      transcriber,
      revisers,
      timeSignature,
      ...publication,
    }));
  });
  charts.sort((a, b) => a.title.localeCompare(b.title, 'pt') || a.videoId.localeCompare(b.videoId) || a.song - b.song);
  return { schemaVersion: INDEX_SCHEMA_VERSION, charts };
}
