import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepStates } from '../site/editor/panels.js';

const NAMES = ['trechos', 'tempo', 'cifras', 'revisao'];
const states = (current, done) => stepStates(NAMES, { current, done: new Set(done) }).map(({ name, current: on, done: ok, ahead }) => `${name}:${on ? 'atual' : ok ? 'feita' : ahead ? 'apagada' : 'livre'}`);

test('barra de etapas: a aberta, as concluídas e as que ainda não são a vez', () => {
  assert.deepEqual(states('tempo', ['trechos']), ['trechos:feita', 'tempo:atual', 'cifras:apagada', 'revisao:apagada']);
  assert.deepEqual(states('trechos', []), ['trechos:atual', 'tempo:apagada', 'cifras:apagada', 'revisao:apagada']);
  // Voltar a uma etapa concluída para olhar: a seguinte continua liberada.
  assert.deepEqual(states('trechos', ['trechos', 'tempo']), ['trechos:atual', 'tempo:feita', 'cifras:livre', 'revisao:apagada']);
  // Abrir uma etapa adiantada para olhar: ela é a atual, não apagada.
  assert.deepEqual(states('revisao', ['trechos']), ['trechos:feita', 'tempo:livre', 'cifras:apagada', 'revisao:atual']);
});
