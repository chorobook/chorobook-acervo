import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDraft, saveDraft } from '../site/editor/draft.js';

const memory = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k), data };
};
const song = (completed = []) => ({ title: 'A', composers: [], performers: [], arrangers: [], source: '', tracks: [], key: '', range: { from: 0, to: 10 }, timeSignature: '2/4', timing: null, model: null, cifra: null, completed, locks: [] });

test('o rascunho guarda os trechos concluídos', () => {
  const storage = memory();
  saveDraft(storage, 'v', { songs: [song()], current: 0, rangesDone: true });
  assert.equal(loadDraft(storage, 'v').rangesDone, true);
  saveDraft(storage, 'v', { songs: [song()], current: 0 });
  assert.equal(loadDraft(storage, 'v').rangesDone, false);
});

test('rascunho de antes dos trechos concluídos: concluídos se o tempo de todas já estava', () => {
  for (const [completed, expected] of [[['tempo'], true], [[], false]]) {
    const storage = memory();
    saveDraft(storage, 'v', { songs: [song(completed)], current: 0 });
    const raw = JSON.parse(storage.getItem('chorobook-editor:v'));
    delete raw.rangesDone;
    storage.setItem('chorobook-editor:v', JSON.stringify(raw));
    assert.equal(loadDraft(storage, 'v').rangesDone, expected);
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

test('o rascunho guarda a onda publicada no acervo; uma onda quebrada sai', () => {
  const storage = memory();
  const wave = { start: 2, perSecond: 50, peaks: 'AAEC' };
  saveDraft(storage, 'v', { songs: [{ ...song(), wave }], current: 0 });
  assert.deepEqual(loadDraft(storage, 'v').songs[0].wave, wave);
  saveDraft(storage, 'v', { songs: [{ ...song(), wave: { start: 'x' } }], current: 0 });
  assert.equal(loadDraft(storage, 'v').songs[0].wave, null);
});
