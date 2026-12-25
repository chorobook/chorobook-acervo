import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loopFits, loopName, partLoopAt, playerSpan } from '../site/editor/loop.js';

const parts = [
  { label: 'A', name: 'A', from: 10, to: 20 },
  { label: 'B', name: 'B', from: 20, to: 28 },
  { label: 'A', name: 'A (2ª)', from: 28, to: 38 },
];

test('player: em Trechos, o vídeo todo; nas outras etapas, a música com a folga apagada', () => {
  assert.deepEqual(playerSpan({ trechos: true, range: { from: 10, to: 38 }, duration: 100 }), { span: { from: 0, to: 100 }, dim: null });
  assert.deepEqual(playerSpan({ trechos: false, range: { from: 10, to: 38 }, duration: 100 }), { span: { from: 8.5, to: 39.5 }, dim: { from: 10, to: 38 } });
  assert.deepEqual(playerSpan({ trechos: false, range: { from: 0.5, to: 99.5 }, duration: 100 }).span, { from: 0, to: 100 }, 'sem passar do vídeo');
  assert.deepEqual(playerSpan({ trechos: false, range: null, duration: 100 }).span, { from: 0, to: 100 }, 'sem trecho, o vídeo todo');
});

test('↻ sem trecho: a parte tocando; sem partes, uns compassos; sem compassos, a música', () => {
  assert.deepEqual(partLoopAt(22, { parts }), { from: 20, to: 28 });
  assert.deepEqual(partLoopAt(5, { parts }), { from: 10, to: 20 }, 'antes da primeira parte, a primeira');
  const measures = Array.from({ length: 10 }, (_, i) => ({ start: 10 + 2 * i, end: 12 + 2 * i }));
  assert.deepEqual(partLoopAt(15, { measures }), { from: 14, to: 22 });
  assert.deepEqual(partLoopAt(27, { measures }), { from: 26, to: 30 }, 'sem passar do fim');
  assert.deepEqual(partLoopAt(50, { range: { from: 10, to: 38 } }), { from: 10, to: 38 });
  assert.equal(partLoopAt(50, {}), null);
});

test('o nome do trecho e se ele cabe na escala', () => {
  assert.equal(loopName({ from: 20, to: 28 }, parts), 'a parte B');
  assert.equal(loopName({ from: 28.02, to: 38 }, parts), 'a parte A (2ª)');
  assert.equal(loopName({ from: 21, to: 25.25 }, parts), '0:21,0–0:25,3');
  assert.equal(loopFits({ from: 20, to: 28 }, { from: 8.5, to: 39.5 }), true);
  assert.equal(loopFits({ from: 40, to: 45 }, { from: 8.5, to: 39.5 }), false);
});
