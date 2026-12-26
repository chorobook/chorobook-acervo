import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chartDocument, documentFileName } from '../site/editor/document.js';
import { loadDraft, removeDraft, saveDraft } from '../site/editor/draft.js';
import { History } from '../site/editor/history.js';
import {
  averageBpm,
  doubtful,
  firstMeasureTime,
  heardBeats,
  withReheard,
  measureAt,
  measureStatus,
  measuresOf,
  newModel,
  place,
  placeAndRepair,
  repairDoubtful,
  startAt,
  withFactor,
  withPickup,
  withShift,
  withTimeSignature,
} from '../site/editor/timing.js';

const FPS = 50;
const START = 9;
const END = 41;
const round = (t) => Math.round(t * 1000) / 1000;
/** 120 bpm de 10 s a 40 s; tempos 1 a cada dois, a partir do segundo tempo (anacruse de um). */
const BEATS = Array.from({ length: 61 }, (_, i) => round(10 + i * 0.5));
const DOWNBEATS = BEATS.filter((_, i) => i % 2 === 1);

const base64 = (values) => Buffer.from(new Float32Array(values).buffer).toString('base64');
function logits(times) {
  const frames = Array.from({ length: (END - START) * FPS }, () => -6);
  for (const t of times) frames[Math.round((t - START) * FPS)] = 6;
  return base64(frames);
}
/** Uma resposta da ponte como ela chega. */
function bridgeResult(beats = BEATS) {
  return {
    beats,
    downbeats: DOWNBEATS,
    analysis: { start: START, fps: FPS, beat: logits(BEATS), downbeat: logits(DOWNBEATS) },
    millis: 4000,
  };
}

test('do resultado da ponte aos compassos: anacruse, sem dúvidas, ♩ 120', () => {
  const { timing, model, changed } = placeAndRepair(newModel(bridgeResult()), '2/4');
  assert.equal(changed, 0);
  assert.equal(timing.timeSignature, '2/4');
  assert.equal(timing.pickupBeats, 1);
  assert.deepEqual(timing.beats, BEATS);
  assert.equal(model.factor, 1);
  assert.deepEqual(doubtful(timing, model), []);
  assert.equal(Math.round(averageBpm(timing)), 120);

  const measures = measuresOf(timing);
  assert.equal(measures[0].index, -1, 'a anacruse vem primeiro');
  assert.deepEqual(measures[0].beats, [10]);
  assert.equal(measures[1].start, 10.5);
  assert.deepEqual(measures[1].beats, [10.5, 11]);
  assert.equal(measures[1].bpm, 120, '♩ no primeiro compasso');
  assert.equal(measures[2].bpm, null, 'e não de novo enquanto não muda');
  assert.equal(measures[1].meter, '2/4', 'a fórmula no primeiro compasso');
  assert.equal(measures[2].meter, null, 'e não de novo enquanto não muda');
  assert.ok(measures.at(-1).end > measures.at(-1).start, 'o último compasso, incompleto, tem largura');
  assert.equal(Math.round(averageBpm(withPickup(model, timing, -1).timing)), 120, 'a média não depende da anacruse');
});

test('um tempo que o modelo perdeu é refeito na limpeza', () => {
  const missing = BEATS.filter((t) => t !== 20);
  const model = newModel(bridgeResult(missing));
  assert.ok(model.beats.some((t) => Math.abs(t - 20) < 0.03), 'o tempo de 20 s voltou');
});

test('um tempo fora do lugar fica em dúvida e é refeito', () => {
  const placed = place(newModel(bridgeResult()), '2/4');
  const beats = placed.timing.beats.map((t) => (t === 20 ? 20.2 : t));
  const timing = { ...placed.timing, beats };
  const doubts = doubtful(timing, placed.model);
  assert.ok(doubts.length > 0);
  const fixed = repairDoubtful(timing, placed.model);
  assert.ok(fixed.changed > 0);
  assert.ok(fixed.timing.beats.some((t) => Math.abs(t - 20) < 0.03));
  assert.deepEqual(doubtful(fixed.timing, fixed.model), []);
});

