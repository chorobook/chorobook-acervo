import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isProduction } from '../site/editor/devribbon.js';

test('só o site publicado é produção', () => {
  assert.equal(isProduction('ricardo-kowalski.github.io'), true);
  for (const host of ['localhost', '127.0.0.1', '', 'ricardo-kowalski.github.io.example.com']) assert.equal(isProduction(host), false, host);
});
