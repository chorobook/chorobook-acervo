import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creditName, isCorrection, revisersOf } from '../site/editor/credit.js';
import { loadDraft, saveDraft } from '../site/editor/draft.js';

const base = { envio: null, acervoVersion: 2, transcriber: 'Ana', revisers: ['Bruno'], reviser: 'Carla' };

test('correção: o rascunho veio do acervo e já tem autor; um envio em moderação não é', () => {
  assert.equal(isCorrection(base), true);
  assert.equal(isCorrection({ ...base, acervoVersion: 0 }), false, 'transcrição nova');
  assert.equal(isCorrection({ ...base, transcriber: ' ' }), false, 'sem autor: quem corrige vira o autor');
  assert.equal(isCorrection({ ...base, envio: 12 }), false, 'moderação: o arquivo fica como veio');
});

test('numa correção, o autor fica e quem corrige entra no fim das correções', () => {
  assert.equal(creditName(base), 'Carla');
  assert.deepEqual(revisersOf(base), ['Bruno', 'Carla']);
  assert.deepEqual(revisersOf({ ...base, reviser: 'Ana' }), ['Bruno'], 'o próprio autor corrigindo não se repete');
  assert.deepEqual(revisersOf({ ...base, reviser: '' }), ['Bruno']);
  assert.equal(creditName({ ...base, acervoVersion: 0 }), 'Ana', 'transcrição nova: o nome é o do autor');
  assert.deepEqual(revisersOf({ ...base, envio: 12 }), ['Bruno'], 'moderação: sem mexer');
});

test('o rascunho guarda quem corrigiu e quem corrige', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  const song = { title: 'A', composers: [], performers: [], arrangers: [], source: '', tracks: [], key: '', range: { from: 0, to: 10 }, timeSignature: '2/4', timing: null, model: null, cifra: null, completed: [], locks: [] };
  assert.ok(saveDraft(storage, 'v', { songs: [song], current: 0, transcriber: 'Ana', acervoVersion: 2, revisers: ['Bruno'], reviser: 'Carla' }));
  const draft = loadDraft(storage, 'v');
  assert.deepEqual([draft.revisers, draft.reviser], [['Bruno'], 'Carla']);
});
