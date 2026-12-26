import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  listenSpan,
  measuresText,
  relistened,
  selectionBpm,
  toEnd,
  withFree,
  withMeasureAtStart,
  withMeasuresAtEnd,
  withMeterFrom,
  withoutSelection,
  withTempo,
} from '../site/editor/selection.js';
import { measuresOf } from '../site/editor/timing.js';

const round = (t) => Math.round(t * 1000) / 1000;
/** 2/4 a ♩ 120 de 10 s em diante, sem anacruse: compasso m começa em 10 + m s. */
const beatsFrom = (start, count, step = 0.5) => Array.from({ length: count }, (_, i) => round(start + i * step));
const timing = (extra = {}) => ({
  timeSignature: '2/4',
  meterChanges: [],
  freeMeasures: [],
  beats: beatsFrom(10, 20),
  pickupBeats: 0,
  ...extra,
});
const measureStarts = (t) => measuresOf(t).filter((m) => m.index >= 0).map((m) => m.start);

test('seleção: texto, andamento e até o fim', () => {
  assert.equal(measuresText(2, 2), 'compasso 3');
  assert.equal(measuresText(0, 4), 'compassos 1 a 5');
  assert.equal(Math.round(selectionBpm(timing(), 1, 3)), 120);
  assert.equal(selectionBpm(timing({ freeMeasures: [2] }), 1, 3), null);
  // O último compasso (sem o começo do seguinte) também tem andamento: o dos tempos dele.
  assert.equal(Math.round(selectionBpm(timing(), 8, 9)), 120);
  assert.equal(Math.round(selectionBpm(timing(), 9, 9)), 120);
  assert.equal(Math.round(selectionBpm(timing({ beats: beatsFrom(10, 19) }), 9, 9)), 120, 'só com o tempo 1: o andamento do fim');
  assert.deepEqual(toEnd(timing(), { from: 3, to: 4 }), { from: 3, to: 9 });
  assert.deepEqual(toEnd(timing(), { from: 3, to: 9 }), { from: 3, to: 3 });
});

test('seleção: ♩ nos compassos escolhidos, os seguintes deslocam', () => {
  const next = withTempo(timing(), 2, 3, 60);
  // Compassos 3 e 4 (índices 2 e 3) passam a durar 2 s cada; o 5 começa 2 s depois.
  assert.deepEqual(measureStarts(next).slice(0, 6), [10, 11, 12, 14, 16, 17]);
  assert.equal(next.beats.length, 20);
  assert.equal(next.beats.at(-1), round(19.5 + 2));
  // No último compasso não há o que deslocar.
  assert.deepEqual(withTempo(timing(), 9, 9, 60).beats.slice(-2), [19, 20]);
  assert.match(withTempo(timing(), 2, 3, 5).error, /entre 10 e 300/);
  assert.match(withTempo(timing({ freeMeasures: [3] }), 2, 3, 100).error, /compasso 4 é livre/);
});

test('seleção: fórmula a partir de um compasso, as mudanças adiante ficam no mesmo tempo', () => {
  const waltz = withMeterFrom(timing(), 4, '3/4');
  assert.deepEqual(waltz.meterChanges, [{ measure: 4, timeSignature: '3/4' }]);
  // 8 tempos em 2/4 e 12 em 3/4: 4 + 4 compassos.
  assert.equal(measureStarts(waltz).length, 8);
  assert.equal(withMeterFrom(waltz, 5, '3/4'), null, 'já é 3/4 ali');
  // A primeira fórmula mudada: a valsa continua começando no tempo 8 (compasso 3 em 3/4).
  const first = withMeterFrom(waltz, 0, '4/4');
  assert.equal(first.timeSignature, '4/4');
  assert.deepEqual(first.meterChanges, [{ measure: 2, timeSignature: '3/4' }]);
  // Voltar ao 2/4 no ponto da mudança tira a mudança.
  assert.deepEqual(withMeterFrom(waltz, 4, '2/4').meterChanges, []);
  // O livre segue o tempo onde estava.
  const free = withMeterFrom(timing({ freeMeasures: [6] }), 0, '4/4');
  assert.deepEqual(free.freeMeasures, [3]);
});

test('seleção: livre liga e desliga', () => {
  const on = withFree(timing({ freeMeasures: [5] }), 2, 3);
  assert.deepEqual(on.freeMeasures, [2, 3, 5]);
  assert.deepEqual(withFree(on, 2, 3).freeMeasures, [5]);
  assert.deepEqual(withFree(timing({ freeMeasures: [2] }), 2, 3).freeMeasures, [2, 3], 'com um só livre, liga os dois');
});

test('seleção: apagar só no começo ou no fim', () => {
  const t = timing({ pickupBeats: 1, beats: beatsFrom(9.5, 21), meterChanges: [{ measure: 6, timeSignature: '3/4' }], freeMeasures: [1, 7] });
  const start = withoutSelection(t, 0, 1);
  assert.equal(start.pickupBeats, 0);
  assert.equal(start.beats[0], 12);
  assert.deepEqual(start.meterChanges, [{ measure: 4, timeSignature: '3/4' }]);
  assert.deepEqual(start.freeMeasures, [5]);
  const intoWaltz = withoutSelection(t, 0, 6);
  assert.equal(intoWaltz.timeSignature, '3/4');
  assert.deepEqual(intoWaltz.meterChanges, []);
  const end = withoutSelection(t, 6, 8);
  assert.equal(end.beats.at(-1), 15.5);
  assert.deepEqual(end.meterChanges, []);
  assert.deepEqual(end.freeMeasures, [1]);
  assert.match(withoutSelection(t, 2, 3).error, /começo ou no fim/);
  assert.match(withoutSelection(timing(), 0, 9).error, /todos/);
});

