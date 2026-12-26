import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chordsAround,
  chordsFromText,
  clearMeasures,
  copyMeasures,
  emptyCifra,
  importSong,
  markPart,
  measureBeats,
  movePart,
  partsOf,
  pasteMeasures,
  placeSongPart,
  removePart,
  withoutMeasures,
  withMeasureAtStart,
  textOfChords,
  withEnding,
  endingFor,
  chordProblem,
  textProblem,
  badChords,
  withMeasureText,
  wordRange,
  readingPlays,
  chordName,
  splitMarks,
  withMarks,
} from '../site/editor/cifras.js';
import { cifraOf } from '../site/editor/acervo.js';
import { chartDocument } from '../site/editor/document.js';

const chord = (measure, beat, name) => ({ measure, beat, name });
const song = {
  schemaVersion: 1,
  title: 'Teste',
  parts: [
    { label: 'A', measures: [{ chords: ['Dm'] }, { chords: ['A7', 'Dm'] }, { chords: ['E7'], ending: 1 }] },
    { label: 'B', measures: [{ chords: ['F'] }, { chords: ['C7'] }] },
  ],
};

test('cifras: tempos de cada compasso, com a fórmula mudando', () => {
  const timing = { timeSignature: '2/4', meterChanges: [{ measure: 2, timeSignature: '3/4' }], freeMeasures: [], beats: Array.from({ length: 10 }, (_, i) => i), pickupBeats: 0 };
  assert.deepEqual(measureBeats(timing), [2, 2, 3, 3]);
});

test('cifras: escrever acordes, com "." e colcheias', () => {
  assert.deepEqual(chordsFromText('Dm A7', 2), [{ beat: 0, name: 'Dm' }, { beat: 1, name: 'A7' }]);
  assert.deepEqual(chordsFromText('C . . G', 4), [{ beat: 0, name: 'C' }, { beat: 3, name: 'G' }]);
  assert.deepEqual(chordsFromText('C . G', 2), [{ beat: 0, name: 'C' }, { beat: 1, name: 'G' }], 'mais casas que tempos: colcheias');
  assert.equal(chordsFromText('A B C D E', 2), null);
  assert.deepEqual(chordsFromText('', 2), []);
  // E de volta ao texto.
  assert.equal(textOfChords([chord(0, 0, 'Dm'), chord(0, 1, 'A7')], 2), 'Dm A7');
  assert.equal(textOfChords([chord(0, 0, 'C'), chord(0, 3, 'G')], 4), 'C . . G');
  assert.equal(textOfChords([chord(0, 0, 'C'), chord(0, 1.5, 'G')], 2), 'C . . G');
  assert.equal(textOfChords([chord(0, 1, 'G')], 2), '. G');
  for (const text of ['C . . G', 'Dm A7 Bb E7', '. G']) {
    assert.equal(textOfChords(chordsFromText(text, 2).map((c) => ({ measure: 0, ...c })), 2), text, text);
  }
  const written = withMeasureText({ ...emptyCifra(), chords: [chord(0, 0, 'X'), chord(1, 0, 'Y')] }, 1, 'G7 C', 2);
  assert.deepEqual(written.chords, [chord(0, 0, 'X'), chord(1, 0, 'G7'), chord(1, 1, 'C')]);
  assert.match(withMeasureText(emptyCifra(), 1, 'A B C D E', 2).error, /até 4/);
});

