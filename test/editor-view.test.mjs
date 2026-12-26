import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENVIO_BASE, findInAcervo, loadEnvio, loadFromAcervo, resumeText, songsFromDocument, timingOf } from '../site/editor/acervo.js';
import { firstAfter, Metronome } from '../site/editor/metronome.js';
import { emptyDocument, emptySong } from '../site/vendor/chorobook.js';

test('metrônomo: agenda à frente, sem repetir e sem tocar o passado depois de um salto', () => {
  assert.equal(firstAfter([1, 2, 3], 0), 0);
  assert.equal(firstAfter([1, 2, 3], 2), 2);
  assert.equal(firstAfter([1, 2, 3], 9), 3);

  const context = { state: 'running', baseLatency: 0, outputLatency: 0, currentTime: 100 };
  const clicks = [];
  const metronome = new Metronome(() => context);
  metronome.click = (when, downbeat) => clicks.push({ when, downbeat });
  const beats = [1, 1.5, 2, 2.5, 3, 10, 10.5];
  const tick = (time, playing = true) => metronome.tick({ time, rate: 1, playing, beats, kindOf: (i) => (i === 3 ? null : i % 2 === 0 ? 'down' : 'beat') });

  tick(1.4);
  assert.equal(clicks.length, 0, 'desligado não toca');
  metronome.toggle();
  tick(1.4);
  assert.deepEqual(clicks, [{ when: 100.1, downbeat: false }], 'só o 1,5, que está a menos de 0,2 s');
  tick(1.45);
  assert.equal(clicks.length, 1, 'não agenda de novo');
  tick(1.9);
  assert.equal(clicks.length, 2);
  tick(2.4);
  assert.equal(clicks.length, 2, 'tempo sem bipe (dentro de compasso livre)');
  tick(9.9);
  assert.equal(clicks.length, 3, 'depois do salto, só o que vem à frente');
  assert.equal(clicks.at(-1).downbeat, false);
  tick(10.4, false);
  tick(10.4);
  assert.equal(clicks.length, 4, 'depois da pausa, segue do ponto atual');
});

test('metrônomo: prime() prepara o som no clique (uma vez só) e o toggle depois liga sem criar outro', () => {
  let created = 0;
  let resumed = 0;
  const context = { state: 'suspended', resume: () => { resumed++; context.state = 'running'; return Promise.resolve(); } };
  const metronome = new Metronome(() => { created++; return context; });
  metronome.prime();
  assert.equal(created, 1);
  assert.equal(resumed, 1);
  assert.equal(metronome.on, false, 'preparar não liga');
  metronome.toggle();
  assert.equal(metronome.on, true);
  assert.equal(created, 1, 'liga com o som já preparado');
  assert.equal(resumed, 1);
  // set: liga ou desliga sem mexer no som (ao recarregar, o som espera o clique do play).
  const later = new Metronome(() => { created++; return context; });
  later.set(true);
  assert.equal(later.on, true);
  assert.equal(created, 1, 'set não cria o som');
  later.set(false);
  assert.equal(later.on, false);
});

test('acervo: acha o vídeo no índice e traz os tempos validados', async () => {
  const song = { ...emptySong('Ingênuo', '2/4'), start: 1, end: 2, beats: [1, 1.5, 2], pickupBeats: 1, freeMeasures: [0] };
  const chart = { ...emptyDocument('z6nA_gmZcSM'), songs: [song] };
  const files = {
    'index.json': { charts: [{ videoId: 'z6nA_gmZcSM', title: 'Ingênuo' }] },
    'charts/z6nA_gmZcSM.chart.json': chart,
  };
  const fetchJson = async (path) => files[path];
  assert.equal((await findInAcervo('z6nA_gmZcSM', fetchJson)).title, 'Ingênuo');
  assert.equal(await findInAcervo('outro_video', fetchJson), null);
  const loaded = await loadFromAcervo('z6nA_gmZcSM', fetchJson);
  assert.deepEqual(timingOf(loaded.songs[0]), { timeSignature: '2/4', meterChanges: [], freeMeasures: [0], beats: [1, 1.5, 2], pickupBeats: 1 });
  await assert.rejects(loadFromAcervo('z6nA_gmZcSM', async () => ({ ...chart, songs: [{ ...song, beats: 'x' }] })));
  // Um envio em moderação vem do branch dele, com as etapas concluídas.
  const paths = [];
  const sent = await loadEnvio(7, 'z6nA_gmZcSM', async (path) => (paths.push(path), { ...chart, songs: [{ ...song, completed: ['tempo', 'review'] }] }));
  assert.deepEqual(paths, [`${ENVIO_BASE}/envio/7/charts/z6nA_gmZcSM.chart.json`]);
  const [kept] = songsFromDocument(sent, { keepCompleted: true });
  assert.deepEqual(kept.completed, ['tempo', 'review']);
  assert.deepEqual(kept.range, { from: song.start, to: song.end });
  assert.deepEqual(songsFromDocument(sent)[0].completed, [], 'uma versão nova volta a ficar em edição');
});