test('÷2, ×2, compasso, anacruse e sincronia', () => {
  const { timing, model } = placeAndRepair(newModel(bridgeResult()), '2/4');

  const half = withFactor(model, timing, 2);
  assert.equal(half.model.factor, 2);
  assert.ok(Math.abs(half.timing.beats.length - BEATS.length / 2) <= 1);
  const doubled = withFactor(model, timing, 0.5);
  assert.equal(doubled.timing.beats.length, BEATS.length * 2 - 1);
  assert.equal(withFactor(doubled.model, doubled.timing, 0.5), null, '×2 só uma vez');

  const four = withTimeSignature(model, '4/4');
  assert.equal(four.timing.timeSignature, '4/4');
  assert.equal(four.model.factor, 1);

  const earlier = withPickup(model, timing, -1);
  assert.equal(earlier.timing.pickupBeats, 0);
  assert.equal(withPickup(earlier.model, earlier.timing, -1), null, 'não passa de 0');
  assert.equal(withPickup(model, timing, 1), null, 'nem do último tempo do compasso');

  const later = withShift(model, timing, 10);
  assert.equal(later.model.shift, 0.01);
  assert.equal(later.timing.beats[0], 10.01);
  assert.deepEqual(doubtful(later.timing, later.model), [], 'as notas do modelo andam junto');
  // O próximo encaixe mantém a sincronia.
  assert.equal(place(later.model, '2/4').timing.beats[0], 10.01);
});

test('situação dos compassos, batidas ouvidas, agulha e começa aqui', () => {
  const { timing, model } = placeAndRepair(newModel(bridgeResult()), '2/4');
  const count = measuresOf(timing).filter((m) => m.index >= 0).length;
  assert.deepEqual(measureStatus(timing, model), Array(count).fill('ok'));
  const moved = (ms) => ({ ...timing, beats: timing.beats.map((b) => round(b + ms / 1000)) });
  assert.equal(measureStatus(moved(80), model)[3], 'near');
  assert.equal(measureStatus(moved(200), model)[3], 'off');
  assert.equal(measureStatus(timing, model, [3])[3], 'off', 'em dúvida conta como fora');
  assert.deepEqual(measureStatus(timing, null), Array(count).fill('unknown'));
  // Deslocar tudo pelo editor leva junto as batidas ouvidas: continua alinhado.
  const shifted = withShift(model, timing, 100);
  assert.deepEqual(measureStatus(shifted.timing, shifted.model), Array(count).fill('ok'));

  const heard = heardBeats(shifted.model);
  assert.equal(heard.length, BEATS.length);
  assert.deepEqual(heard[0], { time: 10.1, down: false });
  assert.deepEqual(heard[1], { time: 10.6, down: true });
  assert.deepEqual(heardBeats(null), []);

  assert.equal(measureAt(timing, 10.2), -1, 'anacruse');
  assert.equal(measureAt(timing, 10.7), 0);
  assert.equal(measureAt(timing, 11.6), 1);
  assert.equal(measureAt(timing, 5), null);

  assert.equal(firstMeasureTime(timing), 10.5);
  const started = startAt(model, timing, 10.53);
  assert.equal(firstMeasureTime(started.timing), 10.53);
  assert.equal(started.model.shift, 0.03);
});

test('sem o resultado do modelo (vindo do acervo), os ajustes da grade seguem', () => {
  const { timing } = placeAndRepair(newModel(bridgeResult()), '2/4');
  assert.deepEqual(doubtful(timing, null), []);
  const shifted = withShift(null, timing, -10);
  assert.equal(shifted.model, null);
  assert.equal(shifted.timing.beats[0], 9.99);
  const pickup = withPickup(null, timing, -1);
  assert.equal(pickup.model, null);
  assert.equal(pickup.timing.pickupBeats, 0);
  assert.equal(startAt(null, timing, 11).timing.beats[1], 11);
});

test('desfazer guarda os estados até o limite', () => {
  const history = new History(2);
  assert.equal(history.canUndo, false);
  assert.equal(history.undo(), null);
  history.push('a');
  history.push('b');
  history.push('c');
  assert.equal(history.undo(), 'c');
  assert.equal(history.undo(), 'b');
  assert.equal(history.undo(), null, 'o mais antigo saiu pelo limite');
});

