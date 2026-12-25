import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserSupport, extStatus } from '../site/editor/extstatus.js';

const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const EDGE = `${CHROME} Edg/131.0.0.0`;
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_2) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

test('navegadores: Chrome e os baseados no Chromium aceitam; Firefox, Safari e celular não', () => {
  assert.equal(browserSupport(CHROME), 'ok');
  assert.equal(browserSupport(EDGE), 'ok');
  assert.equal(browserSupport(FIREFOX), 'firefox');
  assert.equal(browserSupport(SAFARI), 'safari');
  assert.equal(browserSupport(ANDROID), 'mobile');
});

test('situação: procurando, conectada e sem resposta (com a loja ou com o navegador certo)', () => {
  assert.equal(extStatus({ connected: false, missing: false, userAgent: CHROME }).state, 'searching');
  assert.equal(extStatus({ connected: true, missing: true, userAgent: CHROME }).state, 'ok');
  const missing = extStatus({ connected: false, missing: true, userAgent: CHROME });
  assert.equal(missing.state, 'missing');
  assert.equal(missing.store, true);
  const firefox = extStatus({ connected: false, missing: true, userAgent: FIREFOX });
  assert.match(firefox.text, /Firefox/);
  assert.equal(firefox.store, undefined);
});

test('conexão caída: pede para recarregar, com o rascunho guardado', () => {
  const status = extStatus({ connected: false, missing: true, lost: true, userAgent: CHROME });
  assert.equal(status.title, 'A conexão com a extensão caiu');
  assert.match(status.text, /Recarregue/);
  assert.equal(status.reload, true);
  assert.equal(extStatus({ connected: true, lost: true, userAgent: CHROME }).state, 'ok', 'reconectada, volta ao normal');
});
