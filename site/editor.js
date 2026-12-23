// Editor (prévia), com a tela do protótipo v3: linha das músicas e da situação do vídeo, o vídeo,
// os painéis 1 Trechos, 2 Tempo e compassos, 3 Cifras e 4 Revisão, e o player fixo embaixo.
// Por enquanto uma música por vídeo, como no formato do acervo; cifras e revisão vêm depois.
//
// O estado do vídeo aberto fica em `doc`. Mudanças nos tempos passam por `change`, que guarda o
// estado anterior para desfazer; toda mudança salva o rascunho (`commit`) e redesenha (`render`).
import { findInAcervo, loadFromAcervo, timingOf } from './editor/acervo.js';
import { Bridge, BridgeError } from './editor/bridge.js';
import { formatClock, parseClock, parseVideoId } from './editor/clock.js';
import { loadDraft, removeDraft, saveDraft } from './editor/draft.js';
import { History } from './editor/history.js';
import { placeIcons } from './editor/icons.js';
import { Metronome } from './editor/metronome.js';
import { Panels } from './editor/panels.js';
import { embedUrl, Player } from './editor/player.js';
import { PlayerBar } from './editor/playerbar.js';
import { TempoGrid } from './editor/tempogrid.js';
import {
  averageBpm,
  doubtful,
  firstMeasureTime,
  gridOf,
  heardBeats,
  measureAt,
  measureStatus,
  measuresOf,
  newModel,
  placeAndRepair,
  repairDoubtful,
  startAt,
  withFactor,
  withPickup,
  withShift,
  withTimeSignature,
} from './editor/timing.js';
import { VideoTrack } from './editor/videotrack.js';

placeIcons();
const byId = (id) => document.getElementById(id);
const ui = {
  form: byId('open'),
  video: byId('video'),
  openError: byId('open-error'),
  work: byId('work'),
  frame: byId('player'),
  ext: byId('ext'),
  tab: byId('song-tab'),
  send: byId('send'),
  stateText: byId('state-text'),
  discard: byId('discard'),
  title: byId('title'),
  from: byId('from'),
  to: byId('to'),
  meters: byId('meters'),
  songStatus: byId('song-status'),
  compute: byId('compute'),
  computeText: byId('compute-text'),
  cancel: byId('cancel'),
  importButton: byId('import'),
  noAcervo: byId('no-acervo'),
  progress: byId('progress'),
  progressBar: byId('progress-bar'),
  result: byId('result'),
  noGrid: byId('no-grid'),
  frozen: byId('frozen'),
  reopen: byId('reopen'),
  gridArea: byId('grid-area'),
  aligned: byId('aligned'),
  needleText: byId('needle-text'),
  toolbar: byId('toolbar'),
  average: byId('average'),
  half: byId('half'),
  double: byId('double'),
  pickupText: byId('pickup-text'),
  pickupMinus: byId('pickup-minus'),
  pickupPlus: byId('pickup-plus'),
  startText: byId('start-text'),
  earlier: byId('earlier'),
  later: byId('later'),
  startHere: byId('start-here'),
  repair: byId('repair'),
  undo: byId('undo'),
  undoHint: byId('undo-hint'),
  concludeRow: byId('conclude-row'),
  conclude: byId('conclude'),
};

/** Quanto esperar a extensão responder antes de avisar que ela não está lá. */
const BRIDGE_TIMEOUT_MS = 4000;
/** Por quanto tempo insistir no aperto de mão com o player e a ponte depois de carregar o iframe. */
const HANDSHAKE_MS = 20000;
const HANDSHAKE_RETRY_MS = 250;
/** Passo do ajuste do início. */
const SHIFT_STEP_MS = 10;
const MIN_RANGE_SECONDS = 5;
/** Clique de confirmação do "Descartar o rascunho": vale por este tempo. */
const DISCARD_ARM_MS = 4000;
const DEFAULT_SIGNATURE = '2/4';

