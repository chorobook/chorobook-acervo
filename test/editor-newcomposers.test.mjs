import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { withProposals } from '../scripts/composers.mjs';
import { catalogErrors, catalogOf } from '../site/editor/composers.js';
import { aliasesOf, linkOf, parseProposals, proposalsFor, proposalsText, unlistedNames } from '../site/editor/newcomposers.js';

const catalog = catalogOf({ composers: [{ name: 'Pixinguinha', aliases: ['Alfredo da Rocha Vianna Filho'] }, { name: 'Benedito Lacerda' }], works: [] });

test('compositores novos: os nomes fora da lista, sem repetir; sem a lista, nenhum', () => {
  const songs = [{ composers: ['Pixinguinha', 'Zeca do Bandolim'] }, { composers: ['Zeca do Bandolim', 'alfredo da rocha vianna filho', 'Ana Nova'] }];
  assert.deepEqual(unlistedNames(songs, catalog), ['Zeca do Bandolim', 'Ana Nova']);
  assert.deepEqual(unlistedNames(songs, catalogOf({ composers: [], works: [] })), []);
});

test('compositores novos: o bloco das Observações vai e volta igual', () => {
  assert.deepEqual(aliasesOf('Zequinha; Zeca do Bandolim, zequinha ,  J. Silva', 'Zeca do Bandolim'), ['Zequinha', 'J. Silva']);
  assert.equal(linkOf('https://pt.wikipedia.org/wiki/X'), 'https://pt.wikipedia.org/wiki/X');
  assert.equal(linkOf('javascript:alert(1)'), '');
  const proposals = proposalsFor(['Zeca do Bandolim', 'Ana Nova'], {
    'Zeca do Bandolim': { aliases: 'Zequinha; J. Silva', link: 'https://dicionariompb.com.br/zeca' },
  });
  const text = proposalsText(proposals);
  assert.equal(
    text,
    'Compositores novos (cadastro para a lista do acervo):\n- Nome: Zeca do Bandolim | Outras grafias: Zequinha; J. Silva | Referência: https://dicionariompb.com.br/zeca\n- Nome: Ana Nova',
  );
  assert.equal(proposalsText([]), '');
  const body = `### Observações\n\nTrecho em dúvida no B.\n\n${text}\n\nCorreção de uma transcrição.\nVídeo: https://www.youtube.com/watch?v=z6nA_gmZcSM`;
  assert.deepEqual(parseProposals(body), proposals);
  assert.deepEqual(parseProposals('sem cadastro'), []);
});

test('compositores novos em compositores.json: na ordem do arquivo, sem repetir quem já está', () => {
  const file = readFileSync('compositores.json', 'utf8');
  const { text, added, skipped } = withProposals(file, [
    { name: 'Aaron Novo', aliases: [] },
    { name: 'Zeca do Bandolim', aliases: ['Zequinha do Bandolim'] },
    { name: 'pixinguinha', aliases: [] },
  ]);
  assert.deepEqual(added.map((item) => item.name), ['Aaron Novo', 'Zeca do Bandolim']);
  assert.deepEqual(skipped, [{ name: 'pixinguinha', as: 'Pixinguinha' }]);
  const data = JSON.parse(text);
  assert.deepEqual(catalogErrors(data), []);
  const names = data.composers.map((item) => item.name);
  assert.ok(names.indexOf('Aaron Novo') < names.indexOf('Abdon Lyra'));
  assert.match(text, /\n {4}\{"name": "Zeca do Bandolim", "aliases": \["Zequinha do Bandolim"\]\},\n/);
  // O resto do arquivo não muda: só as duas linhas novas.
  assert.equal(text.split('\n').length, file.split('\n').length + 2);
  assert.equal(withProposals(file, [{ name: 'Pixinguinha', aliases: [] }]).text, file);
});
