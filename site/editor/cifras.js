// Cifras de uma música no editor (painel 3): partes, acordes e casas sobre a grade de compassos,
// no formato do documento de vídeo ({ parts, chords, endings }, compassos a partir de 0). Sem DOM,
// para ter testes. As operações recebem a cifra e devolvem a nova, ou { error } quando não dá.
//
// Cada compasso tem o seu número de tempos (a fórmula pode mudar no meio da música): os acordes são
// distribuídos pelos tempos do compasso onde caem.
//
// O breque fica, no editor, entre os acordes (o nome BREQUE), para copiar, colar, apagar e mover
// compassos o levarem junto; no documento ele vai para `marks` (splitMarks e withMarks).

import { beatsInMeasure, BREQUE, distribute, measureCount, NO_CHORD, parseForm, partSpans, partsFromSong, setEnding, spanName } from '../vendor/chorobook.js';
import { gridOf } from './timing.js';

/** Rótulos prontos para marcar uma parte. */
export const PART_LABELS = ['A', 'B', 'C', 'D', 'E', 'Intro', 'Coda'];
const MAX_LABEL = 16;
/** "." no lugar de um acorde segura o anterior: só serve para escolher a casa dos seguintes. */
const HOLD = '.';
/** "/" sozinho também segura (como no iReal Pro): "/ breque" põe o breque só no tempo 2. */
const isHold = (token) => token === HOLD || token === '/';
/** "%" sozinho: o compasso anterior de novo. */
const REPEAT = '%';

const NC = /^(n\.?\s?c\.?|pausa)$/i;
const BRK = /^(breque|brk|𝄽)$/i;
const ROOT = '([A-G][#b♯♭]?)';
/**
 * O nome padronizado de uma palavra escrita: N.C. (de nc, NC, pausa), breque (de brk), a nota em
 * maiúscula, também a do baixo (dm → Dm, bb7 → Bb7, a7/c# → A7/C#) e os atalhos do iReal Pro logo depois da nota: - é menor
 * (D-7 → Dm7), o é diminuto (Bo → B°), h ou ø é meio-diminuto (Eh → Em7(b5)) e ^ é maior com
 * sétima (C^ → C7M).
 */
export function chordName(token) {
  if (NC.test(token)) return NO_CHORD;
  if (BRK.test(token)) return BREQUE;
  return token
    .replace(/^[a-g]|\/[a-g]/g, (note) => note.toUpperCase())
    .replace(new RegExp(`^${ROOT}-`), '$1m')
    .replace(new RegExp(`^${ROOT}o`), '$1°')
    .replace(new RegExp(`^${ROOT}[hø]7?`), '$1m7(b5)')
    .replace(new RegExp(`^${ROOT}\\^7?`), '$17M');
}

/**
 * O que está errado num acorde gravado (null se está certo): N.C., o breque e qualquer nome que comece
 * pela nota (A a G, com ♭ ou ♯) valem; o resto (uma qualidade sem nota, como "m7") não é um acorde, e
 * o editor o aponta em vermelho, como os compassos fora no Tempo.
 */
export function chordProblem(name) {
  if (name === NO_CHORD || name === BREQUE) return null;
  if (new RegExp(`^${ROOT}`).test(name)) return null;
  return `"${name}" não é um acorde: falta a nota (de A a G) antes`;
}

/** O primeiro problema do que se escreve no campo (as palavras, como gravariam), ou null. */
export function textProblem(text) {
  for (const token of text.trim().split(/\s+/)) {
    if (!token || token === '.' || token === '/' || token === '%') continue;
    const problem = chordProblem(chordName(token));
    if (problem) return problem;
  }
  return null;
}

/** Os acordes gravados que não são acordes: [{ measure, name, problem }]. */
export function badChords(cifra) {
  return cifra.chords.flatMap(({ measure, name }) => {
    const problem = chordProblem(name);
    return problem ? [{ measure, name, problem }] : [];
  });
}

export const emptyCifra = () => ({ parts: [], chords: [], endings: [] });

