// Rascunhos num arquivo, para levar a outro computador ou navegador (ou guardar uma cópia): o
// rascunho fica no localStorage, que some ao limpar os dados do site. O arquivo leva o rascunho de
// cada vídeo como está guardado e, se houver, o registro do último envio (para a versão seguir).
// Abrir o arquivo traz o que for mais novo que o daqui; o mais novo daqui fica.

import { DRAFT_PREFIX, listDrafts, loadDraft } from './draft.js';
import { EXPORT_PREFIX, lastExport } from './send.js';

export const FILE_KIND = 'chorobook-rascunhos';
const FILE_VERSION = 1;
const VIDEO_ID = /^[\w-]{11}$/;

const parse = (text) => {
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
};
/** Um armazenamento de um item só, para conferir um rascunho com o loadDraft sem gravar. */
const single = (key, value) => ({ getItem: (asked) => (asked === key ? value : null) });
const slug = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * O arquivo com os rascunhos deste navegador ({ fileName, content }), ou null se não houver nenhum.
 * `videoId`: só o daquele vídeo. Os de envios em avaliação ficam de fora.
 */
export function draftsFile(storage, { videoId = null, now = new Date() } = {}) {
  const drafts = listDrafts(storage).filter((draft) => !videoId || draft.videoId === videoId);
  if (drafts.length === 0) return null;
  const entries = drafts.map((draft) => {
    const entry = { videoId: draft.videoId, draft: parse(storage.getItem(DRAFT_PREFIX + draft.videoId)) };
    const sent = lastExport(storage, draft.videoId);
    return sent ? { ...entry, export: sent } : entry;
  });
  const day = now.toISOString().slice(0, 10);
  const one = drafts.length === 1 ? drafts[0] : null;
  const name = one ? `rascunho-${slug(one.songs[0]?.title) || 'video'}.${one.videoId}` : `rascunhos-chorobook-${day}`;
  return {
    fileName: `${name}.json`,
    content: `${JSON.stringify({ kind: FILE_KIND, version: FILE_VERSION, savedAt: now.toISOString(), drafts: entries })}\n`,
  };
}

/**
 * Traz os rascunhos de um arquivo para este navegador. Devolve { added, updated, kept, invalid }
 * (listas de videoId) ou lança erro se o arquivo não é de rascunhos. `kept`: o daqui era igual ou
 * mais novo e ficou.
 */
export function importDrafts(storage, text) {
  const file = parse(text);
  if (file?.kind !== FILE_KIND || !Array.isArray(file.drafts)) throw new Error('Este arquivo não é de rascunhos do editor (é o que o "Baixar os rascunhos" gera).');
  if (file.version !== FILE_VERSION) throw new Error('Este arquivo de rascunhos é de outra versão do editor: atualize a página e tente de novo.');
  const result = { added: [], updated: [], kept: [], invalid: [] };
  for (const entry of file.drafts) {
    const videoId = String(entry?.videoId ?? '');
    const raw = JSON.stringify(entry?.draft ?? null);
    const incoming = VIDEO_ID.test(videoId) ? loadDraft(single(DRAFT_PREFIX + videoId, raw), videoId) : null;
    if (!incoming) {
      result.invalid.push(videoId || '?');
      continue;
    }
    const here = loadDraft(storage, videoId);
    if (here && String(here.savedAt) >= String(incoming.savedAt)) {
      result.kept.push(videoId);
    } else {
      storage.setItem(DRAFT_PREFIX + videoId, raw);
      result[here ? 'updated' : 'added'].push(videoId);
    }
    // O registro do envio só avança: um envio mais novo daqui não volta atrás.
    const sent = entry.export;
    const sentHere = lastExport(storage, videoId);
    if (Number.isInteger(sent?.version) && typeof sent.content === 'string' && (!sentHere || sent.version > sentHere.version)) {
      storage.setItem(EXPORT_PREFIX + videoId, JSON.stringify(sent));
    }
  }
  return result;
}

/** A frase do resultado: "2 rascunhos trazidos; 1 já estava mais novo aqui." */
export function importText({ added, updated, kept, invalid }) {
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const brought = added.length + updated.length;
  const parts = [brought ? `${count(brought, 'rascunho trazido', 'rascunhos trazidos')}` : 'Nenhum rascunho trazido'];
  if (kept.length) parts.push(`${count(kept.length, 'já estava igual ou mais novo aqui e ficou', 'já estavam iguais ou mais novos aqui e ficaram')}`);
  if (invalid.length) parts.push(`${count(invalid.length, 'não deu para ler', 'não deram para ler')}`);
  return `${parts.join('; ')}.`;
}
