import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkWaves, checkWavesFile, exportText, splitUpload, wavesFile, wavesFileName } from '../site/editor/waves.js';

const wave = { start: 30.04, perSecond: 50, peaks: Buffer.from(Int8Array.from([-3, 4, -100, 90]).buffer).toString('base64') };
const document = { videoId: 'z6nA_gmZcSM', songs: [{ title: 'A' }, { title: 'B' }] };

test('ondas: vão no arquivo baixado e o envio as separa sem mudar a transcrição', () => {
  const plain = exportText(document, [null, null]);
  assert.equal(plain, `${JSON.stringify(document, null, 2)}\n`, 'sem onda, o arquivo de sempre');
  const text = exportText(document, [wave, null]);
  assert.deepEqual(JSON.parse(text).waves, [wave, null]);
  const { chartText, waves } = splitUpload(text);
  assert.equal(chartText, plain, 'a transcrição sai igual, byte a byte');
  assert.deepEqual(waves, [wave, null]);
  assert.deepEqual(splitUpload(plain), { chartText: plain, waves: null });
  assert.deepEqual(splitUpload('{'), { chartText: '{', waves: null });
});

test('ondas: uma por música, na resolução publicada, com as pontas em base64', () => {
  assert.deepEqual(checkWaves([wave, null], 2), []);
  assert.match(checkWaves([wave], 2)[0], /as músicas são 2/);
  assert.match(checkWaves('x', 1)[0], /lista/);
  assert.match(checkWaves([{ ...wave, perSecond: 200 }], 1)[0], /50 fatias/);
  assert.match(checkWaves([{ ...wave, start: -1 }], 1)[0], /início/);
  assert.match(checkWaves([{ ...wave, peaks: 'não é base64!' }], 1)[0], /base64/);
  assert.match(checkWaves([{ ...wave, peaks: Buffer.from([1, 2, 3]).toString('base64') }], 1)[0], /metade/);
});

test('ondas: o arquivo do acervo confere com a transcrição do vídeo', () => {
  const name = wavesFileName('z6nA_gmZcSM');
  assert.equal(name, 'z6nA_gmZcSM.wave.json');
  const text = wavesFile('z6nA_gmZcSM', [wave, null]);
  assert.deepEqual(checkWavesFile(name, text, document), { waves: [wave, null], errors: [] });
  assert.match(checkWavesFile(name, text, null).errors[0], /não há transcrição/);
  assert.match(checkWavesFile('outro.wave.json', text, document).errors[0], /deve se chamar/);
  assert.match(checkWavesFile(name, wavesFile('z6nA_gmZcSM', [wave]), document).errors[0], /as músicas são 2/);
});

test('ondas: o editor as traz com a transcrição; sem arquivo ou com onda errada, fica sem', async () => {
  const { loadWaves } = await import('../site/editor/acervo.js');
  const asked = [];
  const fetchJson = (body) => async (path) => {
    asked.push(path);
    if (body instanceof Error) throw body;
    return body;
  };
  assert.deepEqual(await loadWaves('z6nA_gmZcSM', 2, { fetchJson: fetchJson({ songs: [wave, null] }) }), [wave, null]);
  assert.equal(asked.at(-1), 'charts/z6nA_gmZcSM.wave.json');
  await loadWaves('z6nA_gmZcSM', 2, { issue: 9, fetchJson: fetchJson({ songs: [wave, null] }) });
  assert.match(asked.at(-1), /\/envio\/9\/charts\/z6nA_gmZcSM\.wave\.json$/);
  assert.equal(await loadWaves('z6nA_gmZcSM', 2, { fetchJson: fetchJson(new Error('404')) }), null);
  assert.equal(await loadWaves('z6nA_gmZcSM', 3, { fetchJson: fetchJson({ songs: [wave, null] }) }), null);
});
