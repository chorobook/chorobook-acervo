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
