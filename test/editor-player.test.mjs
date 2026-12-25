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
  // Uma vez só: depois de começar, nada pendente.
  sent.length = 0;
  deliver(player, { currentTime: 0.4, playerState: PLAYING });
  assert.deepEqual(sent, []);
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
