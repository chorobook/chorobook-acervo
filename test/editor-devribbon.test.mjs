import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isProduction } from '../site/editor/devribbon.js';

test('só o site publicado é produção', () => {
  assert.equal(isProduction('chorobook.github.io'), true);
  for (const host of ['localhost', '127.0.0.1', '', 'chorobook.github.io.example.com']) assert.equal(isProduction(host), false, host);
});
