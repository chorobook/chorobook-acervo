// Editor (prévia), com a tela do protótipo v3: linha das músicas e da situação do vídeo, o vídeo,
// os painéis 1 Trechos, 2 Tempo e compassos, 3 Cifras e 4 Revisão, e o player fixo embaixo.
// Um vídeo pode ter várias músicas; os painéis mostram a que está em edição. Cifras e revisão vêm depois.
//
// O estado do vídeo aberto fica em `doc`. Mudanças nos tempos passam por `change`, que guarda o
// estado anterior para desfazer; toda mudança salva o rascunho (`save`) e redesenha (`render`).
import { findInAcervo, loadFromAcervo, timingOf } from './editor/acervo.js';
import { Bridge, BridgeError } from './editor/bridge.js';
import { formatClock, parseClock, parseVideoId } from './editor/clock.js';
import { loadDraft, removeDraft, saveDraft } from './editor/draft.js';
import { History } from './editor/history.js';
import { icon, placeIcons } from './editor/icons.js';
import { Metronome } from './editor/metronome.js';
import { Panels } from './editor/panels.js';
import { embedUrl, Player } from './editor/player.js';
import { PlayerBar } from './editor/playerbar.js';
import {
  listenSpan,
  measuresText,
  relistened,
  selectionBpm,
  toEnd,
  withFree,
  withMeterFrom,
  withoutSelection,
  withTempo,
} from './editor/selection.js';
import { fitsBetween, insertSong, MIN_SONG_SECONDS, newSongRange, songIndexAt, songName } from './editor/songs.js';
import { TempoGrid } from './editor/tempogrid.js';
import {
  averageBpm,
  beatKind,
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
import { meterAt } from './vendor/chorobook.js';

placeIcons();
const byId = (id) => document.getElementById(id);
const ui = {
  form: byId('open'),
  video: byId('video'),
  openError: byId('open-error'),
  work: byId('work'),
  frame: byId('player'),
  ext: byId('ext'),
  tabs: byId('song-tabs'),
  addSong: byId('add-song'),
  send: byId('send'),
  stateText: byId('state-text'),
  discard: byId('discard'),
  songNum: byId('song-num'),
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
  removeSong: byId('remove-song'),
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
  selBar: byId('sel-bar'),
  selTitle: byId('sel-title'),
  selNow: byId('sel-now'),
  selToEnd: byId('sel-to-end'),
  selClear: byId('sel-clear'),
  selBpm: byId('sel-bpm'),
  selApply: byId('sel-apply'),
  selRecalc: byId('sel-recalc'),
  selMeters: byId('sel-meters'),
  selFree: byId('sel-free'),
  selDelete: byId('sel-delete'),
  selScope: byId('sel-scope'),
};

/** Quanto esperar a extensão responder antes de avisar que ela não está lá. */
const BRIDGE_TIMEOUT_MS = 4000;
/** Por quanto tempo insistir no aperto de mão com o player e a ponte depois de carregar o iframe. */
const HANDSHAKE_MS = 20000;
const HANDSHAKE_RETRY_MS = 250;
/** Passo do ajuste do início. */
const SHIFT_STEP_MS = 10;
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
/** Estados anteriores dos tempos, cada um com a música a que pertence: { index, timing, model }. */
const history = new History();
const metronome = new Metronome();
const panels = new Panels();
const videoTrack = new VideoTrack(byId('video-track'), {
  onRange: (range) => setRange(range),
  onCreate: (range) => addSong(range),
  onSelect: (index) => selectSong(index),
  onSeek: (time) => player.seek(time),
});
const tempoGrid = new TempoGrid(byId('tempo-grid'), {
  onSeek: (time) => player.seek(time),
  onBeatsToggle: (show) => {
    view.showBeats = show;
    renderTempo();
  },
  onSelect: (from, to) => select({ from, to }),
});
const playerBar = new PlayerBar({
  onPlay: togglePlay,
  onStart: () => player.seek(span().from),
  onLoop: () => {
    view.loop = !view.loop;
    renderPlayer();
  },
  onSeek: (time) => player.seek(time),
  onPickSong: (index) => {
    view.mode = 'song';
    selectSong(index);
    const { range } = song();
    if (range && songIndexAt(doc.songs, currentTime()) !== index) player.seek(range.from);
  },
  onPickAll: () => {
    view.mode = 'all';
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
 * O vídeo aberto: { videoId, songs, current }. Cada música: { title, range, timeSignature, timing,
 * model, completed }; `range` é o trecho dela no vídeo; timing e model ficam null antes de calcular.
 * As músicas ficam em ordem de início, sem se sobrepor; `current` é a que está em edição.
 */
let doc = null;
/**
 * O que é só da tela: modo do player, loop, batidas visíveis, velocidade, o rascunho retomado e os
 * compassos selecionados na grade ({ from, to } ou null), com o aviso da barra da seleção.
 */
const view = { mode: 'song', loop: true, showBeats: true, rate: 1, resumedAt: null, savedAt: null, sel: null, selNote: '' };
/** Escuta em andamento: { id, index, selection } (a música e, ao recalcular, os compassos que recebem os tempos). */
let job = null;
let handshake = 0;
let acervoEntry = null;
let discardArmed = null;

const blankSong = (range = null) => ({ title: '', range, timeSignature: DEFAULT_SIGNATURE, timing: null, model: null, completed: [] });
const song = () => doc.songs[doc.current];
const nameOf = (index) => songName(doc.songs, index);
const tempoDone = (item = song()) => item.completed.includes('tempo');
const videoDuration = () => player.duration ?? Math.max(0, ...doc.songs.map((item) => item.range?.to ?? 0));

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
    songs: (draft?.songs ?? [blankSong()]).map((item) => ({ ...item, timeSignature: item.timeSignature ?? DEFAULT_SIGNATURE })),
    current: draft?.current ?? 0,
  };
  view.mode = 'song';
  view.sel = null;
  view.selNote = '';
  view.resumedAt = draft?.savedAt ?? null;
  view.savedAt = draft?.savedAt ?? null;
  ui.result.textContent = '';
  ui.work.hidden = false;
  ui.frame.src = embedUrl(videoId, location.origin);
  const url = new URL(location.href);
  url.searchParams.set('v', videoId);
  window.history.replaceState(null, '', url);
  panels.open('trechos', !song().timing);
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

/**
 * O player avisou algo: duração e título chegam assim. Num vídeo ainda sem nada marcado, a música
 * vai do começo ao fim e leva o título do vídeo.
 */
function onPlayerChange() {
  if (!doc) return;
  const [first] = doc.songs;
  if (doc.songs.length === 1 && !first.range && player.duration) {
    doc = { ...doc, songs: [{ ...first, range: { from: 0, to: player.duration }, title: first.title || player.title || '' }] };
  }
  render();
}

// ---------------------------------------------------------------------------
// Mudanças

/** Salva o rascunho e redesenha, com uma mensagem opcional. */
function save(message = '') {
  view.resumedAt = null;
  view.savedAt = saveDraft(localStorage, doc.videoId, doc);
  if (message) ui.result.textContent = message;
  render();
}

/** Muda a música `index` (a em edição, se omitido). */
function updateSong(changes, message = '', index = doc.current) {
  doc = { ...doc, songs: doc.songs.map((item, i) => (i === index ? { ...item, ...changes } : item)) };
  save(message);
}

/** Uma mudança nos tempos ({ timing, model }) que dá para desfazer; null não muda nada. */
function change(next, message = '', index = doc.current) {
  if (!next) return;
  const { timing, model } = doc.songs[index];
  if (timing) history.push({ index, timing, model });
  updateSong({ timing: next.timing, model: next.model, timeSignature: next.timing.timeSignature }, message, index);
}

function undo() {
  const previous = history.undo();
  if (!previous) return;
  if (tempoDone(doc.songs[previous.index])) {
    ui.result.textContent = `O tempo de ${nameOf(previous.index)} está concluído: reabra para desfazer.`;
    return;
  }
  doc = { ...doc, current: previous.index };
  updateSong({ timing: previous.timing, model: previous.model, timeSignature: previous.timing.timeSignature }, 'Desfeito.');
}

function selectSong(index) {
  if (index === doc.current || !doc.songs[index]) return;
  doc = { ...doc, current: index };
  view.sel = null;
  view.selNote = '';
  panels.open('trechos', !song().timing);
  save();
}

/** O trecho da música em edição, se couber entre as vizinhas. */
function setRange(range) {
  if (!fitsBetween(doc.songs, doc.current, range, videoDuration())) {
    ui.result.textContent = `O trecho precisa de pelo menos ${MIN_SONG_SECONDS} s e não pode entrar noutra música.`;
    renderSong();
    return;
  }
  updateSong({ range });
}

/** Uma música nova: no trecho dado ou no espaço livre que couber. */
function addSong(range = newSongRange(doc.songs, videoDuration())) {
  if (!range) {
    ui.result.textContent = 'Não há espaço livre no vídeo para outra música: encurte uma delas primeiro.';
    return;
  }
  const added = insertSong(doc.songs, blankSong(range));
  // Os índices guardados para desfazer mudariam de música.
  history.clear();
  doc = { ...doc, songs: added.songs, current: added.index };
  view.sel = null;
  view.selNote = '';
  panels.open('trechos', true);
  save(`${nameOf(added.index)} marcada de ${formatClock(range.from)} a ${formatClock(range.to)}.`);
}

function removeSong() {
  const name = nameOf(doc.current);
  if (doc.songs.length < 2 || !window.confirm(`Remover ${name} do vídeo? Os tempos dela saem do rascunho.`)) return;
  history.clear();
  const songs = doc.songs.filter((_, i) => i !== doc.current);
  doc = { ...doc, songs, current: Math.min(doc.current, songs.length - 1) };
  view.sel = null;
  view.selNote = '';
  save(`${name} removida.`);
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
const spanText = ({ range }) => (range ? `${formatClock(range.from)} a ${formatClock(range.to)}` : 'sem trecho');

function songTab(item, index) {
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = 'tab';
  tab.setAttribute('aria-pressed', String(index === doc.current));
  tab.title = `${nameOf(index)}: ${spanText(item)}`;
  tab.disabled = job !== null && index !== doc.current;
  if (tempoDone(item)) {
    const done = document.createElement('span');
    done.className = 'tab__done';
    done.setAttribute('aria-label', 'tempo concluído');
    done.append(icon('check', 12, 3));
    tab.append(done);
  }
  tab.append(nameOf(index));
  tab.addEventListener('click', () => selectSong(index));
  return tab;
}

/** Linha das músicas e a situação do vídeo. */
function renderTop() {
  ui.tabs.replaceChildren(...doc.songs.map(songTab));
  const room = newSongRange(doc.songs, videoDuration()) !== null;
  ui.addSong.disabled = job !== null || !room;
  ui.addSong.title = room
    ? 'Adicionar música: no espaço livre depois da última ou no maior que sobrar'
    : 'Não há espaço livre no vídeo para outra música';
  const pending = doc.songs.flatMap((item, i) => (tempoDone(item) ? [] : [nameOf(i)]));
  const missing = [pending.length > 0 ? `concluir o tempo de ${pending.join(', ')}` : null, 'as cifras', 'a revisão'].filter(Boolean);
  ui.send.title = `Para enviar, falta: ${missing.join('; ')}. As cifras e a revisão chegam nos próximos passos do editor.`;
  const done = doc.songs.length - pending.length;
  const progress =
    doc.songs.length > 1
      ? `${done} de ${doc.songs.length} com tempo concluído`
      : !song().timing
        ? 'sem tempos'
        : tempoDone()
          ? 'tempo concluído'
          : 'tempo em edição';
  const saved = view.resumedAt
    ? `Rascunho de ${dayOfDate(view.resumedAt)} às ${clockOfDate(view.resumedAt)} retomado`
    : view.savedAt
      ? `Salvo às ${clockOfDate(view.savedAt)}`
      : 'Ainda não salvo';
  ui.stateText.textContent = `${saved} · ${progress}`;
  ui.discard.hidden = !view.savedAt;
}

/** Painel 1: a faixa do vídeo e a linha da música em edição. */
function renderSong() {
  const current = song();
  const { range, timing } = current;
  videoTrack.render({
    duration: videoDuration(),
    songs: doc.songs.map((item, i) => ({ range: item.range, label: nameOf(i) })),
    current: doc.current,
  });
  ui.songNum.textContent = String(doc.current + 1);
  if (document.activeElement !== ui.title) ui.title.value = current.title;
  ui.title.placeholder = nameOf(doc.current);
  if (document.activeElement !== ui.from) ui.from.value = range ? formatClock(range.from) : '';
  if (document.activeElement !== ui.to) ui.to.value = range ? formatClock(range.to) : '';
  for (const button of ui.meters.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.meter === current.timeSignature));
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
  ui.importButton.disabled = job !== null;
  ui.noAcervo.hidden = acervoEntry !== null;
  ui.removeSong.hidden = doc.songs.length < 2;
  ui.removeSong.disabled = job !== null;
  const songs = doc.songs.length > 1 ? `${doc.songs.length} músicas · ` : '';
  panels.set('trechos', {
    done: doc.songs.every((item) => item.timing),
    summary: range ? `${songs}${nameOf(doc.current)}: ${spanText(current)} · ${current.timeSignature}` : 'marque a música no vídeo',
  });
}

/** Painel 2: tempo e compassos da música em edição. */
function renderTempo() {
  const { timing, model } = song();
  const locked = tempoDone();
  ui.noGrid.hidden = !!timing;
  ui.gridArea.hidden = !timing;
  ui.frozen.hidden = !timing || !locked;
  if (!timing) {
    view.sel = null;
    ui.selBar.hidden = true;
    panels.set('tempo', { done: false, summary: `calcule ${nameOf(doc.current)} primeiro` });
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
  if (locked || (view.sel && view.sel.to >= count)) view.sel = null;
  tempoGrid.render({ measures, statuses, pulses: heardBeats(model), showBeats: view.showBeats, locked, selection: view.sel });
  renderSelection();
  const meters = new Set([timing.timeSignature, ...(timing.meterChanges ?? []).map((c) => c.timeSignature)]);
  panels.set('tempo', {
    done: locked,
    summary: `${nameOf(doc.current)}: ${count} compassos · ${[...meters].join(', ')}${bpm ? ` · ♩ ${Math.round(bpm)}` : ''}${doubts.length ? ` · ${doubts.length} em dúvida` : ''}${locked ? ' · concluído' : ''}`,
  });
}

/** O que cada botão da barra faz, para a linha de baixo dela (no foco ou com o mouse em cima). */
const SCOPE = {
  apply: (sel, last) => `Aplicar: ${measuresText(sel.from, sel.to)} com o ♩ escrito; os de antes não mudam${sel.to === last ? '' : ', os seguintes só deslocam'}.`,
  recalc: (sel, last) =>
    sel.to === last
      ? `Recalcular: a extensão ouve de novo do compasso ${sel.from + 1} ao fim; os de antes não mudam.`
      : `Recalcular: a extensão ouve de novo ${measuresText(sel.from, sel.to)}; os de antes não mudam, os seguintes acompanham o fim da seleção.`,
  meter: (sel) => `Fórmula a partir do compasso ${sel.from + 1}, até a próxima mudança; os compassos dali se reagrupam.`,
  free: () => 'Livre: sem andamento e sem metrônomo; contam só o início e o fim (fermata, cadência, breque).',
  delete: () => 'Apagar: tira os tempos destes compassos da grade (só no começo ou no fim da música).',
};

/** A barra dos compassos selecionados. */
function renderSelection(scope = null) {
  const { timing } = song();
  const sel = view.sel;
  ui.selBar.hidden = !sel || !timing;
  if (ui.selBar.hidden) {
    ui.selScope.textContent = timing ? view.selNote : '';
    return;
  }
  const count = measuresOf(timing).filter((m) => m.index >= 0).length;
  const last = count - 1;
  const bpm = selectionBpm(timing, sel.from, sel.to);
  const edge = (sel.from === 0) !== (sel.to === last);
  const listening = job !== null;
  const recalculating = job?.selection !== undefined;
  const free = sel.from <= sel.to && Array.from({ length: sel.to - sel.from + 1 }, (_, k) => sel.from + k).every((m) => timing.freeMeasures.includes(m));
  ui.selTitle.textContent = sel.from === sel.to ? `Compasso ${sel.from + 1}` : `Compassos ${sel.from + 1} a ${sel.to + 1}`;
  ui.selNow.textContent = bpm ? `agora ♩ ${Math.round(bpm)}` : 'livre';
  ui.selToEnd.checked = sel.to === last && sel.from < last;
  ui.selToEnd.disabled = sel.from === last || listening;
  if (document.activeElement !== ui.selBpm) ui.selBpm.value = bpm ? String(Math.round(bpm)) : '';
  for (const control of [ui.selBpm, ui.selApply, ui.selFree, ...ui.selMeters.querySelectorAll('button')]) control.disabled = listening;
  ui.selApply.disabled = listening || bpm === null;
  ui.selRecalc.textContent = recalculating ? 'Cancelar' : 'Recalcular';
  ui.selRecalc.disabled = !recalculating && (listening || !bridge.connected);
  ui.selRecalc.title = !bridge.connected ? 'Precisa da extensão do ChoroBook' : recalculating ? 'Cancelar a escuta' : SCOPE.recalc(sel, last);
  const meter = meterAt(timing, sel.from);
  for (const button of ui.selMeters.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.meter === meter));
  ui.selFree.setAttribute('aria-pressed', String(free));
  ui.selDelete.textContent = sel.from === sel.to ? 'Apagar compasso' : 'Apagar compassos';
  ui.selDelete.disabled = listening || !edge;
  ui.selDelete.title = edge ? 'Tira os tempos destes compassos da grade (Delete)' : 'Só no começo ou no fim da música: no meio o som continua';
  ui.selScope.textContent = scope ? SCOPE[scope](sel, last) : view.selNote;
}

/** Seleciona compassos na grade (nada com o tempo concluído). */
function select(selection) {
  if (tempoDone() || !song().timing) return;
  view.sel = selection;
  view.selNote = '';
  tempoGrid.select(selection);
  renderSelection();
}

function clearSelection() {
  view.sel = null;
  view.selNote = '';
  tempoGrid.select(null);
  renderSelection();
}

/** O trecho que o player toca: a música em edição, ou o vídeo todo. */
function span() {
  const { range } = song();
  return view.mode === 'all' || !range ? { from: 0, to: videoDuration() } : range;
}

function renderPlayer() {
  playerBar.render({
    mode: view.mode,
    songs: doc.songs.map((item, i) => ({ name: nameOf(i), range: item.range })),
    current: doc.current,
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
    const index = songIndexAt(doc.songs, time);
    return `${clock} · ${index < 0 ? 'entre músicas' : `em ${nameOf(index)}`}`;
  }
  const { range, timing } = song();
  if (!timing) return range ? clock : 'Marque a música em Trechos do vídeo';
  const measure = measureAt(timing, time);
  if (measure === null) return clock;
  return `${clock} · ${measure < 0 ? 'anacruse' : `compasso ${measure + 1}`}`;
}

/** No fim da música: volta ao início com o loop ligado, ou para. */
function holdInSong(time, playing) {
  const { range } = song();
  if (view.mode !== 'song' || !range || !playing || job) return;
  if (time < range.to) return;
  if (view.loop) player.seek(range.from);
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
    const { timing } = song();
    if (timing) {
      const grid = gridOf(timing);
      metronome.tick({ time, rate: bridgeTime?.rate ?? player.rate, playing, beats: grid.beats, kindOf: (i) => beatKind(i, grid) });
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
// Painel 1: as músicas no vídeo e o cálculo

ui.addSong.addEventListener('click', () => addSong());
ui.removeSong.addEventListener('click', removeSong);
ui.title.addEventListener('change', () => updateSong({ title: ui.title.value.trim() }));

function onRangeInput() {
  const from = parseClock(ui.from.value);
  const to = parseClock(ui.to.value);
  if (from === null || to === null) {
    ui.result.textContent = 'Escreva o início e o fim como 0:49 ou 3:52.';
    renderSong();
    return;
  }
  setRange({ from, to });
}
ui.from.addEventListener('change', onRangeInput);
ui.to.addEventListener('change', onRangeInput);

ui.meters.addEventListener('click', (event) => {
  const meter = event.target.closest('[data-meter]')?.dataset.meter;
  const { model, timeSignature } = song();
  if (!meter || meter === timeSignature) return;
  if (model) change(withTimeSignature(model, meter), `Compasso ${meter}.`);
  else updateSong({ timeSignature: meter });
});

/**
 * Pede à ponte para ouvir `span` para a música `index` (e, ao recalcular, os compassos `selection`).
 * `say` mostra o andamento e os erros. Devolve o resultado da ponte, ou null.
 */
async function listenTo(span, index, say, selection = undefined) {
  say('Preparando o vídeo…');
  // O clique libera o som; o player precisa ter tocado no trecho para a extensão ouvir.
  if (!(await player.cue(Math.max(0, span.from - 1)))) {
    say('O vídeo não tocou no começo do trecho. Dê play nele uma vez e tente de novo.');
    return null;
  }
  const { id, promise } = bridge.listen(span.from, span.to, (heard) => {
    const percent = Math.round(heard * 100);
    ui.progressBar.style.width = `${percent}%`;
    say(heard < 1 ? `Ouvindo: ${percent}%` : 'Calculando os tempos…');
  });
  job = { id, index, selection };
  showProgress(true);
  say('Ouvindo…');
  render();
  try {
    return await promise;
  } catch (error) {
    say(error instanceof BridgeError ? error.message : String(error));
    return null;
  } finally {
    job = null;
    showProgress(false);
    render();
  }
}

ui.compute.addEventListener('click', async () => {
  const index = doc.current;
  const { range, timing, timeSignature } = song();
  if (timing && !window.confirm('Os tempos atuais serão substituídos pelos calculados. Continuar?')) return;
  ui.compute.disabled = true;
  const result = await listenTo(range, index, (text) => {
    ui.result.textContent = text;
  });
  if (!result) return;
  const placed = placeAndRepair(newModel(result), timeSignature);
  const seconds = (result.millis / 1000).toFixed(1).replace('.', ',');
  const fixed = placed.changed > 0 ? `, ${placed.changed} trechos corrigidos` : '';
  change(placed, `${nameOf(index)}: ${placed.timing.beats.length} tempos calculados em ${seconds} s${fixed}.`, index);
  panels.open('trechos', false);
});

function showProgress(visible) {
  ui.cancel.hidden = !visible;
  ui.progress.hidden = !visible;
  ui.progressBar.style.width = '0';
}

ui.cancel.addEventListener('click', () => {
  if (job) bridge.cancel(job.id);
});

/** Troca as músicas do rascunho pelas do acervo, com os tempos de cada uma. */
ui.importButton.addEventListener('click', async () => {
  const worked = doc.songs.some((item) => item.timing);
  if (worked && !window.confirm('As músicas e os tempos do rascunho serão trocados pelos do acervo. Continuar?')) return;
  try {
    const { songs } = await loadFromAcervo(doc.videoId);
    history.clear();
    doc = {
      ...doc,
      current: 0,
      songs: songs.map((item) => {
        const timing = timingOf(item);
        return { ...blankSong({ from: item.start, to: item.end }), title: item.title, timeSignature: timing.timeSignature, timing };
      }),
    };
    save(songs.length > 1 ? `${songs.length} músicas trazidas do acervo.` : 'Tempos trazidos do acervo.');
  } catch (error) {
    ui.result.textContent = `Não foi possível trazer do acervo: ${error.message}`;
  }
});

// ---------------------------------------------------------------------------
// Painel 2: música toda, concluir e reabrir

/** Aplica uma operação de timing.js nos tempos da música em edição. */
const onSong = (operation, ...args) => {
  const { model, timing } = song();
  return operation(model, timing, ...args);
};

ui.half.addEventListener('click', () => change(onSong(withFactor, 2), 'Andamento pela metade.'));
ui.double.addEventListener('click', () => change(onSong(withFactor, 0.5), 'Andamento dobrado.'));
ui.pickupMinus.addEventListener('click', () => change(onSong(withPickup, -1)));
ui.pickupPlus.addEventListener('click', () => change(onSong(withPickup, 1)));
ui.earlier.addEventListener('click', () => change(onSong(withShift, -SHIFT_STEP_MS)));
ui.later.addEventListener('click', () => change(onSong(withShift, SHIFT_STEP_MS)));
ui.startHere.addEventListener('click', () => change(onSong(startAt, currentTime()), 'O compasso 1 começa na agulha.'));

ui.repair.addEventListener('click', () => {
  const { timing, model } = song();
  const next = repairDoubtful(timing, model);
  change(next, next.changed > 0 ? `${next.changed} trechos refeitos.` : 'Nada mudou: o cálculo não achou um jeito melhor.');
});

ui.undo.addEventListener('click', undo);
document.addEventListener('keydown', (event) => {
  const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
  if (typing || !doc) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    undo();
  } else if (event.key === 'Escape' && view.sel) {
    event.preventDefault();
    clearSelection();
  } else if ((event.key === 'Delete' || event.key === 'Backspace') && view.sel && !ui.selDelete.disabled) {
    event.preventDefault();
    deleteSelection();
  }
});

// ---------------------------------------------------------------------------
// Painel 2: os compassos selecionados

/**
 * Uma operação de selection.js nos tempos da música em edição: os tempos novos entram no histórico
 * (o modelo fica, sem as estimativas antigas), null não muda nada e { error } só avisa.
 */
function editSelection(result, note, index = doc.current) {
  if (!result) return;
  if (result.error) {
    view.selNote = `${result.error} Nada mudou.`;
    renderSelection();
    return;
  }
  const { model } = doc.songs[index];
  view.selNote = note;
  change({ timing: result, model: model && { ...model, estimated: [] } }, '', index);
}

const selected = () => ({ ...view.sel, timing: song().timing });

function applyBpm() {
  const { from, to, timing } = selected();
  const bpm = Number(ui.selBpm.value.replace(',', '.'));
  editSelection(withTempo(timing, from, to, bpm), `${measuresText(from, to)} agora a ♩ ${Math.round(bpm)}.`);
}

function deleteSelection() {
  const { from, to, timing } = selected();
  const result = withoutSelection(timing, from, to);
  if (!result.error) view.sel = null;
  editSelection(result, `${measuresText(from, to)}: os tempos saíram da grade.`);
}

async function recalcSelection() {
  if (job?.selection) {
    bridge.cancel(job.id);
    return;
  }
  const index = doc.current;
  const { from, to, timing } = selected();
  const { range } = song();
  const say = (text) => {
    view.selNote = text;
    renderSelection();
  };
  const result = await listenTo(listenSpan(timing, from, to, range), index, say, { from, to });
  if (!result) return;
  // Os tempos de agora (a música pode ter mudado durante a escuta).
  const now = doc.songs[index].timing;
  const done = to === measuresOf(timing).filter((m) => m.index >= 0).length - 1 ? `do compasso ${from + 1} ao fim` : measuresText(from, to);
  editSelection(relistened(now, from, to, newModel(result).beats), `Ouvido de novo: ${done}.`, index);
}

ui.selClear.addEventListener('click', clearSelection);
ui.selToEnd.addEventListener('change', () => select(toEnd(song().timing, view.sel)));
ui.selApply.addEventListener('click', applyBpm);
ui.selBpm.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    applyBpm();
  }
});
ui.selRecalc.addEventListener('click', recalcSelection);
ui.selMeters.addEventListener('click', (event) => {
  const meter = event.target.closest('[data-meter]')?.dataset.meter;
  if (!meter) return;
  const { from, timing } = selected();
  editSelection(withMeterFrom(timing, from, meter), `A partir do compasso ${from + 1}, ${meter}.`);
});
ui.selFree.addEventListener('click', () => {
  const { from, to, timing } = selected();
  const result = withFree(timing, from, to);
  const on = result.freeMeasures.length > timing.freeMeasures.length;
  editSelection(result, on ? `${measuresText(from, to)} livre: sem andamento e sem metrônomo.` : `${measuresText(from, to)} deixou de ser livre.`);
});
ui.selDelete.addEventListener('click', deleteSelection);
// A linha de baixo da barra explica o botão em foco ou sob o mouse.
for (const [control, scope] of [
  [ui.selApply, 'apply'],
  [ui.selBpm, 'apply'],
  [ui.selRecalc, 'recalc'],
  [ui.selMeters, 'meter'],
  [ui.selFree, 'free'],
  [ui.selDelete, 'delete'],
]) {
  for (const name of ['mouseenter', 'focusin']) control.addEventListener(name, () => renderSelection(scope));
  for (const name of ['mouseleave', 'focusout']) control.addEventListener(name, () => renderSelection());
}

ui.conclude.addEventListener('click', () => {
  history.clear();
  updateSong({ completed: [...new Set([...song().completed, 'tempo'])] }, `Tempo de ${nameOf(doc.current)} concluído. Fica neste computador até você enviar.`);
});
ui.reopen.addEventListener('click', () =>
  updateSong({ completed: song().completed.filter((stage) => stage !== 'tempo') }, `Tempo de ${nameOf(doc.current)} reaberto.`),
);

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