const sortChords = (chords) => [...chords].sort((a, b) => a.measure - b.measure || a.beat - b.beat);
const sortByMeasure = (items) => [...items].sort((a, b) => a.measure - b.measure);
const error = (text) => ({ error: text });

/** Quantos tempos tem cada compasso da grade. */
export function measureBeats(timing) {
  const grid = gridOf(timing);
  return Array.from({ length: measureCount(grid) }, (_, m) => beatsInMeasure(m, grid));
}

/**
 * Os acordes escritos num compasso de `beats` tempos. Sem ".", divididos pelos tempos (mais
 * acordes que tempos viram colcheias); com ".", cada palavra é uma casa: tempos, ou colcheias se
 * houver mais palavras que tempos. Null se não couber.
 */
export function chordsFromText(text, beats) {
  const tokens = text.trim().split(/\s+/).filter(Boolean).map((token) => (isHold(token) ? HOLD : chordName(token)));
  if (!tokens.includes(HOLD)) return tokens.length > beats * 2 ? null : distribute(tokens, beats);
  if (tokens.length > beats * 2) return null;
  const step = tokens.length > beats ? 0.5 : 1;
  return tokens.flatMap((name, k) => (name === HOLD ? [] : [{ beat: k * step, name }]));
}

/** O texto para editar os acordes de um compasso: o que, escrito de novo, dá os mesmos tempos. */
export function textOfChords(chords, beats) {
  const sorted = [...chords].sort((a, b) => a.beat - b.beat);
  const names = sorted.map((c) => c.name);
  const plain = distribute(names, beats);
  if (plain.length === sorted.length && plain.every((c, k) => c.beat === sorted[k].beat)) return names.join(' ');
  const step = sorted.some((c) => !Number.isInteger(c.beat)) ? 0.5 : 1;
  const slots = Array.from({ length: Math.round(beats / step) }, () => HOLD);
  for (const c of sorted) slots[Math.round(c.beat / step)] = c.name;
  while (slots.at(-1) === HOLD) slots.pop();
  return slots.join(' ');
}

/**
 * As posições [início, fim] da palavra do tempo `beat` no texto de um compasso de `beats` tempos (para
 * o cursor cair no acorde do duplo clique); null se o texto não tem palavra ali.
 */
export function wordRange(text, beat, beats) {
  const words = [...text.matchAll(/\S+/g)];
  if (words.length === 0) return null;
  const tokens = words.map((w) => w[0]);
  let index;
  if (tokens.some(isHold)) index = Math.round(beat / (tokens.length > beats ? 0.5 : 1));
  else {
    const placed = chordsFromText(text, beats) ?? [];
    index = placed.findLastIndex((c) => c.beat <= beat);
  }
  const word = words[Math.max(0, Math.min(index, words.length - 1))];
  return [word.index, word.index + word[0].length];
}

/** Troca os acordes de um compasso pelo texto escrito; vazio apaga, "%" repete o compasso anterior. */
export function withMeasureText(cifra, measure, text, beats) {
  const placed = text.trim() === REPEAT ? repeatOf(cifra, measure, beats) : chordsFromText(text, beats);
  if (!placed) return error(`Cabem até ${beats * 2} acordes num compasso de ${beats} tempos.`);
  const others = cifra.chords.filter((c) => c.measure !== measure);
  return { ...cifra, chords: sortChords([...others, ...placed.map((c) => ({ measure, ...c }))]) };
}

/** Os acordes do compasso antes de `measure`, nos tempos dele (redistribuídos se não couberem). */
function repeatOf(cifra, measure, beats) {
  const before = cifra.chords.filter((c) => c.measure === measure - 1);
  if (before.every((c) => c.beat < beats)) return before.map(({ beat, name }) => ({ beat, name }));
  return before.length > beats * 2 ? null : distribute(before.map((c) => c.name), beats);
}

/**
 * Para o documento: o breque sai dos acordes e vira uma marca que dura até o próximo acorde (ou N.C.),
 * contando os tempos de cada compasso (`beatsOf`); sem acorde depois, até o fim do compasso dele.
 */
