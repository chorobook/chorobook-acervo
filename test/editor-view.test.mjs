import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findInAcervo, loadFromAcervo, timingOf } from '../site/editor/acervo.js';
import { firstAfter, Metronome } from '../site/editor/metronome.js';
import { tickStep } from '../site/editor/videotrack.js';
import { emptyDocument, emptySong } from '../site/vendor/chorobook.js';

test('régua da faixa do vídeo: no máximo 12 marcas, com passos redondos', () => {
  assert.equal(tickStep(50), 5);
  assert.equal(tickStep(61), 10);
  assert.equal(tickStep(272), 30);
  assert.equal(tickStep(3600), 300);
  assert.equal(tickStep(36000), 600);
});

test('metrônomo: agenda à frente, sem repetir e sem tocar o passado depois de um salto', () => {
  assert.equal(firstAfter([1, 2, 3], 0), 0);
  assert.equal(firstAfter([1, 2, 3], 2), 2);
  assert.equal(firstAfter([1, 2, 3], 9), 3);

  const context = { state: 'running', baseLatency: 0, outputLatency: 0, currentTime: 100 };
  const clicks = [];
  const metronome = new Metronome(() => context);
  metronome.click = (when, downbeat) => clicks.push({ when, downbeat });
  const beats = [1, 1.5, 2, 2.5, 3, 10, 10.5];
  const tick = (time, playing = true) => metronome.tick({ time, rate: 1, playing, beats, isDownbeat: (i) => i % 2 === 0 });

  tick(1.4);
  assert.equal(clicks.length, 0, 'desligado não toca');
  metronome.toggle();
  tick(1.4);
  assert.deepEqual(clicks, [{ when: 100.1, downbeat: false }], 'só o 1,5, que está a menos de 0,2 s');
  tick(1.45);
  assert.equal(clicks.length, 1, 'não agenda de novo');
  tick(1.9);
  assert.equal(clicks.length, 2);
  tick(9.9);
  assert.equal(clicks.length, 3, 'depois do salto, só o que vem à frente');
  assert.equal(clicks.at(-1).downbeat, false);
  tick(10.4, false);
  tick(10.4);
  assert.equal(clicks.length, 4, 'depois da pausa, segue do ponto atual');
});

test('acervo: acha o vídeo no índice e traz os tempos validados', async () => {
  const song = { ...emptySong('Ingênuo', '2/4'), start: 1, end: 2, beats: [1, 1.5, 2], pickupBeats: 1 };
  const chart = { ...emptyDocument('z6nA_gmZcSM'), songs: [song] };
  const files = {
    'index.json': { charts: [{ videoId: 'z6nA_gmZcSM', title: 'Ingênuo' }] },
    'charts/z6nA_gmZcSM.chart.json': chart,
  };
  const fetchJson = async (path) => files[path];
  assert.equal((await findInAcervo('z6nA_gmZcSM', fetchJson)).title, 'Ingênuo');
  assert.equal(await findInAcervo('outro_video', fetchJson), null);
  const loaded = await loadFromAcervo('z6nA_gmZcSM', fetchJson);
  assert.deepEqual(timingOf(loaded.songs[0]), { timeSignature: '2/4', beats: [1, 1.5, 2], pickupBeats: 1 });
  await assert.rejects(loadFromAcervo('z6nA_gmZcSM', async () => ({ ...chart, songs: [{ ...song, beats: 'x' }] })));
  // Um arquivo do formato 1 ainda abre, como uma música.
  const { songs: _songs, ...rest } = chart;
  const v1 = { ...rest, ...song, schemaVersion: 1 };
  assert.equal((await loadFromAcervo('z6nA_gmZcSM', async () => v1)).songs[0].title, 'Ingênuo');
});
