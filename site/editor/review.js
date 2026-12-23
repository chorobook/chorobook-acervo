// Revisão de uma música (painel 4): o resumo, os pontos a conferir e a música em leitura (linhas
// por parte, com fórmulas, casas, acordes e o ♩ onde muda). Sem DOM, para ter testes.
//
// Os pontos a conferir são sugestões: não impedem concluir. Cada um diz onde está (`where`: tempo,
// cifras ou dados) e, quando é de compassos, quais (`from` e `to`, a partir de 0).

import { meterAt, normalizeKey } from '../vendor/chorobook.js';
import { measureBeats, partsOf, textOfChords } from './cifras.js';
import { measuresOf } from './timing.js';

/** Os dados que a revisão pede, com o nome para o aviso do que falta. */
export const META_FIELDS = [
  ['artist', 'quem toca no vídeo'],
  ['key', 'o tom'],
  ['transcriber', 'quem transcreveu'],
];
/** Quanto o andamento de um compasso pode fugir do dos vizinhos antes de virar ponto a conferir. */
const IRREGULAR = 0.3;
const NEIGHBORS = 3;

/** Os campos de META_FIELDS ainda vazios. */
export function missingMeta(data) {
  return META_FIELDS.filter(([field]) => !String(data[field] ?? '').trim()).map(([field]) => field);
}

/**
 * O tom que a cifra sugere: o do último acorde (as músicas acabam na tônica), maior ou menor como
 * ele; null sem acorde.
 */
export function keyFromCifra(cifra) {
  const last = cifra?.chords.reduce((best, chord) => (!best || chord.measure > best.measure || (chord.measure === best.measure && chord.beat > best.beat) ? chord : best), null);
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

function tempoIssues(measures, statuses) {
  const issues = [];
  const off = measures.filter((m) => statuses[m.index] === 'off').map((m) => m.index);
  for (const [from, to] of spansOf(off)) {
    issues.push({ text: `${measuresText(from, to)} fora das batidas ouvidas (borda vermelha): confira se o tempo 1 está no lugar.`, where: 'tempo', from, to });
  }
  const bpms = measures.map((m) => (m.free ? null : m.rawBpm));
  const irregular = [];
  bpms.forEach((bpm, m) => {
    if (bpm === null || off.includes(m)) return;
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
 * vídeo e `statuses` de measureStatus (a situação de cada compasso).
 */
export function reviewOf({ timing, cifra }, transcriber, statuses) {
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
    cifra ? plural(cifra.chords.length, 'acorde', 'acordes') : '',
  ].filter(Boolean);
  const issues = [...tempoIssues(measures, statuses), ...(cifra ? cifraIssues(cifra, beatsOf) : [])];
  if (!String(transcriber ?? '').trim()) issues.push({ text: 'Falta dizer quem fez a transcrição.', where: 'dados', from: null, to: null });
  return { count, stats, issues };
}

/**
 * A música em leitura: uma linha por parte (sem cifra, por trecho de mesma fórmula). Cada compasso:
 * { index, start, chords, bpm (o ♩ só onde muda), meter (onde começa, muda, é livre ou volta de um
 * livre), ending e endingStart (a casa e se ela começa ali), beats e marks (os acordes com o tempo
 * em que caem, para a faixa das cifras), barline ('double' onde a parte muda, 'final' no último, ou
 * null) e repeat (os mesmos acordes do anterior na mesma linha: a grade mostra "%") }.
 */
export function readingLines({ timing, cifra }) {
  const measures = measuresOf(timing).filter((m) => m.index >= 0);
  const count = measures.length;
  const beatsOf = measureBeats(timing);
  const texts = cifra ? chordTexts(cifra, beatsOf) : [];
  const parts = cifra ? partsOf(cifra, count) : [];
  const runs = meterRuns(timing, count);
  const endingAt = (m) => cifra?.endings.find((e) => e.measure === m)?.number ?? 0;
  const lineOf = (m) => {
    if (!cifra) {
      const run = runs.find((r) => m >= r.from && m <= r.to);
      return { key: `r${run.from}`, label: run.meter, part: null };
    }
    const part = parts.findLast((p) => p.start <= m && m < p.end);
    return part ? { key: `p${part.start}`, label: part.name, part: part.label } : { key: `-${parts.findLast((p) => p.start <= m)?.start ?? -1}`, label: '—', part: null };
  };
  const marksOf = (m) => (cifra?.chords ?? []).filter((c) => c.measure === m).map(({ beat, name }) => ({ beat, name }));
  const sameAs = (a, b) => a.length === b.length && a.every((x, k) => x.beat === b[k].beat && x.name === b[k].name);
  // Barra dupla onde a parte muda (o próximo compasso é de outra parte), final no último.
  const changesAfter = (m) => parts.some((p) => p.start === m + 1 || p.end === m + 1);
  const lines = [];
  measures.forEach((measure, m) => {
    const line = lineOf(m);
    const first = lines.at(-1)?.key !== line.key;
    if (first) lines.push({ ...line, bars: [] });
    const marks = marksOf(m);
    const previousFree = m > 0 && measures[m - 1].free;
    const showMeter = m === 0 || measure.meter !== null || measure.free || previousFree;
    const ending = endingAt(m);
    lines.at(-1).bars.push({
      index: m,
      start: measure.start,
      chords: texts[m] ?? '',
      bpm: measure.bpm,
      meter: !showMeter ? null : measure.free ? 'livre' : meterAt(timing, m),
      ending,
      endingStart: ending > 0 && endingAt(m - 1) !== ending,
      beats: beatsOf[m],
      marks,
      barline: m === count - 1 ? 'final' : changesAfter(m) ? 'double' : null,
      // Os mesmos acordes do compasso anterior, na mesma linha: a grade mostra "%".
      repeat: !first && marks.length > 0 && beatsOf[m] === beatsOf[m - 1] && sameAs(marks, marksOf(m - 1)),
    });
  });
  return lines.map(({ key, ...line }) => line);
}