const frameWindow = () => ui.frame.contentWindow;
const player = new Player(frameWindow, () => onPlayerChange());
/** Última posição avisada pela ponte (mais precisa que a do player), para interpolar. */
let bridgeTime = null;
const bridge = new Bridge(frameWindow, {
  onTime: (data) => {
    bridgeTime = { ...data, at: performance.now() };
  },
  onReady: () => renderExt(),
});
const history = new History();
const metronome = new Metronome();
const panels = new Panels();
const videoTrack = new VideoTrack(byId('video-track'), {
  onRange: (range) => commit({ range }),
  onSeek: (time) => player.seek(time),
});
const tempoGrid = new TempoGrid(byId('tempo-grid'), {
  onSeek: (time) => player.seek(time),
  onBeatsToggle: (show) => {
    view.showBeats = show;
    renderTempo();
  },
});
const playerBar = new PlayerBar({
  onPlay: togglePlay,
  onStart: () => player.seek(span().from),
  onLoop: () => {
    view.loop = !view.loop;
    renderPlayer();
  },
  onSeek: (time) => player.seek(time),
  onMode: (mode) => {
    view.mode = mode;
    renderPlayer();
  },
  onMetronome: () => {
    metronome.toggle();
    renderPlayer();
  },
  onSpeed: (rate) => {
    player.setRate(rate);
    view.rate = rate;
    renderPlayer();
  },
});

/**
 * O vídeo aberto: { videoId, title, range, timeSignature, timing, model, completed }.
 * `range` é o trecho da música no vídeo; timing e model ficam null antes de calcular.
 */
let doc = null;
/** O que é só da tela: modo do player, loop, batidas visíveis, velocidade e o rascunho retomado. */
const view = { mode: 'song', loop: true, showBeats: true, rate: 1, resumedAt: null, savedAt: null };
let job = null;
let handshake = 0;
let acervoEntry = null;
let discardArmed = null;

window.addEventListener('message', (event) => {
  if (event.source !== frameWindow()) return;
  if (!player.receive(event)) bridge.receive(event);
});

// ---------------------------------------------------------------------------
// Abrir um vídeo

function open(videoId) {
  ui.openError.hidden = true;
  if (job) bridge.cancel(job.id);
  player.reset();
  bridge.reset();
  bridgeTime = null;
  history.clear();
  const draft = loadDraft(localStorage, videoId);
  doc = {
    videoId,
    title: draft?.title ?? '',
    range: draft?.range ?? null,
    timeSignature: draft?.timeSignature ?? DEFAULT_SIGNATURE,
    timing: draft?.timing ?? null,
    model: draft?.model ?? null,
    completed: draft?.completed ?? [],
  };
  view.resumedAt = draft?.savedAt ?? null;
  view.savedAt = draft?.savedAt ?? null;
  ui.result.textContent = '';
  ui.work.hidden = false;
  ui.frame.src = embedUrl(videoId, location.origin);
  const url = new URL(location.href);
  url.searchParams.set('v', videoId);
  window.history.replaceState(null, '', url);
  panels.open('trechos', !doc.timing);
  panels.open('tempo', true);
  checkAcervo(videoId);
  render();
}

