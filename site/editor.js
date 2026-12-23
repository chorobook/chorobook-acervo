// Editor (prévia): abre um vídeo do YouTube embutido, conversa com a extensão pela ponte, calcula os
// tempos e monta a grade de compassos. As cifras e a revisão entram nas próximas etapas.
//
// O estado do vídeo aberto fica em `doc`; toda mudança passa por `change`, que guarda o anterior
// para desfazer, salva o rascunho e redesenha.
import { Bridge, BridgeError } from './editor/bridge.js';
import { formatClock, parseClock, parseVideoId } from './editor/clock.js';
import { chartDocument, documentFileName } from './editor/document.js';
import { loadDraft, saveDraft } from './editor/draft.js';
import { History } from './editor/history.js';
import { embedUrl, Player } from './editor/player.js';
import { Strip } from './editor/strip.js';
import {
  averageBpm,
  doubtful,
  measuresOf,
  newModel,
  placeAndRepair,
  repairDoubtful,
  withFactor,
  withPickup,
  withShift,
  withTimeSignature,
} from './editor/timing.js';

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
  title: byId('title'),
  signature: byId('signature'),
  from: byId('from'),
  to: byId('to'),
  compute: byId('compute'),
  cancel: byId('cancel'),
  progress: byId('progress'),
  progressBar: byId('progress-bar'),
  result: byId('result'),
  grade: byId('grade'),
  average: byId('average'),
  half: byId('half'),
  double: byId('double'),
  pickupBack: byId('pickup-back'),
  pickupNext: byId('pickup-next'),
  earlier: byId('earlier'),
  later: byId('later'),
  repair: byId('repair'),
  undo: byId('undo'),
  download: byId('download'),
  draft: byId('draft'),
};

/** Quanto esperar a extensão responder antes de avisar que ela não está lá. */
const BRIDGE_TIMEOUT_MS = 4000;
/** Por quanto tempo insistir no aperto de mão com o player e a ponte depois de carregar o iframe. */
const HANDSHAKE_MS = 20000;
const HANDSHAKE_RETRY_MS = 250;
/** Passo do ajuste de sincronia. */
const SHIFT_STEP_MS = 10;
const MIN_RANGE_SECONDS = 5;

const frameWindow = () => ui.frame.contentWindow;
const player = new Player(frameWindow, () => {
  renderPlay();
  suggestTitle();
});
/** Última posição avisada pela ponte (mais precisa que a do player), para interpolar. */
let bridgeTime = null;
const bridge = new Bridge(frameWindow, {
  onTime: (data) => {
    bridgeTime = { ...data, at: performance.now() };
  },
  onReady: () => renderExt(),
});
const strip = new Strip(byId('strip'), { onSeek: (time) => player.seek(time) });
const history = new History();

/** O vídeo aberto: { videoId, title, timing, model }; timing e model ficam null antes de calcular. */
let doc = null;
let job = null;
let handshake = 0;

window.addEventListener('message', (event) => {
  if (event.source !== frameWindow()) return;
  if (!player.receive(event)) bridge.receive(event);
});

// ---------------------------------------------------------------------------
// Vídeo e extensão