export function splitMarks(chords, beatsOf) {
  const starts = [0];
  for (const beats of beatsOf) starts.push(starts.at(-1) + beats);
  const at = (c) => (starts[c.measure] ?? starts.at(-1)) + c.beat;
  const sorted = sortChords(chords);
  const rest = sorted.filter((c) => c.name !== BREQUE);
  const marks = sorted
    .filter((c) => c.name === BREQUE)
    .map((c) => {
      const next = rest.find((n) => at(n) > at(c));
      const end = next ? at(next) : (starts[c.measure + 1] ?? at(c) + 1);
      return { measure: c.measure, beat: c.beat, type: 'breque', beats: Math.max(0.5, end - at(c)) };
    });
  return { chords: rest, marks };
}

/** Do documento para o editor: cada breque de `marks` volta para entre os acordes, no tempo dele. */
export function withMarks(chords, marks = []) {
  const breques = marks.filter((m) => m.type === 'breque').map(({ measure, beat }) => ({ measure, beat, name: BREQUE }));
  const taken = new Set(breques.map((b) => `${b.measure}:${b.beat}`));
  return sortChords([...chords.filter((c) => !taken.has(`${c.measure}:${c.beat}`)), ...breques]);
}

/**
 * Na leitura (as linhas de compactLines), todas as vezes de cada compasso escrito: as que ele mesmo
 * representa (`indices`, com o ritornelo) e as das linhas "como acima" que apontam para ele. A chave é
 * o primeiro compasso da célula escrita (o primeiro de `indices`, como no data-measures da grade).
 */
export function readingPlays(shown) {
  const plays = new Map();
  const owner = new Map();
  for (const line of shown) {
    if (line.ref) continue;
    for (const bar of line.bars) {
      plays.set(bar.indices[0], [...bar.indices]);
      for (const m of bar.indices) owner.set(m, bar.indices[0]);
    }
  }
  for (const line of shown) {
    if (!line.ref) continue;
    line.ref.bars.forEach((m, k) => {
      const key = owner.get(line.ref.of[k]);
      if (key !== undefined) plays.get(key).push(m);
    });
  }
  for (const list of plays.values()) list.sort((x, y) => x - y);
  return plays;
}

/** Os acordes e as casas dos compassos de `template` (uma parte da cifra pronta) a partir de `start`, até `end`. */
function fillMeasures(template, start, end, beatsOf) {
  const chords = [];
  const endings = [];
  template.measures.slice(0, Math.max(0, end - start)).forEach((source, j) => {
    const measure = start + j;
    for (const c of distribute(source.chords, beatsOf[measure])) chords.push({ measure, ...c });
    if (source.ending !== undefined) endings.push({ measure, number: source.ending });
  });
  return { chords, endings };
}

/**
 * Monta a cifra a partir de uma cifra pronta (formato song) e da forma tocada no vídeo: as partes
 * em sequência desde o compasso `start` (0: o primeiro; depois, para pular uma introdução), cada
 * compasso com os acordes distribuídos pelos tempos dele.
 */
export function importSong(song, formText, beatsOf, start = 0) {
  const count = beatsOf.length;
  const form = parseForm(formText);
  const { parts, warnings } = partsFromSong(song, form, start, count);
  const chords = [];
  const endings = [];
  const seen = new Map();
  let filled = 0;
  for (const [i, part] of parts.entries()) {
    const occurrence = (seen.get(part.label) ?? 0) + 1;
    seen.set(part.label, occurrence);
    const templates = song.parts.filter((p) => p.label === part.label);
    const template = templates[occurrence - 1] ?? templates[0];
    const end = Math.min(count, parts[i + 1]?.startMeasure ?? count, part.startMeasure + template.measures.length);
    filled = Math.max(filled, end);
    const placed = fillMeasures(template, part.startMeasure, end, beatsOf);
    chords.push(...placed.chords);
    endings.push(...placed.endings);
  }
  if (warnings.length === 0 && filled < count) warnings.push(`A forma ocupa ${filled} dos ${count} compassos: os últimos ficaram sem acordes.`);
  return { cifra: { parts, chords: sortChords(chords), endings: sortByMeasure(endings) }, warnings };
}

