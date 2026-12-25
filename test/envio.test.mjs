import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { attachmentUrls, checkUpload, commentFor, handle, MAX_OPEN, readIssue, reviewUrl, versionWarning } from '../scripts/envio.mjs';

const CHART = readFileSync('charts/z6nA_gmZcSM.chart.json', 'utf8');
const FILE = 'https://github.com/user-attachments/files/123/ingenuo.z6nA_gmZcSM.chart.json';
const BODY = `### Música e artista\n\nIngênuo\n\n### Arquivo exportado\n\n[ingenuo.z6nA_gmZcSM.chart.json](${FILE})\n`;

/** API falsa: responde pelo método e caminho e guarda as chamadas. */
function fakeApi(routes = {}) {
  const calls = [];
  const api = async (method, path, body) => {
    calls.push([method, path, body]);
    const route = Object.entries(routes).find(([key]) => `${method} ${path}`.startsWith(key));
    return route ? route[1] : null;
  };
  return { api, calls };
}
const fetchFile = (text, status = 200) => async () => ({ ok: status === 200, status, text: async () => text });

test('envio: só anexos .json do GitHub', () => {
  assert.deepEqual(attachmentUrls(BODY), [FILE]);
  assert.deepEqual(attachmentUrls('veja https://example.com/x.chart.json e https://github.com/user-attachments/files/1/foto.png'), []);
  assert.deepEqual(attachmentUrls('https://github.com/dono/repo/files/9/a.json'), ['https://github.com/dono/repo/files/9/a.json']);
  assert.deepEqual(attachmentUrls(undefined), []);
});

test('envio: o arquivo é conferido como o acervo confere, sem exigir o nome', () => {
  assert.deepEqual(checkUpload(CHART).errors, []);
  assert.match(checkUpload('{').errors[0], /JSON/);
  const empty = JSON.parse(CHART);
  empty.transcriber = '';
  assert.match(checkUpload(JSON.stringify(empty)).errors.join(), /quem fez a transcrição/);
});