test('cifras: importar com a forma tocada', () => {
  const { cifra, warnings } = importSong(song, 'A B A', [2, 2, 2, 2, 2, 2, 3, 3, 2]);
  assert.deepEqual(cifra.parts, [
    { label: 'A', startMeasure: 0 },
    { label: 'B', startMeasure: 3 },
    { label: 'A', startMeasure: 5 },
  ]);
  assert.deepEqual(cifra.chords.filter((c) => c.measure === 1), [chord(1, 0, 'A7'), chord(1, 1, 'Dm')]);
  // Em 3/4, dois acordes ficam nos tempos 1 e 3.
  assert.deepEqual(cifra.chords.filter((c) => c.measure === 6), [chord(6, 0, 'A7'), chord(6, 2, 'Dm')]);
  assert.deepEqual(cifra.endings, [{ measure: 2, number: 1 }, { measure: 7, number: 1 }]);
  assert.match(warnings[0], /8 dos 9/);
  assert.match(importSong(song, 'A C', [2, 2, 2, 2, 2, 2]).warnings[0], /não tem parte C/);
  // Começando depois de uma introdução de 2 compassos.
  const late = importSong(song, 'A B', [2, 2, 2, 2, 2, 2, 2], 2).cifra;
  assert.deepEqual(late.parts, [{ label: 'A', startMeasure: 2 }, { label: 'B', startMeasure: 5 }]);
  assert.equal(late.chords[0].measure, 2);
  assert.deepEqual(
    partsOf(cifra, 9).map((p) => [p.name, p.start, p.end]),
    [['A', 0, 3], ['B', 3, 5], ['A (2ª)', 5, 9]],
  );
});

test('cifras: copiar, colar (repetindo) e apagar', () => {
  const cifra = { parts: [], chords: [chord(0, 0, 'Dm'), chord(1, 0, 'A7'), chord(1, 1, 'Dm')], endings: [{ measure: 1, number: 1 }] };
  const beats = [2, 2, 2, 2, 2, 4, 2];
  const clip = copyMeasures(cifra, 0, 1, beats);
  const pasted = pasteMeasures(cifra, clip, 2, 5, beats);
  assert.equal(pasted.end, 5, 'quatro compassos: o trecho de dois cabe duas vezes');
  assert.deepEqual(pasted.chords.filter((c) => c.measure >= 2).map((c) => [c.measure, c.beat, c.name]), [
    [2, 0, 'Dm'], [3, 0, 'A7'], [3, 1, 'Dm'], [4, 0, 'Dm'], [5, 0, 'A7'], [5, 2, 'Dm'],
  ]);
  assert.deepEqual(pasted.endings.map((e) => e.measure), [1, 3, 5]);
  assert.equal(pasteMeasures(cifra, clip, 6, 6, beats).end, 6, 'no fim: o que passa fica de fora');
  assert.deepEqual(clearMeasures(cifra, 1, 1).chords, [chord(0, 0, 'Dm')]);
});

test('cifras: casas, marcar e mover partes', () => {
  const ended = withEnding(emptyCifra(), 2, 3, 1);
  assert.deepEqual(ended.endings, [{ measure: 2, number: 1 }, { measure: 3, number: 1 }]);
  assert.deepEqual(withEnding(ended, 2, 3, 1).endings, [], 'de novo: tira');
  assert.deepEqual(withEnding(ended, 3, 3, 2).endings, [{ measure: 2, number: 1 }, { measure: 3, number: 2 }]);

  const base = { parts: [{ label: 'A', startMeasure: 0 }, { label: 'B', startMeasure: 8 }], chords: [chord(8, 0, 'F')], endings: [] };
  assert.deepEqual(markPart(base, 4, 4, 'A', 16).parts.map((p) => [p.label, p.startMeasure]), [['A', 0], ['A', 4], ['B', 8]]);
  assert.deepEqual(markPart(base, 0, 1, 'Intro', 16).parts.map((p) => [p.label, p.startMeasure]), [['Intro', 0], ['A', 2], ['B', 8]]);
  assert.match(markPart(base, 0, 0, '  ', 16).error, /nome/);
  assert.match(markPart(base, 6, 9, 'C', 16).error, /por cima de B, que começa no compasso 9/, 'não engole a parte seguinte');
  assert.deepEqual(markPart(base, 8, 9, 'Coda', 16).parts.map((p) => [p.label, p.startMeasure]), [['A', 0], ['Coda', 8], ['B', 10]], 'no começo dela, substitui');

  const later = movePart(base, 8, 1, false, 16);
  assert.deepEqual(later.parts.map((p) => p.startMeasure), [0, 9]);
  assert.deepEqual(later.chords, [chord(9, 0, 'F')]);
  assert.match(movePart(base, 0, 8, false, 16).error, /seguintes/);
  assert.deepEqual(movePart(base, 0, 2, true, 16).parts.map((p) => p.startMeasure), [2, 10]);
  assert.match(movePart(base, 8, -8, false, 16).error, /antes da anterior/);
  assert.deepEqual(removePart(base, 8).parts, [{ label: 'A', startMeasure: 0 }]);
  const filled = { ...base, chords: [chord(6, 0, 'C'), chord(7, 0, 'G7'), chord(8, 0, 'F')] };
  assert.match(movePart(filled, 8, -1, false, 16).error, /por cima de A no compasso 8/, 'não apaga o fim da anterior');
  assert.deepEqual(movePart(filled, 8, 1, false, 16).parts.map((p) => p.startMeasure), [0, 9], 'para a frente, no vazio, anda');
});

