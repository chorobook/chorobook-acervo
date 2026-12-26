import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkChart } from '../scripts/charts.mjs';
import { publications } from '../scripts/history.mjs';
import { buildIndex } from '../scripts/index.mjs';

const song = {
  title: 'Exemplo',
  performers: [{ name: 'Regional' }],
  key: 'Dm',
  start: 1,
  end: 4,
  timeSignature: '2/4',
  beats: [1, 2, 3, 4],
  pickupBeats: 0,
  parts: [{ label: 'A', startMeasure: 0 }],
  chords: [{ measure: 1, beat: 1, name: 'A7' }],
};
const valid = { schemaVersion: 3, videoId: 'abcdefghij_', transcriber: 'Ana', songs: [song] };
const FILE = 'abcdefghij_.chart.json';
const check = (document, file = FILE) => checkChart(file, JSON.stringify(document)).errors.join(' ');
/** Erros com uma mudança no documento, ou na música. */
const errorsOf = (change, file = FILE) => check({ ...valid, ...change }, file);
const songErrors = (change) => errorsOf({ songs: [{ ...song, ...change }] });

test('N.C. numa grafia só, o breque em marks e as marcas dentro dos compassos', () => {
  assert.equal(songErrors({ chords: [...song.chords, { measure: 0, beat: 0, name: 'N.C.' }] }), '');
  assert.match(songErrors({ chords: [...song.chords, { measure: 0, beat: 0, name: 'NC' }] }), /"N\.C\." \(achei "NC"\)/);
  assert.match(songErrors({ chords: [...song.chords, { measure: 0, beat: 1, name: 'breque' }] }), /breque vai em "marks"/);
  assert.equal(songErrors({ marks: [{ measure: 0, beat: 1, type: 'breque', beats: 1 }] }), '');
  assert.match(songErrors({ marks: [{ measure: 5, beat: 0, type: 'breque', beats: 1 }] }), /marca fora dos compassos/);
});

test('linhas de instrumentos dentro dos compassos', () => {
  const track = (measure, beat) => [{ instrument: 'guitar_6', chords: [{ measure, beat, name: 'A7/C#' }] }];
  assert.equal(songErrors({ tracks: track(1, 1) }), '');
  assert.match(songErrors({ tracks: track(9, 0) }), /linha de instrumento/);
  assert.match(songErrors({ tracks: track(1, 2) }), /linha de instrumento/);
});

test('aceita uma transcrição completa, com ou sem quem toca e tom', () => {
  assert.equal(errorsOf({}), '');
  assert.equal(songErrors({ performers: undefined, key: undefined }), '');
});

test('recusa o que falta ou não bate', () => {
  assert.match(errorsOf({}, 'exemplo.chart.json'), /deve se chamar/);
  assert.match(errorsOf({ videoId: '../../fora' }), /ID de vídeo/);
  assert.match(errorsOf({ transcriber: '' }), /quem fez/);
  assert.match(songErrors({ title: ' ' }), /nome da música/);
  assert.match(songErrors({ beats: [] }), /nenhum compasso/);
  assert.match(songErrors({ beats: [2, 1] }), /crescente/);
  assert.match(songErrors({ key: 'H' }), /key/);
  assert.match(songErrors({ parts: [] }), /nenhuma parte/);
  assert.match(songErrors({ chords: [] }), /nenhum acorde/);
  assert.match(songErrors({ chords: [{ measure: 2, beat: 0, name: 'C' }] }), /fora dos compassos/);
  assert.match(songErrors({ chords: [{ measure: 0, beat: 2, name: 'C' }] }), /fora dos compassos/);
  assert.match(checkChart(FILE, '{').errors.join(), /JSON/);
});

test('várias músicas e compasso variável', () => {
  // Segunda música: 2/4 e, a partir do compasso 2, 3/4 (tempos 21-22, 23-24, 25-27).
  const waltz = {
    ...song,
    title: 'Valsa',
    start: 20,
    end: 30,
    beats: [21, 22, 23, 24, 25, 26, 27],
    meterChanges: [{ measure: 2, timeSignature: '3/4' }],
    freeMeasures: [1],
    chords: [{ measure: 2, beat: 2, name: 'G7' }],
  };
  assert.equal(errorsOf({ songs: [song, waltz] }), '');
  assert.match(errorsOf({ songs: [song, { ...waltz, title: '' }] }), /^música 2: falta o nome/);
  assert.match(errorsOf({ songs: [song, { ...waltz, chords: [{ measure: 1, beat: 2, name: 'C' }] }] }), /música 2: há acorde fora/);
  assert.match(errorsOf({ songs: [song, { ...waltz, meterChanges: [{ measure: 5, timeSignature: '3/4' }] }] }), /mudança de compasso depois/);
  assert.match(errorsOf({ songs: [song, { ...waltz, freeMeasures: [7] }] }), /compasso livre depois/);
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

test('o índice tem uma entrada por música, em ordem de título', () => {
  const entry = (videoId, ...titles) => ({
    name: `${videoId}.chart.json`,
    document: { ...valid, videoId, songs: titles.map((title, i) => ({ ...song, title, start: i * 100 })) },
  });
  const publication = { revision: 1, updatedAt: '2026-12-19T00:00:00.000Z' };
  const entries = [entry('b', 'Zinha'), entry('a', 'Ábaco', 'Carinhoso')];
  const index = buildIndex(entries, new Map(entries.map((e) => [e.name, publication])));
  assert.equal(index.schemaVersion, 1);
  assert.deepEqual(index.charts.map((c) => [c.title, c.videoId, c.song, c.start]), [
    ['Ábaco', 'a', 0, 0],
    ['Carinhoso', 'a', 1, 100],
    ['Zinha', 'b', 0, 0],
  ]);
  assert.deepEqual(Object.keys(index.charts[0]), [
    'videoId', 'song', 'start', 'title', 'composers', 'artist', 'key', 'transcriber', 'revisers', 'timeSignature', 'revision', 'updatedAt',
  ]);
  assert.throws(() => buildIndex(entries, new Map()), /commit/);
});
