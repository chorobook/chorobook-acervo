import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NeedleClock } from '../site/editor/needleclock.js';

test('agulha: um tranco pequeno para trás não faz a agulha voltar', () => {
  const clock = new NeedleClock();
  let now = 0;
  let shown = clock.read(1, { playing: true, now });
  const frames = [];
  for (let i = 1; i <= 40; i++) {
    now += 16;
    // A posição que chega recua 30 ms no quadro 10 (o vídeo acertando o relógio).
    const estimate = 1 + now / 1000 - (i >= 10 ? 0.03 : 0);
    const next = clock.read(estimate, { playing: true, now });
    frames.push(next - shown);
    shown = next;
  }
  assert.ok(frames.every((step) => step >= 0), 'nunca anda para trás');
  assert.ok(Math.abs(shown - (1 + now / 1000 - 0.03)) < 0.005, 'e alcança a posição certa');
});

test('agulha: um pulo (ou parada) vale na hora', () => {
  const clock = new NeedleClock();
  clock.read(10, { playing: true, now: 0 });
  assert.equal(clock.read(1.6, { playing: true, now: 16 }), 1.6, 'voltar ao início');
  assert.equal(clock.read(5, { playing: false, now: 32 }), 5, 'parada, segue a posição');
});

test('agulha: anda na velocidade do vídeo', () => {
  const clock = new NeedleClock();
  clock.read(2, { playing: true, rate: 0.5, now: 0 });
  assert.ok(Math.abs(clock.read(2.5, { playing: true, rate: 0.5, now: 1000 }) - 2.5) < 1e-9);
});