/** A cifra importada a partir de `start`, mantendo o que havia antes dele (uma introdução já escrita). */
export function keepBefore(cifra, imported, start) {
  const before = (items, field) => items.filter((x) => x[field] < start);
  return {
    parts: [...before(cifra.parts, 'startMeasure'), ...imported.parts],
    chords: [...before(cifra.chords, 'measure'), ...imported.chords],
    endings: [...before(cifra.endings, 'measure'), ...imported.endings],
  };
}

/**
 * Põe a parte `index` da cifra pronta a partir do compasso `start`, sem mexer no resto: o que havia
 * nos compassos que ela ocupa sai (`replaces` diz se havia algo). `end` é o compasso seguinte ao
 * último ocupado; a parte leva o tamanho, para a seguinte poder começar depois dela.
 */
export function placeSongPart(cifra, song, index, start, beatsOf) {
  const template = song.parts[index];
  const end = Math.max(start, Math.min(beatsOf.length, start + template.measures.length));
  if (end === start) return error(`O compasso ${start + 1} passa do fim da música.`);
  const spans = partsOf(cifra, beatsOf.length);
  const crossed = partStartIn(spans, start, end - 1);
  if (crossed) {
    return error(`A parte ${template.label} (${end - start} compassos) passaria por cima de ${crossed.name}, que começa no compasso ${crossed.start + 1}. Comece antes, ou mova ${crossed.name}.`);
  }
  // Uma parte importada tem tamanho: começar no meio dela a cortaria (no começo, a substitui).
  const holder = spans.find((s) => s.start < start && start < s.end && cifra.parts.some((p) => p.startMeasure === s.start && p.length !== undefined));
  if (holder) return error(`O compasso ${start + 1} está dentro de ${holder.name}: comece no ${holder.end + 1}, depois dela, ou no ${holder.start + 1}, para substituí-la.`);
  const outside = (measure) => measure < start || measure >= end;
  const kept = {
    parts: cifra.parts.filter((p) => outside(p.startMeasure)),
    chords: cifra.chords.filter((c) => outside(c.measure)),
    endings: cifra.endings.filter((e) => outside(e.measure)),
  };
  const replaces = ['parts', 'chords', 'endings'].some((field) => kept[field].length < cifra[field].length);
  const placed = fillMeasures(template, start, end, beatsOf);
  return {
    cifra: {
      parts: [...kept.parts, { label: template.label, startMeasure: start, length: end - start }].sort((a, b) => a.startMeasure - b.startMeasure),
      chords: sortChords([...kept.chords, ...placed.chords]),
      endings: sortByMeasure([...kept.endings, ...placed.endings]),
    },
    end,
    replaces,
  };
}

/** A parte que começa depois de `from` e até `to`: o que for de `from` a `to` passaria por cima dela. */
function partStartIn(spans, from, to) {
  return spans.find((s) => s.start > from && s.start <= to) ?? null;
}

/** As partes com onde começam e terminam, para desenhar: { label, start, end, name }. */
export function partsOf(cifra, count) {
  return partSpans(cifra.parts, count).map((span) => ({ ...span, name: spanName(span) }));
}

/** Os acordes e as casas dos compassos `from` a `to`, contados a partir de 0, com os tempos de cada um. */
export function copyMeasures(cifra, from, to, beatsOf) {
  const pick = (items) => items.filter((x) => x.measure >= from && x.measure <= to).map((x) => ({ ...x, measure: x.measure - from }));
  return { length: to - from + 1, beats: beatsOf.slice(from, to + 1), chords: pick(cifra.chords), endings: pick(cifra.endings) };
}

/** Sem acordes nem casas nos compassos `from` a `to`. */
export function clearMeasures(cifra, from, to) {
  const outside = (x) => x.measure < from || x.measure > to;
  return { ...cifra, chords: cifra.chords.filter(outside), endings: cifra.endings.filter(outside) };
}

/**
 * Cola a partir de `from`. Com vários compassos selecionados (`to`), repete o que foi copiado até
 * enchê-los, se couber um número exato de vezes; o que passa do último compasso fica de fora. Num
 * compasso com outro número de tempos, os acordes são distribuídos de novo.
 */
