import assert from 'node:assert/strict';
import { test } from 'node:test';
import { select, valuesOf } from '../site/search.js';

const chart = (title, change = {}) => ({
  title, artist: '', transcriber: 'Ana', key: 'F', timeSignature: '2/4', updatedAt: '2026-01-01T00:00:00.000Z', ...change,
});
const charts = [
  chart('Três estrelinhas', { key: 'Dm', updatedAt: '2026-03-01T00:00:00.000Z' }),
  chart('Ingênuo', { artist: 'Nailor Proveta' }),
  chart('Ábaco', { timeSignature: '3/4', key: '' }),
];
const titles = (filters) => select(charts, filters).map((c) => c.title);

test('busca sem acento, em qualquer campo e ordem de palavras', () => {
  assert.deepEqual(titles({ query: 'INGENUO' }), ['Ingênuo']);
  assert.deepEqual(titles({ query: 'proveta ing' }), ['Ingênuo']);
  assert.deepEqual(titles({ query: 'ana' }).length, 3);
  assert.deepEqual(titles({ query: 'xyz' }), []);
});

test('filtra por tom e compasso, e ordena', () => {
  assert.deepEqual(titles({ key: 'Dm' }), ['Três estrelinhas']);
  assert.deepEqual(titles({ time: '3/4' }), ['Ábaco']);
  assert.deepEqual(titles({}), ['Ábaco', 'Ingênuo', 'Três estrelinhas']);
  assert.equal(titles({ order: 'recent' })[0], 'Três estrelinhas');
  assert.deepEqual(valuesOf(charts, 'key'), ['Dm', 'F']);
});
