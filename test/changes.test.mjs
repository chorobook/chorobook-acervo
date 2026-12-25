import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { changesText, chartChanges } from '../scripts/changes.mjs';

const published = JSON.parse(readFileSync('charts/z6nA_gmZcSM.chart.json', 'utf8'));
const copy = () => structuredClone(published);

test('só dados: nome, compositores e correções mudam, tempos e cifras não', () => {
  const sent = copy();
  sent.version += 1;
  sent.revisers = ['Bruno'];
  sent.songs[0].title = 'Ingênuo (versão)';
  sent.songs[0].composers = ['Pixinguinha'];
  sent.songs[0].completed = [];
  const changes = chartChanges(published, sent);
  assert.equal(changes.dataOnly, true);
  assert.deepEqual(changes.data, [
    'correções: — → Bruno',
    'nome: Ingênuo → Ingênuo (versão)',
    'compositores: Pixinguinha, Benedito Lacerda → Pixinguinha',
  ]);
  assert.match(changesText(changes)[0], /Só dados/);
});

test('tempos ou cifras diferentes: não é só dados, e a lista diz em qual música', () => {
  const sent = copy();
  sent.songs[0].beats = sent.songs[0].beats.map((t, i) => (i === 3 ? t + 0.05 : t));
  const changes = chartChanges(published, sent);
  assert.equal(changes.dataOnly, false);
  assert.deepEqual(changes.music, ['Ingênuo']);
  assert.deepEqual(changes.data, []);
  assert.match(changesText(changes)[0], /Tempos ou cifras mudaram\*\* em: Ingênuo/);
  const chords = copy();
  chords.songs[0].chords[0].name = 'C#7';
  assert.equal(chartChanges(published, chords).dataOnly, false);
});

test('sem versão publicada: transcrição nova', () => {
  assert.equal(chartChanges(null, published), null);
  assert.match(changesText(null)[0], /Transcrição nova/);
});

test('quem toca, arranjo e origem são dados; as linhas de instrumentos são cifras', () => {
  const sent = copy();
  sent.songs[0].performers = [{ name: 'Nailor Proveta', instrument: 'clarinete' }];
  sent.songs[0].source = 'Songbook';
  const changes = chartChanges(published, sent);
  assert.equal(changes.dataOnly, true);
  assert.match(changes.data[0], /^quem toca: Leandro Tigrão, .* → Nailor Proveta \(clarinete\)$/);
  assert.equal(changes.data[1], 'origem da transcrição: — → Songbook');
  const tracks = copy();
  tracks.songs[0].tracks = [{ instrument: 'cavaquinho', chords: [{ measure: 2, beat: 0, shape: '0202' }] }];
  assert.equal(chartChanges(published, tracks).dataOnly, false);
});
