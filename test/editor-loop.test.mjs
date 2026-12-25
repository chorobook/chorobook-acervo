import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atLoopEnd, crossedEnd, loopInSong, loopLabel, loopRange, sameLoop, snapToMeasure, startsOver } from '../site/editor/loop.js';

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

test('loop do editor: trecho fixo, grudado nos compassos', () => {
  assert.equal(snapToMeasure(timing, 12.3), 12, 'gruda na borda mais perto');
  assert.equal(snapToMeasure(timing, 12.7), 13);
  assert.equal(snapToMeasure(timing, 30), 18.5, 'depois do último, o fim dele');
  assert.equal(snapToMeasure(null, 12.3), 12.3, 'sem tempos (Trechos), fica como está');
  assert.equal(loopLabel(timing, { from: 12, to: 14 }), 'os compassos 3 a 4');
  assert.equal(loopLabel(timing, { from: 12, to: 13 }), 'o compasso 3');
  assert.equal(loopLabel(timing, { from: 12.3, to: 14 }), '0:12,3–0:14,0');
});

test('loop do editor: com trecho, o play toca de onde a agulha está e só recomeça no fim dele', () => {
  const range = { from: 12, to: 15 };
  assert.equal(atLoopEnd(14.9, range), true, 'parado no fim');
  assert.equal(atLoopEnd(11, range), false, 'antes: toca e chega no trecho');
  assert.equal(atLoopEnd(20, range), false, 'depois: toca dali');
  assert.equal(loopInSong(range, { from: 10, to: 18 }), true);
  assert.equal(loopInSong(range, { from: 13, to: 18 }), false, 'limites mudados em Trechos');
  assert.equal(sameLoop(range, { from: 12.001, to: 15 }), true);
  assert.equal(sameLoop(range, null), false);
});