export function pasteMeasures(cifra, clip, from, to, beatsOf) {
  const room = to - from + 1;
  const times = room > clip.length && room % clip.length === 0 ? room / clip.length : 1;
  const end = Math.min(beatsOf.length, from + clip.length * times) - 1;
  const cleared = clearMeasures(cifra, from, end);
  const chords = [...cleared.chords];
  const endings = [...cleared.endings];
  for (let measure = from; measure <= end; measure++) {
    const source = (measure - from) % clip.length;
    const copied = clip.chords.filter((c) => c.measure === source);
    if (clip.beats[source] === beatsOf[measure]) chords.push(...copied.map((c) => ({ ...c, measure })));
    else chords.push(...distribute(copied.map((c) => c.name), beatsOf[measure]).map((c) => ({ measure, ...c })));
    endings.push(...clip.endings.filter((e) => e.measure === source).map((e) => ({ ...e, measure })));
  }
  return { ...cifra, chords: sortChords(chords), endings: sortByMeasure(endings), end };
}

/**
 * A casa que os compassos `from` a `to` pedem: a que todos já têm (para tirar, `on`), ou a seguinte à
 * última antes deles (depois da 1., a 2.; senão, a 1.).
 */
export function endingFor(cifra, from, to) {
  const has = (number) => Array.from({ length: to - from + 1 }, (_, k) => from + k).every((m) => cifra.endings.some((e) => e.measure === m && e.number === number));
  const on = [1, 2].find(has);
  if (on) return { number: on, on: true };
  const before = cifra.endings.filter((e) => e.measure < from).at(-1);
  return { number: before?.number === 1 ? 2 : 1, on: false };
}

/** Casa 1. ou 2. nos compassos `from` a `to`; se todos já têm essa casa, ela sai. */
export function withEnding(cifra, from, to, number) {
  const all = Array.from({ length: to - from + 1 }, (_, k) => from + k).every((m) => cifra.endings.some((e) => e.measure === m && e.number === number));
  let endings = cifra.endings;
  for (let m = from; m <= to; m++) endings = setEnding(endings, m, all ? null : number);
  return { ...cifra, endings };
}

/**
 * Marca uma parte a partir de `from`: com um compasso só, até a próxima parte; com vários, só
 * neles (a parte que estava ali volta depois do último).
 */
export function markPart(cifra, from, to, text, count) {
  const label = text.trim();
  if (label === '' || label.length > MAX_LABEL) return error(`Escreva o nome da parte (até ${MAX_LABEL} letras).`);
  const spans = partSpans(cifra.parts, count);
  const crossed = partStartIn(partsOf(cifra, count), from, to);
  if (crossed) return error(`A seleção passa por cima de ${crossed.name}, que começa no compasso ${crossed.start + 1}. Selecione até o compasso ${crossed.start}, ou tire ${crossed.name} antes.`);
  const inside = (m) => m >= from && m <= to;
  let parts = cifra.parts.filter((p) => !(inside(p.startMeasure) && p.startMeasure !== from));
  parts = [...parts.filter((p) => p.startMeasure !== from), { label, startMeasure: from }];
  if (to > from && to + 1 < count) {
    // A parte que cobria o fim da seleção continua depois dela.
    const covering = spans.findLast((s) => s.start <= to && to < s.end);
    if (covering && !parts.some((p) => p.startMeasure === to + 1)) parts.push({ label: covering.label, startMeasure: to + 1 });
  }
  return { ...cifra, parts: [...parts].sort((a, b) => a.startMeasure - b.startMeasure).map(({ length, ...p }) => p) };
}

/**
 * A parte que começa em `start` passa a começar `delta` compassos depois (antes, se negativo),
 * levando os acordes e as casas dela; com `withNext`, as partes seguintes também andam.
 */
