import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bridge } from '../site/editor/bridge.js';

test('listening: só enquanto uma escuta espera resposta (a prévia não conta)', () => {
  const bridge = new Bridge(() => null);
  assert.equal(bridge.listening, false);
  bridge.preview({}).catch(() => {});
  assert.equal(bridge.listening, false);
  const { promise } = bridge.listen(0, 30);
  promise.catch(() => {});
  assert.equal(bridge.listening, true);
  bridge.reset();
  assert.equal(bridge.listening, false);
});

test('reset: pede à extensão o cancelamento das escutas largadas, e de novo antes da próxima', () => {
  const sent = [];
  const bridge = new Bridge(() => ({ postMessage: (message) => sent.push(message) }));
  const { id, promise } = bridge.listen(0, 30);
  promise.catch(() => {});
  bridge.preview({}).catch(() => {});
  sent.length = 0;
  bridge.reset();
  assert.deepEqual(sent.map((m) => [m.type, m.id]), [['cancel', id]], 'só a escuta, não a prévia');
  sent.length = 0;
  bridge.listen(0, 30).promise.catch(() => {});
  assert.deepEqual(sent.map((m) => m.type), ['cancel', 'listen'], 'o cancelamento vai antes da escuta nova');
  sent.length = 0;
  bridge.listen(0, 30).promise.catch(() => {});
  assert.deepEqual(sent.map((m) => m.type), ['listen'], 'só uma vez');
});
