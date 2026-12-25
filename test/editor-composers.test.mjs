import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { catalogErrors, catalogOf, composersOf, normalizeName, resolveName } from '../site/editor/composers.js';

const data = {
  schemaVersion: 1,
  composers: [{ name: 'Pixinguinha', aliases: ['Alfredo da Rocha Viana'] }, { name: 'Benedito Lacerda' }, { name: 'Zequinha de Abreu', aliases: ['José Gomes de Abreu'] }],
  works: [{ title: 'Ingênuo', composers: ['Pixinguinha', 'Benedito Lacerda'] }],
};

test('compositores: nome para comparar', () => {
  assert.equal(normalizeName('  Maurício  Carrilho '), 'mauricio carrilho');
  assert.equal(normalizeName('Zequinha de Abreu'), normalizeName('Zequinha Abreu'));
});

test('compositores: pelo nome, pelo apelido, parecido ou novo', () => {
  const catalog = catalogOf(data);
  assert.deepEqual(resolveName(catalog, 'pixinguinha'), { name: 'Pixinguinha' });
  assert.deepEqual(resolveName(catalog, 'Alfredo da Rocha Viana'), { name: 'Pixinguinha' });
  assert.deepEqual(resolveName(catalog, 'Zequinha Abreu'), { name: 'Zequinha de Abreu' });
  assert.deepEqual(resolveName(catalog, 'Benedito Lacerdaa'), { similar: ['Benedito Lacerda'] });
  assert.deepEqual(resolveName(catalog, 'Ernesto Nazareth'), { unknown: true });
});

test('compositores: a obra pelo título', () => {
  const catalog = catalogOf(data);
  assert.deepEqual(composersOf(catalog, 'ingenuo'), [['Pixinguinha', 'Benedito Lacerda']]);
  assert.equal(composersOf(catalog, 'Carinhoso'), null);
});

test('compositores: a lista confere', () => {
  assert.deepEqual(catalogErrors(data), []);
  const broken = { ...data, composers: [...data.composers, { name: 'Zequinha  Abreu' }], works: [{ title: 'X', composers: ['Fulano'] }] };
  assert.equal(catalogErrors(broken).length, 2);
  assert.deepEqual(catalogErrors(JSON.parse(readFileSync('compositores.json', 'utf8'))), [], 'a lista do acervo');
});

test('compositores: nome de registro e Wikidata', () => {
  const list = {
    schemaVersion: 1,
    composers: [{ name: 'Pixinguinha', fullName: 'Alfredo da Rocha Vianna Filho', wikidata: 'Q281086' }, { name: 'Benedito Lacerda' }],
    works: [],
  };
  assert.deepEqual(catalogErrors(list), []);
  assert.deepEqual(resolveName(catalogOf(list), 'alfredo da rocha vianna filho'), { name: 'Pixinguinha' });
  const broken = structuredClone(list);
  broken.composers[0].wikidata = 'https://www.wikidata.org/wiki/Q281086';
  broken.composers[1].fullName = 'Alfredo da Rocha Vianna Filho';
  assert.match(catalogErrors(broken).join(' | '), /id do item.*repete "Pixinguinha"|repete "Pixinguinha".*id do item/);
  const acervo = JSON.parse(readFileSync('compositores.json', 'utf8'));
  const pixinguinha = acervo.composers.find((composer) => composer.name === 'Pixinguinha');
  assert.equal(pixinguinha.wikidata, 'Q281086');
  assert.ok(pixinguinha.fullName.startsWith('Alfredo da Rocha Vian'));
  assert.ok(!acervo.composers.some((composer) => composer.name === 'Não indicado'), 'sem o compositor "Não indicado"');
});

test('compositores: homônimos', () => {
  const list = {
    schemaVersion: 1,
    composers: [{ name: 'Pixinguinha' }, { name: 'Bonfiglio de Oliveira' }],
    works: [
      { title: 'Glória', composers: ['Pixinguinha'] },
      { title: 'Gloria', composers: ['Bonfiglio de Oliveira'] },
    ],
  };
  assert.deepEqual(catalogErrors(list), [], 'compositores diferentes separam as obras');
  assert.deepEqual(composersOf(catalogOf(list), 'glória'), [['Pixinguinha'], ['Bonfiglio de Oliveira']]);
  const twin = { ...list, works: [...list.works, { title: 'GLÓRIA', composers: ['Pixinguinha'] }] };
  assert.equal(catalogErrors(twin).length, 1, 'mesmo título e mesmos compositores repete');
  const ids = { ...list, works: [{ title: 'Glória', composers: ['Pixinguinha'], id: 'gloria-1' }, { title: 'Glória', composers: ['Pixinguinha'], id: 'gloria-2' }] };
  assert.deepEqual(catalogErrors(ids), [], 'o id separa quando os compositores não separam');
  const badIds = { ...list, works: [{ title: 'A', composers: ['Pixinguinha'], id: 'Glória 1' }, { title: 'B', composers: ['Pixinguinha'], id: 'b' }, { title: 'C', composers: ['Pixinguinha'], id: 'b' }] };
  assert.equal(catalogErrors(badIds).length, 2);
});
