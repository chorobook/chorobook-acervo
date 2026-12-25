// O nome da música a partir do título do vídeo. O título costuma vir com mais coisa ("Ingênuo |
// Pixinguinha", "Conjunto X - Ingênuo (Pixinguinha e Benedito Lacerda) ao vivo"): aqui ele é
// partido nos separadores, os pedaços são conferidos na lista de compositores e obras, e sobra o
// nome da música, com os compositores quando a lista os conhece. Sem DOM, para ter testes.

import { normalizeName } from './composers.js';

/** O nome da música não passa disto (letras); o campo também limita. */
export const MAX_TITLE = 80;

/** Separadores comuns em títulos de vídeo: barra, travessões, pontos, enfeites (✸ ★ ♪), e o hífen entre espaços. */
const SEPARATORS = /\s*[|–—•·/✸✶✦★☆♪♫♬]\s*|\s+-\s+|\s*:\s+/;
/** Pedaços que não dizem nada da música. */
const NOISE = /^(ao vivo|live|clipe|clip|v[ií]deo oficial|official( music)? video|oficial|hd|4k|full hd|cover|choro|samba|instrumental|ensaio|roda de choro|\d{4})$/i;

/** O texto entre parênteses e colchetes vira pedaço à parte. */
function pieces(text) {
  const inner = [];
  const outer = text.replace(/[([]([^)\]]*)[)\]]/g, (_, content) => {
    inner.push(content);
    return ' | ';
  });
  return [...outer.split(SEPARATORS), ...inner.flatMap((part) => part.split(SEPARATORS))].map((part) => part.trim()).filter(Boolean);
}

/** Os nomes de uma parceria ("Pixinguinha e Benedito Lacerda") que a lista conhece, ou null. */
function composersIn(catalog, piece) {
  const names = piece.split(/\s*(?:,|&|\se\s|\sand\s)\s*/i).map((name) => catalog.byKey.get(normalizeName(name)));
  return names.length && names.every(Boolean) ? names : null;
}

/** Corta no limite, sem partir palavra. */
function clip(text) {
  if (text.length <= MAX_TITLE) return text;
  const cut = text.slice(0, MAX_TITLE + 1);
  const space = cut.lastIndexOf(' ');
  return (space > MAX_TITLE / 2 ? cut.slice(0, space) : cut.slice(0, MAX_TITLE)).trim();
}

/**
 * Os compositores da obra com esse título. Entre homônimos, fica a obra cujos compositores aparecem
 * no título do vídeo; sem como escolher, nenhuma (a pessoa preenche, com as sugestões do editor).
 */
function pickWork(catalog, key, parts) {
  const options = catalog.works.get(key) ?? [];
  if (options.length <= 1) return options[0] ?? [];
  const named = parts.flatMap((part) => composersIn(catalog, part) ?? []);
  const matches = options.filter((composers) => composers.some((name) => named.includes(name)));
  return matches.length === 1 ? matches[0] : [];
}

/**
 * O nome da música e os compositores tirados do título do vídeo: { title, composers }. Uma obra da
 * lista ganha (com o título e os compositores dela); senão, o primeiro pedaço que não é compositor
 * nem enfeite. `composers` fica vazio quando a lista não diz.
 */
export function readVideoTitle(videoTitle, catalog) {
  const parts = pieces(String(videoTitle ?? '')).filter((part) => !NOISE.test(part));
  for (const part of parts) {
    const key = normalizeName(part);
    if (catalog.titles?.has(key)) return { title: catalog.titles.get(key), composers: pickWork(catalog, key, parts) };
  }
  const composers = [];
  let title = '';
  for (const part of parts) {
    const names = composersIn(catalog, part);
    if (names) composers.push(...names.filter((name) => !composers.includes(name)));
    else if (!title) title = part;
  }
  return { title: clip(title), composers };
}

/** O nome parece ter mais que a música: um separador de título de vídeo, ou comprido demais. */
export function looksLikeVideoTitle(title) {
  return /\s[|–—•]\s|\s-\s|\|/.test(title) || title.length > 60;
}