export function movePart(cifra, start, delta, withNext, count) {
  const spans = partSpans(cifra.parts, count);
  const index = spans.findIndex((s) => s.start === start);
  if (index < 0 || delta === 0) return null;
  const span = spans[index];
  const moving = withNext ? spans.slice(index) : [span];
  const from = span.start;
  const to = withNext ? count - 1 : span.end - 1;
  const previous = spans[index - 1];
  const next = spans[index + 1];
  if (from + delta < (previous ? previous.start + 1 : 0)) return error('A parte não pode começar antes da anterior.');
  if (!withNext && next && span.start + delta >= next.start) return error('A parte encostaria na seguinte: marque "levar as seguintes junto".');
  if (from + delta >= count) return error('A parte sairia da música.');
  const moves = (x) => x.measure >= from && x.measure <= to;
  // Não pousa sobre os acordes de outra parte (eles sairiam).
  const landing = (x) => !moves(x) && x.measure >= from + delta && x.measure <= to + delta;
  const covered = cifra.chords.find(landing);
  if (covered) {
    const owner = partsOf(cifra, count).find((s) => s.start <= covered.measure && covered.measure < s.end);
    return error(`A parte passaria por cima de ${owner ? owner.name : 'acordes'} no compasso ${covered.measure + 1}.`);
  }
  const shift = (x) => ({ ...x, measure: x.measure + delta });
  const keep = (x) => !moves(x) && !(x.measure >= from + delta && x.measure <= to + delta);
  const shifted = (items) => items.filter(moves).map(shift).filter((x) => x.measure >= 0 && x.measure < count);
  const starts = new Set(moving.map((s) => s.start));
  const parts = cifra.parts.map((p) => (starts.has(p.startMeasure) ? { ...p, startMeasure: p.startMeasure + delta } : p)).filter((p) => p.startMeasure < count);
  return {
    parts: parts.sort((a, b) => a.startMeasure - b.startMeasure),
    chords: sortChords([...cifra.chords.filter(keep), ...shifted(cifra.chords)]),
    endings: sortByMeasure([...cifra.endings.filter(keep), ...shifted(cifra.endings)]),
  };
}

/** Um compasso vazio antes do compasso 1: os acordes, as partes e as casas andam um. */
export function withMeasureAtStart(cifra) {
  const next = (items) => items.map((x) => ({ ...x, measure: x.measure + 1 }));
  return { parts: cifra.parts.map((p) => ({ ...p, startMeasure: p.startMeasure + 1 })), chords: next(cifra.chords), endings: next(cifra.endings) };
}

/**
 * Tira os compassos de `from` a `to` da cifra, quando eles saem da grade: os acordes e as casas
 * deles saem, e os seguintes recuam para continuar no mesmo ponto da música. Uma parte que começava
 * neles passa a começar em `from`, encurtada (sai, se ficaria vazia ou se outra começa ali).
 */
export function withoutMeasures(cifra, from, to) {
  const count = to - from + 1;
  const gone = (m) => m >= from && m <= to;
  const back = (m) => (m > to ? m - count : m);
  const moved = (items) => items.filter((x) => !gone(x.measure)).map((x) => ({ ...x, measure: back(x.measure) }));
  const parts = new Map();
  for (const part of [...cifra.parts].sort((a, b) => a.startMeasure - b.startMeasure)) {
    const start = gone(part.startMeasure) ? from : back(part.startMeasure);
    if (part.length === undefined) {
      parts.set(start, { ...part, startMeasure: start });
      continue;
    }
    const end = part.startMeasure + part.length;
    const removed = Math.max(0, Math.min(end, to + 1) - Math.max(part.startMeasure, from));
    if (part.length > removed) parts.set(start, { ...part, startMeasure: start, length: part.length - removed });
  }
  return { parts: [...parts.values()], chords: moved(cifra.chords), endings: moved(cifra.endings) };
}

/** Tira a etiqueta da parte que começa em `start` (os acordes ficam; o trecho passa à parte anterior). */
export function removePart(cifra, start) {
  return { ...cifra, parts: cifra.parts.filter((p) => p.startMeasure !== start) };
}

/** Os acordes que valem num ponto da música (compasso e tempo, contínuo): o atual e o seguinte. */
export function chordsAround(cifra, measure, beat) {
  const at = (c) => c.measure < measure || (c.measure === measure && c.beat <= beat + 1e-6);
  const index = cifra.chords.findLastIndex(at);
  return { now: cifra.chords[index] ?? null, next: cifra.chords[index + 1] ?? null };
}
