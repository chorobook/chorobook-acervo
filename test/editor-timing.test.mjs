import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chartDocument, documentFileName } from '../site/editor/document.js';
import { loadDraft, removeDraft, saveDraft } from '../site/editor/draft.js';
import { History } from '../site/editor/history.js';
import {
  averageBpm,
  doubtful,
  measuresOf,
  newModel,
  place,
  placeAndRepair,
  repairDoubtful,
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

test('rascunho: salva, lê, recusa formato velho e apaga', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  const { timing, model } = placeAndRepair(newModel(bridgeResult()), '2/4');
  assert.equal(saveDraft(storage, 'z6nA_gmZcSM', { title: 'Ingênuo', timing, model }), true);
  const draft = loadDraft(storage, 'z6nA_gmZcSM');
  assert.equal(draft.title, 'Ingênuo');
  assert.deepEqual(draft.timing, timing);
  // O modelo lido do rascunho continua servindo para os encaixes.
  assert.deepEqual(place(draft.model, '2/4').timing, place(model, '2/4').timing);
  assert.equal(loadDraft(storage, 'outro_video'), null);

  data.set('chorobook-editor:velho', JSON.stringify({ version: 0, timing, model }));
  assert.equal(loadDraft(storage, 'velho'), null);
  data.set('chorobook-editor:quebrado', '{');
  assert.equal(loadDraft(storage, 'quebrado'), null);

  removeDraft(storage, 'z6nA_gmZcSM');
  assert.equal(loadDraft(storage, 'z6nA_gmZcSM'), null);
  const full = { ...storage, setItem: () => { throw new Error('cheio'); } };
  assert.equal(saveDraft(full, 'x', { title: '', timing, model }), false);
});

test('documento no formato do acervo', () => {
  const { timing } = placeAndRepair(newModel(bridgeResult()), '2/4');
  const chart = chartDocument('z6nA_gmZcSM', 'Ingênuo', timing);
  assert.equal(chart.videoId, 'z6nA_gmZcSM');
  assert.equal(chart.pickupBeats, 1);
  assert.equal(chart.beats.length, BEATS.length);
  assert.equal(documentFileName('z6nA_gmZcSM'), 'z6nA_gmZcSM.chart.json');
  assert.throws(() => chartDocument('z6nA_gmZcSM', '', { ...timing, beats: [2, 1] }));
});
