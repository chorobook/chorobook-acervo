import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Player, PLAYER_ORIGIN, PLAYING } from '../site/editor/player.js';

const deliver = (player, info) => player.receive({ origin: PLAYER_ORIGIN, data: JSON.stringify({ event: 'infoDelivery', info }) });

test('player: tocando, a posição anda entre os avisos (que vêm a cada ~250 ms)', () => {
  const player = new Player(() => ({ postMessage() {} }));
  deliver(player, { currentTime: 10, playerState: PLAYING, playbackRate: 1, duration: 100 });
  const at = player.timeAt;
  assert.equal(player.position(at), 10);
  assert.equal(player.position(at + 200), 10.2, 'soma o que o vídeo andou desde o aviso');
  deliver(player, { playbackRate: 0.5 });
  assert.equal(player.position(at + 200), 10.1, 'na velocidade do vídeo');
  assert.equal(player.position(at + 60000), 11, 'sem aviso, para de somar depois de 1 s de vídeo');
  deliver(player, { playerState: 2 });
  assert.equal(player.position(at + 200), 10, 'pausado, fica no aviso');
});

test('player: pular leva a agulha na hora, antes do aviso', () => {
  const player = new Player(() => ({ postMessage() {} }));
  deliver(player, { currentTime: 10, playerState: 2 });
  player.seek(42);
  assert.equal(player.position(), 42);
});

test('player: o pulo pedido antes do primeiro play é refeito quando o vídeo começa', () => {
  const sent = [];
  const player = new Player(() => ({ postMessage: (message) => sent.push(JSON.parse(message)) }));
  deliver(player, { currentTime: 0, playerState: -1 });
  player.seek(6.5);
  player.play();
  // O player esqueceu o pulo: começou do 0:00.
  sent.length = 0;
  deliver(player, { currentTime: 0.1, playerState: PLAYING });
  assert.deepEqual(sent.map((m) => [m.func, m.args]), [['seekTo', [6.5, true]]]);
  // Uma vez só; enquanto o player não chega lá, a agulha fica no ponto pedido (não volta ao 0:00).
  sent.length = 0;
  deliver(player, { currentTime: 0.4, playerState: PLAYING });
  assert.deepEqual(sent, []);
  assert.ok(Math.abs(player.position() - 6.5) < 0.1, 'a agulha não volta ao começo');
  assert.equal(player.awaitingSeek(0.4), true, 'a ponte também espera');
  deliver(player, { currentTime: 6.6, playerState: PLAYING });
  assert.equal(player.pendingSeek, null, 'chegou: nada mais pendente');
  assert.equal(player.time, 6.6);
});

test('player: um pulo depois de o vídeo começar troca o pendente', () => {
  const player = new Player(() => ({ postMessage() {} }));
  deliver(player, { currentTime: 0, playerState: -1 });
  player.seek(6.5);
  deliver(player, { currentTime: 0.1, playerState: PLAYING });
  player.seek(20);
  assert.equal(player.pendingSeek, 20);
  deliver(player, { currentTime: 20.1, playerState: PLAYING });
  assert.equal(player.pendingSeek, null);
  assert.equal(player.time, 20.1);
});

test('player: se o player já foi para o ponto pedido, não pula de novo', () => {
  const sent = [];
  const player = new Player(() => ({ postMessage: (message) => sent.push(JSON.parse(message)) }));
  deliver(player, { currentTime: 0, playerState: -1 });
  player.seek(6.5);
  sent.length = 0;
  deliver(player, { currentTime: 6.6, playerState: PLAYING });
  assert.deepEqual(sent, []);
});

test('player: voltar ao início com o vídeo tocando não deixa um aviso antigo puxar a agulha', () => {
  const sent = [];
  const player = new Player(() => ({ postMessage: (message) => sent.push(JSON.parse(message)) }));
  deliver(player, { currentTime: 10, playerState: PLAYING });
  player.seek(1.579);
  sent.length = 0;
  deliver(player, { currentTime: 10.2, playerState: PLAYING });
  assert.ok(Math.abs(player.position() - 1.579) < 0.1, 'o aviso de antes do pulo fica de fora');
  assert.equal(player.awaitingSeek(10.2), true, 'a ponte também espera');
  assert.deepEqual(sent, [], 'com o vídeo já começado, o pulo não é refeito');
  deliver(player, { currentTime: 1.6, playerState: PLAYING });
  assert.equal(player.pendingSeek, null);
  assert.equal(player.time, 1.6);
});

test('player: se o player nunca chega ao pulo, depois de 3 s a agulha volta a seguir os avisos', () => {
  const player = new Player(() => ({ postMessage() {} }));
  deliver(player, { currentTime: 10, playerState: 2 });
  player.seek(1.579);
  assert.equal(player.awaitingSeek(10, player.pendingSince + 3500), false);
});
