import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDraft, saveDraft } from '../site/editor/draft.js';
import { draftsFile, importDrafts, importText } from '../site/editor/draftfile.js';
import { lastExport, rememberExport } from '../site/editor/send.js';

const memory = () => {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
    data,
  };
};
const song = (title) => ({ title, composers: [], performers: [], arrangers: [], source: '', tracks: [], key: '', range: { from: 0, to: 10 }, timeSignature: '2/4', timing: null, model: null, cifra: null, completed: [], locks: [] });
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
/** Guarda um rascunho com o instante dado (o saveDraft usa o relógio). */
const put = (storage, videoId, title, savedAt) => {
  saveDraft(storage, videoId, { songs: [song(title)], current: 0, transcriber: 'Ana' });
  const raw = JSON.parse(storage.getItem(`chorobook-editor:${videoId}`));
  storage.setItem(`chorobook-editor:${videoId}`, JSON.stringify({ ...raw, savedAt }));
};

test('arquivo de rascunhos: todos, ou só o do vídeo; os de envio em avaliação ficam de fora', () => {
  const storage = memory();
  assert.equal(draftsFile(storage), null);
  put(storage, A, 'Ingênuo', '2026-12-20T10:00:00Z');
  put(storage, B, 'Três estrelinhas', '2026-12-21T10:00:00Z');
  put(storage, `${A}@envio-7`, 'Envio', '2026-12-22T10:00:00Z');
  const now = new Date('2026-12-25T12:00:00Z');
  const all = draftsFile(storage, { now });
  assert.equal(all.fileName, 'rascunhos-chorobook-2026-12-25.json');
  assert.deepEqual(JSON.parse(all.content).drafts.map((entry) => entry.videoId), [B, A]);
  const one = draftsFile(storage, { videoId: A, now });
  assert.equal(one.fileName, `rascunho-ingenuo.${A}.json`);
  assert.equal(JSON.parse(one.content).drafts.length, 1);
});

test('abrir o arquivo em outro navegador traz os rascunhos e o registro do envio', () => {
  const here = memory();
  put(here, A, 'Ingênuo', '2026-12-20T10:00:00Z');
  rememberExport(here, A, { version: 2, date: '2026-12-20T11:00:00Z', content: '{}' });
  const there = memory();
  const result = importDrafts(there, draftsFile(here).content);
  assert.deepEqual(result, { added: [A], updated: [], kept: [], invalid: [] });
  assert.equal(loadDraft(there, A).songs[0].title, 'Ingênuo');
  assert.equal(loadDraft(there, A).transcriber, 'Ana');
  assert.equal(lastExport(there, A).version, 2);
  assert.equal(importText(result), '1 rascunho trazido.');
});

test('o mais novo vence: o daqui fica se for igual ou mais novo', () => {
  const file = memory();
  put(file, A, 'Do arquivo', '2026-12-20T10:00:00Z');
  put(file, B, 'Do arquivo', '2026-12-20T10:00:00Z');
  const content = draftsFile(file).content;
  const here = memory();
  put(here, A, 'Daqui, mais novo', '2026-12-24T10:00:00Z');
  put(here, B, 'Daqui, mais antigo', '2026-12-01T10:00:00Z');
  rememberExport(here, A, { version: 5, date: '2026-12-24T11:00:00Z', content: '{}' });
  const result = importDrafts(here, content);
  assert.deepEqual(result.kept, [A]);
  assert.deepEqual(result.updated, [B]);
  assert.equal(loadDraft(here, A).songs[0].title, 'Daqui, mais novo');
  assert.equal(loadDraft(here, B).songs[0].title, 'Do arquivo');
  assert.equal(lastExport(here, A).version, 5);
  assert.equal(importText(result), '1 rascunho trazido; 1 já estava igual ou mais novo aqui e ficou.');
});

test('arquivo que não é de rascunhos, de outra versão ou com rascunho estragado', () => {
  const storage = memory();
  assert.throws(() => importDrafts(storage, '{"schemaVersion":2,"videoId":"x"}'), /não é de rascunhos/);
  assert.throws(() => importDrafts(storage, 'não é json'), /não é de rascunhos/);
  assert.throws(() => importDrafts(storage, JSON.stringify({ kind: 'chorobook-rascunhos', version: 9, drafts: [] })), /outra versão/);
  const result = importDrafts(storage, JSON.stringify({ kind: 'chorobook-rascunhos', version: 1, drafts: [{ videoId: A, draft: { version: 2, songs: [] } }, { videoId: '../x', draft: {} }] }));
  assert.deepEqual(result.invalid, [A, '../x']);
  assert.equal(storage.data.size, 0);
  assert.equal(importText(result), 'Nenhum rascunho trazido; 2 não deram para ler.');
});