async function checkAcervo(videoId) {
  acervoEntry = null;
  try {
    acervoEntry = await findInAcervo(videoId);
  } catch {
    // Sem índice (página aberta fora do site do acervo): sem o botão.
  }
  if (doc?.videoId === videoId) renderSong();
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

/** O player avisou algo: duração e título chegam assim; o trecho padrão é o vídeo inteiro. */
function onPlayerChange() {
  if (!doc) return;
  if (!doc.range && player.duration) doc = { ...doc, range: { from: 0, to: player.duration } };
  if (!doc.title && player.title) doc = { ...doc, title: player.title };
  render();
}

// ---------------------------------------------------------------------------
// Mudanças

/** Muda o documento, salva o rascunho e redesenha. */
function commit(changes, message = '') {
  doc = { ...doc, ...changes };
  view.resumedAt = null;
  view.savedAt = saveDraft(localStorage, doc.videoId, doc);
  if (message) ui.result.textContent = message;
  render();
}

/** Uma mudança nos tempos ({ timing, model }) que dá para desfazer; null não muda nada. */
function change(next, message = '') {
  if (!next) return;
  if (doc.timing) history.push({ timing: doc.timing, model: doc.model });
  commit({ timing: next.timing, model: next.model, timeSignature: next.timing.timeSignature }, message);
}

const tempoDone = () => doc.completed.includes('tempo');
const songName = () => doc.title || 'Música 1';

function undo() {
  if (tempoDone()) return;
  const previous = history.undo();
  if (previous) commit({ ...previous, timeSignature: previous.timing.timeSignature }, 'Desfeito.');
}

// ---------------------------------------------------------------------------
// Desenho

function render() {
  if (!doc) return;
  renderTop();
  renderSong();
  renderTempo();
  renderPlayer();
}

function renderExt(missing = false) {
  ui.ext.classList.toggle('ext--ok', bridge.connected);
  ui.ext.classList.toggle('ext--missing', !bridge.connected && missing);
  ui.ext.textContent = bridge.connected
    ? 'Extensão conectada'
    : missing
      ? 'A extensão do ChoroBook não respondeu: instale ou atualize, e recarregue a página.'
      : 'Procurando a extensão…';
  if (doc) renderSong();
}

const clockOfDate = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dayOfDate = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

/** Linha das músicas e a situação do vídeo. */
function renderTop() {
  ui.tab.textContent = songName();
  ui.tab.title = doc.range ? `${songName()}: ${formatClock(doc.range.from)} a ${formatClock(doc.range.to)}` : songName();
  const missing = [tempoDone() ? null : 'concluir o tempo', 'as cifras', 'a revisão'].filter(Boolean);
  ui.send.title = `Para enviar, falta: ${missing.join(', ')}. As cifras e a revisão chegam nos próximos passos do editor.`;
  const progress = !doc.timing ? 'sem tempos' : tempoDone() ? 'tempo concluído' : 'tempo em edição';
  const saved = view.resumedAt
    ? `Rascunho de ${dayOfDate(view.resumedAt)} às ${clockOfDate(view.resumedAt)} retomado`
    : view.savedAt
      ? `Salvo às ${clockOfDate(view.savedAt)}`
      : 'Ainda não salvo';
  ui.stateText.textContent = `${saved} · ${progress}`;
  ui.discard.hidden = !view.savedAt;
}

/** Painel 1: a faixa do vídeo e a linha da música. */
function renderSong() {
  const { range, timing } = doc;
  const duration = player.duration ?? range?.to ?? 0;
  videoTrack.render({ duration, range, label: songName() });
  if (document.activeElement !== ui.title) ui.title.value = doc.title;
  if (document.activeElement !== ui.from) ui.from.value = range ? formatClock(range.from) : '';
  if (document.activeElement !== ui.to) ui.to.value = range ? formatClock(range.to) : '';
  for (const button of ui.meters.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.meter === doc.timeSignature));
  const locked = tempoDone();
  for (const input of [ui.title, ui.from, ui.to]) input.disabled = locked;
  for (const button of ui.meters.querySelectorAll('button')) button.disabled = locked;
  ui.songStatus.textContent = !timing
    ? 'não calculada'
    : `${timing.beats.length} tempos · ${measuresOf(timing).filter((m) => m.index >= 0).length} compassos${locked ? ' · travada' : ''}`;
  ui.computeText.textContent = timing ? 'Calcular de novo' : 'Calcular';
  ui.compute.disabled = !bridge.connected || job !== null || locked || !range;
  ui.compute.title = !bridge.connected ? 'Precisa da extensão do ChoroBook' : locked ? 'Reabra o tempo para calcular de novo' : '';
  ui.importButton.hidden = !acervoEntry;
  ui.importButton.disabled = locked;
  ui.noAcervo.hidden = acervoEntry !== null || !doc;
  panels.set('trechos', {
    done: !!timing,
    summary: range ? `${songName()}: ${formatClock(range.from)} a ${formatClock(range.to)} · ${doc.timeSignature}` : 'marque a música no vídeo',
  });
}

/** Painel 2: tempo e compassos. */
function renderTempo() {
  const { timing, model } = doc;
  const locked = tempoDone();
  ui.noGrid.hidden = !!timing;
  ui.gridArea.hidden = !timing;
  ui.frozen.hidden = !timing || !locked;
  if (!timing) {
    panels.set('tempo', { done: false, summary: 'calcule a música primeiro' });
    return;
  }
  const doubts = doubtful(timing, model);
  const measures = measuresOf(timing, doubts);
  const statuses = measureStatus(timing, model, doubts);
  const count = statuses.length;
  const aligned = statuses.filter((s) => s === 'ok').length;
  const bpm = averageBpm(timing);
  ui.aligned.textContent = model ? `${aligned} de ${count} compassos alinhados` : `${count} compassos (do acervo, sem batidas ouvidas)`;
  ui.average.textContent = bpm ? `♩ ${Math.round(bpm)} média` : '';
  ui.pickupText.textContent = timing.pickupBeats === 0 ? 'sem anacruse' : `anacruse de ${timing.pickupBeats}`;
  const first = firstMeasureTime(timing);
  ui.startText.textContent = first === null ? '' : formatClock(first, 2);
  ui.toolbar.hidden = locked;
  ui.undoHint.hidden = locked;
  ui.concludeRow.hidden = locked;
  const noModel = !model;
  ui.half.disabled = noModel;
  ui.double.disabled = noModel;
  ui.repair.disabled = doubts.length === 0;
  ui.repair.textContent = doubts.length > 0 ? `Refazer os em dúvida (${doubts.length})` : 'Refazer os em dúvida';
  ui.undo.disabled = !history.canUndo;
  tempoGrid.render({ measures, statuses, pulses: heardBeats(model), showBeats: view.showBeats, locked });
  panels.set('tempo', {
    done: locked,
    summary: `${count} compassos · ${timing.timeSignature}${bpm ? ` · ♩ ${Math.round(bpm)}` : ''}${doubts.length ? ` · ${doubts.length} em dúvida` : ''}${locked ? ' · concluído' : ''}`,
  });
}

