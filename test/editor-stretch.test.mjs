import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moveBorder, snapToPulse, stretchMeasure } from '../site/editor/stretch.js';
import { measuresOf } from '../site/editor/timing.js';

const round = (t) => Math.round(t * 1000) / 1000;
/** 2/4 a ♩ 120 de 10 s em diante: o compasso m começa em 10 + m s e dura 1 s. */
const timing = () => ({
  timeSignature: '2/4',
  meterChanges: [],
  freeMeasures: [],
  beats: Array.from({ length: 21 }, (_, i) => round(10 + i * 0.5)),
  pickupBeats: 0,
});
const spans = (t) => measuresOf(t).filter((m) => m.index >= 0).map((m) => [round(m.start), round(m.end)]);

test('empurrar pela direita: o compasso estica e os seguintes só andam', () => {
  const result = stretchMeasure(timing(), 2, 1.5, 'end');
  const s = spans(result);
  assert.deepEqual(s.slice(0, 4), [[10, 11], [11, 12], [12, 13.5], [13.5, 14.5]]);
  assert.equal(result.beats[5], 12.75);
});

test('empurrar pela esquerda: o fim fica e os anteriores andam', () => {
  const s = spans(stretchMeasure(timing(), 2, 1.5, 'start'));
  assert.deepEqual(s.slice(0, 4), [[9.5, 10.5], [10.5, 11.5], [11.5, 13], [13, 14]]);
});

test('empurrar até um travado: o vizinho sem mudança encaixa', () => {
  const s = spans(stretchMeasure(timing(), 2, 1.5, 'end', [5]));
  assert.deepEqual(s.slice(2, 6), [[12, 13.5], [13.5, 14.5], [14.5, 15], [15, 16]]);
});

test('empurrar pela esquerda até um travado: o compasso logo depois dele encaixa', () => {
  const s = spans(stretchMeasure(timing(), 4, 1.5, 'start', [1]));
  assert.deepEqual(s.slice(0, 6), [[10, 11], [11, 12], [12, 12.5], [12.5, 13.5], [13.5, 15], [15, 16]]);
});

test('travado: não estica, e encostado no travado pela esquerda pede Alt', () => {
  assert.match(stretchMeasure(timing(), 2, 1.5, 'end', [2]).error, /travado/);
  assert.match(stretchMeasure(timing(), 2, 1.5, 'start', [1]).error, /Alt/);
});

test('pela esquerda não passa do começo do vídeo', () => {
  const early = { ...timing(), beats: timing().beats.map((b) => round(b - 9.8)) };
  assert.match(stretchMeasure(early, 1, 2, 'start').error, /antes do vídeo/);
});

test('apertar: só a divisa anda, o resto fica', () => {
  const s = spans(moveBorder(timing(), 3, 13.25));
  assert.deepEqual(s.slice(1, 5), [[11, 12], [12, 13.25], [13.25, 14], [14, 15]]);
});

test('apertar: não com travado nem nas pontas, e não encolhe demais', () => {
  assert.match(moveBorder(timing(), 3, 13.25, [3]).error, /travado/);
  assert.match(moveBorder(timing(), 0, 10).error, /primeiro/);
  const s = spans(moveBorder(timing(), 3, 20));
  assert.deepEqual(s[3], [13.8, 14]);
});

test('ímã: vai à batida ouvida perto; longe, fica onde está', () => {
  const pulses = [{ time: 12 }, { time: 12.52 }, { time: 13 }];
  assert.equal(snapToPulse(12.48, pulses, 0.06), 12.52);
  assert.equal(snapToPulse(12.3, pulses, 0.06), 12.3);
});

test('o último compasso (sem o tempo 1 seguinte): a penúltima borda não leva o fim, e a última estica certo', () => {
  // 20 tempos: o compasso 10 (índice 9) termina estimado em 20 s, sem batida de fechamento.
  const open = { ...timing(), beats: Array.from({ length: 20 }, (_, i) => round(10 + i * 0.5)) };
  assert.deepEqual(spans(open).at(-1), [19, 20]);
  const squeezed = spans(moveBorder(open, 9, 19.4));
  assert.deepEqual(squeezed.at(-2), [18, 19.4], 'o penúltimo cresce até a borda');
  assert.deepEqual(squeezed.at(-1), [19.4, 20], 'o fim do último fica onde estava');
  const end = measuresOf(open).at(-1);
  const stretched = spans(stretchMeasure(open, 9, 1.6, 'end'));
  assert.deepEqual(stretched.at(-1), [end.start, round(end.start + 1.6)], 'a última borda vai aonde foi puxada');
  const fromStart = spans(stretchMeasure(open, 9, 1.4, 'start'));
  assert.deepEqual(fromStart.at(-1), [18.6, 20], 'pela esquerda, o fim estimado fica');
});