test('seleção: trecho para ouvir de novo, com pelo menos 5 s', () => {
  const bounds = { from: 8, to: 40 };
  assert.deepEqual(listenSpan(timing(), 4, 4, bounds), { from: 13.5, to: 19 });
  assert.deepEqual(listenSpan(timing(), 2, 6, bounds), { from: 11.5, to: 19 });
  assert.deepEqual(listenSpan(timing(), 8, 9, bounds), { from: 17.5, to: 40 }, 'até o fim: até o fim da música');
  assert.deepEqual(listenSpan(timing(), 0, 0, { from: 9.8, to: 13 }), { from: 9.8, to: 13 }, 'sem espaço: o que couber');
});

test('seleção: ouvir de novo', () => {
  // A escuta acha os compassos 3 e 4 um pouco mais lentos (tempo de 0,6 s).
  const heard = [...beatsFrom(11.5, 2), ...beatsFrom(12, 5, 0.6), ...beatsFrom(14.9, 10)];
  const next = relistened(timing(), 2, 3, heard);
  assert.deepEqual(next.beats.slice(4, 10), [12, 12.6, 13.2, 13.8, 14.4, 14.9]);
  assert.equal(next.beats.length, 20);
  // No dobro do andamento: um tempo ouvido sim, outro não.
  const double = beatsFrom(11, 30, 0.25);
  assert.deepEqual(relistened(timing(), 2, 3, double).beats.slice(4, 9), [12, 12.5, 13, 13.5, 14]);
  // Até o fim: o que vem depois sai da escuta, com outro número de tempos.
  const tail = relistened(timing({ freeMeasures: [8] }), 6, 9, beatsFrom(16, 12, 0.4));
  assert.deepEqual(tail.beats.slice(11, 14), [15.5, 16, 16.4]);
  assert.equal(tail.beats.length, 13 + 11);
  assert.deepEqual(tail.freeMeasures, []);
  assert.match(relistened(timing(), 2, 3, [12, 12.5]).error, /suficientes/);
});

test('setas do andamento: um a um, cinco com Shift, dentro dos limites', async () => {
  const { stepValue } = await import('../site/editor/stepper.js');
  const limits = { min: 20, max: 400 };
  assert.equal(stepValue('112', 1, limits), 113);
  assert.equal(stepValue('112,6', -5, limits), 108);
  assert.equal(stepValue('398', 5, limits), 400);
  assert.equal(stepValue('21', -5, limits), 20);
  assert.equal(stepValue('', 1, limits), null);
  assert.equal(stepValue('abc', 1, limits), null);
});

test('seleção: compasso no fim, no andamento e na fórmula do último', () => {
  const t = timing();
  const { timing: one, end } = withMeasuresAtEnd(t);
  assert.equal(measureStarts(one).length, 11);
  assert.deepEqual(one.beats.slice(-3), [19.5, 20, 20.5]);
  assert.equal(end, 21, 'o novo último compasso termina um tempo depois do último');
  assert.equal(measureStarts(withMeasuresAtEnd(t, 3).timing).length, 13);
  // Último compasso incompleto (3 tempos em 2/4): completa e acrescenta.
  const odd = withMeasuresAtEnd(timing({ beats: beatsFrom(10, 21) }));
  assert.equal(odd.timing.beats.length, 24);
  // Em 3/4 a partir do compasso 8, os novos vêm em 3/4; o livre do fim não entra no andamento.
  const mixed = withMeasuresAtEnd(timing({ meterChanges: [{ measure: 8, timeSignature: '3/4' }], beats: beatsFrom(10, 22) }));
  assert.equal(mixed.timing.beats.length - 22, 3);
  const slow = timing({ beats: [...beatsFrom(10, 18), 20, 26], freeMeasures: [8] });
  assert.equal(withMeasuresAtEnd(slow).timing.beats.at(-1) - 26, 1, 'dois tempos de 0,5 s depois do livre');
  assert.match(withMeasuresAtEnd(timing({ beats: [10, 14], freeMeasures: [0] })).error, /livres/);
});

test('seleção: compasso no início', () => {
  const { timing: next, start } = withMeasureAtStart(timing({ freeMeasures: [5], meterChanges: [{ measure: 4, timeSignature: '3/4' }] }));
  assert.deepEqual(next.beats.slice(0, 3), [9, 9.5, 10], 'dois tempos antes, no ♩ do começo');
  assert.equal(start, 9);
  assert.equal(measureStarts(next)[1], 10, 'o antigo compasso 1 vira o 2, no mesmo lugar');
  assert.deepEqual(next.freeMeasures, [6]);
  assert.deepEqual(next.meterChanges, [{ measure: 5, timeSignature: '3/4' }]);
  const pickup = withMeasureAtStart(timing({ pickupBeats: 1 })).timing;
  assert.deepEqual([pickup.pickupBeats, pickup.beats.length, measureStarts(pickup)[0]], [0, 21, 9.5], 'a anacruse vira o fim do compasso novo');
  assert.match(withMeasureAtStart(timing({ beats: beatsFrom(0.4, 20) })).error, /não cabe/i);
});
