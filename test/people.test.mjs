import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkCredit, creditedName, creditNote, peopleErrors } from '../scripts/people.mjs';

const doc = { transcriber: 'Ana Souza', revisers: [] };
const ANA = { github: 'ana', name: 'Ana Souza' };

test('transcritores.json do acervo é válido', () => {
  assert.deepEqual(peopleErrors(JSON.parse(readFileSync('transcritores.json', 'utf8'))), []);
});

test('lista: usuário e nome únicos (nome sem acento nem maiúscula)', () => {
  assert.deepEqual(peopleErrors({ schemaVersion: 1, people: [ANA, { github: 'bia', name: 'Bia' }] }), []);
  assert.match(peopleErrors({ schemaVersion: 1, people: [ANA, { github: 'ANA', name: 'Outra' }] }).join(), /duas vezes/);
  assert.match(peopleErrors({ schemaVersion: 1, people: [ANA, { github: 'bia', name: 'ana  souza' }] }).join(), /outra pessoa/);
  assert.match(peopleErrors({ schemaVersion: 1, people: [{ github: 'a b', name: '' }] }).join(), /usuário do GitHub.*falta "name"/);
  assert.equal(peopleErrors({ people: [] }).length, 1);
});

test('crédito: transcrição nova credita quem transcreveu; correção, o nome novo nas correções', () => {
  assert.deepEqual(creditedName(doc, null), { field: 'transcriber', name: 'Ana Souza' });
  const published = { transcriber: 'Ana Souza', revisers: ['Bia'] };
  assert.deepEqual(creditedName({ transcriber: 'Ana Souza', revisers: ['Bia', 'Caio'] }, published), { field: 'reviser', name: 'Caio' });
  assert.equal(creditedName({ transcriber: 'Ana Souza', revisers: ['Bia'] }, published), null);
});

test('primeiro envio: registra o nome digitado para a conta', () => {
  const { document, people, credit } = checkCredit({ document: { ...doc, transcriber: ' Ana  Souza ' }, author: 'ana', people: [] });
  assert.equal(document.transcriber, 'Ana Souza');
  assert.deepEqual(people, [ANA]);
  assert.equal(credit.kind, 'registered');
  assert.match(creditNote(credit)[0], /nome fixo/);
});

test('envio seguinte: o nome registrado vence o digitado', () => {
  const same = checkCredit({ document: doc, author: 'ANA', people: [ANA] });
  assert.equal(same.credit, null);
  assert.equal(same.people, null);
  const typo = checkCredit({ document: { ...doc, transcriber: 'Ana Sousa' }, author: 'ana', people: [ANA] });
  assert.equal(typo.document.transcriber, 'Ana Souza');
  assert.equal(typo.credit.kind, 'fixed');
  assert.match(creditNote(typo.credit)[0], /"Ana Sousa" e ficou \*\*Ana Souza\*\*/);
});

test('correção: o nome registrado entra nas correções', () => {
  const published = { transcriber: 'Bia', revisers: [] };
  const { document } = checkCredit({ document: { transcriber: 'Bia', revisers: ['ana'] }, published, author: 'ana', people: [ANA] });
  assert.deepEqual(document.revisers, ['Ana Souza']);
});

test('nome de outra conta: não registra nem troca, e avisa a moderação', () => {
  const { document, people, credit } = checkCredit({ document: { ...doc, transcriber: 'ana souza' }, author: 'intruso', people: [ANA] });
  assert.equal(document.transcriber, 'ana souza');
  assert.equal(people, null);
  assert.equal(credit.kind, 'taken');
  assert.match(creditNote(credit)[0], /`ana`/);
});
