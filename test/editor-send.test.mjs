import assert from 'node:assert/strict';
import test from 'node:test';
import { issueUrl, lastExport, prepareSend, rememberExport } from '../site/editor/send.js';

const round = (t) => Math.round(t * 1000) / 1000;
const beats = Array.from({ length: 17 }, (_, i) => round(10 + i * 0.5));
const song = {
  title: 'Ingênuo',
  performers: [{ name: 'Conjunto' }],
  key: 'F',
  range: { from: 9, to: 20 },
  timing: { timeSignature: '2/4', meterChanges: [], freeMeasures: [], beats, pickupBeats: 0 },
  cifra: { parts: [{ label: 'A', startMeasure: 0 }], chords: [{ measure: 0, beat: 0, name: 'F' }], endings: [] },
  completed: ['review', 'tempo'],
};
const input = { videoId: 'z6nA_gmZcSM', songs: [song], transcriber: 'Ana', acervoVersion: 0 };

function memory() {
  const items = new Map();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) };
}

test('envio: versão, nome do arquivo e etapas', () => {
  const first = prepareSend(input, null, new Date('2026-12-23T10:00:00Z'));
  assert.equal(first.document.version, 1);
  assert.equal(first.fileName, 'ingenuo.z6nA_gmZcSM.chart.json');
  assert.equal(first.unchanged, false);
  assert.deepEqual(first.document.songs[0].completed, ['tempo', 'review'], 'na ordem do formato');
  assert.equal(first.document.transcriber, 'Ana');
  // O mesmo conteúdo de novo: a mesma versão; mudou algo: a próxima.
  assert.equal(prepareSend(input, first.record).unchanged, true);
  assert.equal(prepareSend(input, first.record).document.version, 1);
  const changed = prepareSend({ ...input, transcriber: 'Bia' }, first.record);
  assert.deepEqual([changed.document.version, changed.unchanged, changed.fileName], [2, false, 'ingenuo.z6nA_gmZcSM.v2.chart.json']);
  // Veio do acervo na versão 3: o envio é a 4.
  assert.equal(prepareSend({ ...input, acervoVersion: 3 }, null).document.version, 4);
  assert.throws(() => prepareSend({ ...input, songs: [{ ...song, range: { from: 15, to: 20 } }] }, null));
});

test('envio: a última exportação fica no navegador', () => {
  const storage = memory();
  assert.equal(lastExport(storage, 'x'), null);
  rememberExport(storage, 'x', { version: 2, date: 'd', content: '{}' });
  assert.deepEqual(lastExport(storage, 'x'), { version: 2, date: 'd', content: '{}' });
  storage.setItem('chorobook-editor-export:y', '{quebrado');
  assert.equal(lastExport(storage, 'y'), null);
});

test('envio: formulário do GitHub preenchido', () => {
  const { document } = prepareSend(input, null);
  const url = new URL(issueUrl(document, { notes: ' Compasso 12 em dúvida. ' }));
  assert.equal(url.origin + url.pathname, 'https://github.com/chorobook/chorobook-acervo/issues/new');
  assert.equal(url.searchParams.get('template'), 'transcricao.yml');
  assert.equal(url.searchParams.get('title'), 'Transcrição: Ingênuo, Conjunto');
  assert.equal(url.searchParams.get('musica'), 'Ingênuo, Conjunto');
  assert.match(url.searchParams.get('notas'), /^Compasso 12 em dúvida\.\n\nVídeo: https:\/\/www\.youtube\.com\/watch\?v=z6nA_gmZcSM\nVersão 1/);
  const fix = new URL(issueUrl(document, { correction: true }));
  assert.equal(fix.searchParams.get('title'), 'Correção: Ingênuo, Conjunto');
  assert.match(fix.searchParams.get('notas'), /^Correção de uma transcrição/);
});

test('a correção leva quem corrigiu no documento, sem tirar o autor', () => {
  const sent = prepareSend({ ...input, acervoVersion: 3, revisers: ['Bruno', 'Carla'] }, null);
  assert.equal(sent.document.transcriber, 'Ana');
  assert.deepEqual(sent.document.revisers, ['Bruno', 'Carla']);
  assert.equal(sent.document.version, 4);
});