test('rascunho: salva as músicas, lê, recusa o que não serve e apaga', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  const { timing, model } = placeAndRepair(newModel(bridgeResult()), '2/4');
  const range = { from: 10, to: 40 };
  const songs = [
    { title: 'Ingênuo', performers: [{ name: 'Conjunto' }], key: 'Dm', range, timeSignature: '2/4', timing, model, cifra: { parts: [{ label: 'A', startMeasure: 0 }], chords: [], endings: [] }, completed: ['tempo'] },
    { title: '', range: { from: 60, to: 90 }, timeSignature: '3/4' },
  ];
  assert.ok(saveDraft(storage, 'z6nA_gmZcSM', { songs, current: 1, transcriber: 'Ana' }));
  const draft = loadDraft(storage, 'z6nA_gmZcSM');
  assert.equal(draft.current, 1);
  assert.equal(draft.transcriber, 'Ana');
  assert.deepEqual([draft.songs[0].performers, draft.songs[0].key], [[{ name: 'Conjunto' }], 'Dm']);
  assert.equal(draft.songs.length, 2);
  assert.deepEqual(draft.songs[0].timing, timing);
  assert.deepEqual(draft.songs[0].completed, ['tempo']);
  assert.deepEqual(draft.songs[0].cifra.parts, [{ label: 'A', startMeasure: 0 }]);
  assert.deepEqual(draft.songs[1], { title: '', composers: [], performers: [], arrangers: [], source: '', tracks: [], key: '', range: { from: 60, to: 90 }, timeSignature: '3/4', timing: null, model: null, cifra: null, completed: [], locks: [], wave: null, confirmed: false });
  // O modelo lido do rascunho continua servindo para os encaixes.
  assert.deepEqual(place(draft.songs[0].model, '2/4').timing, place(model, '2/4').timing);
  assert.equal(loadDraft(storage, 'outro_video'), null);

  data.set('chorobook-editor:velho', JSON.stringify({ version: 1, savedAt: 'x', title: 'Velho', range, timing, model }));
  assert.equal(loadDraft(storage, 'velho'), null);
  data.set('chorobook-editor:quebrado', '{');
  assert.equal(loadDraft(storage, 'quebrado'), null);
  data.set('chorobook-editor:torto', JSON.stringify({ version: 2, songs: [{ timing: { beats: 'x' } }] }));
  assert.equal(loadDraft(storage, 'torto'), null);
  data.set('chorobook-editor:vazio', JSON.stringify({ version: 2, songs: [] }));
  assert.equal(loadDraft(storage, 'vazio'), null);

  removeDraft(storage, 'z6nA_gmZcSM');
  assert.equal(loadDraft(storage, 'z6nA_gmZcSM'), null);
  const full = { ...storage, setItem: () => { throw new Error('cheio'); } };
  assert.equal(saveDraft(full, 'x', { songs, current: 0 }), null);
});

test('compasso variável: fórmula onde muda, compassos livres e sem conferência do modelo', () => {
  const { timing, model } = placeAndRepair(newModel(bridgeResult()), '2/4');
  const variable = { ...timing, meterChanges: [{ measure: 2, timeSignature: '3/4' }], freeMeasures: [4] };
  const measures = measuresOf(variable).filter((m) => m.index >= 0);
  assert.equal(measures[2].meter, '3/4');
  assert.equal(measures[1].meter, null);
  assert.equal(measures[2].beats.length, 3);
  assert.equal(measures[1].beats.length, 2);
  assert.equal(measures[4].free, true);
  assert.equal(measures[4].meter, null, 'o livre não tem fórmula');
  assert.equal(measures[5].meter, '3/4', 'ela volta depois do livre');
  assert.equal(measures[4].rawBpm, null);
  assert.equal(measures.length, 1 + 1 + Math.ceil((BEATS.length - 1 - 4) / 3));
  assert.deepEqual(doubtful(variable, model), []);
  // Rascunho antigo, sem os campos: compasso fixo.
  const { meterChanges: _m, freeMeasures: _f, ...old } = timing;
  assert.equal(measuresOf(old).length, measuresOf(timing).length);
});

