import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogOf } from '../site/editor/composers.js';
import { looksLikeVideoTitle, MAX_TITLE, readVideoTitle } from '../site/editor/videotitle.js';

const catalog = catalogOf({
  schemaVersion: 1,
  composers: [{ name: 'Pixinguinha' }, { name: 'Benedito Lacerda' }, { name: 'Ernesto Nazareth' }, { name: 'Zequinha de Abreu', aliases: ['Zequinha Abreu'] }],
  works: [
    { title: 'Ingênuo', composers: ['Pixinguinha', 'Benedito Lacerda'] },
    { title: 'Apanhei-te cavaquinho', composers: ['Ernesto Nazareth'] },
  ],
});

test('nome da música: a obra da lista ganha, com os compositores dela', () => {
  assert.deepEqual(readVideoTitle('Ingênuo | Pixinguinha', catalog), { title: 'Ingênuo', composers: ['Pixinguinha', 'Benedito Lacerda'] });
  assert.deepEqual(readVideoTitle('Conjunto Água de Vintém - Apanhei-te Cavaquinho (Ernesto Nazareth) ao vivo', catalog), {
    title: 'Apanhei-te cavaquinho',
    composers: ['Ernesto Nazareth'],
  });
});

test('nome da música: obra de fora da lista fica com o primeiro pedaço, sem compositor nem enfeite', () => {
  assert.deepEqual(readVideoTitle('Branca (Zequinha Abreu) - ao vivo', catalog), { title: 'Branca', composers: ['Zequinha de Abreu'] });
  assert.deepEqual(readVideoTitle('Pixinguinha e Benedito Lacerda - Um a zero [HD]', catalog), { title: 'Um a zero', composers: ['Pixinguinha', 'Benedito Lacerda'] });
  assert.deepEqual(readVideoTitle('Choro novo', catalog), { title: 'Choro novo', composers: [] });
  assert.deepEqual(readVideoTitle('CHORO NOVO ✸ grupo de chorinho', catalog), { title: 'CHORO NOVO', composers: [] });
  assert.deepEqual(readVideoTitle('', catalog), { title: '', composers: [] });
});

test('nome da música: comprido demais é cortado sem partir palavra', () => {
  const title = readVideoTitle('palavra '.repeat(20), catalog).title;
  assert.ok(title.length <= MAX_TITLE);
  assert.ok(!title.endsWith(' '));
  assert.ok(title.split(' ').every((word) => word === 'palavra'));
});

test('nome que parece título de vídeo', () => {
  assert.equal(looksLikeVideoTitle('Ingênuo | Pixinguinha'), true);
  assert.equal(looksLikeVideoTitle('Ingênuo - Pixinguinha'), true);
  assert.equal(looksLikeVideoTitle('x'.repeat(61)), true);
  assert.equal(looksLikeVideoTitle('Apanhei-te cavaquinho'), false);
  assert.equal(looksLikeVideoTitle('Ingênuo'), false);
});

test('nome da música: entre homônimos, a obra do compositor citado no título', () => {
  const homonyms = catalogOf({
    schemaVersion: 1,
    composers: [{ name: 'Pixinguinha' }, { name: 'Bonfiglio de Oliveira' }],
    works: [
      { title: 'Gargalhada', composers: ['Pixinguinha'] },
      { title: 'Gargalhada', composers: ['Bonfiglio de Oliveira'] },
    ],
  });
  assert.deepEqual(readVideoTitle('Gargalhada (Bonfiglio de Oliveira)', homonyms), { title: 'Gargalhada', composers: ['Bonfiglio de Oliveira'] });
  assert.deepEqual(readVideoTitle('Gargalhada - ao vivo', homonyms), { title: 'Gargalhada', composers: [] }, 'sem como escolher, nenhuma');
});