test('cifras: o acorde de agora e o seguinte', () => {
  const cifra = { ...emptyCifra(), chords: [chord(0, 0, 'Dm'), chord(1, 1, 'A7'), chord(3, 0, 'Dm')] };
  assert.deepEqual(chordsAround(cifra, 1, 0.5), { now: chord(0, 0, 'Dm'), next: chord(1, 1, 'A7') });
  assert.deepEqual(chordsAround(cifra, 2, 0), { now: chord(1, 1, 'A7'), next: chord(3, 0, 'Dm') });
  assert.deepEqual(chordsAround(cifra, -1, 0), { now: null, next: chord(0, 0, 'Dm') });
});

test('cifras: importar uma parte de cada vez', () => {
  const beatsOf = [2, 2, 2, 2, 3, 3, 2];
  const first = placeSongPart(emptyCifra(), song, 1, 1, beatsOf);
  assert.deepEqual([first.end, first.replaces], [3, false]);
  assert.deepEqual(first.cifra.parts, [{ label: 'B', startMeasure: 1, length: 2 }]);
  const second = placeSongPart(first.cifra, song, 0, 3, beatsOf);
  assert.equal(second.end, 6);
  assert.deepEqual(second.cifra.chords.filter((c) => c.measure === 4), [chord(4, 0, 'A7'), chord(4, 2, 'Dm')], 'nos tempos do 3/4');
  assert.deepEqual(second.cifra.endings, [{ measure: 5, number: 1 }]);
  // Não passa por cima de outra parte, nem começa no meio de uma importada.
  assert.match(placeSongPart(second.cifra, song, 0, 2, beatsOf).error, /por cima de A, que começa no compasso 4/);
  assert.match(placeSongPart(second.cifra, song, 0, 5, beatsOf).error, /dentro de A/);
  // No começo de uma parte, a substitui; cortada no fim da música.
  const over = placeSongPart(second.cifra, song, 1, 3, beatsOf);
  assert.deepEqual([over.end, over.replaces], [5, true]);
  assert.deepEqual(over.cifra.parts.map((p) => [p.label, p.startMeasure, p.length]), [['B', 1, 2], ['B', 3, 2]]);
  const tail = placeSongPart(second.cifra, song, 0, 6, beatsOf);
  assert.deepEqual([tail.end, tail.cifra.parts.at(-1).length], [7, 1], 'cortada no fim da música');
  assert.ok(placeSongPart(emptyCifra(), song, 0, 7, beatsOf).error);
});

test('cifras: a forma da cifra, para o campo da importação', async () => {
  const { formOf } = await import('../site/editor/importer.js');
  assert.equal(formOf(song), 'A B');
});

test('cifras: compassos que saem da grade levam os acordes, e os seguintes recuam', () => {
  const cifra = {
    parts: [{ label: 'Intro', startMeasure: 0 }, { label: 'A', startMeasure: 2 }, { label: 'B', startMeasure: 6, length: 4 }],
    chords: [chord(0, 0, 'G7'), chord(1, 0, 'G7'), chord(2, 0, 'C'), chord(7, 0, 'F')],
    endings: [{ measure: 5, number: 1 }],
  };
  const start = withoutMeasures(cifra, 0, 1);
  assert.deepEqual(start.parts, [{ label: 'A', startMeasure: 0 }, { label: 'B', startMeasure: 4, length: 4 }], 'a Intro some: a A começa ali');
  assert.deepEqual(start.chords, [chord(0, 0, 'C'), chord(5, 0, 'F')]);
  assert.deepEqual(start.endings, [{ measure: 3, number: 1 }]);
  const one = withoutMeasures(cifra, 0, 0);
  assert.deepEqual(one.parts.map((p) => [p.label, p.startMeasure]), [['Intro', 0], ['A', 1], ['B', 5]], 'a Intro fica, mais curta');
  const end = withoutMeasures(cifra, 8, 9);
  assert.deepEqual(end.parts.at(-1), { label: 'B', startMeasure: 6, length: 2 }, 'a B, com tamanho, encurta');
});

