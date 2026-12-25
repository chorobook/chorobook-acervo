import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { songsFromDocument } from '../site/editor/acervo.js';
import { chartDocument } from '../site/editor/document.js';
import { loadDraft } from '../site/editor/draft.js';
import { listText, namesFromText, performersFromText, performersText } from '../site/editor/performers.js';
import { parseChart } from '../site/vendor/chorobook.js';

test('quem toca: do texto para a lista e de volta', () => {
  assert.deepEqual(performersFromText('Ana (flauta), Bruno e Carla (violão de 7)'), [
    { name: 'Ana', instrument: 'flauta' },
    { name: 'Bruno' },
    { name: 'Carla', instrument: 'violão de 7' },
  ]);
  assert.deepEqual(performersFromText('Água de Vintém'), [{ name: 'Água de Vintém' }]);
  assert.deepEqual(performersFromText('  '), []);
  const list = [{ name: 'Ana', instrument: 'flauta' }, { name: 'Bruno' }, { name: 'Regional do Canhoto' }];
  assert.deepEqual(performersFromText(performersText(list)), list, 'o texto mostrado volta à mesma lista');
});

test('corrigir uma transcrição mantém o que o editor ainda não edita', () => {
  const published = parseChart(JSON.parse(readFileSync('charts/z6nA_gmZcSM.chart.json', 'utf8')));
  const extra = {
    performers: [{ name: 'Nailor Proveta', instrument: 'clarinete' }],
    arrangers: ['Maurício Carrilho'],
    source: 'Songbook do Choro',
    tracks: [{ instrument: 'guitar_6', chords: [{ measure: 2, beat: 1, name: 'Am/E', shape: '002210' }] }],
  };
  const document = parseChart({ ...published, songs: [{ ...published.songs[0], ...extra }] });
  const [song] = songsFromDocument(document);
  const again = chartDocument(document.videoId, [song], document.transcriber, document.version, document.revisers);
  for (const [field, value] of Object.entries(extra)) assert.deepEqual(again.songs[0][field], value, field);
});

test('rascunho de antes do formato 3: quem toca vira a lista', () => {
  const old = { version: 2, savedAt: '2026-12-20T10:00:00.000Z', current: 0, songs: [{ title: 'A', composers: [], artist: 'Regional', key: '', range: { from: 0, to: 10 }, timing: null, cifra: null, completed: [] }] };
  const storage = { getItem: () => JSON.stringify(old) };
  const [song] = loadDraft(storage, 'v').songs;
  assert.deepEqual([song.performers, song.arrangers, song.source, song.tracks], [[{ name: 'Regional' }], [], '', []]);
});

test('arranjo: nomes do texto e de volta', () => {
  assert.deepEqual(namesFromText('Radamés Gnattali, Ana e Bruno'), ['Radamés Gnattali', 'Ana', 'Bruno']);
  assert.equal(listText(namesFromText('Ana e Bruno')), 'Ana e Bruno');
});
