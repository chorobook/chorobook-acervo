// Compositores novos: quem não acha o compositor na lista do acervo escreve o nome (ele entra como
// foi escrito) e cadastra ali mesmo, com as outras grafias e um link de referência. O cadastro vai
// nas Observações do envio, num bloco que a automação lê para pôr o nome em compositores.json no PR;
// quem modera confere antes do merge. Sem DOM, para ter testes.

import { normalizeName, resolveName } from './composers.js';

const HEADING = 'Compositores novos (cadastro para a lista do acervo):';
const LINE = /^- Nome: (.+?)(?: \| Outras grafias: (.+?))?(?: \| Referência: (\S+))?\s*$/;
/** Um link de referência: só http(s), e sem espaço. */
const URL_LIKE = /^https?:\/\/\S+$/;
const MAX_NAME = 80;

/** Os compositores das músicas que não estão na lista (nem por um apelido), na ordem em que aparecem. */
export function unlistedNames(songs, catalog) {
  if (catalog.names.length === 0) return [];
  const names = songs.flatMap((song) => song.composers ?? []);
  return [...new Set(names)].filter((name) => !resolveName(catalog, name).name);
}

/** "A; B, C" → ['A', 'B', 'C'], sem repetir e sem o próprio nome. */
export function aliasesOf(text, name = '') {
  const key = normalizeName(name);
  const seen = new Set();
  return String(text ?? '')
    .split(/[;,]/)
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter((part) => {
      const partKey = normalizeName(part);
      if (!partKey || partKey === key || seen.has(partKey)) return false;
      seen.add(partKey);
      return true;
    });
}

/** O link, se parece um endereço; '' se não. */
export const linkOf = (text) => (URL_LIKE.test(String(text ?? '').trim()) ? String(text).trim() : '');

/**
 * O cadastro de cada nome novo ({ name, aliases, link }), com o que foi escrito no rascunho
 * (`records`: nome → { aliases: texto, link: texto }).
 */
export function proposalsFor(names, records = {}) {
  return names.map((name) => ({ name, aliases: aliasesOf(records[name]?.aliases, name), link: linkOf(records[name]?.link) }));
}

/** O bloco das Observações do envio; '' sem nomes novos. Cada linha tem a forma que parseProposals lê. */
export function proposalsText(proposals) {
  if (proposals.length === 0) return '';
  const line = ({ name, aliases, link }) =>
    [`- Nome: ${name}`, aliases.length ? `Outras grafias: ${aliases.join('; ')}` : null, link ? `Referência: ${link}` : null].filter(Boolean).join(' | ');
  return [HEADING, ...proposals.map(line)].join('\n');
}

/** Os cadastros do texto da issue (o bloco de proposalsText), sem repetir nomes. */
export function parseProposals(body) {
  const lines = String(body ?? '').split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === HEADING);
  if (start < 0) return [];
  const found = [];
  for (const line of lines.slice(start + 1)) {
    const match = line.trim().match(LINE);
    if (!match) break;
    const name = match[1].trim().replace(/\s+/g, ' ').slice(0, MAX_NAME);
    if (!normalizeName(name) || found.some((item) => normalizeName(item.name) === normalizeName(name))) continue;
    found.push({ name, aliases: aliasesOf(match[2], name), link: linkOf(match[3]) });
  }
  return found;
}
