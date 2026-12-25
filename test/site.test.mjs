import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { buildFeatured } from '../site/featured.js';
import { initialOf, lettersOf, namesText, pageOf, select, songName, valuesOf } from '../site/search.js';

const chart = (title, change = {}) => ({
  title, artist: '', transcriber: 'Ana', key: 'F', timeSignature: '2/4', updatedAt: '2026-01-01T00:00:00.000Z', ...change,
});
const charts = [
  chart('Três estrelinhas', { key: 'Dm', updatedAt: '2026-03-01T00:00:00.000Z' }),
  chart('Ingênuo', { artist: 'Nailor Proveta' }),
  chart('Ábaco', { timeSignature: '3/4', key: '' }),
];
const titles = (filters) => select(charts, filters).map((c) => c.title);

test('busca sem acento, em qualquer campo e ordem de palavras', () => {
  assert.deepEqual(titles({ query: 'INGENUO' }), ['Ingênuo']);
  assert.deepEqual(titles({ query: 'proveta ing' }), ['Ingênuo']);
  assert.deepEqual(titles({ query: 'ana' }).length, 3);
  assert.deepEqual(titles({ query: 'xyz' }), []);
});

test('filtra por tom e compasso, e ordena', () => {
  assert.deepEqual(titles({ key: 'Dm' }), ['Três estrelinhas']);
  assert.deepEqual(titles({ time: '3/4' }), ['Ábaco']);
  assert.deepEqual(titles({}), ['Ábaco', 'Ingênuo', 'Três estrelinhas']);
  assert.equal(titles({ order: 'recent' })[0], 'Três estrelinhas');
  assert.deepEqual(valuesOf(charts, 'key'), ['Dm', 'F']);
});

test('busca também pelos compositores e filtra pela letra do nome', () => {
  const list = [chart('Ingênuo | Pixinguinha', { composers: ['Pixinguinha', 'Benedito Lacerda'] }), chart('Ábaco'), chart('1 x 0')];
  assert.deepEqual(select(list, { query: 'lacerda' }).map((c) => c.title), ['Ingênuo | Pixinguinha']);
  assert.deepEqual(select(list, { letter: 'A' }).map((c) => c.title), ['Ábaco']);
  assert.equal(initialOf('Ingênuo | Pixinguinha'), 'I');
  assert.equal(initialOf('"Época" de ouro'), 'E');
  assert.equal(initialOf('1 x 0'), '#');
  assert.deepEqual(lettersOf(list), ['A', 'I', '#']);
});

test('nome sem o compositor do título, nomes numa frase e páginas', () => {
  assert.equal(songName('Três estrelinhas | Anacleto Medeiros'), 'Três estrelinhas');
  assert.equal(namesText(['A', 'B', 'C']), 'A, B e C');
  assert.equal(namesText(), '');
  const items = Array.from({ length: 30 }, (_, i) => i);
  assert.deepEqual(pageOf(items, 2, 25), { items: [25, 26, 27, 28, 29], page: 2, pages: 2 });
  assert.equal(pageOf(items, 9, 25).page, 2, 'página além da última');
  assert.equal(pageOf([], 'x', 25).page, 1);
});

test('destaques: só os que têm transcrição, com o título da música quando falta', () => {
  const list = [
    chart('Ingênuo | Pixinguinha', { videoId: 'a', composers: ['Pixinguinha'] }),
    chart('Três estrelinhas | Anacleto', { videoId: 'b' }),
  ];
  const featured = buildFeatured(list, [
    { kind: 'series', title: 'Brasil Toca Choro', videos: ['b', 'fora'] },
    { kind: 'song', videos: ['a'] },
    { kind: 'album', title: 'Sem nada', videos: ['fora'] },
    { kind: 'outro', videos: ['a'] },
  ]);
  assert.deepEqual(featured.map((f) => [f.label, f.title, f.text, f.charts.length]), [
    ['Série de shows', 'Brasil Toca Choro', '', 1],
    ['Música', 'Ingênuo', 'Pixinguinha', 1],
  ]);
});

test('destaques.json está no formato certo', () => {
  const featured = JSON.parse(readFileSync('site/destaques.json', 'utf8'));
  assert.ok(Array.isArray(featured));
  for (const item of featured) {
    assert.ok(['song', 'album', 'show', 'series'].includes(item.kind), item.kind);
    assert.ok(Array.isArray(item.videos) && item.videos.length > 0);
  }
});

test('menu do site: os mesmos links em todas as páginas, com a atual marcada', async () => {
  const { menuLinks, PROBLEM_URL } = await import('../site/menu.js');
  assert.deepEqual(menuLinks('guia').map((link) => [link.label, link.current]), [['Acervo', false], ['Transcreva', false], ['Guia', true], ['Relatar um problema', false]]);
  assert.equal(PROBLEM_URL, 'problema.html');
  for (const [page, current] of [['index', 'acervo'], ['editor', 'transcreva'], ['guia', 'guia'], ['privacidade', 'privacidade'], ['problema', 'problema'], ['termos', 'termos']]) {
    const html = readFileSync(`site/${page}.html`, 'utf8');
    assert.ok(html.includes(`<header data-menu="${current}"`), page);
    assert.ok(html.includes('<script type="module" src="menu.js"></script>') && html.includes('href="menu.css"'), page);
    assert.match(html, /script-src 'self'/, `${page}: a CSP deixa o menu rodar`);
  }
});

test('relatar um problema: a versão e o vídeo do endereço vão ao formulário e ao e-mail, se tiverem a cara certa', async () => {
  const { formUrl, mailUrl, readParams } = await import('../site/problema.js');
  const params = readParams('?versao=ChoroBook%20Play%200.2.0%20%C2%B7%20Chrome%20131&video=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dz6nA_gmZcSM');
  assert.deepEqual(params, { versao: 'ChoroBook Play 0.2.0 · Chrome 131', video: 'https://www.youtube.com/watch?v=z6nA_gmZcSM' });
  const form = new URL(formUrl(params));
  assert.equal(form.origin + form.pathname, 'https://github.com/chorobook/chorobook-acervo/issues/new');
  assert.equal(form.searchParams.get('template'), 'problema.yml');
  assert.equal(form.searchParams.get('versao'), params.versao);
  assert.equal(form.searchParams.get('video'), params.video);
  assert.equal(new URL(formUrl({})).search, '?template=problema.yml');
  const mail = decodeURIComponent(mailUrl(params));
  assert.ok(mail.startsWith('mailto:chorobook.contact@gmail.com?subject='));
  assert.ok(mail.includes('Vídeo: https://www.youtube.com/watch?v=z6nA_gmZcSM') && mail.includes('Versão: ChoroBook Play 0.2.0'));
  assert.deepEqual(readParams('?video=z6nA_gmZcSM').video, 'https://www.youtube.com/watch?v=z6nA_gmZcSM');
  assert.deepEqual(readParams('?versao=<script>&video=https://evil.example/watch?v=z6nA_gmZcSM'), { versao: '', video: '' });
  assert.equal(readParams(`?versao=${'x'.repeat(81)}`).versao, '');
});
