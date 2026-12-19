import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkChart } from '../scripts/charts.mjs';
import { publications } from '../scripts/history.mjs';
import { buildIndex } from '../scripts/index.mjs';

const valid = {
  schemaVersion: 1,
  videoId: 'abcdefghij_',
  title: 'Exemplo',
  artist: 'Regional',
  key: 'Dm',
  transcriber: 'Ana',
  timeSignature: '2/4',
  beats: [1, 2, 3, 4],
  pickupBeats: 0,
  parts: [{ label: 'A', startMeasure: 0 }],
  chords: [{ measure: 1, beat: 1, name: 'A7' }],
};
const FILE = 'abcdefghij_.chart.json';
const errorsOf = (change, file = FILE) => checkChart(file, JSON.stringify({ ...valid, ...change })).errors.join(' ');

test('aceita uma transcrição completa, com ou sem artista e tom', () => {
  assert.equal(errorsOf({}), '');
  assert.equal(errorsOf({ artist: undefined, key: undefined }), '');
});

test('recusa o que falta ou não bate', () => {
  assert.match(errorsOf({}, 'exemplo.chart.json'), /deve se chamar/);
  assert.match(errorsOf({ videoId: '../../fora' }), /ID de vídeo/);
  assert.match(errorsOf({ title: ' ' }), /nome da música/);
  assert.match(errorsOf({ transcriber: '' }), /quem fez/);
  assert.match(errorsOf({ beats: [] }), /nenhum compasso/);
  assert.match(errorsOf({ beats: [2, 1] }), /crescente/);
  assert.match(errorsOf({ key: 'H' }), /key/);
  assert.match(errorsOf({ parts: [] }), /nenhuma parte/);
  assert.match(errorsOf({ chords: [] }), /nenhum acorde/);
  assert.match(errorsOf({ chords: [{ measure: 2, beat: 0, name: 'C' }] }), /fora dos compassos/);
  assert.match(errorsOf({ chords: [{ measure: 0, beat: 2, name: 'C' }] }), /fora dos compassos/);
  assert.match(checkChart(FILE, '{').errors.join(), /JSON/);
});

test('conta uma revisão por publicação, e um pull request vale uma', () => {
  const root = mkdtempSync(join(tmpdir(), 'acervo-'));
  try {
    const git = (...args) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: root, stdio: 'pipe' });
    const commit = (text) => {
      writeFileSync(join(root, 'charts', FILE), text);
      git('add', '.');
      git('commit', '-m', text);
    };
    git('init', '-b', 'main');
    mkdirSync(join(root, 'charts'));
    commit('primeira');
    git('checkout', '-b', 'envio');
    commit('rascunho');
    commit('correção');
    git('checkout', 'main');
    git('merge', '--no-ff', '-m', 'aceita', 'envio');
    assert.equal(publications(root).get(FILE).revision, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('o índice leva só os dados da lista, em ordem de título', () => {
  const entry = (videoId, title) => ({ name: `${videoId}.chart.json`, chart: { ...valid, videoId, title } });
  const publication = { revision: 1, updatedAt: '2026-12-19T00:00:00.000Z' };
  const entries = [entry('b', 'Zinha'), entry('a', 'Ábaco')];
  const index = buildIndex(entries, new Map(entries.map((e) => [e.name, publication])));
  assert.deepEqual(index.charts.map((c) => c.title), ['Ábaco', 'Zinha']);
  assert.deepEqual(Object.keys(index.charts[0]), [
    'videoId', 'title', 'artist', 'key', 'transcriber', 'timeSignature', 'revision', 'updatedAt',
  ]);
  assert.throws(() => buildIndex(entries, new Map()), /commit/);
});
