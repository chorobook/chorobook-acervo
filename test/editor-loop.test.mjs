import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crossedEnd, loopRange, startsOver } from '../site/editor/loop.js';

// 2/4, um tempo a cada 0,5 s a partir de 10 s: compasso n de 10 + n s a 11 + n s.
const timing = { timeSignature: '2/4', meterChanges: [], freeMeasures: [], pickupBeats: 0, beats: Array.from({ length: 17 }, (_, i) => 10 + i * 0.5) };

test('loop do editor: os segundos dos compassos selecionados', () => {
  assert.deepEqual(loopRange(timing, { from: 2, to: 4 }), { from: 12, to: 15, measures: { from: 2, to: 4 } });
  assert.deepEqual(loopRange(timing, { from: 0, to: 0 }), { from: 10, to: 11, measures: { from: 0, to: 0 } });
  assert.equal(loopRange(timing, null), null, 'sem seleção, repete a música');
  assert.equal(loopRange(null, { from: 0, to: 1 }), null, 'sem tempo calculado');
  assert.equal(loopRange(timing, { from: 3, to: 40 }), null, 'seleção fora da música');
});

test('loop do editor: volta ao início só ao passar pelo fim, e o play recomeça fora do trecho', () => {
  const range = { from: 12, to: 15 };
  assert.equal(crossedEnd(14.98, 15.01, range), true);
  assert.equal(crossedEnd(14.5, 14.9, range), false, 'ainda dentro');
  assert.equal(crossedEnd(null, 15.01, range), false, 'acabou de dar play');
  assert.equal(crossedEnd(13, 40, range), false, 'um salto para longe (clique na régua) não volta');
  assert.equal(startsOver(11, range), true);
  assert.equal(startsOver(14.9, range), true, 'no fim, recomeça');
  assert.equal(startsOver(13, range), false, 'no meio, continua');
});