test('cifras: compasso vazio no início', () => {
  const cifra = { parts: [{ label: 'A', startMeasure: 0, length: 4 }], chords: [chord(0, 0, 'C')], endings: [{ measure: 3, number: 1 }] };
  assert.deepEqual(withMeasureAtStart(cifra), { parts: [{ label: 'A', startMeasure: 1, length: 4 }], chords: [chord(1, 0, 'C')], endings: [{ measure: 4, number: 1 }] });
});

test('cifras: o cursor do duplo clique cai na palavra do tempo', () => {
  assert.deepEqual(wordRange('Dm A7', 1, 2), [3, 5], 'o A7 está no tempo 2');
  assert.deepEqual(wordRange('Dm A7', 0, 2), [0, 2]);
  assert.deepEqual(wordRange('C . . G', 3, 4), [6, 7], 'com pontos, uma palavra por tempo');
  assert.deepEqual(wordRange('Dm', 1, 2), [0, 2], 'sem acorde no tempo: o que vem antes');
  assert.equal(wordRange('', 0, 2), null);
});

test('cifras: as vezes de cada compasso da leitura, com as linhas "como acima"', () => {
  // A (0–3) em ritornelo com a 2ª metade (4–7); depois B (8–9); depois "como o A acima" (10–13).
  const bar = (...indices) => ({ indices });
  const shown = [
    { label: 'A', bars: [bar(0, 4), bar(1, 5), bar(2), bar(6)] },
    { label: 'B', bars: [bar(8), bar(9)] },
    { label: 'A', bars: [], ref: { line: 0, label: 'A', bars: [10, 11, 12], of: [0, 1, 2], partial: true } },
  ];
  const plays = readingPlays(shown);
  assert.deepEqual(plays.get(0), [0, 4, 10]);
  assert.deepEqual(plays.get(1), [1, 5, 11]);
  assert.deepEqual(plays.get(2), [2, 12], 'a casa 1 também é a da vez "como acima" que passa por ela');
  assert.deepEqual(plays.get(6), [6]);
  assert.deepEqual(plays.get(8), [8]);
});

test('cifras: N.C., breque e os atalhos do iReal Pro ficam numa grafia só', () => {
  const names = ['nc', 'NC', 'pausa', 'N.C.', 'brk', 'Breque', 'D-7', 'Bo', 'Eh', 'Eh7', 'C^7', 'A7(b9)'].map(chordName);
  assert.deepEqual(names, ['N.C.', 'N.C.', 'N.C.', 'N.C.', 'breque', 'breque', 'Dm7', 'B°', 'Em7(b5)', 'Em7(b5)', 'C7M', 'A7(b9)']);
  // A nota em minúscula vira maiúscula ao gravar (no campo fica como foi digitada: o b de brk não é nota).
  assert.deepEqual(['dm', 'bb7', 'a7/c#', 'brk', 'Brk'].map(chordName), ['Dm', 'Bb7', 'A7/C#', 'breque', 'breque']);
  // "/" segura o tempo, como o ".": o breque só no tempo 2.
  assert.deepEqual(chordsFromText('/ brk', 2), [{ beat: 1, name: 'breque' }]);
  assert.deepEqual(chordsFromText('Dm nc', 2), [{ beat: 0, name: 'Dm' }, { beat: 1, name: 'N.C.' }]);
});

