import test from 'node:test';
import assert from 'node:assert/strict';
import { loudness, suggestRanges } from '../site/editor/silence.js';

/** Uma onda a 50 fatias/s, de `start`, com o volume (0 a 1) de cada segundo. */
function waveOf(volumes, start = 0) {
  const perSecond = 50;
  const peaks = new Int8Array(volumes.length * perSecond * 2);
  volumes.forEach((volume, second) => {
    for (let i = 0; i < perSecond; i++) {
      const slice = second * perSecond + i;
      peaks[2 * slice] = -Math.round(volume * 127);
      peaks[2 * slice + 1] = Math.round(volume * 127);
    }
  });
  return { start, perSecond, peaks };
}

const loud = (seconds) => Array(seconds).fill(0.8);
const quiet = (seconds) => Array(seconds).fill(0.01);

test('volume: o mais alto de cada meio segundo', () => {
  assert.deepEqual(loudness(waveOf([1, 0])).map((v) => Math.round(v * 100) / 100), [1, 1, 0, 0]);
});

test('silêncios de 2 s ou mais separam as músicas', () => {
  const wave = waveOf([...quiet(3), ...loud(60), ...quiet(4), ...loud(90), ...quiet(2)]);
  assert.deepEqual(suggestRanges(wave, 159), [{ from: 3, to: 63 }, { from: 67, to: 157 }]);
});

test('um silêncio curto (uma pausa da música) não corta', () => {
  const wave = waveOf([...loud(50), ...quiet(1), ...loud(50)]);
  assert.deepEqual(suggestRanges(wave, 101), [{ from: 0, to: 101 }]);
});

test('trechos com som curtos demais (uma fala, uma afinação) ficam de fora', () => {
  const wave = waveOf([...loud(10), ...quiet(5), ...loud(60)], 20);
  assert.deepEqual(suggestRanges(wave, 95), [{ from: 35, to: 95 }]);
});

test('sem som nenhum, nenhuma sugestão', () => {
  assert.deepEqual(suggestRanges(waveOf(quiet(100)), 100), []);
  assert.deepEqual(suggestRanges({ start: 0, perSecond: 50, peaks: new Int8Array(0) }, 0), []);
});
