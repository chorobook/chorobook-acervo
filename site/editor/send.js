// Envio ao acervo. A página não manda nada sozinha: ela baixa o arquivo do documento e abre o
// formulário "Enviar transcrição" do GitHub já preenchido, onde a pessoa arrasta o arquivo. A versão
// e o nome do arquivo seguem a exportação da extensão: o editor lembra a última de cada vídeo, e
// um envio depois de uma mudança vira uma nova versão.

import { exportedContent, exportFileName, nextExport, performersText } from '../vendor/chorobook.js';
import { chartDocument } from './document.js';

export const EXPORT_PREFIX = 'chorobook-editor-export:';
const PREFIX = EXPORT_PREFIX;
export const ISSUE_URL = 'https://github.com/chorobook/chorobook-acervo/issues/new';
const ISSUE_TEMPLATE = 'transcricao.yml';

/** A última exportação do vídeo ({ version, date, content }), ou null. */
export function lastExport(storage, videoId) {
  try {
    const record = JSON.parse(storage.getItem(PREFIX + videoId) ?? 'null');
    return Number.isInteger(record?.version) && typeof record.content === 'string' ? record : null;
  } catch {
    return null;
  }
}

/**
 * As exportações lembradas neste navegador ({ videoId, version, date, document }), sem as de envios
 * em avaliação. É o que já saiu daqui para o acervo.
 */
export function listExports(storage) {
  const exports = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(PREFIX) || key.includes('@')) continue;
    const videoId = key.slice(PREFIX.length);
    const record = lastExport(storage, videoId);
    if (!record) continue;
    try {
      exports.push({ videoId, version: record.version, date: record.date, document: JSON.parse(record.content) });
    } catch {
      // Conteúdo estragado: fica de fora.
    }
  }
  return exports;
}

export function rememberExport(storage, videoId, record) {
  try {
    storage.setItem(PREFIX + videoId, JSON.stringify(record));
  } catch {
    // Sem armazenamento: o próximo envio só não vai saber que este aconteceu.
  }
}

/**
 * O que enviar: o documento com a versão nova, o nome do arquivo, se é igual ao último enviado
 * (`unchanged`) e o registro a lembrar depois de baixar. Lança erro se o documento não valida.
 */
export function prepareSend({ videoId, songs, transcriber, acervoVersion, revisers = [] }, last, now = new Date()) {
  const draft = chartDocument(videoId, songs, transcriber, acervoVersion, revisers);
  const { version, unchanged } = nextExport(draft, last);
  const document = { ...draft, version };
  return {
    document,
    fileName: exportFileName(document),
    unchanged,
    record: { version, date: now.toISOString(), content: exportedContent(document) },
  };
}

/** "Ingênuo, Conjunto Época de Ouro" por música, como o campo "Música e artista" do formulário pede. */
const songLabel = ({ title, performers = [] }) => [title, performersText(performers)].filter(Boolean).join(', ');

/** O formulário do GitHub com o título, a música e as observações preenchidos. */
export function issueUrl(document, { notes = '', correction = false } = {}) {
  const songs = document.songs.map(songLabel).join('; ');
  const about = [
    correction ? 'Correção de uma transcrição que já está no acervo.' : null,
    `Vídeo: https://www.youtube.com/watch?v=${document.videoId}`,
    `Versão ${document.version}, enviada pelo editor do acervo.`,
  ].filter(Boolean);
  const params = new URLSearchParams({
    template: ISSUE_TEMPLATE,
    title: `${correction ? 'Correção' : 'Transcrição'}: ${songs}`,
    musica: songs,
    notas: [notes.trim(), about.join('\n')].filter(Boolean).join('\n\n'),
  });
  return `${ISSUE_URL}?${params}`;
}