/** O trecho que o player toca: a música, ou o vídeo todo. */
function span() {
  const duration = player.duration ?? doc?.range?.to ?? 0;
  return view.mode === 'all' || !doc?.range ? { from: 0, to: duration } : doc.range;
}

function renderPlayer() {
  playerBar.render({
    mode: view.mode,
    songName: songName(),
    range: doc.range,
    duration: player.duration,
    loop: view.loop,
    metronome: metronome.on,
    rate: view.rate,
  });
}

// ---------------------------------------------------------------------------
// A cada quadro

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

function whereText(time) {
  const clock = formatClock(time, 1);
  if (view.mode === 'all') {
    const inSong = doc.range && time >= doc.range.from && time < doc.range.to;
    return `${clock} · ${inSong ? `em ${songName()}` : 'fora da música'}`;
  }
  if (!doc.timing) return doc.range ? clock : 'Marque a música em Trechos do vídeo';
  const measure = measureAt(doc.timing, time);
  if (measure === null) return clock;
  return `${clock} · ${measure < 0 ? 'anacruse' : `compasso ${measure + 1}`}`;
}

/** No fim da música: volta ao início com o loop ligado, ou para. */
function holdInSong(time, playing) {
  if (view.mode !== 'song' || !doc.range || !playing || job) return;
  if (time < doc.range.to) return;
  if (view.loop) player.seek(doc.range.from);
  else player.pause();
}

