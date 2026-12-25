// "Em moderação": os envios que esperam a moderação (moderacao.json, gerado na publicação a partir
// das issues de envio). A lista do acervo e o editor usam para avisar que um vídeo já tem um envio
// a caminho, e duas pessoas não transcreverem o mesmo vídeo. Sem DOM, para ter testes.

export const ISSUES_URL = 'https://github.com/chorobook/chorobook-acervo/issues/';

/** Os envios esperando moderação ([{ videoId, issue, title, correction, openedAt }]); [] se falhar. */
export async function loadModeration(fetcher = fetch, url = 'moderacao.json') {
  try {
    const response = await fetcher(url, { cache: 'no-cache' });
    if (!response.ok) return [];
    const data = await response.json();
    return data?.schemaVersion === 1 && Array.isArray(data.pending) ? data.pending : [];
  } catch {
    return [];
  }
}

/** Os envios do vídeo, sem o que está sendo avaliado agora (`except`, o nº do envio aberto no editor). */
export const pendingFor = (pending, videoId, except = null) => pending.filter((item) => item.videoId === videoId && item.issue !== except);

/** "25/12/2026", da data da issue ("2026-12-25"). */
export const dateText = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : '');

/** O aviso do editor ao abrir um vídeo que já tem envio esperando moderação; '' se não tem. */
export function pendingNote(entries) {
  if (entries.length === 0) return '';
  const [first] = entries;
  const what = first.correction ? 'uma correção' : 'uma transcrição';
  const when = dateText(first.openedAt);
  const more = entries.length > 1 ? ` (e mais ${entries.length - 1})` : '';
  return `Este vídeo já tem ${what} esperando moderação: envio nº ${first.issue}${when ? `, de ${when}` : ''}${more}. Veja antes de começar, para não transcrever em dobro.`;
}