test('cifras: "%" repete o compasso anterior (redistribuído se o compasso for menor)', () => {
  const cifra = { ...emptyCifra(), chords: [chord(0, 0, 'Dm'), chord(0, 2, 'A7')] };
  assert.deepEqual(withMeasureText(cifra, 1, '%', 3).chords.filter((c) => c.measure === 1), [chord(1, 0, 'Dm'), chord(1, 2, 'A7')]);
  assert.deepEqual(withMeasureText(cifra, 1, '%', 2).chords.filter((c) => c.measure === 1), [chord(1, 0, 'Dm'), chord(1, 1, 'A7')]);
});

test('cifras: o breque vai para marks até o próximo acorde, e volta', () => {
  const chords = [chord(0, 0, 'Dm'), chord(0, 1, 'breque'), chord(1, 1, 'A7'), chord(2, 1, 'breque')];
  const { chords: rest, marks } = splitMarks(chords, [2, 2, 2]);
  assert.deepEqual(rest, [chord(0, 0, 'Dm'), chord(1, 1, 'A7')]);
  // O primeiro dura do tempo 2 do compasso 1 até o tempo 2 do compasso 2; o último, sem acorde depois, até o fim do compasso.
  assert.deepEqual(marks, [
    { measure: 0, beat: 1, type: 'breque', beats: 2 },
    { measure: 2, beat: 1, type: 'breque', beats: 1 },
  ]);
  assert.deepEqual(withMarks(rest, marks), chords);
  // Da transcrição publicada para o editor.
  assert.deepEqual(cifraOf({ parts: [], chords: rest, marks }).chords, chords);
});

test('cifras: o documento leva o breque em marks e fica sem o campo quando não há breque', () => {
  const timing = { timeSignature: '2/4', meterChanges: [], freeMeasures: [], beats: [1, 1.5, 2, 2.5, 3, 3.5], pickupBeats: 0 };
  const base = { title: 'Teste', range: { from: 1, to: 4 }, timing };
  const cifra = { parts: [{ label: 'A', startMeasure: 0 }], chords: [chord(0, 0, 'Dm'), chord(0, 1, 'breque'), chord(1, 0, 'A7')], endings: [] };
  const [song] = chartDocument('abcdefghij_', [{ ...base, cifra }]).songs;
  assert.deepEqual(song.chords, [chord(0, 0, 'Dm'), chord(1, 0, 'A7')]);
  assert.deepEqual(song.marks, [{ measure: 0, beat: 1, type: 'breque', beats: 1 }]);
  const [plain] = chartDocument('abcdefghij_', [{ ...base, cifra: { ...cifra, chords: [chord(0, 0, 'Dm')] } }]).songs;
  assert.equal('marks' in plain, false);
});

test('a casa que a seleção pede: a 1., a 2. depois da 1., ou a que já está (para tirar)', () => {
  assert.deepEqual(endingFor(emptyCifra(), 3, 3), { number: 1, on: false });
  const one = withEnding(emptyCifra(), 3, 3, 1);
  assert.deepEqual(endingFor(one, 3, 3), { number: 1, on: true });
  assert.deepEqual(endingFor(one, 4, 5), { number: 2, on: false });
  const both = withEnding(one, 4, 4, 2);
  assert.deepEqual(endingFor(both, 8, 8), { number: 1, on: false }, 'depois da 2., uma casa nova começa na 1.');
});

test('o que não é acorde: uma qualidade sem nota é apontada; nota, N.C., breque, % e o "." valem', () => {
  assert.equal(chordProblem('Dm7'), null);
  assert.equal(chordProblem('Bb7(b9)/D'), null);
  assert.equal(chordProblem('N.C.'), null);
  assert.equal(chordProblem('breque'), null);
  assert.match(chordProblem('m7'), /falta a nota/);
  assert.equal(textProblem('dm . g7 %'), null, 'em minúscula, a nota vira maiúscula ao gravar');
  assert.match(textProblem('Dm m7'), /"m7"/);
  const cifra = { ...emptyCifra(), chords: [{ measure: 2, beat: 0, name: 'm7' }, { measure: 3, beat: 0, name: 'G7' }] };
  assert.deepEqual(badChords(cifra).map((b) => b.measure), [2]);
});
