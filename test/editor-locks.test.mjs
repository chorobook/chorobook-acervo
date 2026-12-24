import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepLocks, lockedIn, locksWithin, locksWithout, toggleLocks } from '../site/editor/locks.js';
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
  const between = keepLocks(before, withTempo(before, 1, 5, 100), [0, 6], { from: 1, to: 5 });
  assert.match(between.error, /compasso 7 está travado/, 'travados dos dois lados: não há para onde esticar');
  const squeezed = keepLocks(before, withTempo(before, 4, 4, 40), [6], { from: 4, to: 4 });
  assert.match(squeezed.error, /curto demais/);
});

test('cadeado: mudança depois do travado não mexe nele', () => {
  const before = timing();
  const next = keepLocks(before, withTempo(before, 7, 8, 60), [2], { from: 7, to: 8 });
  assert.deepEqual(next, withTempo(before, 7, 8, 60));
});

test('cadeado: sem vizinho nem travado antes, estica para a esquerda', () => {
  const before = timing();
  // A "intro" (compassos 1 a 6) a ♩ 100: 1,2 s cada, presos ao compasso 7 travado (16 s).
  const slower = keepLocks(before, withTempo(before, 0, 5, 100), [6], { from: 0, to: 5 });
  const s = starts(slower);
  assert.equal(s[6], 16, 'o travado não sai do lugar');
  assert.equal(s[5], 14.8, 'o trecho termina nele');
  assert.equal(s[0], 8.8, 'e a música passa a começar antes');
  const faster = keepLocks(before, withTempo(before, 0, 1, 240), [2], { from: 0, to: 1 });
  assert.deepEqual(starts(faster).slice(0, 3), [11, 11.5, 12], 'mais rápido, começa depois');
  const early = { ...before, beats: before.beats.map((b) => round(b - 9)) };
  const none = keepLocks(early, withTempo(early, 0, 5, 40), [6], { from: 0, to: 5 });
  assert.match(none.error, /antes do início do vídeo/);
});

test('cadeado: a anacruse anda junto ao esticar para a esquerda', () => {
  const before = { ...timing(), beats: [9.5, ...timing().beats], pickupBeats: 1 };
  const next = keepLocks(before, withTempo(before, 0, 1, 60), [2], { from: 0, to: 1 });
  assert.equal(starts(next)[2], 12, 'o travado fica');
  assert.equal(starts(next)[0], 8, 'os compassos 1 e 2 a ♩ 60 (2 s cada) terminam nele');
  assert.equal(next.beats[0], 7.5, 'e a anacruse vem junto, com a duração que tinha');
});

test('apagar do começo renumera os travados; do fim, ficam como estão', () => {
  assert.deepEqual(locksWithout([2, 9], 0, 0), { locks: [1, 8] }, 'o 3º travado passa a ser o 2º');
  assert.deepEqual(locksWithout([2, 9], 0, 1), { locks: [0, 7] });
  assert.deepEqual(locksWithout([2, 9], 10, 12), { locks: [2, 9] });
});

test('um travado na seleção não se apaga', () => {
  assert.match(locksWithout([2, 9], 0, 2).error, /compasso 3 está travado/);
  assert.match(locksWithout([2, 9], 9, 12).error, /compasso 10/);
});