test('envio válido: branch, PR e comentário com o link do editor', async () => {
  const { api, calls } = fakeApi({
    'GET /git/ref/heads/main': { object: { sha: 'abc' } },
    'POST /pulls': { number: 42 },
  });
  const kind = await handle({ issue: 7, author: 'ana', body: BODY }, { api, repo: 'dono/acervo', fetchImpl: fetchFile(CHART) });
  assert.equal(kind, 'ok');
  const called = (method, path) => calls.find(([m, p]) => m === method && p.startsWith(path));
  assert.deepEqual(called('POST', '/git/refs')[2], { ref: 'refs/heads/envio/7', sha: 'abc' });
  const put = called('PUT', '/contents/charts/z6nA_gmZcSM.chart.json')[2];
  assert.equal(put.branch, 'envio/7');
  assert.equal(Buffer.from(put.content, 'base64').toString(), CHART);
  assert.match(called('POST', '/pulls')[2].body, /Closes #7/);
  assert.ok(calls.some(([m, p, b]) => m === 'POST' && p === '/issues/7/labels' && b.labels[0] === 'primeiro envio'));
  const comment = called('POST', '/issues/7/comments')[2].body;
  assert.ok(comment.includes(reviewUrl('z6nA_gmZcSM', 7)));
  assert.match(comment, /PR #42/);
  assert.deepEqual(called('PATCH', '/issues/7')[2], { state: 'open' });
});

test('envio com a onda do som: a transcrição vai como sempre e a onda num arquivo à parte', async () => {
  const chart = JSON.parse(CHART);
  const wave = { start: 1.5, perSecond: 50, peaks: Buffer.from([0xfd, 4, 0x9c, 90]).toString('base64') };
  const waves = chart.songs.map((_, i) => (i === 0 ? wave : null));
  const upload = `${JSON.stringify({ ...chart, waves }, null, 2)}\n`;
  const { api, calls } = fakeApi({ 'GET /git/ref/heads/main': { object: { sha: 'abc' } }, 'POST /pulls': { number: 42 } });
  assert.equal(await handle({ issue: 7, author: 'ana', body: BODY }, { api, repo: 'dono/acervo', fetchImpl: fetchFile(upload) }), 'ok');
  const put = (path) => calls.find(([m, p]) => m === 'PUT' && p === path)?.[2];
  assert.equal(Buffer.from(put('/contents/charts/z6nA_gmZcSM.chart.json').content, 'base64').toString(), `${JSON.stringify(chart, null, 2)}\n`);
  assert.deepEqual(JSON.parse(Buffer.from(put('/contents/charts/z6nA_gmZcSM.wave.json').content, 'base64').toString()), { videoId: 'z6nA_gmZcSM', songs: waves });
});

test('envio com uma onda errada: a transcrição entra e a onda fica de fora', async () => {
  const chart = JSON.parse(CHART);
  const upload = JSON.stringify({ ...chart, waves: [{ start: 0, perSecond: 200, peaks: '' }] });
  const { api, calls } = fakeApi({ 'GET /git/ref/heads/main': { object: { sha: 'abc' } }, 'POST /pulls': { number: 42 } });
  assert.equal(await handle({ issue: 7, author: 'ana', body: BODY }, { api, repo: 'dono/acervo', fetchImpl: fetchFile(upload) }), 'ok');
  assert.ok(calls.some(([m, p]) => m === 'PUT' && p === '/contents/charts/z6nA_gmZcSM.chart.json'));
  assert.ok(!calls.some(([m, p]) => m === 'PUT' && p.endsWith('.wave.json')));
});

test('envio editado: atualiza o branch, o PR e o comentário que já existem', async () => {
  const { api, calls } = fakeApi({
    'GET /git/ref/heads/main': { object: { sha: 'new' } },
    'GET /git/ref/heads/envio/7': { object: { sha: 'old' } },
    'GET /contents/': { sha: 'file' },
    'GET /pulls': [{ number: 42 }],
    'GET /issues/7/comments': [{ id: 5, body: commentFor({ kind: 'missing' }) }],
    'GET /issues?': [{ number: 3, state: 'closed' }],
  });
  await handle({ issue: 7, author: 'ana', body: BODY }, { api, repo: 'dono/acervo', fetchImpl: fetchFile(CHART) });
  assert.ok(calls.some(([m, p, b]) => m === 'PATCH' && p === '/git/refs/heads/envio/7' && b.force));
  assert.ok(calls.some(([m, p, b]) => m === 'PUT' && p.startsWith('/contents/') && b.sha === 'file'));
  assert.ok(!calls.some(([m, p]) => m === 'POST' && p === '/pulls'), 'sem PR novo');
  assert.ok(calls.some(([m, p]) => m === 'PATCH' && p === '/issues/comments/5'), 'o mesmo comentário');
  assert.ok(!calls.some(([, , b]) => b?.labels?.[0] === 'primeiro envio'), 'já enviou antes');
});

test('envio sem arquivo, inválido ou além do limite: comenta e fecha', async () => {
  const run = async (body, fetchImpl, routes) => {
    const { api, calls } = fakeApi(routes);
    const kind = await handle({ issue: 8, author: 'bot', body }, { api, repo: 'dono/acervo', fetchImpl });
    const comment = calls.find(([m, p]) => m === 'POST' && p === '/issues/8/comments')[2].body;
    assert.deepEqual(calls.find(([m, p]) => m === 'PATCH' && p === '/issues/8')[2], { state: 'closed', state_reason: 'not_planned' });
    assert.ok(!calls.some(([m]) => m === 'PUT'), 'nada vai para o repositório');
    return { kind, comment };
  };
  assert.equal((await run('sem anexo', fetchFile(''))).kind, 'missing');
  const invalid = await run(BODY, fetchFile('{"schemaVersion": 2}'));
  assert.equal(invalid.kind, 'invalid');
  assert.match(invalid.comment, /^- /m);
  assert.equal((await run(BODY, fetchFile('', 404))).kind, 'invalid');
  const open = Array.from({ length: MAX_OPEN - 1 }, (_, i) => ({ number: i + 1, state: 'open' }));
  const many = await run(BODY, fetchFile(CHART), { 'GET /issues?': open });
  assert.equal(many.kind, 'too-many');
});

test('envio: a issue é lida pelo número que quem modera deu', async () => {
  const { api } = fakeApi({ 'GET /issues/7': { number: 7, user: { login: 'ana' }, body: BODY }, 'GET /issues/8': { number: 8, user: { login: 'x' }, pull_request: {} } });
  assert.deepEqual(await readIssue(api, ' 7 '), { issue: 7, author: 'ana', body: BODY });
  await assert.rejects(readIssue(api, '7; rm -rf'), /não é um número/);
  await assert.rejects(readIssue(api, '8'), /não há issue/);
  await assert.rejects(readIssue(api, '9'), /não há issue/);
});

test('envio que só muda dados: o PR e o comentário dizem "só dados"', async () => {
  const sent = JSON.parse(CHART);
  sent.songs[0].title = 'Ingênuo (título novo)';
  const text = JSON.stringify(sent, null, 2);
  const { api, calls } = fakeApi({
    'GET /contents/charts/z6nA_gmZcSM.chart.json?ref=main': { content: Buffer.from(CHART).toString('base64') },
    'GET /git/ref/heads/main': { object: { sha: 'abc' } },
    'POST /pulls': { number: 42 },
  });
  assert.equal(await handle({ issue: 7, author: 'ana', body: BODY }, { api, repo: 'dono/acervo', fetchImpl: fetchFile(text) }), 'ok');
  const pull = calls.find(([m, p]) => m === 'POST' && p === '/pulls')[2];
  assert.equal(pull.title, 'Envio #7 (só dados): Ingênuo (título novo)');
  assert.match(pull.body, /nome: Ingênuo → Ingênuo \(título novo\)/);
  assert.match(calls.find(([m, p]) => m === 'POST' && p === '/issues/7/comments')[2].body, /Só dados/);
});

test('primeiro envio da conta: registra o crédito em transcritores.json no mesmo PR', async () => {
  const { api, calls } = fakeApi({ 'GET /git/ref/heads/main': { object: { sha: 'abc' } }, 'POST /pulls': { number: 42 } });
  await handle({ issue: 7, author: 'ana', body: BODY }, { api, repo: 'dono/acervo', fetchImpl: fetchFile(CHART) });
  const put = calls.find(([m, p]) => m === 'PUT' && p === '/contents/transcritores.json')[2];
  assert.equal(put.branch, 'envio/7');
  assert.deepEqual(JSON.parse(Buffer.from(put.content, 'base64').toString()).people, [{ github: 'ana', name: 'chorobook' }]);
  assert.match(calls.find(([m, p]) => m === 'POST' && p === '/issues/7/comments')[2].body, /nome fixo/);
});

test('envio de conta registrada: o arquivo vai com o nome registrado', async () => {
  const people = { schemaVersion: 1, people: [{ github: 'ana', name: 'Ana Souza' }] };
  const { api, calls } = fakeApi({
    'GET /git/ref/heads/main': { object: { sha: 'abc' } },
    'GET /contents/transcritores.json?ref=main': { content: Buffer.from(JSON.stringify(people)).toString('base64') },
    'POST /pulls': { number: 42 },
  });
  await handle({ issue: 7, author: 'ana', body: BODY }, { api, repo: 'dono/acervo', fetchImpl: fetchFile(CHART) });
  assert.ok(!calls.some(([m, p]) => m === 'PUT' && p === '/contents/transcritores.json'));
  const put = calls.find(([m, p]) => m === 'PUT' && p.startsWith('/contents/charts/'))[2];
  const sent = JSON.parse(Buffer.from(put.content, 'base64').toString());
  assert.equal(sent.transcriber, 'Ana Souza');
  assert.deepEqual(sent.songs, JSON.parse(CHART).songs);
  assert.match(calls.find(([m, p]) => m === 'POST' && p === '/issues/7/comments')[2].body, /veio como "chorobook" e ficou \*\*Ana Souza\*\*/);
});

test('envio de versão desatualizada: o PR e o comentário avisam que a publicada mudou', async () => {
  const published = JSON.parse(CHART);
  assert.deepEqual(versionWarning(null, { version: 1 }), [], 'vídeo novo');
  assert.deepEqual(versionWarning(published, { version: published.version + 1 }), [], 'partiu da publicada');
  assert.equal(versionWarning(published, { version: published.version }).length, 1);

  // Partiu de uma versão anterior: o número dele não passa o da publicada.
  const sent = { ...published, version: published.version };
  sent.songs = published.songs.map((song) => ({ ...song, key: 'G' }));
  const { api, calls } = fakeApi({
    'GET /contents/charts/z6nA_gmZcSM.chart.json?ref=main': { content: Buffer.from(CHART).toString('base64') },
    'GET /git/ref/heads/main': { object: { sha: 'abc' } },
    'POST /pulls': { number: 43 },
  });
  assert.equal(await handle({ issue: 8, author: 'ana', body: BODY }, { api, repo: 'dono/acervo', fetchImpl: fetchFile(JSON.stringify(sent, null, 2)) }), 'ok');
  const warning = new RegExp(`Versão desatualizada:\\*\\* este envio é a versão ${sent.version}, mas o acervo já publicou a versão ${published.version}`);
  assert.match(calls.find(([m, p]) => m === 'POST' && p === '/pulls')[2].body, warning);
  assert.match(calls.find(([m, p]) => m === 'POST' && p === '/issues/8/comments')[2].body, warning);
});

test('envio com compositor novo: entra em compositores.json no PR e o comentário avisa', async () => {
  const composers = readFileSync('compositores.json', 'utf8');
  const body = `${BODY}\n### Observações\n\nCompositores novos (cadastro para a lista do acervo):\n- Nome: Zeca do Bandolim | Referência: https://dicionariompb.com.br/zeca\n- Nome: Pixinguinha\n`;
  const { api, calls } = fakeApi({
    'GET /contents/compositores.json?ref=main': { content: Buffer.from(composers).toString('base64') },
    'GET /git/ref/heads/main': { object: { sha: 'abc' } },
    'POST /pulls': { number: 44 },
  });
  assert.equal(await handle({ issue: 9, author: 'ana', body }, { api, repo: 'dono/acervo', fetchImpl: fetchFile(CHART) }), 'ok');
  const put = calls.find(([m, p]) => m === 'PUT' && p === '/contents/compositores.json');
  assert.ok(put, 'grava compositores.json no branch');
  assert.match(Buffer.from(put[2].content, 'base64').toString('utf8'), /"name": "Zeca do Bandolim"/);
  const comment = calls.find(([m, p]) => m === 'POST' && p === '/issues/9/comments')[2].body;
  assert.match(comment, /Compositores novos:\*\* entram em `compositores.json` neste PR/);
  assert.match(comment, /- Zeca do Bandolim · referência: https:\/\/dicionariompb.com.br\/zeca/);
  assert.match(comment, /- Pixinguinha: já está na lista; ficou de fora\./);
  assert.match(calls.find(([m, p]) => m === 'POST' && p === '/pulls')[2].body, /Compositores novos/);
});

