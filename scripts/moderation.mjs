// Os envios esperando moderação, para o site marcar "em moderação" (moderacao.json): as issues
// abertas com o rótulo "envio" (o formulário "Enviar transcrição"). O vídeo sai do texto que o
// editor põe nas Observações ("Vídeo: https://www.youtube.com/watch?v=…") ou do nome do arquivo
// anexado. Vai só o necessário para o aviso: o vídeo, o número, o título e a data; nada de quem enviou.
import { LABEL } from './envio.mjs';

export const MODERATION_FILE = 'moderacao.json';
const VIDEO_ID = '[A-Za-z0-9_-]{11}';
const FROM_LINK = new RegExp(`youtube\\.com/watch\\?v=(${VIDEO_ID})`);
const FROM_FILE = new RegExp(`\\.(${VIDEO_ID})(?:\\.v\\d+)?\\.chart\\.json`);
/** O título da issue vem de quem envia: só o começo, sem o prefixo do formulário. */
const MAX_TITLE = 120;

/** O id do vídeo de um envio, ou null se o texto não traz nenhum. */
export function videoIdOf(body) {
  const text = String(body ?? '');
  return text.match(FROM_LINK)?.[1] ?? text.match(FROM_FILE)?.[1] ?? null;
}

/** As issues (da API do GitHub) viram a lista do moderacao.json, da mais antiga para a mais nova. */
export function pendingFromIssues(issues) {
  return issues
    .filter((issue) => !issue.pull_request && issue.state === 'open')
    .map((issue) => {
      const videoId = videoIdOf(issue.body);
      if (!videoId) return null;
      const title = String(issue.title ?? '').trim();
      const correction = /^corre[çc][ãa]o\s*:/i.test(title);
      const name = title.replace(/^(transcri[çc][ãa]o|corre[çc][ãa]o)\s*:\s*/i, '').slice(0, MAX_TITLE);
      return { videoId, issue: issue.number, title: name, correction, openedAt: String(issue.created_at ?? '').slice(0, 10) };
    })
    .filter(Boolean)
    .sort((a, b) => a.issue - b.issue);
}

/**
 * Busca as issues abertas de envio pela API (com o token do workflow). Sem token, ou se a API
 * falhar, devolve null: o build segue com a lista vazia, e o site só não mostra a marca.
 */
export async function fetchPending({ repository = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN } = {}) {
  if (!token || !repository) return null;
  const issues = [];
  try {
    for (let page = 1; page <= 10; page++) {
      const response = await fetch(`https://api.github.com/repos/${repository}/issues?state=open&labels=${encodeURIComponent(LABEL)}&per_page=100&page=${page}`, {
        headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const batch = await response.json();
      issues.push(...batch);
      if (batch.length < 100) break;
    }
  } catch (error) {
    console.warn(`${MODERATION_FILE}: não consegui ler as issues (${error.message}); segue vazio.`);
    return null;
  }
  return pendingFromIssues(issues);
}
