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
  assert.deepEqual(composersOf(catalog, 'ingenuo'), ['Pixinguinha', 'Benedito Lacerda']);
  assert.equal(composersOf(catalog, 'Carinhoso'), null);
});

test('compositores: a lista confere', () => {
  assert.deepEqual(catalogErrors(data), []);
  const broken = { ...data, composers: [...data.composers, { name: 'Zequinha  Abreu' }], works: [{ title: 'X', composers: ['Fulano'] }] };
  assert.equal(catalogErrors(broken).length, 2);
  assert.deepEqual(catalogErrors(JSON.parse(readFileSync('compositores.json', 'utf8'))), [], 'a lista do acervo');
});
