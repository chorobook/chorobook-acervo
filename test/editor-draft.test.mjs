import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDraft, saveDraft } from '../site/editor/draft.js';

const memory = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k), data };
};
const song = (completed = []) => ({ title: 'A', composers: [], performers: [], arrangers: [], source: '', tracks: [], key: '', range: { from: 0, to: 10 }, timeSignature: '2/4', timing: null, model: null, cifra: null, completed, locks: [] });

test('o rascunho guarda o trecho confirmado de cada música', () => {
  const storage = memory();
  saveDraft(storage, 'v', { songs: [{ ...song(), confirmed: true }, song()], current: 0 });
  assert.deepEqual(loadDraft(storage, 'v').songs.map((s) => s.confirmed), [true, false]);
});

test('rascunho de antes do confirmar: confirmadas se os trechos estavam concluídos (ou o tempo de todas)', () => {
  for (const [rangesDone, completed, expected] of [[true, [], true], [false, ['tempo'], false], [undefined, ['tempo'], true], [undefined, [], false]]) {
    const storage = memory();
    saveDraft(storage, 'v', { songs: [song(completed)], current: 0 });
    const raw = JSON.parse(storage.getItem('chorobook-editor:v'));
    for (const item of raw.songs) delete item.confirmed;
    if (rangesDone === undefined) delete raw.rangesDone;
    else raw.rangesDone = rangesDone;
    storage.setItem('chorobook-editor:v', JSON.stringify(raw));
    assert.equal(loadDraft(storage, 'v').songs[0].confirmed, expected);
  }
});

test('o rascunho guarda a onda do vídeo inteiro; uma quebrada sai', () => {
  const storage = memory();
  const videoWave = { start: 0, perSecond: 50, peaks: 'AAEC' };
  saveDraft(storage, 'v', { songs: [song()], current: 0, videoWave });
  assert.deepEqual(loadDraft(storage, 'v').videoWave, videoWave);
  saveDraft(storage, 'v', { songs: [song()], current: 0, videoWave: { peaks: 3 } });
  assert.equal(loadDraft(storage, 'v').videoWave, null);
  saveDraft(storage, 'v', { songs: [song()], current: 0 });
  assert.equal(loadDraft(storage, 'v').videoWave, null);
});

test('o rascunho guarda o Marcar sem ouvir', () => {
  const storage = memory();
  saveDraft(storage, 'v', { songs: [song()], current: 0, noWave: true });
  assert.equal(loadDraft(storage, 'v').noWave, true);
  saveDraft(storage, 'v', { songs: [song()], current: 0 });
  assert.equal(loadDraft(storage, 'v').noWave, false);
});

test('o rascunho guarda a onda publicada no acervo; uma onda quebrada sai', () => {
  const storage = memory();
  const wave = { start: 2, perSecond: 50, peaks: 'AAEC' };
  saveDraft(storage, 'v', { songs: [{ ...song(), wave }], current: 0 });
  assert.deepEqual(loadDraft(storage, 'v').songs[0].wave, wave);
  saveDraft(storage, 'v', { songs: [{ ...song(), wave: { start: 'x' } }], current: 0 });
  assert.equal(loadDraft(storage, 'v').songs[0].wave, null);
});
