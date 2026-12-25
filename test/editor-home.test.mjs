import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listDrafts, saveDraft, stepOf } from '../site/editor/draft.js';
import { collectWork, draftProgress, draftTitle, savedAgo } from '../site/editor/home.js';
import { listExports, rememberExport } from '../site/editor/send.js';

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
const song = ({ title = '', composers = [], timed = false, completed = [] } = {}) => ({ title, composers, performers: [], arrangers: [], source: '', tracks: [], key: '', range: { from: 0, to: 10 }, timeSignature: '2/4', timing: timed ? timing : null, model: null, cifra: null, completed, locks: [] });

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

test('seus choros: em andamento, aguardando aprovação e no acervo', () => {
  const song = (title) => ({ title, composers: ['X'], completed: [] });
  const drafts = [
    { videoId: 'aaaaaaaaaaa', transcriber: 'kowas', savedAt: '2026-12-20T10:00:00Z', songs: [song('Novo')] },
    { videoId: 'bbbbbbbbbbb', transcriber: 'kowas', savedAt: '2026-12-21T10:00:00Z', songs: [song('Enviado')] },
    { videoId: 'ccccccccccc', transcriber: 'kowas', savedAt: '2026-12-24T10:00:00Z', songs: [song('Corrigindo')] },
  ];
  const doc = (videoId) => ({ videoId, transcriber: 'kowas', revisers: [], songs: [song('Enviado')] });
  const exports = [
    { videoId: 'bbbbbbbbbbb', version: 1, date: '2026-12-22T10:00:00Z', document: doc('bbbbbbbbbbb') },
    { videoId: 'ddddddddddd', version: 1, date: '2026-12-10T10:00:00Z', document: doc('ddddddddddd') },
  ];
  const entry = (videoId, transcriber, updatedAt, revisers = []) => ({ videoId, song: 0, title: 'T', composers: [], transcriber, revisers, updatedAt });
  const acervo = [
    entry('ccccccccccc', 'kowas', '2026-12-23T10:00:00Z'),
    entry('ddddddddddd', 'kowas', '2026-12-12T10:00:00Z'),
    entry('eeeeeeeeeee', 'outra', '2026-12-01T10:00:00Z', ['kowas']),
    entry('fffffffffff', 'outra', '2026-12-01T10:00:00Z'),
  ];
  const work = collectWork({ drafts, exports, acervo });
  const status = Object.fromEntries(work.map((item) => [item.videoId, [item.status, item.inAcervo]]));
  assert.deepEqual(status, {
    aaaaaaaaaaa: ['draft', false],
    bbbbbbbbbbb: ['waiting', false],
    ccccccccccc: ['draft', true],
    ddddddddddd: ['published', true],
    eeeeeeeeeee: ['published', true],
  });
  assert.deepEqual(work.map((item) => item.status), ['draft', 'draft', 'waiting', 'published', 'published']);
});

test('exportações lembradas, sem as de envios em avaliação', () => {
  const storage = memory();
  const content = JSON.stringify({ videoId: 'aaaaaaaaaaa', songs: [] });
  rememberExport(storage, 'aaaaaaaaaaa', { version: 2, date: '2026-12-22T10:00:00Z', content });
  rememberExport(storage, 'bbbbbbbbbbb@envio-9', { version: 1, date: '2026-12-22T10:00:00Z', content });
  assert.deepEqual(listExports(storage), [{ videoId: 'aaaaaaaaaaa', version: 2, date: '2026-12-22T10:00:00Z', document: { videoId: 'aaaaaaaaaaa', songs: [] } }]);
});
