// Editor (prévia): abre um vídeo do YouTube embutido, conversa com a extensão pela ponte e calcula
// os tempos de um trecho. A grade, as cifras e a revisão entram nas próximas etapas.
import { Bridge, BridgeError } from './editor/bridge.js';
import { formatClock, medianBpm, parseClock, parseVideoId } from './editor/clock.js';
import { embedUrl, Player } from './editor/player.js';

const byId = (id) => document.getElementById(id);
const ui = {
  form: byId('open'),
  video: byId('video'),
  openError: byId('open-error'),
  work: byId('work'),
  frame: byId('player'),
  play: byId('play'),
  clock: byId('clock'),
  ext: byId('ext'),
  from: byId('from'),
  to: byId('to'),
  compute: byId('compute'),
  cancel: byId('cancel'),
  progress: byId('progress'),
  progressBar: byId('progress-bar'),
  result: byId('result'),
  ruler: byId('ruler'),
  needle: byId('needle'),
};

/** Quanto esperar a extensão responder antes de avisar que ela não está lá. */
const BRIDGE_TIMEOUT_MS = 4000;

const frameWindow = () => ui.frame.contentWindow;
const player = new Player(frameWindow, () => renderPlay());
/** Última posição avisada pela ponte (mais precisa que a do player), para interpolar. */
let bridgeTime = null;
const bridge = new Bridge(frameWindow, {
  onTime: (data) => {
    bridgeTime = { ...data, at: performance.now() };
  },
  onReady: () => renderExt(),
});
let job = null;
let range = null;
let handshake = 0;

window.addEventListener('message', (event) => {
  if (event.source !== frameWindow()) return;
  if (!player.receive(event)) bridge.receive(event);
});

function open(videoId) {
  ui.openError.hidden = true;
  if (job) bridge.cancel(job.id);
  player.reset();
  bridge.reset();
  bridgeTime = null;
  range = null;
  ui.ruler.hidden = true;
  ui.result.textContent = '';
  ui.work.hidden = false;
  ui.frame.src = embedUrl(videoId, location.origin);
  const url = new URL(location.href);
  url.searchParams.set('v', videoId);
  history.replaceState(null, '', url);
  renderExt();
}

// A cada carga do iframe: pedir os avisos ao player e procurar a ponte, até responderem.
ui.frame.addEventListener('load', () => {
  const round = ++handshake;
  const started = performance.now();
  const retry = () => {
    if (round !== handshake) return;
    if (!player.ready) player.listen();
    if (!bridge.connected) bridge.hello();
    const waited = performance.now() - started;
    if (!bridge.connected && waited > BRIDGE_TIMEOUT_MS) renderExt(true);
    if ((!player.ready || !bridge.connected) && waited < 20000) setTimeout(retry, 250);
  };
  retry();
});

ui.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const id = parseVideoId(ui.video.value);
  if (!id) {
    ui.openError.textContent = 'Não reconheci o vídeo. Cole o endereço do YouTube ou o id de 11 letras.';
    ui.openError.hidden = false;
    return;
  }
  open(id);
});

function renderExt(missing = false) {
  ui.ext.classList.toggle('ok', bridge.connected);
  ui.ext.classList.toggle('missing', !bridge.connected && missing);
  ui.ext.textContent = bridge.connected
    ? 'Extensão conectada'
    : missing
      ? 'A extensão do ChoroBook não respondeu: instale ou atualize, e recarregue a página.'
      : 'Procurando a extensão…';
  ui.compute.disabled = !bridge.connected || job !== null;
}

function renderPlay() {
  ui.play.textContent = player.playing ? '❚❚' : '▶';
  ui.play.setAttribute('aria-label', player.playing ? 'Pausar' : 'Tocar');
}

ui.play.addEventListener('click', () => (player.playing ? player.pause() : player.play()));

/** Posição atual do vídeo: a da ponte, interpolada entre avisos; senão, a do player. */
function currentTime() {
  if (bridgeTime) {
    const { time, paused, rate, at } = bridgeTime;
    return paused ? time : time + ((performance.now() - at) / 1000) * rate;
  }
  return player.time;
}

function frame() {
  const time = currentTime();
  ui.clock.textContent = formatClock(time, 1);
  if (range) {
    const x = (time - range.from) / (range.to - range.from);
    ui.needle.hidden = x < 0 || x > 1;
    ui.needle.style.left = `${Math.min(1, Math.max(0, x)) * 100}%`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

ui.compute.addEventListener('click', async () => {
  const from = parseClock(ui.from.value || '0');
  const to = ui.to.value ? parseClock(ui.to.value) : player.duration;
  if (from === null || to === null || to - from < 5) {
    ui.result.textContent = 'Escreva o início e o fim como 0:49 ou 3:52, com pelo menos 5 s entre eles.';
    return;
  }
  ui.compute.disabled = true;
  ui.result.textContent = 'Preparando o vídeo…';
  // O clique libera o som; o player precisa ter tocado uma vez para a extensão ouvir.
  if (!(await player.warmUp())) {
    ui.result.textContent = 'O player não carregou o vídeo. Dê play uma vez e tente de novo.';
    renderExt();
    return;
  }
  const { id, promise } = bridge.listen(from, to, (heard) => {
    ui.progressBar.style.width = `${Math.round(heard * 100)}%`;
    ui.result.textContent = heard < 1 ? `Ouvindo: ${Math.round(heard * 100)}%` : 'Calculando os tempos…';
  });
  job = { id };
  ui.cancel.hidden = false;
  ui.progress.hidden = false;
  ui.progressBar.style.width = '0';
  ui.result.textContent = 'Ouvindo…';
  try {
    const result = await promise;
    showBeats(from, to, result);
  } catch (error) {
    ui.result.textContent = error instanceof BridgeError ? error.message : String(error);
  } finally {
    job = null;
    ui.cancel.hidden = true;
    ui.progress.hidden = true;
    renderExt();
  }
});

ui.cancel.addEventListener('click', () => {
  if (job) bridge.cancel(job.id);
});

function showBeats(from, to, { beats, downbeats, millis }) {
  range = { from, to };
  for (const node of ui.ruler.querySelectorAll('.beat')) node.remove();
  const downs = new Set(downbeats);
  for (const beat of beats) {
    const tick = document.createElement('div');
    tick.className = downs.has(beat) ? 'beat down' : 'beat';
    tick.style.left = `${((beat - from) / (to - from)) * 100}%`;
    ui.ruler.append(tick);
  }
  ui.ruler.hidden = false;
  const bpm = medianBpm(beats);
  ui.result.textContent =
    `${beats.length} tempos de ${formatClock(from)} a ${formatClock(to)}` +
    (bpm ? `, ♩ ≈ ${Math.round(bpm)}` : '') +
    `, calculados em ${(millis / 1000).toFixed(1).replace('.', ',')} s. Clique na régua para ir ao ponto.`;
}

ui.ruler.addEventListener('click', (event) => {
  if (!range) return;
  const box = ui.ruler.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  player.seek(range.from + x * (range.to - range.from));
});

const initial = parseVideoId(new URLSearchParams(location.search).get('v') ?? '');
if (initial) {
  ui.video.value = initial;
  open(initial);
}