test('documento no formato do acervo', () => {
  const { timing } = placeAndRepair(newModel(bridgeResult()), '2/4');
  const range = { from: 9, to: 41 };
  const document = chartDocument('z6nA_gmZcSM', [{ title: 'Ingênuo', range, timing }]);
  assert.equal(document.schemaVersion, 3);
  assert.equal(document.videoId, 'z6nA_gmZcSM');
  const [song] = document.songs;
  assert.equal(song.title, 'Ingênuo');
  assert.equal(song.pickupBeats, 1);
  assert.equal(song.beats.length, BEATS.length);
  assert.deepEqual([song.start, song.end], [9, 41]);
  assert.equal(documentFileName('z6nA_gmZcSM'), 'z6nA_gmZcSM.chart.json');
  // Com os dados da revisão e as cifras.
  const cifra = { parts: [{ label: 'A', startMeasure: 0 }], chords: [{ measure: 0, beat: 0, name: 'Dm' }], endings: [{ measure: 1, number: 1 }] };
  const full = chartDocument('z6nA_gmZcSM', [{ title: 'Ingênuo', performers: [{ name: 'Conjunto' }], key: 'Dm', range, timing, cifra }], 'Ana');
  assert.equal(full.transcriber, 'Ana');
  assert.deepEqual([full.songs[0].performers, full.songs[0].key], [[{ name: 'Conjunto' }], 'Dm']);
  assert.deepEqual(full.songs[0].chords, cifra.chords);
  assert.deepEqual(full.songs[0].endings, cifra.endings);
  assert.throws(() => chartDocument('z6nA_gmZcSM', [{ title: '', range, timing: { ...timing, beats: [2, 1] } }]));
  assert.throws(() => chartDocument('z6nA_gmZcSM', [{ title: '', range: { from: 20, to: 41 }, timing }]), /entre/);
  const later = { title: 'Outra', range: { from: 50, to: 60 }, timing: { ...timing, beats: [51, 52], pickupBeats: 0 } };
  assert.equal(chartDocument('z6nA_gmZcSM', [{ title: 'Ingênuo', range, timing }, later]).songs.length, 2);
  assert.throws(() => chartDocument('z6nA_gmZcSM', [later, { title: 'Ingênuo', range, timing }]), /sobrepõem/);
});

test('música que começa num compasso livre: a fórmula vai no primeiro compasso medido', () => {
  const { timing } = placeAndRepair(newModel(bridgeResult()), '2/4');
  const measures = measuresOf({ ...timing, freeMeasures: [0] }).filter((m) => m.index >= 0);
  assert.deepEqual(measures.slice(0, 3).map((m) => m.meter), [null, '2/4', null]);
});

test('o trecho ouvido de novo substitui as batidas ouvidas nele, e anda com a sincronia', () => {
  const model = { result: { beats: [1, 2, 3, 4, 5, 6], downbeats: [1, 5] }, beats: [], factor: null, shift: 0.5, estimated: [] };
  // No vídeo, o trecho vai de 3,4 a 5,6 (2,9 a 5,1 sem a sincronia): cobre as batidas 3, 4 e 5.
  const again = withReheard(model, { from: 3.4, to: 5.6 }, { beats: [3.45, 4.45, 5.45, 7], downbeats: [3.45] });
  assert.deepEqual(heardBeats(again), [
    { time: 1.5, down: true },
    { time: 2.5, down: false },
    { time: 3.45, down: true },
    { time: 4.45, down: false },
    { time: 5.45, down: false },
    { time: 6.5, down: false },
  ]);
  // Ouvir de novo por cima de parte do trecho: o novo vale nele, o resto do anterior fica; a
  // sincronia leva tudo junto.
  const twice = withReheard(again, { from: 3.4, to: 4.6 }, { beats: [4], downbeats: [] });
  assert.equal(twice.reheard.length, 2);
  assert.deepEqual(heardBeats({ ...twice, shift: 0.6 }).map((b) => b.time), [1.6, 2.6, 4.1, 5.55, 6.6]);
  assert.equal(withReheard(null, { from: 0, to: 1 }, { beats: [], downbeats: [] }), null, 'tempos do acervo seguem sem modelo');
});
