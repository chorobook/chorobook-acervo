import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeAdds, pullOf } from '../site/editor/tempogrid.js';

const m = (index, start, end) => ({ index, start, end });

test('tempo: os + têm o tamanho de um compasso típico, mesmo com o último cortado', () => {
  const measures = [m(-1, 4, 5), m(0, 5, 7), m(1, 7, 9), m(2, 9, 11), m(3, 11, 11.6)];
  const { start, end } = edgeAdds(measures);
  assert.deepEqual(start, { from: 2, seconds: 2 }, 'antes da anacruse, do tamanho dos outros');
  assert.deepEqual(end, { from: 11.6, seconds: 2 }, 'o último cortado não encolhe o +');
});

test('tempo: numa música que começa em 0:00, não há + antes do primeiro compasso', () => {
  const { start, end } = edgeAdds([m(-1, 0.2, 1), m(0, 1, 3), m(1, 3, 5)]);
  assert.equal(start, null);
  assert.ok(end);
});

test('tempo: a borda puxada na régua vira o compasso e o lado', () => {
  assert.deepEqual(pullOf(0), { measure: 0, side: 'start', border: 0 });
  assert.deepEqual(pullOf(3), { measure: 2, side: 'end', border: 3 });
});
