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