function open(videoId) {
  ui.openError.hidden = true;
  if (job) bridge.cancel(job.id);
  player.reset();
  bridge.reset();
  bridgeTime = null;
  history.clear();
  const draft = loadDraft(localStorage, videoId);
  doc = { videoId, title: draft?.title ?? '', timing: draft?.timing ?? null, model: draft?.model ?? null };
  ui.title.value = doc.title;
  if (doc.timing) ui.signature.value = doc.timing.timeSignature;
  ui.draft.textContent = draft ? `Rascunho de ${new Date(draft.savedAt).toLocaleString('pt-BR')} retomado.` : '';
  ui.result.textContent = '';
  ui.work.hidden = false;
  ui.frame.src = embedUrl(videoId, location.origin);
  const url = new URL(location.href);
  url.searchParams.set('v', videoId);
  window.history.replaceState(null, '', url);
  renderExt();
  renderGrade();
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
    if ((!player.ready || !bridge.connected) && waited < HANDSHAKE_MS) setTimeout(retry, HANDSHAKE_RETRY_MS);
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

// ---------------------------------------------------------------------------
// Player

function renderPlay() {
  ui.play.textContent = player.playing ? '❚❚' : '▶';
  ui.play.setAttribute('aria-label', player.playing ? 'Pausar' : 'Tocar');
}

/** O título do vídeo serve de nome enquanto ninguém escreveu outro. */
function suggestTitle() {
  if (doc && !ui.title.value && player.title) ui.title.value = player.title;
}

ui.play.addEventListener('click', () => (player.playing ? player.pause() : player.play()));

/** Posição atual do vídeo: a da ponte, interpolada entre avisos; senão, a do player. */
function currentTime() {
  if (!bridgeTime) return player.time;
  const { time, paused, rate, at } = bridgeTime;
  return paused ? time : time + ((performance.now() - at) / 1000) * rate;
}

/** Tocando de verdade (não durante a escuta, quando o vídeo corre a 2x sem som). */
function isPlaying() {
  return bridgeTime ? !bridgeTime.paused && !bridgeTime.listening : player.playing;
}

function frame() {
  const time = currentTime();
  ui.clock.textContent = formatClock(time, 1);
  strip.follow(time, isPlaying());
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------------------
// Mudanças no documento

/** Aplica uma mudança ({ timing, model }) que dá para desfazer (menos o primeiro cálculo); null não muda nada. */
function change(next, message = '') {
  if (!next) return;
  if (doc.timing) history.push({ timing: doc.timing, model: doc.model });
  setTiming(next, message);
}

function setTiming({ timing, model }, message = '') {
  doc = { ...doc, timing, model };
  ui.signature.value = timing.timeSignature;
  save();
  renderGrade();
  if (message) ui.result.textContent = message;
}

function save() {
  doc = { ...doc, title: ui.title.value.trim() };
  const saved = saveDraft(localStorage, doc.videoId, doc);
  const now = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  ui.draft.textContent = saved ? `Salvo às ${now}.` : 'Não foi possível salvar o rascunho neste navegador.';
}

ui.title.addEventListener('change', () => doc && save());

function renderGrade() {
  const timing = doc?.timing;
  ui.grade.hidden = !timing;
  if (!timing) {
    strip.render([]);
    return;
  }
  const doubts = doubtful(timing, doc.model);
  strip.render(measuresOf(timing, doubts));
  const bpm = averageBpm(timing);
  ui.average.textContent = bpm ? `♩ ${Math.round(bpm)} média` : '';
  ui.repair.textContent = doubts.length > 0 ? `Refazer os em dúvida (${doubts.length})` : 'Refazer os em dúvida';
  ui.repair.disabled = doubts.length === 0;
  ui.undo.disabled = !history.canUndo;
}

// ---------------------------------------------------------------------------
// Calcular

ui.compute.addEventListener('click', async () => {
  const from = parseClock(ui.from.value || '0');
  const to = ui.to.value ? parseClock(ui.to.value) : player.duration;
  if (from === null || to === null || to - from < MIN_RANGE_SECONDS) {
    ui.result.textContent = `Escreva o início e o fim como 0:49 ou 3:52, com pelo menos ${MIN_RANGE_SECONDS} s entre eles.`;
    return;
  }
  if (doc.timing && !window.confirm('Os tempos atuais serão substituídos pelos calculados. Continuar?')) return;
  ui.compute.disabled = true;
  ui.result.textContent = 'Preparando o vídeo…';
  // O clique libera o som; o player precisa ter tocado uma vez para a extensão ouvir.
  if (!(await player.warmUp())) {
    ui.result.textContent = 'O player não carregou o vídeo. Dê play uma vez e tente de novo.';
    renderExt();
    return;
  }
  const { id, promise } = bridge.listen(from, to, showHeard);
  job = { id };
  showProgress(true);
  try {
    const result = await promise;
    const placed = placeAndRepair(newModel(result), ui.signature.value);
    const seconds = (result.millis / 1000).toFixed(1).replace('.', ',');
    const fixed = placed.changed > 0 ? `, ${placed.changed} trechos corrigidos` : '';
    change(placed, `${placed.timing.beats.length} tempos calculados em ${seconds} s${fixed}.`);
  } catch (error) {
    ui.result.textContent = error instanceof BridgeError ? error.message : String(error);
  } finally {
    job = null;
    showProgress(false);
    renderExt();
  }
});

function showHeard(heard) {
  const percent = Math.round(heard * 100);
  ui.progressBar.style.width = `${percent}%`;
  ui.result.textContent = heard < 1 ? `Ouvindo: ${percent}%` : 'Calculando os tempos…';
}

function showProgress(visible) {
  ui.cancel.hidden = !visible;
  ui.progress.hidden = !visible;
  ui.progressBar.style.width = '0';
  if (visible) ui.result.textContent = 'Ouvindo…';
}

ui.cancel.addEventListener('click', () => {
  if (job) bridge.cancel(job.id);
});

// ---------------------------------------------------------------------------
// Música toda

ui.signature.addEventListener('change', () => {
  if (doc?.timing) change(withTimeSignature(doc.model, ui.signature.value), `Compasso ${ui.signature.value}.`);
});
ui.half.addEventListener('click', () => change(withFactor(doc.model, doc.timing, 2), 'Andamento pela metade.'));
ui.double.addEventListener('click', () => change(withFactor(doc.model, doc.timing, 0.5), 'Andamento dobrado.'));
ui.pickupBack.addEventListener('click', () => change(withPickup(doc.model, doc.timing, -1)));
ui.pickupNext.addEventListener('click', () => change(withPickup(doc.model, doc.timing, 1)));

function shift(deltaMs) {
  const next = withShift(doc.model, doc.timing, deltaMs);
  const total = Math.round(next.model.shift * 1000);
  change(next, `Sincronia: ${total > 0 ? '+' : ''}${total} ms.`);
}
ui.earlier.addEventListener('click', () => shift(-SHIFT_STEP_MS));
ui.later.addEventListener('click', () => shift(SHIFT_STEP_MS));

ui.repair.addEventListener('click', () => {
  const next = repairDoubtful(doc.timing, doc.model);
  change(next, next.changed > 0 ? `${next.changed} trechos refeitos.` : 'Nada mudou: o cálculo não achou um jeito melhor.');
});

function undo() {
  const previous = history.undo();
  if (previous?.timing) setTiming(previous, 'Desfeito.');
}
ui.undo.addEventListener('click', undo);
document.addEventListener('keydown', (event) => {
  const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !typing && doc?.timing) {
    event.preventDefault();
    undo();
  }
});

ui.download.addEventListener('click', () => {
  save();
  let chart;
  try {
    chart = chartDocument(doc.videoId, doc.title, doc.timing);
  } catch (error) {
    ui.result.textContent = `O documento não ficou no formato certo: ${error.message}`;
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(chart, null, 2)], { type: 'application/json' }));
  link.download = documentFileName(doc.videoId);
  link.click();
  URL.revokeObjectURL(link.href);
});

const initial = parseVideoId(new URLSearchParams(location.search).get('v') ?? '');
if (initial) {
  ui.video.value = initial;
  open(initial);
}
