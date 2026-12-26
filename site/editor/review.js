// Revisão de uma música (painel 4): o resumo e os pontos a conferir; e a música em leitura (linhas
// por parte, com fórmulas, casas, acordes e o ♩ onde muda), que a faixa de Cifras mostra. Sem DOM,
// para ter testes.
//
// Os pontos a conferir são sugestões: não impedem concluir. Cada um diz onde está (`where`: tempo,
// cifras ou dados) e, quando é de compassos, quais (`from` e `to`, a partir de 0).

import { composersOf } from './composers.js';
import { looksLikeVideoTitle, readVideoTitle } from './videotitle.js';
import { BREQUE, meterAt, normalizeKey, readingLines as songReadingLines } from '../vendor/chorobook.js';
import { badChords, measureBeats, partsOf, splitMarks, textOfChords } from './cifras.js';
import { measuresOf } from './timing.js';

/** Os dados que a revisão pede, com o nome para o aviso do que falta. */
export const META_FIELDS = [
  ['performers', 'quem toca no vídeo'],
  ['key', 'o tom'],
  ['transcriber', 'quem transcreveu'],
];
/** Quanto o andamento de um compasso pode fugir do dos vizinhos antes de virar ponto a conferir. */
const IRREGULAR = 0.3;
const NEIGHBORS = 3;

/** Os campos de META_FIELDS ainda vazios. */
export function missingMeta(data) {
  const empty = (value) => (Array.isArray(value) ? value.length === 0 : !String(value ?? '').trim());
  return META_FIELDS.filter(([field]) => empty(data[field])).map(([field]) => field);
}

/**
 * O tom que a cifra sugere: o do último acorde (as músicas acabam na tônica), maior ou menor como
 * ele; null sem acorde.
 */
