import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pendingFromIssues, videoIdOf } from '../scripts/moderation.mjs';
import { dateText, loadModeration, pendingFor, pendingNote } from '../site/moderation.js';

const body = (text) => `### Música e artista\n\nX\n\n### Observações\n\n${text}`;

test('em moderação: o vídeo sai do link das Observações ou do nome do arquivo', () => {
  assert.equal(videoIdOf(body('Vídeo: https://www.youtube.com/watch?v=6gWJkZflUww\nVersão 1')), '6gWJkZflUww');
  assert.equal(videoIdOf('[a.h7j5bvbhBKs.v2.chart.json](https://github.com/user-attachments/files/1/a.h7j5bvbhBKs.v2.chart.json)'), 'h7j5bvbhBKs');
  assert.equal(videoIdOf('sem vídeo'), null);
  assert.equal(videoIdOf(null), null);
});

test('em moderação: só issues abertas com vídeo, sem o prefixo do título e sem quem enviou', () => {
  const issues = [
    { number: 9, state: 'open', title: 'Correção: Três estrelinhas, Danilo Brito', body: body('Vídeo: https://www.youtube.com/watch?v=h7j5bvbhBKs'), created_at: '2026-12-20T10:00:00Z', user: { login: 'alguem' } },
    { number: 7, state: 'open', title: 'Transcrição: Apanhei-te cavaquinho', body: body('Vídeo: https://www.youtube.com/watch?v=6gWJkZflUww'), created_at: '2026-12-19T10:00:00Z' },
    { number: 8, state: 'open', title: 'Transcrição: sem arquivo', body: 'nada' },
    { number: 10, state: 'closed', title: 'Transcrição: fechada', body: body('https://www.youtube.com/watch?v=aaaaaaaaaaa') },
    { number: 11, state: 'open', title: 'PR', body: body('https://www.youtube.com/watch?v=bbbbbbbbbbb'), pull_request: {} },
  ];
  assert.deepEqual(pendingFromIssues(issues), [
    { videoId: '6gWJkZflUww', issue: 7, title: 'Apanhei-te cavaquinho', correction: false, openedAt: '2026-12-19' },
    { videoId: 'h7j5bvbhBKs', issue: 9, title: 'Três estrelinhas, Danilo Brito', correction: true, openedAt: '2026-12-20' },
  ]);
});

test('em moderação no site: carrega, filtra o vídeo e escreve o aviso', async () => {
  const ok = (data) => async () => ({ ok: true, json: async () => data });
  const items = [
    { videoId: 'v1', issue: 3, title: 'A', correction: false, openedAt: '2026-12-25' },
    { videoId: 'v1', issue: 5, title: 'A', correction: true, openedAt: '2026-12-26' },
  ];
  assert.deepEqual(await loadModeration(ok({ schemaVersion: 1, pending: items })), items);
  assert.deepEqual(await loadModeration(ok({ schemaVersion: 2, pending: items })), [], 'formato desconhecido');
  assert.deepEqual(await loadModeration(async () => ({ ok: false })), []);
  assert.deepEqual(await loadModeration(async () => { throw new Error('rede'); }), []);

  assert.equal(pendingFor(items, 'v1').length, 2);
  assert.deepEqual(pendingFor(items, 'v1', 3).map((i) => i.issue), [5], 'sem o envio em avaliação');
  assert.deepEqual(pendingFor(items, 'v2'), []);
  assert.equal(dateText('2026-12-25'), '25/12/2026');
  assert.equal(dateText(''), '');
  assert.equal(pendingNote([]), '');
  assert.equal(
    pendingNote(items),
    'Este vídeo já tem uma transcrição esperando moderação: envio nº 3, de 25/12/2026 (e mais 1). Veja antes de começar, para não transcrever em dobro.',
  );
  assert.match(pendingNote([items[1]]), /^Este vídeo já tem uma correção esperando moderação: envio nº 5, de 26\/12\/2026\./);
});
