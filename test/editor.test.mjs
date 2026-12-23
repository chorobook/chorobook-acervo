import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bridge, BridgeError } from '../site/editor/bridge.js';
import { formatClock, medianBpm, parseClock, parseVideoId } from '../site/editor/clock.js';
import { embedUrl, Player, PLAYER_ORIGIN } from '../site/editor/player.js';

test('lê o id do vídeo de endereços do YouTube', () => {
  for (const text of [
    'z6nA_gmZcSM',
    'https://www.youtube.com/watch?v=z6nA_gmZcSM&t=30s',
    'youtube.com/watch?v=z6nA_gmZcSM',
    'https://youtu.be/z6nA_gmZcSM?si=x',
    'https://m.youtube.com/watch?v=z6nA_gmZcSM',
    'https://www.youtube-nocookie.com/embed/z6nA_gmZcSM',
    'https://www.youtube.com/shorts/z6nA_gmZcSM',
  ]) assert.equal(parseVideoId(text), 'z6nA_gmZcSM', text);
  for (const text of ['', 'abc', 'https://vimeo.com/123', 'https://www.youtube.com/watch?v=curto']) {
    assert.equal(parseVideoId(text), null, text);
  }
});

test('lê e escreve tempos em m:ss', () => {
  assert.equal(parseClock('0:49'), 49);
  assert.equal(parseClock('3:52,5'), 232.5);
  assert.equal(parseClock('83'), 83);
  assert.equal(parseClock('1:02:03'), 3723);
  assert.equal(parseClock('1:75'), null);
  assert.equal(parseClock('abc'), null);
  assert.equal(formatClock(232.54), '3:53');
  assert.equal(formatClock(62.04, 1), '1:02,0');
  assert.equal(formatClock(5.25, 1), '0:05,3');
});

test('andamento mediano', () => {
  assert.equal(medianBpm([0, 0.5, 1, 1.5, 2.1]), 120);
  assert.equal(medianBpm([1]), null);
});

/** Iframe de mentira: guarda o que a página mandou. */
function fakeFrame() {
  const sent = [];
  return { sent, window: { postMessage: (message, origin) => sent.push({ message, origin }) } };
}

test('player: comandos e avisos pela API do iframe', async () => {
  const frame = fakeFrame();
  const player = new Player(() => frame.window);
  assert.match(embedUrl('z6nA_gmZcSM', 'https://exemplo.org'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/z6nA_gmZcSM\?enablejsapi=1&.*origin=https%3A%2F%2Fexemplo\.org/);
  player.play();
  assert.deepEqual(JSON.parse(frame.sent[0].message), { event: 'command', func: 'playVideo', args: [], id: 1, channel: 'widget' });
  assert.equal(frame.sent[0].origin, PLAYER_ORIGIN);

  // Avisos de outra origem ou de outro formato não são do player.
  assert.equal(player.receive({ origin: 'https://outro.org', data: '{"event":"onReady"}' }), false);
  assert.equal(player.receive({ origin: PLAYER_ORIGIN, data: { source: 'chorobook-bridge' } }), false);
  const info = (i) => player.receive({ origin: PLAYER_ORIGIN, data: JSON.stringify({ event: 'infoDelivery', info: i }) });
  assert.equal(info({ currentTime: 12.5, duration: 257.6, playerState: 2 }), true);
  assert.equal(player.time, 12.5);
  assert.equal(player.duration, 257.6);
  assert.equal(player.started, false);

  // Aquecer: toca sem som até começar e pausa.
  frame.sent.length = 0;
  let waits = 0;
  const ok = await player.warmUp({ wait: async () => (++waits === 3 ? info({ playerState: 1 }) : null) });
  assert.equal(ok, true);
  assert.deepEqual(frame.sent.map((s) => JSON.parse(s.message).func), ['mute', 'playVideo', 'pauseVideo', 'unMute']);
  assert.equal(await player.warmUp(), true, 'já começou: não toca de novo');
});

test('ponte: escuta, progresso, resultado e erros', async () => {
  const frame = fakeFrame();
  const times = [];
  const bridge = new Bridge(() => frame.window, { onTime: (t) => times.push(t.time) });
  const reply = (data) => bridge.receive({ origin: PLAYER_ORIGIN, data: { source: 'chorobook-bridge', ...data } });

  assert.equal(bridge.connected, false);
  bridge.hello();
  assert.deepEqual(frame.sent[0].message, { target: 'chorobook-bridge', type: 'hello' });
  reply({ type: 'ready', protocol: 1, videoId: 'z6nA_gmZcSM' });
  assert.equal(bridge.connected, true);
  reply({ type: 'time', time: 3.5, paused: false, rate: 1 });
  assert.deepEqual(times, [3.5]);
  assert.equal(bridge.receive({ origin: 'https://outro.org', data: { source: 'chorobook-bridge', type: 'ready' } }), false);

  const heard = [];
  const { id, promise } = bridge.listen(30, 60, (h) => heard.push(h));
  assert.deepEqual(frame.sent.at(-1).message, { target: 'chorobook-bridge', type: 'listen', id, from: 30, to: 60 });
  reply({ type: 'progress', id, heard: 0.5 });
  reply({ type: 'beats', id, beats: [30.4, 31], downbeats: [30.4], analysis: {}, millis: 4900 });
  assert.deepEqual(await promise, { beats: [30.4, 31], downbeats: [30.4], analysis: {}, millis: 4900 });
  assert.deepEqual(heard, [0.5]);

  const second = bridge.listen(30, 60);
  reply({ type: 'error', id: second.id, code: 'needs-gesture', message: 'x' });
  await assert.rejects(second.promise, (e) => e instanceof BridgeError && e.code === 'needs-gesture');

  // Vídeo novo: escutas pendentes são canceladas e a ponte precisa responder de novo.
  const third = bridge.listen(0, 10);
  bridge.reset();
  await assert.rejects(third.promise, (e) => e.code === 'cancelled');
  assert.equal(bridge.connected, false);
});
