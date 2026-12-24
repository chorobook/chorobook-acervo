import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listDrafts, saveDraft, stepOf } from '../site/editor/draft.js';
import { draftProgress, draftTitle, savedAgo } from '../site/editor/home.js';

const memory = () => {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
};
const timing = { beats: [0, 1], timeSignature: '2/4' };
const song = ({ title = '', composers = [], timed = false, completed = [] } = {}) => ({ title, composers, artist: '', key: '', range: { from: 0, to: 10 }, timeSignature: '2/4', timing: timed ? timing : null, model: null, cifra: null, completed, locks: [] });

test('a etapa da música segue o que já foi concluído', () => {
  assert.equal(stepOf(song()), 'trechos');
  assert.equal(stepOf(song({ timed: true })), 'tempo');
  assert.equal(stepOf(song({ timed: true, completed: ['tempo'] })), 'cifras');
  assert.equal(stepOf(song({ timed: true, completed: ['tempo', 'chart'] })), 'revisao');
});

test('a lista traz só rascunhos válidos de vídeo, do mais recente ao mais antigo', async () => {
  const storage = memory();
  saveDraft(storage, 'aaaaaaaaaaa', { songs: [song({ title: 'Velho' })], current: 0 });
  await new Promise((done) => setTimeout(done, 5));
  saveDraft(storage, 'bbbbbbbbbbb', { songs: [song({ title: 'Novo' })], current: 0 });
  saveDraft(storage, 'ccccccccccc@envio-7', { songs: [song()], current: 0 });
  storage.setItem('chorobook-editor:transcriber', 'kowas');
  storage.setItem('chorobook-editor:wide', '1');
  storage.setItem('outra-coisa', '{}');
  assert.deepEqual(listDrafts(storage).map((draft) => draft.videoId), ['bbbbbbbbbbb', 'aaaaaaaaaaa']);
});

test('o progresso é o da música mais atrasada; com tudo revisado, pronto para enviar', () => {
  const done = song({ timed: true, completed: ['tempo', 'chart'] });
  assert.deepEqual(draftProgress({ songs: [done, song({ timed: true })] }), { done: 1, label: 'Tempo', ready: false });
  assert.deepEqual(draftProgress({ songs: [done] }), { done: 3, label: 'Revisão', ready: false });
  const reviewed = song({ timed: true, completed: ['tempo', 'chart', 'review'] });
  assert.equal(draftProgress({ songs: [reviewed, reviewed] }).label, 'Pronto para enviar');
});

test('o nome do rascunho vem dos títulos', () => {
  assert.equal(draftTitle({ songs: [song()] }), 'Vídeo sem título');
  assert.equal(draftTitle({ songs: [song({ title: 'Odeon' }), song({ title: 'Brejeiro' })] }), 'Odeon · Brejeiro');
  assert.equal(draftTitle({ songs: ['A', 'B', 'C', 'D'].map((title) => song({ title })) }), 'A · B e mais 2');
});

test('há quanto tempo foi salvo', () => {
  const now = new Date(2026, 11, 24, 15, 0);
  assert.equal(savedAgo(new Date(2026, 11, 24, 14, 59, 50), now), 'agora há pouco');
  assert.equal(savedAgo(new Date(2026, 11, 24, 14, 20), now), 'há 40 min');
  assert.equal(savedAgo(new Date(2026, 11, 24, 12, 0), now), 'há 3 h');
  assert.equal(savedAgo(new Date(2026, 11, 23, 22, 0), now), 'ontem');
  assert.match(savedAgo(new Date(2026, 11, 20, 10, 0), now), /20/);
  assert.equal(savedAgo('lixo', now), '');
});