test('músicas no vídeo: espaços livres, música nova, limites, ordem e onde a agulha está', async () => {
  const { fitsBetween, gapsOf, insertSong, limitsOf, newSongRange, songIndexAt, songName } = await import('../site/editor/songs.js');
  const songs = [
    { title: 'Ingênuo', range: { from: 10, to: 100 } },
    { title: '', range: { from: 150, to: 200 } },
  ];
  assert.deepEqual(gapsOf(songs, 300), [{ from: 0, to: 10 }, { from: 100, to: 150 }, { from: 200, to: 300 }]);
  assert.deepEqual(newSongRange(songs, 300), { from: 200, to: 300 }, 'depois da última');
  assert.deepEqual(newSongRange(songs, 202), { from: 100, to: 150 }, 'senão, o maior espaço');
  assert.equal(newSongRange([{ range: { from: 0, to: 100 } }], 103), null);
  assert.deepEqual(newSongRange([{ title: '', range: null }], 60), { from: 0, to: 60 });
  // Pela agulha (o botão "+ Nova música"):
  assert.deepEqual(newSongRange(songs, 300, 120), { from: 120, to: 150 }, 'num espaço: da agulha até a seguinte');
  assert.deepEqual(newSongRange(songs, 300, 147), { from: 100, to: 150 }, 'perto demais do fim: o espaço todo');
  assert.deepEqual(newSongRange(songs, 300, 50), { from: 100, to: 150 }, 'dentro de uma música: o espaço depois dela');
  assert.deepEqual(newSongRange(songs, 202, 180), { from: 100, to: 150 }, 'sem espaço depois: o maior');
  assert.deepEqual(limitsOf(songs, 0, 300), { min: 0, max: 150 });
  assert.deepEqual(limitsOf(songs, 1, 300), { min: 100, max: 300 });
  assert.equal(fitsBetween(songs, 0, { from: 5, to: 150 }, 300), true);
  assert.equal(fitsBetween(songs, 0, { from: 5, to: 151 }, 300), false);
  assert.equal(fitsBetween(songs, 1, { from: 120, to: 123 }, 300), false, 'curto demais');
  const added = insertSong(songs, { title: 'Meio', range: { from: 110, to: 140 } });
  assert.equal(added.index, 1);
  assert.deepEqual(added.songs.map((s) => s.title), ['Ingênuo', 'Meio', '']);
  assert.equal(insertSong(songs, { title: 'Fim', range: { from: 250, to: 280 } }).index, 2);
  assert.deepEqual([5, 50, 120, 160].map((t) => songIndexAt(songs, t)), [-1, 0, -1, 1]);
  assert.equal(songName(songs, 1), 'Música 2');
  assert.equal(songName(songs, 0), 'Ingênuo');
});

test('continuar uma correção: avisa se a versão publicada passou da do rascunho', () => {
  assert.match(resumeText(2), /^Continuando a correção/);
  assert.match(resumeText(2, 2), /^Continuando a correção/);
  assert.match(resumeText(2, 3), /mudou desde que esta correção começou \(era a 2, agora é a 3\)/);
});