export function keyFromCifra(cifra) {
  // O último acorde de verdade (N.C. e breque não dão tom).
  const last = cifra?.chords.filter((chord) => /^[A-G]/.test(chord.name)).reduce((best, chord) => (!best || chord.measure > best.measure || (chord.measure === best.measure && chord.beat > best.beat) ? chord : best), null);
  const match = last?.name.match(/^([A-G][#b]?)(m(?!aj))?/);
  return match ? normalizeKey(`${match[1]}${match[2] ?? ''}`) : null;
}

/** Compassos seguidos juntos: [2, 3, 4, 7] → [[2, 4], [7, 7]]. */
export function spansOf(list) {
  const spans = [];
  for (const m of list) {
    const last = spans.at(-1);
    if (last && last[1] === m - 1) last[1] = m;
    else spans.push([m, m]);
  }
  return spans;
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};
const percentile = (sorted, q) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))]);
const measuresText = (from, to) => (from === to ? `Compasso ${from + 1}` : `Compassos ${from + 1} a ${to + 1}`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Trechos seguidos com a mesma fórmula: { meter, from, to }. */
function meterRuns(timing, count) {
  const runs = [];
  for (let m = 0; m < count; m++) {
    const meter = meterAt(timing, m);
    const last = runs.at(-1);
    if (last?.meter === meter) last.to = m;
    else runs.push({ meter, from: m, to: m });
  }
  return runs;
}

/** O texto dos acordes de cada compasso (vazio sem acorde). */
function chordTexts(cifra, beatsOf) {
  return beatsOf.map((beats, m) => textOfChords(cifra.chords.filter((c) => c.measure === m), beats));
}

function tempoIssues(measures, statuses, locks) {
  // Os travados já foram conferidos por quem transcreve: não entram no andamento irregular.
  const locked = new Set(locks);
  const issues = [];
  const off = measures.filter((m) => statuses[m.index] === 'off').map((m) => m.index);
  for (const [from, to] of spansOf(off)) {
    issues.push({ text: `${measuresText(from, to)} fora das batidas ouvidas (borda vermelha): confira se o tempo 1 está no lugar.`, where: 'tempo', from, to });
  }
  const bpms = measures.map((m) => (m.free ? null : m.rawBpm));
  const irregular = [];
  bpms.forEach((bpm, m) => {
    if (bpm === null || off.includes(m) || locked.has(m)) return;
    const near = bpms.slice(Math.max(0, m - NEIGHBORS), m + NEIGHBORS + 1).filter((b, k) => b !== null && k !== Math.min(m, NEIGHBORS));
    if (near.length >= 2 && Math.abs(bpm - median(near)) / median(near) > IRREGULAR) irregular.push(m);
  });
  for (const [from, to] of spansOf(irregular)) {
    const where = from === to ? `no compasso ${from + 1}` : `nos compassos ${from + 1} a ${to + 1}`;
    issues.push({ text: `Andamento irregular ${where}: provável toque a mais, a menos ou fora do lugar.`, where: 'tempo', from, to });
  }
  return issues;
}

function cifraIssues(cifra, beatsOf) {
  const count = beatsOf.length;
  const texts = chordTexts(cifra, beatsOf);
  const parts = partsOf(cifra, count);
  const issues = [];
  // O que não é acorde (uma qualidade sem nota): vem antes, é erro de digitação com certeza.
  for (const { measure, problem } of badChords(cifra)) {
    issues.push({ text: `Compasso ${measure + 1}: ${problem}.`, where: 'cifras', from: measure, to: measure });
  }
  for (const part of parts) {
    const empty = [];
    for (let m = part.start; m < part.end; m++) if (!texts[m]) empty.push(m);
    for (const [from, to] of spansOf(empty)) {
      issues.push({ text: `${measuresText(from, to)} sem acorde dentro da parte ${part.name}: o anterior continua?`, where: 'cifras', from, to });
    }
  }
  // Repetições de uma parte: compasso a compasso, menos onde há casa (lá a diferença é esperada).
  const ending = new Set(cifra.endings.map((e) => e.measure));
  for (const part of parts.filter((p) => p.occurrence > 1)) {
    const first = parts.find((p) => p.label === part.label && p.occurrence === 1);
    const length = Math.min(first.end - first.start, part.end - part.start);
    const differ = [];
    for (let k = 0; k < length; k++) {
      const a = first.start + k;
      const b = part.start + k;
      if (!ending.has(a) && !ending.has(b) && texts[a] && texts[b] && texts[a] !== texts[b]) differ.push(k);
    }
    if (differ.length === 0) continue;
    const which = differ.length === 1 ? `no ${differ[0] + 1}º compasso da parte` : `em ${differ.length} compassos (${differ.slice(0, 4).map((k) => `${k + 1}º`).join(', ')}${differ.length > 4 ? '…' : ''})`;
    const at = part.start + differ[0];
    issues.push({ text: `A parte ${part.name} (compassos ${part.start + 1} a ${part.end}) difere da ${first.name} ${which}: é variação ou erro de digitação?`, where: 'cifras', from: at, to: at });
  }
  return issues;
}

/**
 * O resumo e os pontos a conferir de uma música: `song` com { timing, cifra }, `transcriber` do
 * vídeo (numa correção, quem corrige, com `correction`) e `statuses` de measureStatus (a situação de
 * cada compasso).
 */
export function reviewOf({ timing, cifra, title = '', locks = [] }, transcriber, statuses, { correction = false } = {}) {
  const measures = measuresOf(timing).filter((m) => m.index >= 0);
  const count = measures.length;
  const beatsOf = measureBeats(timing);
  const bpms = measures.filter((m) => !m.free && m.rawBpm).map((m) => m.rawBpm).sort((a, b) => a - b);
  const low = bpms.length ? percentile(bpms, 0.1) : null;
  const high = bpms.length ? percentile(bpms, 0.9) : null;
  const runs = meterRuns(timing, count);
  const free = measures.filter((m) => m.free).length;
  const stats = [
    plural(count, 'compasso', 'compassos'),
    low === null ? 'sem andamento fixo' : low === high ? `♩ ${low}` : `♩ ${low}–${high}`,
    runs.length === 1 ? `em ${runs[0].meter}` : runs.map((r) => `${r.meter} (${r.from + 1}–${r.to + 1})`).join(', '),
    free ? plural(free, 'livre', 'livres') : '',
    cifra ? (cifra.parts.length ? `forma ${partsOf(cifra, count).map((p) => p.label).join(' ')}` : 'sem partes') : 'sem cifras',
    cifra ? plural(cifra.chords.filter((c) => c.name !== BREQUE).length, 'acorde', 'acordes') : '',
  ].filter(Boolean);
  const issues = [...tempoIssues(measures, statuses, locks), ...(cifra ? cifraIssues(cifra, beatsOf) : [])];
  if (looksLikeVideoTitle(title)) issues.push({ text: 'O nome da música parece o título do vídeo: quem compôs vai em Quem compôs, quem toca em Quem toca, e o nome fica só com o título.', where: 'dados', field: 'title', from: null, to: null });
  if (!String(transcriber ?? '').trim()) issues.push({ text: correction ? 'Falta dizer quem fez a correção.' : 'Falta dizer quem fez a transcrição.', where: 'dados', from: null, to: null });
  return { count, stats, issues };
}

/**
 * A música em leitura (a mesma que a extensão mostra, pelo vendor): uma linha por parte; sem cifra,
 * por trecho de mesma fórmula. Cada compasso traz o ♩ onde muda, a fórmula, a casa, os acordes com
 * o tempo em que caem, a barra dupla ou final e o "%".
 */
export function readingLines({ timing, cifra }) {
  // O breque sai dos acordes para marks, como no documento: a leitura risca os tempos em silêncio.
  const music = cifra ? { parts: cifra.parts, endings: cifra.endings, ...splitMarks(cifra.chords, measureBeats(timing)) } : { parts: [], chords: [], endings: [] };
  const song = { meterChanges: [], freeMeasures: [], ...timing, ...music };
  return songReadingLines(song, { byPart: Boolean(cifra) });
}

/** O nome de cada dado para os avisos ("quem toca"), com quem corrigiu (só numa correção). */
export const META_NAMES = { ...Object.fromEntries(META_FIELDS), reviser: 'quem corrigiu' };
const namesOf = (fields) => fields.map((field) => META_NAMES[field]).join(', ');

/** O que falta preencher na música (`meta`): numa correção, também quem corrigiu. */
export function missingFor(meta, { correction = false, reviser = '' } = {}) {
  return [...missingMeta(meta), ...(correction && !reviser.trim() ? ['reviser'] : [])];
}

/**
 * O que falta nos dados de cada música do vídeo, para o envio ("Ingênuo: o tom"). `name(i)`: o nome
 * da música i.
 */
export function dataGaps({ songs, transcriber, reviser = '' }, name, correction = false) {
  const gaps = songs.flatMap((item, i) => {
    const missing = missingMeta({ performers: item.performers, key: item.key, transcriber });
    return missing.length ? [`${name(i)}: ${namesOf(missing)}`] : [];
  });
  if (correction && !reviser.trim()) gaps.push('quem corrigiu');
  return gaps;
}

/** O que falta para concluir a revisão, na ordem em que a pessoa resolve. */
export function reviewHint({ name, tempoDone, cifraDone, missing, issues }) {
  if (!tempoDone) return `Conclua o tempo de ${name} antes.`;
  if (!cifraDone) return `Conclua as cifras de ${name} antes: a revisão confere os acordes.`;
  if (missing.length) return `Falta preencher: ${namesOf(missing)}.`;
  if (issues.length) return `${issues.length === 1 ? '1 ponto ficou aberto' : `${issues.length} pontos ficaram abertos`}: dá para concluir mesmo assim.`;
  return 'Tudo certo para concluir.';
}

/** O aviso da revisão concluída: o que ainda falta para enviar, ou que os dados seguem editáveis. */
export function doneText(name, missing) {
  return missing.length
    ? `Revisão de ${name} concluída. Para enviar, falta preencher: ${namesOf(missing)}.`
    : `Revisão de ${name} concluída. Os dados da música continuam editáveis aqui.`;
}

/**
 * O que dá para preencher sozinho nos dados vazios, cada sugestão ao lado do campo dela (`field`):
 * o nome sem o resto do título do vídeo, os compositores pelo título (lista do acervo), o tom pela
 * cifra, quem toca pelo canal do vídeo (`author`) e quem transcreveu pelo último nome usado aqui
 * (`saved`). `apply()` diz o que muda: { song } na música, ou { transcriber } / { reviser } no vídeo.
 */
export function suggestionsFor(current, { catalog, author = '', saved = '', correction = false, transcriber = '', reviser = '' }) {
  const composers = current.composers.length ? null : composersOf(catalog, current.title);
  const key = current.key ? null : keyFromCifra(current.cifra);
  const artist = current.performers.length ? '' : author;
  const newTranscriber = correction || transcriber ? '' : saved;
  const newReviser = correction && !reviser && saved !== transcriber ? saved : '';
  const read = looksLikeVideoTitle(current.title) ? readVideoTitle(current.title, catalog) : null;
  const title = read?.title && read.title !== current.title ? read.title : '';
  return [
    title && { field: 'title', value: title, why: 'sem o resto do título do vídeo', apply: () => ({ song: { title } }) },
    // Um título com homônimos sugere cada obra; a pessoa escolhe a do vídeo (o "Usar todas" pula).
    ...(composers ?? []).map((names) => ({
      field: 'composers',
      value: names.join(' e '),
      why: composers.length > 1 ? 'uma das obras com esse nome' : 'pelo nome da música',
      choice: composers.length > 1,
      apply: () => ({ song: { composers: names } }),
    })),
    key && { field: 'key', value: key, why: 'pela cifra', apply: () => ({ song: { key } }) },
    artist && { field: 'performers', value: artist, why: 'canal do vídeo', apply: () => ({ song: { performers: [{ name: artist }] } }) },
    newTranscriber && { field: 'transcriber', value: newTranscriber, why: 'o último nome usado aqui', apply: () => ({ transcriber: newTranscriber }) },
    newReviser && { field: 'reviser', value: newReviser, why: 'o último nome usado aqui', apply: () => ({ reviser: newReviser }) },
  ].filter(Boolean);
}
