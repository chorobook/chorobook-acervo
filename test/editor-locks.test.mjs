import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepLocks, lockedIn, locksWithin, toggleLocks } from '../site/editor/locks.js';
import { withTempo } from '../site/editor/selection.js';
import { measuresOf } from '../site/editor/timing.js';

const round = (t) => Math.round(t * 1000) / 1000;
/** 2/4 a ♩ 120 de 10 s em diante: compasso m começa em 10 + m s (20 tempos, 10 compassos). */
const timing = () => ({
  timeSignature: '2/4',
  meterChanges: [],
  freeMeasures: [],
  beats: Array.from({ length: 21 }, (_, i) => round(10 + i * 0.5)),
  pickupBeats: 0,
});
const starts = (t) => measuresOf(t).filter((m) => m.index >= 0).map((m) => m.start);

test('cadeado: travar, destravar e procurar', () => {
  assert.deepEqual(toggleLocks([], 2, 4), [2, 3, 4]);
  assert.deepEqual(toggleLocks([2, 3, 4], 3, 3), [2, 4]);
  assert.deepEqual(toggleLocks([2, 4], 2, 4), [2, 3, 4], 'com parte destravada, trava todos');
  assert.equal(lockedIn([5, 8], 0, 4), null);
  assert.equal(lockedIn([5, 8], 3, 9), 5);
  assert.deepEqual(locksWithin([2, 9, 12], timing()), [2, 9]);
});

test('cadeado: mudança antes do travado, o vizinho encaixa', () => {
  const before = timing();
  // ♩ 80 no compasso 3 (índice 2): passa de 1 s para 1,5 s.
  const next = keepLocks(before, withTempo(before, 2, 2, 80), [6], { from: 2, to: 2 });
  const s = starts(next);
  assert.equal(s[2], 12, 'a seleção começa onde estava');
  assert.equal(s[3], 13.5, 'e fica com o ♩ novo');
  assert.equal(s[5], 15.5, 'o vizinho (compasso 6) começa deslocado');
  assert.equal(s[6], 16, 'e encolhe: o travado não sai do lugar');
  assert.equal(s[7], 17, 'nem o que vem depois dele');
});

test('cadeado: o vizinho estica ou encolhe na medida', () => {
  const before = timing();
  // ♩ 100 no compasso 3 (índice 2): 1,2 s em vez de 1 s; o compasso 6 (índice 5) encolhe 0,2 s.
  const next = keepLocks(before, withTempo(before, 2, 2, 100), [6], { from: 2, to: 2 });
  const s = starts(next);
  assert.equal(s[3], 13.2);
  assert.equal(s[5], 15.2, 'os de entre só deslocam');
  assert.equal(s[6], 16, 'o vizinho termina onde o travado começa');
  assert.equal(round(next.beats[11]), round(15.2 + 0.4), 'o tempo 2 do vizinho fica no meio dele');
});

test('cadeado: sem vizinho livre, ou curto demais, recusa', () => {
  const before = timing();
  const glued = keepLocks(before, withTempo(before, 4, 5, 100), [6], { from: 4, to: 5 });
  assert.equal(round(starts(glued)[6]), 16, 'o vizinho pode ficar antes da seleção (o 4)');
  assert.equal(starts(glued)[4], round(starts(glued)[6] - 2 * 1.2), 'e a seleção encosta no travado');
  const none = keepLocks(before, withTempo(before, 0, 5, 100), [6], { from: 0, to: 5 });
  assert.match(none.error, /compasso 7 está travado/);
  const squeezed = keepLocks(before, withTempo(before, 4, 4, 40), [6], { from: 4, to: 4 });
  assert.match(squeezed.error, /curto demais/);
});

test('cadeado: mudança depois do travado não mexe nele', () => {
  const before = timing();
  const next = keepLocks(before, withTempo(before, 7, 8, 60), [2], { from: 7, to: 8 });
  assert.deepEqual(next, withTempo(before, 7, 8, 60));
});