function frame() {
  if (doc) {
    const time = currentTime();
    const playing = isPlaying();
    videoTrack.follow(time);
    tempoGrid.follow(time, playing);
    playerBar.follow({ time, playing, where: whereText(time) });
    ui.needleText.textContent = formatClock(time, 2);
    holdInSong(time, playing);
    if (doc.timing) {
      const grid = gridOf(doc.timing);
      metronome.tick({
        time,
        rate: bridgeTime?.rate ?? player.rate,
        playing,
        beats: grid.beats,
        isDownbeat: (i) => i >= grid.pickupBeats && (i - grid.pickupBeats) % grid.beatsPerMeasure === 0,
      });
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function togglePlay() {
  if (player.playing) {
    player.pause();
    return;
  }
  const { from, to } = span();
  const time = currentTime();
  if (time < from || time >= to - 0.2) player.seek(from);
  player.play();
}

// ---------------------------------------------------------------------------
// Painel 1: a música no vídeo e o cálculo

ui.title.addEventListener('change', () => commit({ title: ui.title.value.trim() }));

function onRangeInput() {
  const from = parseClock(ui.from.value);
  const to = parseClock(ui.to.value);
  if (from === null || to === null || to - from < MIN_RANGE_SECONDS) {
    ui.result.textContent = `Escreva o início e o fim como 0:49 ou 3:52, com pelo menos ${MIN_RANGE_SECONDS} s entre eles.`;
    renderSong();
    return;
  }
  commit({ range: { from, to } });
}
ui.from.addEventListener('change', onRangeInput);
ui.to.addEventListener('change', onRangeInput);

ui.meters.addEventListener('click', (event) => {
  const meter = event.target.closest('[data-meter]')?.dataset.meter;
  if (!meter || meter === doc.timeSignature) return;
  if (doc.model) change(withTimeSignature(doc.model, meter), `Compasso ${meter}.`);
  else commit({ timeSignature: meter });
});

ui.compute.addEventListener('click', async () => {
  const { from, to } = doc.range;
  if (doc.timing && !window.confirm('Os tempos atuais serão substituídos pelos calculados. Continuar?')) return;
  ui.compute.disabled = true;
  ui.result.textContent = 'Preparando o vídeo…';
  // O clique libera o som; o player precisa ter tocado uma vez para a extensão ouvir.
  if (!(await player.warmUp())) {
    ui.result.textContent = 'O player não carregou o vídeo. Dê play uma vez e tente de novo.';
    renderSong();
    return;
  }
  const { id, promise } = bridge.listen(from, to, showHeard);
  job = { id };
  showProgress(true);
  try {
    const result = await promise;
    const placed = placeAndRepair(newModel(result), doc.timeSignature);
    const seconds = (result.millis / 1000).toFixed(1).replace('.', ',');
    const fixed = placed.changed > 0 ? `, ${placed.changed} trechos corrigidos` : '';
    change(placed, `${placed.timing.beats.length} tempos calculados em ${seconds} s${fixed}.`);
    panels.open('trechos', false);
  } catch (error) {
    ui.result.textContent = error instanceof BridgeError ? error.message : String(error);
  } finally {
    job = null;
    showProgress(false);
    renderSong();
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

ui.importButton.addEventListener('click', async () => {
  if (doc.timing && !window.confirm('Os tempos atuais serão substituídos pelos do acervo. Continuar?')) return;
  try {
    // Por enquanto o editor tem uma música: vem a primeira do documento.
    const [song] = (await loadFromAcervo(doc.videoId)).songs;
    const timing = timingOf(song);
    if (doc.timing) history.push({ timing: doc.timing, model: doc.model });
    const range = { from: song.start, to: song.end };
    commit({ timing, model: null, timeSignature: timing.timeSignature, title: doc.title || song.title, range }, 'Tempos trazidos do acervo.');
  } catch (error) {
    ui.result.textContent = `Não foi possível trazer do acervo: ${error.message}`;
  }
});

// ---------------------------------------------------------------------------
// Painel 2: música toda, concluir e reabrir

ui.half.addEventListener('click', () => change(withFactor(doc.model, doc.timing, 2), 'Andamento pela metade.'));
ui.double.addEventListener('click', () => change(withFactor(doc.model, doc.timing, 0.5), 'Andamento dobrado.'));
ui.pickupMinus.addEventListener('click', () => change(withPickup(doc.model, doc.timing, -1)));
ui.pickupPlus.addEventListener('click', () => change(withPickup(doc.model, doc.timing, 1)));
ui.earlier.addEventListener('click', () => change(withShift(doc.model, doc.timing, -SHIFT_STEP_MS)));
ui.later.addEventListener('click', () => change(withShift(doc.model, doc.timing, SHIFT_STEP_MS)));
ui.startHere.addEventListener('click', () => change(startAt(doc.model, doc.timing, currentTime()), 'O compasso 1 começa na agulha.'));

ui.repair.addEventListener('click', () => {
  const next = repairDoubtful(doc.timing, doc.model);
  change(next, next.changed > 0 ? `${next.changed} trechos refeitos.` : 'Nada mudou: o cálculo não achou um jeito melhor.');
});

ui.undo.addEventListener('click', undo);
document.addEventListener('keydown', (event) => {
  const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !typing && doc?.timing) {
    event.preventDefault();
    undo();
  }
});

ui.conclude.addEventListener('click', () => {
  history.clear();
  commit({ completed: [...new Set([...doc.completed, 'tempo'])] }, 'Tempo concluído. Fica neste computador até você enviar.');
});
ui.reopen.addEventListener('click', () => commit({ completed: doc.completed.filter((stage) => stage !== 'tempo') }, 'Tempo reaberto.'));

// ---------------------------------------------------------------------------
// Rascunho

ui.discard.addEventListener('click', () => {
  if (!discardArmed) {
    ui.discard.textContent = 'Descartar mesmo?';
    ui.discard.classList.add('link--armed');
    discardArmed = setTimeout(disarmDiscard, DISCARD_ARM_MS);
    return;
  }
  disarmDiscard();
  removeDraft(localStorage, doc.videoId);
  open(doc.videoId);
});

function disarmDiscard() {
  clearTimeout(discardArmed);
  discardArmed = null;
  ui.discard.textContent = 'Descartar o rascunho';
  ui.discard.classList.remove('link--armed');
}

const initial = parseVideoId(new URLSearchParams(location.search).get('v') ?? '');
if (initial) {
  ui.video.value = initial;
  open(initial);
}
