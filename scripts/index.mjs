// Monta o índice lido pela extensão e pela página.

export const INDEX_SCHEMA_VERSION = 1;

/** @param history revisão e data por nome de arquivo (veja history.mjs) */
export function buildIndex(entries, history) {
  const charts = entries.map(({ name, chart }) => {
    const publication = history.get(name);
    if (!publication) throw new Error(`charts/${name} ainda não está num commit.`);
    const { videoId, title, artist, key, transcriber, timeSignature } = chart;
    return { videoId, title, artist, key, transcriber, timeSignature, ...publication };
  });
  charts.sort((a, b) => a.title.localeCompare(b.title, 'pt') || a.videoId.localeCompare(b.videoId));
  return { schemaVersion: INDEX_SCHEMA_VERSION, charts };
}
