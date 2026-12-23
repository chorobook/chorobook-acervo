import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compactLines, foldRepeat, formOf } from '../site/editor/compact.js';

/** Um compasso de 2 tempos com um acorde por nome ('' = sem acorde). */
const bar = (index, name) => ({ index, start: index, beats: 2, marks: name ? [{ beat: 0, name }] : [], chords: name, bpm: null, meter: null, ending: 0, endingStart: false, barline: null, repeat: false });
const bars = (from, names) => names.map((name, k) => bar(from + k, name));
const line = (label, from, names) => ({ label, part: label, bars: bars(from, names) });

test('compacta: metades iguais viram ritornelo', () => {
  const shown = foldRepeat(bars(0, ['C', 'G', 'C', 'G']));
  assert.deepEqual(shown.map((b) => b.indices), [[0, 2], [1, 3]]);
  assert.deepEqual([shown[0].repeatStart, shown[1].repeatEnd], [true, true]);
  assert.ok(shown.every((b) => !b.ending));
});

test('compacta: só o fim muda, casas 1ª e 2ª vez', () => {
  const shown = foldRepeat(bars(10, ['C', 'F', 'G', 'G7', 'C', 'F', 'G', 'C']));
  assert.deepEqual(shown.map((b) => [b.chords, b.indices, b.ending, b.endingStart]), [
    ['C', [10, 14], 0, false],
    ['F', [11, 15], 0, false],
    ['G', [12, 16], 0, false],
    ['G7', [13], 1, true],
    ['C', [17], 2, true],
  ]);
  assert.equal(shown[3].repeatEnd, true, 'o ritornelo fecha na casa 1');
});

test('compacta: metades diferentes ou ímpares ficam inteiras', () => {
  assert.equal(foldRepeat(bars(0, ['C', 'G', 'F', 'D'])), null);
  assert.equal(foldRepeat(bars(0, ['C', 'G', 'C'])), null);
  assert.equal(foldRepeat(bars(0, ['C', 'G', 'F', 'D', 'C', 'A', 'B', 'E'])), null, 'menos da metade igual');
});

test('compacta: parte igual já escrita vira "como acima"', () => {
  const lines = [line('A', 0, ['C', 'G', 'D', 'G7']), line('B', 4, ['F', 'C']), line('A', 6, ['C', 'G', 'D', 'G7']), line('A', 10, ['C', 'E', 'D', 'G7'])];
  const shown = compactLines(lines);
  assert.deepEqual(shown.map((l) => (l.ref ? `${l.label}→${l.ref.line}` : l.label)), ['A', 'B', 'A→0', 'A']);
  assert.deepEqual([shown[2].ref.bars, shown[2].ref.of], [[6, 7, 8, 9], [0, 1, 2, 3]]);
  assert.equal(shown[3].bars.length, 4, 'um A diferente fica escrito');
  assert.equal(formOf(shown), 'A B A A');
  assert.equal(shown[2].ref.partial, false);
});

test('compacta: a vez que é só o começo da parte escrita vira "como acima, até"', () => {
  const shown = compactLines([line('A', 0, ['C', 'G', 'D', 'G7']), line('A', 4, ['C', 'G', 'D'])]);
  assert.deepEqual([shown[1].ref.bars, shown[1].ref.of, shown[1].ref.partial], [[4, 5, 6], [0, 1, 2], true]);
});

test('compacta: a forma mostra os ritornelos', () => {
  const shown = compactLines([line('A', 0, ['C', 'G', 'C', 'G']), line('B', 4, ['F', 'C'])]);
  assert.equal(formOf(shown), '‖: A :‖ B');
  assert.equal(shown[0].bars[1].repeat, false, 'o % se refaz pela ordem mostrada');
});
