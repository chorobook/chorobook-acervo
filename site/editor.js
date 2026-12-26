// Editor (prévia), com a tela do protótipo v3: linha das músicas e da situação do vídeo, o vídeo,
// os painéis 1 Trechos, 2 Tempo e compassos, 3 Cifras e 4 Revisão, e o player fixo embaixo.
// Um vídeo pode ter várias músicas; os painéis mostram a que está em edição. Cifras e revisão vêm depois.
//
// O estado do vídeo aberto fica em `doc`. Mudanças nos tempos passam por `change`, que guarda o
// estado anterior para desfazer; toda mudança salva o rascunho (`save`) e redesenha (`render`).
import { findInAcervo, loadAcervoIndex, loadEnvio, loadFromAcervo, loadWaves, resumeText, songsFromDocument } from './editor/acervo.js';
import { exportText } from './editor/waves.js';
import { Bridge, BridgeError } from './editor/bridge.js';
import { ChordStrip } from './editor/chordstrip.js';
import {
  chordsAround,
  clearMeasures,
  copyMeasures,
  emptyCifra,
  importSong,
  keepBefore,
  markPart,
  measureBeats,
  movePart,
  PART_LABELS,
  partsOf,
  pasteMeasures,
  placeSongPart,
  removePart,
  textOfChords,
  withEnding,
  endingFor,
  badChords,
  textProblem,
  withMeasureText,
  wordRange,
  withoutMeasures,
  withMeasureAtStart as cifraWithMeasureAtStart,
} from './editor/cifras.js';
import { formatClock, parseVideoId } from './editor/clock.js';
import { CifraReading } from './editor/cifrareading.js';
import { ChordPad } from './editor/chordpad.js';
import { MeasureField } from './editor/measurefield.js';
import { NeedleClock } from './editor/needleclock.js';
import { selectionKey } from './editor/selectionkeys.js';
import { chartDocument, documentFileName } from './editor/document.js';
import { listDrafts, loadDraft, removeDraft, saveDraft, stepOf } from './editor/draft.js';
import { draftsFile, importDrafts, importText } from './editor/draftfile.js';
import { Busy } from './editor/busy.js';
import { markDevelopment } from './editor/devribbon.js';
import { extStatus, STORE_URL } from './editor/extstatus.js';
import { moveBorder, stretchMeasure } from './editor/stretch.js';
import { History } from './editor/history.js';
import { suggestRanges } from './editor/silence.js';
import { Home } from './editor/home.js';
import { icon, placeIcons } from './editor/icons.js';
import { Importer } from './editor/importer.js';
import { ContextMenu } from './editor/menu.js';
import { readVideoTitle } from './editor/videotitle.js';
import { dataGaps, doneText, missingFor, readingLines, reviewHint, reviewOf, spansOf, suggestionsFor } from './editor/review.js';
import { listText, namesFromText, performersFromText, performersText } from './editor/performers.js';
import { creditName, isCorrection, revisersOf } from './editor/credit.js';
import { loadModeration, pendingFor, pendingNote } from './moderation.js';
import { NewComposerForm } from './editor/newcomposerform.js';
import { proposalsFor, proposalsText, unlistedNames } from './editor/newcomposers.js';
import { ComposerField } from './editor/composerfield.js';
import { catalogOf, EMPTY_CATALOG } from './editor/composers.js';
import { Stepper } from './editor/stepper.js';
import { MeterPicker } from './editor/meterpicker.js';
import { Ask } from './editor/ask.js';
import { keepLocks, lockedIn, locksWithin, locksWithout, toggleLocks } from './editor/locks.js';
import { issueUrl, lastExport, listExports, prepareSend, rememberExport } from './editor/send.js';
import { Metronome } from './editor/metronome.js';
import { Panels } from './editor/panels.js';
import { embedUrl, Player } from './editor/player.js';
import { PlayerBar } from './editor/playerbar.js';
import {
  listenSpan,
  MAX_BPM,
  measuresText,
  MIN_BPM,
  relistened,
  selectionBpm,
  toEnd,
  withFree,
  withMeasureAtStart,
  withMeasuresAtEnd,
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
  withReheard,
  placeAndRepair,
  repairDoubtful,
  startAt,
  withFactor,
  withPickup,
  withShift,
  withChecked,
  checkedByHand,
  withTimeSignature,
} from './editor/timing.js';
import { creditText, decodeWave, encodeWave, inLoop, lightWave, loopStep, meterAt, normalizeKey, positionInGrid } from './vendor/chorobook.js';
import { SongList } from './editor/songlist.js';
import { SongTrack } from './editor/songtrack.js';
import { FALLBACK_MEASURES, loopFits, loopName, partLoopAt, playerSpan } from './editor/loop.js';

// Fora do site publicado (localhost...): a fita "DEV" no canto, para não confundir com a produção.
markDevelopment();

placeIcons();
const byId = (id) => document.getElementById(id);
const ui = {
  form: byId('open'),
  video: byId('video'),
  openError: byId('open-error'),
  work: byId('work'),
  home: byId('home'),
  homeTitle: byId('home-title'),
  frame: byId('player'),
  ext: byId('ext'),
  tabs: byId('song-tabs'),
  videoCard: byId('video-card'),
  videoBody: byId('video-body'),
  videoDone: byId('video-done'),
  videoSummary: byId('video-summary'),
  videoAdd: byId('video-add'),
  videoToggle: byId('video-toggle'),
  songToggle: byId('song-toggle'),
  songBody: byId('song-body'),
  songSummary: byId('song-summary'),
  videoFolded: byId('video-folded'),
  videoFoot: byId('video-foot'),
  videoNote: byId('video-note'),
  confirmAll: byId('confirm-all'),
  songCard: byId('song-card'),
  songTitle: byId('song-title'),
  songLock: byId('song-lock'),
  rulerHint: byId('ruler-hint'),
  songTrackRow: byId('song-track-row'),
  songs: byId('songs'),
  skipWave: byId('skip-wave'),
  calcArea: byId('calc-area'),
  calcText: document.querySelector('#calc-area .calc__text'),
  calcSong: byId('calc-song'),
  calcSpan: byId('calc-span'),
  calcResult: byId('calc-result'),
  vwaveRow: byId('vwave-row'),
  vwaveNote: byId('vwave-note'),
  listenWave: byId('listen-wave'),
  suggestSongs: byId('suggest-songs'),
  dock: document.querySelector('.dock'),
  send: byId('send'),
  wide: byId('wide'),
  preview: byId('preview'),
  previewNote: byId('preview-note'),
  sendText: byId('send-text'),
  sendIcon: byId('send-icon'),
  envioBar: byId('envio-bar'),
  envioTitle: byId('envio-title'),
  envioIssue: byId('envio-issue'),
  envioLeave: byId('envio-leave'),
  sendDialog: byId('send-dialog'),
  sSongs: byId('s-songs'),
  sFile: byId('s-file'),
  sError: byId('s-error'),
  sNotes: byId('s-notes'),
  sAgree: byId('s-agree'),
  sDownload: byId('s-download'),
  sDownloadNote: byId('s-download-note'),
  sOpen: byId('s-open'),
  stateText: byId('state-text'),
  discard: byId('discard'),
  draftDownload: byId('draft-download'),
  draftsExport: byId('drafts-export'),
  draftsImport: byId('drafts-import'),
  draftsFile: byId('drafts-file'),
  draftsNote: byId('drafts-note'),
  meters: byId('meters'),
  songStatus: byId('song-status'),
  compute: byId('compute'),
  computeText: byId('compute-text'),
  importButton: byId('import'),
  pending: byId('pending'),
  pendingText: byId('pending-text'),
  pendingLink: byId('pending-link'),
  importText: byId('import-text'),
  noAcervo: byId('no-acervo'),
  result: byId('result'),
  noGrid: byId('no-grid'),
  frozen: byId('frozen'),
  reopen: byId('reopen'),
  gridArea: byId('grid-area'),
  aligned: byId('aligned'),
  toolbar: byId('toolbar'),
  toolbarMeter: byId('toolbar-meter'),
  toolbarCalc: byId('toolbar-calc'),
  calcRow: document.querySelector('#calc-area .calc__row'),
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
  doubtsGroup: byId('doubts-group'),
  doubtsSep: byId('doubts-sep'),
  doubtsText: byId('doubts-text'),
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
  selRecalcText: byId('sel-recalc-text'),
  selMeters: byId('sel-meters'),
  selLock: byId('sel-lock'),
  selFree: byId('sel-free'),
  selScope: byId('sel-scope'),
  cGate: byId('c-gate'),
  cArea: byId('c-area'),
  cView: byId('c-view'),
  cViewBar: document.querySelector('.cview'),
  cStrip: byId('chord-strip'),
  cStripHint: byId('c-strip-hint'),
  cReading: byId('c-reading'),
  cGrid: byId('c-grid'),
  cMode: byId('c-mode'),
  cReadingHint: byId('c-reading-hint'),
  cFrozen: byId('c-frozen'),
  cReopen: byId('c-reopen'),
  cSelBar: byId('c-sel-bar'),
  cSelTitle: byId('c-sel-title'),
  cSelText: byId('c-sel-text'),
  cSelClear: byId('c-sel-clear'),
  cCopy: byId('c-copy'),
  cPaste: byId('c-paste'),
  cClear: byId('c-clear'),
  cNote: byId('c-note'),
  cReimport: byId('c-reimport'),
  cImporter: byId('c-importer'),
  cInfo: byId('c-info'),
  cConclude: byId('c-conclude'),
  cRestart: byId('c-restart'),
  restart: byId('restart'),
  rGate: byId('r-gate'),
  rArea: byId('r-area'),
  rStats: byId('r-stats'),
  rSuggest: byId('r-suggest'),
  rIssues: byId('r-issues'),
  rIssuesTitle: byId('r-issues-title'),
  rIssueList: byId('r-issue-list'),
  rClean: byId('r-clean'),
  rMeta: byId('r-meta'),
  rArtist: byId('r-artist'),
  rKey: byId('r-key'),
  rTitle: byId('r-title'),
  rTranscriber: byId('r-transcriber'),
  rReviser: byId('r-reviser'),
  rArrangers: byId('r-arrangers'),
  rSource: byId('r-source'),
  rReviserField: byId('r-reviser-field'),
  rCreditNote: byId('r-credit-note'),
  rConcludeRow: byId('r-conclude-row'),
  rHint: byId('r-hint'),
  rConclude: byId('r-conclude'),
  rDone: byId('r-done'),
  rDoneText: byId('r-done-text'),
  rReopen: byId('r-reopen'),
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
/** A agulha sem os trancos das posições que chegam (veja needleclock.js). */
const needleClock = new NeedleClock();
const bridge = new Bridge(frameWindow, {
  onTime: (data) => {
    // Antes do pulo pendente chegar, o vídeo ainda está no começo: a agulha fica onde foi pedido.
    if (player.awaitingSeek(data.time)) return;
    bridgeTime = { ...data, at: performance.now() };
  },
  onReady: () => {
    bridgeLost = false;
    renderExt();
  },
});
/** Estados anteriores dos tempos, cada um com a música a que pertence: { index, timing, model }. */
const history = new History();
const metronome = new Metronome();
const panels = new Panels(byId('song-body'));
// O player muda de camadas com a etapa (as batidas em Tempo, o acorde da vez em Cifras).
panels.onOpen = () => {
  if (doc) renderPlayer();
};
// Os dois blocos em acordeão: abrir um recolhe o outro, e o player segue o aberto.
ui.videoToggle.addEventListener('click', () => setArea('video'));
ui.songToggle.addEventListener('click', () => trechosReady() && setArea('song'));
// Recolhido, o bloco todo abre com um clique (os botões dentro dele seguem com a ação deles).
for (const [card, area] of [[ui.videoCard, 'video'], [ui.songCard, 'song']]) {
  card.addEventListener('click', (event) => {
    if (!doc || view.area === area || !trechosReady() || event.target.closest('button, a, input, select, textarea')) return;
    setArea(area);
  });
}
const tempoGrid = new TempoGrid(byId('tempo-grid'), {
  onSeek: (time) => player.seek(time),
  onBeatsToggle: (show) => {
    view.showBeats = show;
    renderTempo();
  },
  onSelect: (from, to) => (from === null ? clearSelection() : select({ from, to })),
  onMenu: (x, y) => tempoMenu(x, y),
  onTempo: (text) => applyBpm(text, view.sel),
  onAddEnd: () => addMeasureAtEnd(),
  onAddStart: () => addMeasureAtStart(),
  onLoop: (loop) => setLoop(loop),
  onLocked: (index) => {
    view.selNote = `O compasso ${index + 1} está travado: tire o cadeado (L) para mudar o andamento.`;
    renderSelection();
  },
  onBorder: (pull) => pullBorder(pull),
  limits: { min: MIN_BPM, max: MAX_BPM },
});
/**
 * As setas do andamento na barra da seleção. O valor vale para os compassos que o campo mostrava
 * (`view.bpmFor`): clicar noutro compasso com um valor digitado aplica o valor aos de antes.
 */
const selStepper = new Stepper(ui.selBpm, {
  min: MIN_BPM,
  max: MAX_BPM,
  onCommit: (text) => applyBpm(text, view.bpmFor),
});
const ask = new Ask();
const songMeter = new MeterPicker(ui.meters, {
  label: 'Compasso da música',
  onPick(meter) {
    const { model, timing } = song();
    const note = `Compasso ${meter}.`;
    if (model) change(withTimeSignature(model, meter), note);
    // Tempos do acervo, sem as batidas ouvidas: os mesmos tempos se reagrupam na fórmula nova.
    else if (timing) change({ timing: withMeterFrom(timing, 0, meter), model: null }, note);
    else updateSong({ timeSignature: meter });
  },
});
const selMeter = new MeterPicker(ui.selMeters, {
  label: 'Fórmula a partir do 1º compasso selecionado',
  onPick(meter) {
    const { from, timing } = selected();
    // A fórmula reagrupa os compassos daqui em diante: os números dos travados mudariam.
    if (song().locks.some((m) => m >= from)) {
      editSelection({ error: 'Há compassos travados daqui em diante, e a fórmula nova os reagruparia. Tire os cadeados antes.' });
      return;
    }
    editSelection(withMeterFrom(timing, from, meter), `A partir do compasso ${from + 1}, ${meter}.`);
  },
});
/** Se o teclado de símbolos fica preso embaixo da tela (o alfinete dele): guardado neste navegador. */
const PAD_PINNED_KEY = 'chorobook-editor:pad-pinned';
/** O teclado de símbolos dos campos de escrever acordes (o do compasso, a casa da faixa e o da leitura). */
const measureField = new MeasureField(
  new ChordPad({
    help: byId('chord-help'),
    pinned: localStorage.getItem(PAD_PINNED_KEY) !== 'false',
    onPin: (pinned) => localStorage.setItem(PAD_PINNED_KEY, String(pinned)),
  }),
);
const chordStrip = new ChordStrip(byId('chord-strip'), {
  onSelect: (from, to) => (from === null ? clearCifraSelection() : selectCifra({ from, to })),
  onPickPart: (start) => pickPart(start),
  onEdit: (measure, beat) => startEditing(measure, beat, 'played'),
  onMenu: (x, y) => cifraMenu(x, y),
  onPartMenu: (start, x, y) => partMenu(start, x, y),
  onSeek: (time) => player.seek(time),
});
const menu = new ContextMenu();
/** A lista de compositores, publicada junto com o editor (dist/compositores.json). */
const COMPOSERS_URL = 'compositores.json';
/** O último nome em "quem transcreveu", neste navegador: vira sugestão nos vídeos seguintes. */
const TRANSCRIBER_KEY = 'chorobook-editor:transcriber';
const composerField = new ComposerField(
  { chips: byId('r-composers'), input: byId('r-composer'), list: byId('r-composer-list'), ask: byId('r-composer-ask') },
  { onChange: (composers) => updateSong({ composers }) },
);
const newComposerForm = new NewComposerForm(byId('r-new-composers'), {
  onChange: (name, record) => {
    doc = { ...doc, newComposers: { ...doc.newComposers, [name]: record } };
    save();
  },
});
/** A lista de compositores do acervo; vazia até chegar (ou se não chegar: os nomes ficam como escritos). */
let catalog = EMPTY_CATALOG;
/** O nome e os compositores que o editor tirou do título do vídeo, enquanto ninguém os mudou. */
let autoTitle = null;
fetch(COMPOSERS_URL)
  .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
  .then((data) => {
    catalog = catalogOf(data);
    if (!doc) return;
    // O título do vídeo chegou antes da lista: lê de novo, agora com as obras e os compositores.
    const [first] = doc.songs;
    if (autoTitle && doc.songs.length === 1 && first.title === autoTitle.title && first.composers.join() === autoTitle.composers.join()) {
      const read = readVideoTitle(player.title, catalog);
      autoTitle = read;
      doc = { ...doc, songs: [{ ...first, title: read.title || first.title, composers: read.composers.length ? read.composers : first.composers }] };
      render();
    } else {
      renderReview();
    }
  })
  .catch(() => {});
const songTrack = new SongTrack(byId('song-track'), byId('song-zoom'), {
  onSeek: (time) => player.seek(time),
  onRange: (range) => setRange(range),
  onLoop: (loop) => setLoop(loop),
  onSelect: (index) => selectSong(index),
  onRename: (index, title) => updateSong({ title }, '', index),
});
const songList = new SongList(byId('songs'), {
  onSelect: (index) => selectSong(index),
  onTitle: (index, title) => updateSong({ title }, '', index),
  onRange: (index, range) => {
    selectSong(index);
    if (!range) {
      ui.result.textContent = 'Escreva o início e o fim como 0:49 ou 3:52.';
      renderSong();
      return;
    }
    setRange(range);
  },
  onRemove: (index) => {
    selectSong(index);
    removeSong();
  },
  onConfirm: (index) => confirmSong(index),
  onAdjust: (index) => adjustSong(index),
  onAdd: () => addSong(),
});
const playerBar = new PlayerBar({
  onPlay: togglePlay,
  onStart: () => player.seek(startTime()),
  onLoop: toggleLoop,
  onLoopRange: (loop) => setLoop(loop),
  onSeek: (time) => player.seek(time),
  onPickSong: (index) => {
    selectSong(index);
    const { range } = song();
    if (range && songIndexAt(doc.songs, currentTime()) !== index) player.seek(range.from);
  },
  onMetronome: () => {
    if (!metronomeReady()) return;
    metronome.toggle();
    renderPlayer();
  },
  onMute: toggleMute,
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
 * O que é só da tela: o loop (um trecho de tempo, { from, to } em segundos, ou null) e se ele está
 * repetindo, batidas visíveis, velocidade, o rascunho retomado e os compassos selecionados na grade
 * ({ from, to } ou null), com o aviso da barra da seleção. A seleção só edita: não mexe no loop.
 */
/**
 * `area`: o bloco aberto (o outro fica só no cabeçalho), 'video' (Músicas do vídeo: o player mostra
 * o vídeo todo, e o loop se marca até entre músicas) ou 'song' (as etapas da música aberta: o player
 * mostra só ela).
 */
const view = { area: 'video', loop: null, loopOn: false, showBeats: true, rate: 1, resumedAt: null, savedAt: null, sel: null, selNote: '' };
/**
 * O que é só da tela nas cifras: compassos selecionados ({ from, to }) ou a parte selecionada (o
 * compasso onde começa), se está escrevendo acordes, o que foi copiado, a cifra escolhida para
 * importar e o aviso do painel.
 */
/** `importing`: o menu de importar aberto pelo botão (sem cifra, ele fica sempre à vista). */
/** A vista das Cifras guardada neste navegador (JSON de cview.view). */
const CIFRA_VIEW_KEY = 'chorobook-editor:cifras-view';
/**
 * A vista das Cifras: `mode` 'edit' (a linear e a grade, editáveis; `played` e `grid` dizem quais
 * estão à vista, pelo menos uma) ou 'reading' (a forma escrita, só de ler).
 */
function savedView() {
  try {
    const saved = JSON.parse(localStorage.getItem(CIFRA_VIEW_KEY));
    if (saved && (saved.played || saved.grid)) return { mode: saved.mode === 'reading' ? 'reading' : 'edit', played: saved.played === true, grid: saved.grid === true };
  } catch {
    // O valor de antes ("played" ou "reading", sem JSON): volta ao padrão.
  }
  return { mode: 'edit', played: true, grid: true };
}
const cview = { sel: null, part: null, withNext: false, clip: null, importing: false, note: '', beatsOf: [], view: savedView() };
/** A grade de editar: todos os compassos, com a mesma seleção da linear; escrever muda só aquele compasso. */
const measureGrid = new CifraReading(ui.cGrid, {
  compact: false,
  onSeek: (measure) => seekMeasure(measure),
  onSelect: (from, to) => (from === null ? clearCifraSelection() : selectCifra({ from, to })),
  onMenu: (x, y) => cifraMenu(x, y),
  onPickPart: (start) => pickPart(start),
  onPartMenu: (start, x, y) => partMenu(start, x, y),
  // O duplo clique: o tempo pela posição entre os acordes da célula.
  onEdit: ([measure], at) => startEditing(measure, at === null ? null : at * cifraGrid().beatsOf[measure], 'grid'),
  editable: () => !cifraDone() && !!song().cifra,
});
/** A leitura: a forma escrita, que junta as vezes em que um compasso é tocado igual; só de ler. */
const reading = new CifraReading(ui.cReading, {
  onSeek: (measure) => seekMeasure(measure),
  onPick: (measures) => sayReading(measures),
  editable: () => !!song().cifra,
});
/** Na revisão: se já tentou concluir com dados faltando (aí eles ficam em vermelho). */
const rview = { tried: false };
/**
 * Escuta em andamento: { id, index, selection, waveOnly } (a música e, ao recalcular, os compassos que
 * recebem os tempos; `waveOnly`: o vídeo inteiro, só a onda).
 */
let job = null;
/**
 * Em Trechos, a régua das músicas (e o player) aparecem quando já dá para marcar: com a onda do vídeo ouvida, sem ela
 * por escolha (Marcar sem ouvir), ou com as músicas já começadas (calculadas, com onda, do acervo).
 * Antes disso, só o vídeo e o Ouvir o vídeo.
 */
const trechosReady = () =>
  !!doc.videoWave || doc.noWave === true || doc.songs.some(isConfirmed) || doc.songs.length > 1 || doc.songs.some((item) => item.timing || waveOf(item));
/** Cancelar pedido antes de a escuta começar (enquanto o vídeo se prepara). */
let cancelRequested = false;
const busy = new Busy(byId('busy'), {
  onCancel: () => {
    cancelRequested = true;
    if (job) bridge.cancel(job.id);
  },
});
let handshake = 0;
/** Duração e título do vídeo da última vez que a tela foi redesenhada por um aviso do player. */
let playerSeen = '';
let acervoEntry = null;
let discardArmed = null;

const blankSong = (range = null) => ({ title: '', composers: [], performers: [], arrangers: [], source: '', tracks: [], key: '', range, timeSignature: DEFAULT_SIGNATURE, timing: null, model: null, cifra: null, completed: [], locks: [], wave: null, confirmed: false });
const song = () => doc.songs[doc.current];
const nameOf = (index) => songName(doc.songs, index);
/** O trecho confirmado: a música não muda de lugar no vídeo, e as etapas dela já podem seguir. */
const isConfirmed = (item = song()) => item.confirmed === true;
/** Todas as músicas do vídeo confirmadas: Músicas do vídeo recolhe numa linha. */
const allConfirmed = () => doc.songs.every(isConfirmed);
const tempoDone = (item = song()) => item.completed.includes('tempo');
const cifraDone = (item = song()) => item.completed.includes('chart');
const reviewDone = (item = song()) => item.completed.includes('review');
/** Pronta para o acervo: tempo, cifras e revisão concluídos. */
const songReady = (item) => tempoDone(item) && cifraDone(item) && reviewDone(item);
/** Sem as etapas dadas (e sem a revisão, que depende delas). */
const without = (...stages) => song().completed.filter((stage) => !stages.includes(stage) && stage !== 'review');
const videoDuration = () => player.duration ?? Math.max(0, ...doc.songs.map((item) => item.range?.to ?? 0));

window.addEventListener('message', (event) => {
  if (event.source !== frameWindow()) return;
  if (!player.receive(event)) bridge.receive(event);
});

// ---------------------------------------------------------------------------
// Abrir um vídeo

/**
 * O rascunho de um envio em avaliação fica separado do de quem modera: as correções dele não
 * misturam com um trabalho próprio no mesmo vídeo.
 */
const draftKey = ({ videoId, envio }) => (envio ? `${videoId}@envio-${envio}` : videoId);
const ISSUES_URL = 'https://github.com/chorobook/chorobook-acervo/issues';

/** `envio`: o nº da issue de um envio a avaliar (moderação), ou null. */
/** `correct`: veio do "Corrigir esta transcrição" da extensão; traz a versão do acervo ao abrir. */
function open(videoId, envio = null, { correct = false } = {}) {
  ui.openError.hidden = true;
  if (job) bridge.cancel(job.id);
  player.reset();
  bridge.reset();
  playerSeen = '';
  bridgeTime = null;
  history.clear();
  const draft = loadDraft(localStorage, draftKey({ videoId, envio }));
  doc = {
    videoId,
    envio,
    songs: (draft?.songs ?? [blankSong()]).map((item) => ({ ...item, timeSignature: item.timeSignature ?? DEFAULT_SIGNATURE, locks: item.locks ?? [], confirmed: item.confirmed ?? false })),
    current: draft?.current ?? 0,
    transcriber: draft?.transcriber ?? '',
    acervoVersion: draft?.acervoVersion ?? 0,
    revisers: draft?.revisers ?? [],
    reviser: draft?.reviser ?? '',
    newComposers: draft?.newComposers ?? {},
    videoWave: draft?.videoWave ?? null,
    noWave: draft?.noWave ?? false,
  };
  rview.tried = false;
  // Com todas as músicas confirmadas, começa nas etapas; senão, em Músicas do vídeo.
  view.area = doc.songs.every((item) => item.confirmed) ? 'song' : 'video';
  view.loop = null;
  view.loopOn = false;
  view.sel = null;
  view.selNote = '';
  resetCifraView();
  view.resumedAt = draft?.savedAt ?? null;
  view.savedAt = draft?.savedAt ?? null;
  ui.result.textContent = '';
  home.setVisible(false);
  ui.work.hidden = false;
  ui.frame.src = embedUrl(videoId, location.origin);
  const url = new URL(location.href);
  url.searchParams.set('v', videoId);
  if (envio) url.searchParams.set('envio', String(envio));
  else url.searchParams.delete('envio');
  url.searchParams.delete('corrigir');
  // Da página inicial, uma entrada nova no histórico: o Voltar do navegador leva de volta a ela.
  if (new URL(location.href).searchParams.has('v')) window.history.replaceState(null, '', url);
  else window.history.pushState(null, '', url);
  if (envio && !draft) fetchEnvio();
  checkAcervo(videoId, { correct: correct && !envio });
  checkModeration(videoId, envio);
  render();
  openCurrentStep();
}

/** Abre só a etapa da música em edição que ainda não está concluída (ou a revisão, com todas). */
function openCurrentStep() {
  // Sem o trecho confirmado, a música para no Tempo (travado até confirmar, renderSongCard).
  const at = stepOf(song());
  const step = at === 'trechos' ? 'tempo' : at;
  for (const name of ['tempo', 'cifras', 'revisao']) panels.open(name, name === step);
}

/** Traz o envio do branch dele, com as etapas como vieram. */
async function fetchEnvio() {
  const { videoId, envio } = doc;
  ui.result.textContent = `Trazendo o envio nº ${envio}…`;
  try {
    const document = await loadEnvio(envio, videoId);
    const waves = await loadWaves(videoId, document.songs.length, { issue: envio });
    if (doc.videoId !== videoId || doc.envio !== envio) return;
    history.clear();
    doc = { ...doc, transcriber: document.transcriber, revisers: document.revisers, reviser: '', acervoVersion: document.version, current: 0, songs: songsFromDocument(document, { keepCompleted: true, waves }).map((item) => ({ ...blankSong(), ...item, confirmed: true })) };
    view.area = 'song';
    panels.open('revisao', true);
    save(`Envio nº ${envio} carregado: ${doc.songs.length > 1 ? `${doc.songs.length} músicas` : doc.songs[0].title}.`);
  } catch (error) {
    ui.result.textContent = `Não consegui trazer o envio nº ${envio}: ${error.message}. Confira se o PR dele existe.`;
  }
}

/** A faixa de quem modera: de quem é o envio e onde ele está. */
function renderEnvio() {
  const { envio } = doc;
  ui.envioBar.hidden = !envio;
  const label = envio ? 'Baixar o arquivo' : 'Enviar ao acervo';
  if (ui.sendText.textContent !== label || !ui.sendIcon.firstChild) {
    ui.sendText.textContent = label;
    ui.sendIcon.replaceChildren(icon(envio ? 'download' : 'upload', 22));
  }
  if (!envio) return;
  const songs = doc.songs.map((item, i) => nameOf(i)).join(', ');
  const version = doc.acervoVersion ? `, versão ${doc.acervoVersion}` : '';
  const credit = creditText(doc);
  ui.envioTitle.textContent = `Avaliando o envio nº ${envio}: ${songs}${credit ? `, ${credit}` : ''}${version}`;
  ui.envioIssue.href = `${ISSUES_URL}/${envio}`;
}

/** Na moderação: o arquivo como está agora, com o nome que ele tem em charts/ e a versão que veio. */
function downloadEnvio() {
  try {
    const document = chartDocument(doc.videoId, doc.songs, doc.transcriber, doc.acervoVersion, doc.revisers);
    downloadDocument({ document, fileName: documentFileName(doc.videoId) });
    ui.result.textContent = `Baixado: ${documentFileName(doc.videoId)}. Ponha em charts/ no branch envio/${doc.envio}.`;
  } catch (error) {
    ui.result.textContent = `O documento não está no formato do acervo: ${error.message}`;
  }
}

ui.envioLeave.addEventListener('click', () => open(doc.videoId));

/** Avisa se o vídeo já tem um envio esperando moderação (fora o que está sendo avaliado, `envio`). */
async function checkModeration(videoId, envio) {
  ui.pending.hidden = true;
  const entries = pendingFor(await loadModeration(), videoId, envio);
  if (doc?.videoId !== videoId || entries.length === 0) return;
  ui.pendingText.textContent = pendingNote(entries);
  ui.pendingLink.href = `${ISSUES_URL}/${entries[0].issue}`;
  ui.pending.hidden = false;
}

async function checkAcervo(videoId, { correct = false } = {}) {
  acervoEntry = null;
  try {
    acervoEntry = await findInAcervo(videoId);
  } catch {
    // Sem índice (página aberta fora do site do acervo): sem o botão.
  }
  if (doc?.videoId !== videoId) return;
  renderCalc();
  if (!correct) return;
  if (!acervoEntry) ui.result.textContent = 'Este vídeo ainda não está no acervo: dá para transcrever do zero.';
  // Uma correção já em andamento neste rascunho continua de onde parou.
  else if (doc.acervoVersion > 0) {
    const started = doc.acervoVersion;
    ui.result.textContent = resumeText(started);
    // A publicada pode ter mudado depois: aí o rascunho fica atrás do que a extensão mostra.
    loadFromAcervo(videoId)
      .then((published) => {
        if (doc?.videoId === videoId && doc.acervoVersion === started) ui.result.textContent = resumeText(started, published.version);
      })
      .catch(() => {});
  } else importFromAcervo();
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

// A página inicial, antes de abrir um vídeo: primeiro o que está neste navegador; o acervo chega depois.
function showHome() {
  const drafts = listDrafts(localStorage);
  ui.draftsExport.hidden = drafts.length === 0;
  home.show({ drafts, exports: listExports(localStorage) });
  loadAcervoIndex().then((acervo) => home.show({ acervo }), () => {});
}

const home = new Home({
  root: ui.home,
  title: ui.homeTitle,
  back: byId('go-home'),
  onOpen: (videoId) => {
    ui.video.value = videoId;
    open(videoId);
  },
  onNew: () => ui.video.focus(),
});

// O rascunho já está salvo a cada mudança: voltar ou avançar no histórico só recarrega a página.
window.addEventListener('popstate', () => location.reload());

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
 * vai do começo ao fim e leva o nome tirado do título do vídeo (sem o artista e os enfeites; com os
 * compositores, se a lista conhece a obra).
 */
function onPlayerChange() {
  if (!doc) return;
  const [first] = doc.songs;
  if (doc.songs.length === 1 && !first.range && player.duration) {
    const read = readVideoTitle(player.title, catalog);
    const title = first.title || read.title;
    const composers = first.composers.length ? first.composers : read.composers;
    autoTitle = { title, composers };
    doc = { ...doc, songs: [{ ...first, range: { from: 0, to: player.duration }, title, composers }] };
  }
  // Os avisos chegam várias vezes por segundo tocando; a tela só depende da duração e do título
  // (a posição e o play vão a cada quadro).
  const seen = `${player.duration}|${player.title}|${player.muted}`;
  if (seen === playerSeen) return;
  playerSeen = seen;
  render();
}

// ---------------------------------------------------------------------------
// Mudanças

/** Salva o rascunho e redesenha, com uma mensagem opcional. */
function save(message = '') {
  view.resumedAt = null;
  view.savedAt = saveDraft(localStorage, draftKey(doc), doc);
  if (message) ui.result.textContent = message;
  render();
}

/** Muda a música `index` (a em edição, se omitido). */
function updateSong(changes, message = '', index = doc.current) {
  doc = { ...doc, songs: doc.songs.map((item, i) => (i === index ? { ...item, ...changes } : item)) };
  save(message);
}

/**
 * Uma mudança nos tempos ({ timing, model }) que dá para desfazer; null não muda nada. Com `range`
 * ou `cifra`, eles mudam junto e o Desfazer os devolve.
 */
function change(next, message = '', index = doc.current) {
  if (!next) return;
  const { timing, model, range, locks, cifra } = doc.songs[index];
  if (timing) history.push({ index, timing, model, locks, ...(next.range && { range }), ...(next.cifra && { withCifra: cifra }) });
  // Os cadeados vão junto (e saem os de compassos que deixaram de existir).
  const kept = locksWithin(next.locks ?? locks, next.timing);
  const extra = { ...(next.range && { range: next.range }), ...(next.cifra && { cifra: next.cifra }) };
  updateSong({ timing: next.timing, model: next.model, timeSignature: next.timing.timeSignature, locks: kept, ...extra }, message, index);
}

/** Desfaz a última mudança, nos tempos ou nas cifras ({ index, cifra }), da música a que ela pertence. */
function undo() {
  const previous = history.peek();
  if (!previous) return;
  // Em Trechos: um trecho mudado (`song`, a música como era) ou as músicas sugeridas (`songs`).
  if ('song' in previous || 'songs' in previous) {
    const touched = 'songs' in previous ? doc.songs : [doc.songs[previous.index]];
    if (touched.some((item) => item && isConfirmed(item))) {
      ui.result.textContent = 'O trecho está confirmado: clique em Ajustar na música para desfazer.';
      return;
    }
    history.undo();
    if ('songs' in previous) doc = { ...doc, songs: previous.songs, current: previous.current };
    else doc = { ...doc, current: previous.index };
    if ('song' in previous) updateSong(previous.song, `Desfeito: ${nameOf(previous.index)} voltou ao trecho de antes.`);
    else save('Desfeito: as músicas voltaram a ser as de antes.');
    return;
  }
  const target = doc.songs[previous.index];
  const isCifra = 'cifra' in previous;
  if (isCifra ? cifraDone(target) : tempoDone(target)) {
    const text = `${isCifra ? 'As cifras' : 'O tempo'} de ${nameOf(previous.index)} ${isCifra ? 'estão concluídas' : 'está concluído'}: reabra para desfazer.`;
    if (isCifra) sayCifra(text);
    else ui.result.textContent = text;
    return;
  }
  history.undo();
  doc = { ...doc, current: previous.index };
  if (isCifra) {
    cview.note = 'Desfeito nas cifras.';
    updateSong({ cifra: previous.cifra });
  } else {
    // O aviso da seleção falava da mudança desfeita.
    view.selNote = '';
    const extra = { ...(previous.range && { range: previous.range }), ...('withCifra' in previous && { cifra: previous.withCifra }) };
    updateSong({ timing: previous.timing, model: previous.model, timeSignature: previous.timing.timeSignature, locks: previous.locks ?? [], ...extra }, 'Desfeito.');
  }
}

function selectSong(index) {
  if (index === doc.current || !doc.songs[index]) return;
  doc = { ...doc, current: index };
  view.sel = null;
  view.selNote = '';
  view.loop = null;
  view.loopOn = false;
  resetCifraView();
  // O bloco da música abre na etapa em que a escolhida parou (sem mudar o bloco ativo).
  openCurrentStep();
  save();
}

/**
 * O trecho novo da música em edição. Numa música já calculada, os tempos (e as cifras, que vão sobre
 * eles) eram do trecho antigo: saem, e a música volta a ser calculada do zero; Ctrl+Z traz de volta.
 */
function setRange(range) {
  if (isConfirmed()) return renderSong();
  if (!fitsBetween(doc.songs, doc.current, range, videoDuration())) {
    ui.result.textContent = `O trecho precisa de pelo menos ${MIN_SONG_SECONDS} s e não pode entrar noutra música.`;
    renderSong();
    return;
  }
  if (!song().timing) return updateSong({ range });
  const { timing, model, cifra, locks, completed } = song();
  history.push({ index: doc.current, song: { range: song().range, timing, model, cifra, locks, completed } });
  view.sel = null;
  view.selNote = '';
  resetCifraView();
  updateSong({ range, timing: null, model: null, cifra: null, locks: [], completed: [] }, `Trecho de ${nameOf(doc.current)} mudado: os tempos e as cifras saíram, calcule de novo (Ctrl+Z desfaz).`);
  openCurrentStep();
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
  resetCifraView();
  view.area = 'video';
  save(`${nameOf(added.index)} marcada de ${formatClock(range.from)} a ${formatClock(range.to)}.`);
}

async function removeSong() {
  const name = nameOf(doc.current);
  if (doc.songs.length < 2 || !(await ask.confirm(`Remover ${name} do vídeo? Os tempos dela saem do rascunho.`, 'Remover'))) return;
  history.clear();
  const songs = doc.songs.filter((_, i) => i !== doc.current);
  doc = { ...doc, songs, current: Math.min(doc.current, songs.length - 1) };
  view.sel = null;
  view.selNote = '';
  resetCifraView();
  save(`${name} removida.`);
}

// ---------------------------------------------------------------------------
// Desenho

function render() {
  if (!doc) return;
  renderTop();
  renderEnvio();
  renderSong();
  renderTempo();
  renderCifras();
  renderReview();
  renderPlayer();
}

/** A situação da extensão, em destaque embaixo do vídeo (extstatus.js): procurando, conectada ou sem resposta. */
function renderExt(missing = false) {
  const status = extStatus({ connected: bridge.connected, missing, lost: bridgeLost, userAgent: navigator.userAgent });
  ui.ext.className = `ext ext--${status.state}`;
  const title = document.createElement('strong');
  title.className = 'ext__title';
  title.textContent = status.title;
  const text = document.createElement('span');
  text.className = 'ext__text';
  text.textContent = status.text;
  const symbol = { ok: 'check', missing: 'alert', searching: 'search' }[status.state];
  // Sem resposta: título, o que fazer e a compatibilidade um embaixo do outro.
  const body = document.createElement('span');
  body.className = 'ext__body';
  body.append(title, text);
  if (status.note) {
    const note = document.createElement('span');
    note.className = 'ext__note';
    note.textContent = status.note;
    body.append(note);
  }
  ui.ext.replaceChildren(icon(symbol, 18, 2.4), body);
  const actions = document.createElement('span');
  actions.className = 'ext__actions';
  if (status.store) {
    const store = document.createElement('a');
    store.className = 'btn btn--small btn--primary';
    store.href = STORE_URL;
    store.target = '_blank';
    store.rel = 'noopener';
    store.textContent = 'Baixar na Chrome Web Store';
    actions.append(store);
  }
  if (status.reload) {
    const reload = document.createElement('button');
    reload.type = 'button';
    reload.className = 'btn btn--small';
    reload.textContent = 'Recarregar a página';
    reload.addEventListener('click', () => location.reload());
    actions.append(reload);
  }
  if (actions.childElementCount > 0) ui.ext.append(actions);
  render();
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
  const name = document.createElement('strong');
  name.className = 'tab__name';
  name.textContent = `${index + 1}. ${nameOf(index)}`;
  // O progresso das três etapas: verde as concluídas, na cor de destaque onde a música parou.
  const done = (stage) => item.completed.includes(stage);
  const at = stepOf(item) === 'trechos' ? 'tempo' : stepOf(item);
  const ready = songReady(item);
  const status = document.createElement('span');
  status.className = 'tab__status';
  for (const [stage, step] of [['tempo', 'tempo'], ['chart', 'cifras'], ['review', 'revisao']]) {
    const dot = document.createElement('i');
    dot.className = `tab__dot${isConfirmed(item) && done(stage) ? ' tab__dot--done' : isConfirmed(item) && !ready && step === at ? ' tab__dot--now' : ''}`;
    status.append(dot);
  }
  status.append(!isConfirmed(item) ? 'confirme o trecho' : ready ? 'pronta' : { tempo: 'tempo', cifras: 'cifras', revisao: 'revisão' }[at]);
  tab.append(name, status);
  // Escolher a música pela aba abre o bloco dela (o acordeão).
  tab.addEventListener('click', () => {
    selectSong(index);
    setArea('song');
  });
  return tab;
}

/** Linha das músicas e a situação do vídeo. */
function renderTop() {
  ui.tabs.replaceChildren(...doc.songs.map(songTab));
  const pending = doc.songs.flatMap((item, i) => (songReady(item) ? [] : [nameOf(i)]));
  // Os dados continuam editáveis depois da revisão: o envio confere de novo o que falta.
  const gaps = dataGaps(doc, nameOf, isCorrection(doc));
  // Na moderação, baixar vale a qualquer momento depois que o envio chegou; enviar pede tudo concluído.
  ui.send.disabled = job !== null || (doc.envio ? !doc.songs.every((item) => item.timing) : pending.length > 0 || gaps.length > 0);
  ui.send.title = pending.length
    ? `Para enviar, falta concluir o tempo, as cifras e a revisão de ${pending.join(', ')}.`
    : gaps.length && !doc.envio
      ? `Para enviar, falta preencher nos dados da música: ${gaps.join('; ')}.`
      : 'Baixar o arquivo e abrir o formulário de envio do acervo';
  const computed = doc.songs.some((item) => item.timing && item.range);
  ui.preview.disabled = job !== null || !bridge.canPreview || !computed;
  ui.preview.title = !bridge.canPreview
    ? 'Precisa da extensão ChoroBook Play atualizada'
    : !computed
      ? 'Calcule uma música primeiro: a prévia mostra os compassos e as cifras dela no YouTube'
      : 'Abre o vídeo no YouTube com esta cifra na extensão, como o leitor vai ver. Só neste computador: nada é publicado.';
  const done = doc.songs.length - pending.length;
  const progress =
    doc.songs.length > 1
      ? `${done} de ${doc.songs.length} revisadas`
      : !song().timing
        ? 'sem tempos'
        : reviewDone()
          ? 'revisada'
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
  ui.draftDownload.hidden = !view.savedAt || Boolean(doc.envio);
}

/**
 * Músicas do vídeo: ouvir o vídeo, a régua e a lista das músicas, cada uma com o seu Confirmar. Com
 * todas confirmadas, recolhe numa linha (Ver e ajustar abre de novo).
 */
function renderSong() {
  renderVideoWave();
  const ready = trechosReady();
  const all = ready && allConfirmed();
  // O acordeão: aberto, o bloco todo; recolhido, o cabeçalho e a linha curta com as músicas.
  const open = inVideo();
  const count = doc.songs.filter(isConfirmed).length;
  ui.videoBody.hidden = !open;
  ui.videoFolded.hidden = open || !ready;
  ui.videoToggle.setAttribute('aria-expanded', String(open));
  ui.videoAdd.disabled = job !== null || newSongRange(doc.songs, videoDuration()) === null;
  ui.videoAdd.title = ui.videoAdd.disabled && job === null
    ? 'Não há espaço livre no vídeo para outra música: encurte uma delas primeiro.'
    : 'Uma música nova onde está a agulha (do ponto da agulha até a música seguinte); depois, ajuste as alças';
  ui.videoDone.hidden = !all;
  if (!ui.videoDone.firstChild) ui.videoDone.append(icon('lock', 13, 2.6));
  ui.videoSummary.textContent = !ready ? 'ouça o vídeo' : all ? `${doc.songs.length === 1 ? '1 música confirmada' : `${doc.songs.length} músicas confirmadas`}` : `${count} de ${doc.songs.length} confirmada${doc.songs.length > 1 ? 's' : ''}`;
  ui.songTrackRow.hidden = !ready;
  ui.rulerHint.hidden = all;
  songTrack.render({
    duration: videoDuration(),
    songs: doc.songs.map((item, i) => ({ label: nameOf(i), title: item.title, range: item.range, confirmed: isConfirmed(item) })),
    current: doc.current,
    editable: job === null,
    minLength: MIN_SONG_SECONDS,
    waves: [videoWave(), ...doc.songs.map(waveOf)].filter(Boolean),
  });
  // Antes de ouvir o vídeo, é só o Ouvir o vídeo (e o Marcar sem ouvir).
  ui.songs.hidden = !ready;
  songList.render({
    songs: doc.songs.map((item, i) => ({ name: nameOf(i), title: item.title, range: item.range, confirmed: isConfirmed(item) })),
    current: doc.current,
    // O nome não mexe nos tempos: só trava com a revisão concluída (ele é um dos dados da música).
    titlesLocked: reviewDone(),
    busy: job !== null,
    canAdd: newSongRange(doc.songs, videoDuration()) !== null,
  });
  ui.videoFoot.hidden = !ready;
  ui.confirmAll.hidden = all;
  ui.confirmAll.disabled = job !== null || !doc.songs.every((item) => item.range);
  ui.videoNote.textContent = videoNote();
  if (!open) {
    ui.videoFolded.replaceChildren(
      ...doc.songs.map((item, i) => {
        const line = document.createElement('span');
        line.append(`${i + 1}. ${nameOf(i)} `);
        const when = document.createElement('i');
        when.textContent = item.range ? `${formatClock(item.range.from)}–${formatClock(item.range.to)}` : '';
        line.append(when);
        return line;
      }),
    );
  }
  renderSongCard();
}

/** A linha embaixo da lista: o que falta confirmar. */
function videoNote() {
  const left = doc.songs.filter((item) => !isConfirmed(item)).length;
  if (!left) return 'Todas confirmadas: Ajustar solta uma música para mudar o trecho dela.';
  const unmarked = doc.songs.filter((item) => !item.range).length;
  if (unmarked) return `Marque na régua ${unmarked > 1 ? `as ${unmarked} músicas que faltam` : 'a música que falta'}.`;
  return `Falta${left > 1 ? 'm' : ''} ${left}: confirme cada música quando o trecho estiver certo.`;
}

/** A música aberta: o título, as abas das músicas (com o progresso de cada uma) e o aviso sem confirmar. */
function renderSongCard() {
  const current = song();
  const locked = !isConfirmed(current);
  ui.songCard.classList.toggle('scard--locked', locked);
  // O acordeão: as abas ficam à vista; o resto, só com o bloco aberto.
  const open = !inVideo();
  ui.songBody.hidden = !open;
  ui.songToggle.setAttribute('aria-expanded', String(open));
  ui.songToggle.disabled = !trechosReady();
  ui.tabs.hidden = !trechosReady();
  const at = stepOf(current) === 'trechos' ? 'tempo' : stepOf(current);
  ui.songSummary.textContent = locked ? 'confirme o trecho' : songReady(current) ? 'pronta' : { tempo: 'Tempo', cifras: 'Cifras', revisao: 'Revisão' }[at];
  ui.songTitle.textContent = doc.songs.length > 1 ? `Música ${doc.current + 1} de ${doc.songs.length} · ${nameOf(doc.current)}` : nameOf(doc.current);
  ui.songLock.hidden = !locked;
  ui.songLock.textContent = !trechosReady()
    ? 'Ouça o vídeo e marque as músicas em Músicas do vídeo primeiro.'
    : `Confirme o trecho de ${nameOf(doc.current)} em Músicas do vídeo para começar as etapas dela. As músicas confirmadas já podem seguir.`;
}

/** Confirma o trecho da música `index`; com todas confirmadas, recolhe e abre a primeira que falta. */
function confirmSong(index) {
  confirmSongs([index]);
}

function confirmSongs(indexes) {
  if (indexes.some((i) => !doc.songs[i]?.range)) return;
  doc = { ...doc, songs: doc.songs.map((item, i) => (indexes.includes(i) ? { ...item, confirmed: true } : item)) };
  const [first] = indexes;
  let message = indexes.length > 1 ? 'Todas as músicas confirmadas.' : `${nameOf(first)} confirmada: as etapas dela já podem seguir.`;
  let next = first;
  if (allConfirmed()) {
    view.area = 'song';
    const open = doc.songs.findIndex((item) => !songReady(item));
    if (open >= 0) next = open;
    message = `${indexes.length > 1 ? 'Todas as músicas confirmadas' : `${nameOf(first)} confirmada`}: agora as etapas de ${nameOf(next)}.`;
  }
  if (next !== doc.current) {
    doc = { ...doc, current: next };
    view.sel = null;
    view.selNote = '';
    view.loop = null;
    view.loopOn = false;
    resetCifraView();
  }
  openCurrentStep();
  save(message);
}

/** Solta o trecho da música `index` para ajustar; mudar o trecho de uma calculada apaga os tempos (setRange). */
function adjustSong(index) {
  doc = { ...doc, current: index, songs: doc.songs.map((item, i) => (i === index ? { ...item, confirmed: false } : item)) };
  view.area = 'video';
  const timed = doc.songs[index].timing ? ' Mudar o início ou o fim apaga os tempos e as cifras dela (Ctrl+Z desfaz).' : '';
  save(`${nameOf(index)} solta para ajustar.${timed}`);
}

/**
 * Painel 2, antes da grade: calcular o tempo do trecho da música aberta (com os trechos concluídos),
 * com a fórmula de compasso, que agrupa os tempos em compassos.
 */
function renderCalc() {
  const current = song();
  const { range, timing } = current;
  const locked = tempoDone();
  ui.calcArea.hidden = !isConfirmed(current) || locked || !range;
  ui.calcText.hidden = !!timing;
  // Depois do cálculo, o destaque vai para a grade: a linha vira um resumo, e o Calcular (pequeno)
  // vai para a barra da música toda.
  ui.calcArea.classList.toggle('calc--done', !!timing);
  ui.compute.classList.toggle('btn--primary', !timing);
  ui.compute.classList.toggle('btn--small', !!timing);
  ui.importButton.classList.toggle('btn--small', !!timing);
  ui.calcSong.textContent = nameOf(doc.current);
  ui.calcSpan.textContent = range ? spanText(current) : '';
  songMeter.set(current.timeSignature);
  // Com compassos travados, nada que mexa na música toda (a fórmula reagrupa todos).
  songMeter.disabled = locked || current.locks.length > 0;
  ui.songStatus.textContent = timing ? `${timing.beats.length} tempos · ${measuresOf(timing).filter((m) => m.index >= 0).length} compassos` : '';
  ui.computeText.textContent = timing ? 'Calcular toda a música' : 'Calcular o tempo do trecho';
  // Com tempo calculado, a fórmula e o Calcular vão para a barra da música toda (que dá lugar à da
  // seleção quando há compassos escolhidos: calcular a música toda e recalcular um trecho não
  // aparecem juntos); antes, ficam na linha do cálculo.
  if (timing && ui.meters.parentElement !== ui.toolbarMeter) ui.toolbarMeter.append(ui.meters);
  if (!timing && ui.meters.parentElement !== ui.calcRow) ui.calcRow.prepend(ui.meters);
  ui.meters.classList.toggle('meterpick--small', !!timing);
  const computeHome = timing ? ui.toolbarCalc : ui.calcRow;
  if (ui.compute.parentElement !== computeHome) {
    if (timing) computeHome.append(ui.compute);
    else ui.meters.after(ui.compute);
  }
  ui.compute.disabled = !bridge.connected || job !== null || locked || !range || !isConfirmed(current);
  ui.compute.title = !bridge.connected ? 'Precisa da extensão ChoroBook Play' : '';
  ui.importButton.hidden = !acervoEntry;
  // Numa correção o rascunho já veio do acervo: trazer de novo é voltar à versão publicada.
  const correcting = isCorrection(doc);
  ui.importText.textContent = correcting ? 'Voltar à versão publicada' : 'Trazer do acervo';
  const importIcon = correcting ? 'undo' : 'download';
  if (ui.importButton.dataset.shown !== importIcon) {
    ui.importButton.dataset.shown = importIcon;
    ui.importButton.querySelector('svg')?.replaceWith(icon(importIcon, 16));
  }
  ui.importButton.title = correcting ? 'Troca o rascunho pela versão publicada no acervo; as suas mudanças saem' : 'Traz os tempos da versão publicada no acervo';
  ui.importButton.disabled = job !== null || locked;
  // "Sem versão no acervo" só interessa antes de calcular (é a alternativa ao cálculo).
  ui.noAcervo.hidden = acervoEntry !== null || !!timing;
}

/** Painel 2: tempo e compassos da música em edição. */
function renderTempo() {
  const { timing, model, locks } = song();
  const locked = tempoDone();
  renderCalc();
  // Sem os trechos concluídos, o Tempo só diz o que falta.
  ui.noGrid.hidden = isConfirmed() || !!timing;
  ui.gridArea.hidden = !timing;
  ui.frozen.hidden = !timing || !locked;
  if (!timing) {
    view.sel = null;
    ui.selBar.hidden = true;
    panels.set('tempo', { done: false, summary: isConfirmed() ? 'calcule o tempo do trecho' : 'confirme o trecho primeiro' });
    return;
  }
  const doubts = doubtful(timing, model);
  const measures = measuresOf(timing, doubts);
  const statuses = withChecked(measureStatus(timing, model, doubts), locks);
  const count = statuses.length;
  const aligned = statuses.filter((s) => s === 'ok').length;
  const checked = statuses.filter((s) => s === 'checked').length;
  const bpm = averageBpm(timing);
  ui.aligned.textContent = model
    ? `${aligned} de ${count} compassos alinhados${checked ? ` · ${checked} ${checked === 1 ? 'conferido' : 'conferidos'} à mão` : ''}`
    : `${count} compassos (do acervo, sem batidas ouvidas)`;
  ui.average.textContent = bpm ? `♩ ${Math.round(bpm)} média` : '';
  ui.pickupText.textContent = timing.pickupBeats === 0 ? 'sem anacruse' : `anacruse de ${timing.pickupBeats}`;
  const first = firstMeasureTime(timing);
  ui.startText.textContent = first === null ? '' : formatClock(first, 2);
  ui.toolbar.hidden = locked || !!view.sel;
  ui.undoHint.hidden = locked;
  ui.concludeRow.hidden = locked;
  const noModel = !model;
  const pinned = locks.length > 0;
  ui.half.disabled = noModel || pinned;
  ui.double.disabled = noModel || pinned;
  for (const button of [ui.pickupMinus, ui.pickupPlus, ui.earlier, ui.later, ui.startHere]) button.disabled = pinned;
  ui.toolbar.title = pinned ? 'Há compassos travados: tire os cadeados para mudar a música toda.' : '';
  // Sem o que o modelo ouviu (tempos do acervo), não há dúvida a medir: o grupo sai.
  ui.doubtsGroup.hidden = noModel;
  ui.doubtsSep.hidden = noModel;
  ui.doubtsText.textContent = doubts.length > 0 ? `${doubts.length} ${doubts.length === 1 ? 'compasso' : 'compassos'}` : 'nenhum';
  ui.repair.disabled = doubts.length === 0 || pinned;
  ui.undo.disabled = !history.canUndo;
  // Recomeçar volta ao que o modelo calculou: sem ele (tempos do acervo), não há para onde voltar.
  ui.restart.hidden = noModel;
  if (locked || (view.sel && view.sel.to >= count)) view.sel = null;
  tempoGrid.render({ measures, statuses, pulses: heardBeats(model), heard: !!model, showBeats: view.showBeats, locked, locks, selection: view.sel, waves: [playerWave(song())].filter(Boolean), key: `${doc.videoId}:${doc.current}` });
  renderSelection();
  const meters = new Set([timing.timeSignature, ...(timing.meterChanges ?? []).map((c) => c.timeSignature)]);
  panels.set('tempo', {
    done: locked,
    summary: `${count} compassos · ${[...meters].join(', ')}${bpm ? ` · ♩ ${Math.round(bpm)}` : ''}${doubts.length ? ` · ${doubts.length} em dúvida` : ''}`,
  });
}

/** O que cada botão da barra faz, para a linha de baixo dela (no foco ou com o mouse em cima). */
const SCOPE = {
  apply: (sel, last) => {
    const after = sel.to === last ? '' : ', os seguintes só deslocam';
    return sel.from === sel.to
      ? `♩ do ${measuresText(sel.from, sel.to)}: escreva ou use as setas (Shift: de 5 em 5); vale direto${after}.`
      : `Aplicar: ${measuresText(sel.from, sel.to)} com o ♩ escrito; os de antes não mudam${after}.`;
  },
  recalc: (sel, last) =>
    sel.to === last
      ? `Recalcular o trecho: a extensão ouve de novo do compasso ${sel.from + 1} ao fim; os de antes não mudam.`
      : `Recalcular o trecho: a extensão ouve de novo ${measuresText(sel.from, sel.to)}; os de antes não mudam, os seguintes acompanham o fim da seleção.`,
  lock: () => 'Cadeado (L): estes compassos ficam onde estão no vídeo. Uma mudança antes deles se encaixa no compasso vizinho.',
  meter: (sel) => `Fórmula a partir do compasso ${sel.from + 1}, até a próxima mudança; os compassos dali se reagrupam.`,
  free: () => 'Livre: sem andamento e sem metrônomo; contam só o início e o fim (fermata, cadência, breque).',
};

/** A barra dos compassos selecionados. */
function renderSelection(scope = null) {
  const { timing } = song();
  const sel = view.sel;
  ui.selBar.hidden = !sel || !timing;
  // Uma barra de cada vez, no mesmo lugar: a da seleção ou a da música toda.
  ui.toolbar.hidden = !ui.selBar.hidden || tempoDone() || !timing;
  if (ui.selBar.hidden) {
    ui.selScope.textContent = timing ? view.selNote : '';
    return;
  }
  const count = measuresOf(timing).filter((m) => m.index >= 0).length;
  const last = count - 1;
  const bpm = selectionBpm(timing, sel.from, sel.to);
  const listening = job !== null;
  const recalculating = job?.selection !== undefined;
  const free = sel.from <= sel.to && Array.from({ length: sel.to - sel.from + 1 }, (_, k) => sel.from + k).every((m) => timing.freeMeasures.includes(m));
  ui.selTitle.textContent = sel.from === sel.to ? `Compasso ${sel.from + 1}` : `Compassos ${sel.from + 1}–${sel.to + 1}`;
  ui.selNow.textContent = bpm ? `agora ♩ ${Math.round(bpm)}` : 'livre';
  ui.selToEnd.checked = sel.to === last && sel.from < last;
  ui.selToEnd.disabled = sel.from === last || listening;
  // Um compasso: o valor vale direto. Vários: só com Aplicar (ou Enter), que mexe em todos.
  const single = sel.from === sel.to;
  ui.selApply.hidden = single;
  // O número escrito para estes mesmos compassos fica até ser aplicado; outra seleção mostra o dela.
  const sameTarget = view.bpmFor?.from === sel.from && view.bpmFor?.to === sel.to;
  if (document.activeElement !== ui.selBpm && !(sameTarget && selStepper.dirty) && selStepper.set(bpm ? String(Math.round(bpm)) : '')) {
    view.bpmFor = { from: sel.from, to: sel.to };
  }
  // O modo vale para os compassos que o campo mostra (os de antes, se ainda há um número a aplicar).
  selStepper.auto = view.bpmFor?.from === view.bpmFor?.to;
  // Com cadeado na seleção, só o cadeado mexe nela.
  const { locks } = song();
  const pinned = lockedIn(locks, sel.from, sel.to) !== null;
  const allPinned = locks.includes(sel.from) && lockedIn(toggleLocks(locks, sel.from, sel.to), sel.from, sel.to) === null;
  selStepper.disabled = listening || pinned;
  for (const control of [ui.selApply, ui.selFree, selMeter]) control.disabled = listening || pinned;
  ui.selApply.disabled = listening || pinned || bpm === null;
  ui.selRecalcText.textContent = recalculating ? 'Cancelar' : 'Recalcular o trecho';
  ui.selRecalc.disabled = !recalculating && (listening || pinned || !bridge.connected);
  ui.selLock.setAttribute('aria-pressed', String(allPinned));
  const lockText = allPinned ? 'Travado: tirar o cadeado (L)' : 'Travar (L)';
  ui.selLock.setAttribute('aria-label', lockText);
  ui.selLock.title = lockText;
  ui.selLock.disabled = listening;
  ui.selRecalc.title = !bridge.connected ? 'Precisa da extensão ChoroBook Play' : recalculating ? 'Cancelar a escuta' : SCOPE.recalc(sel, last);
  selMeter.set(meterAt(timing, sel.from));
  ui.selFree.setAttribute('aria-pressed', String(free));
  const pinnedNote = pinned ? `Com cadeado: ${allPinned ? 'estes compassos não mudam' : 'parte destes compassos não muda'}. Tire o cadeado (L) para editar.` : '';
  ui.selScope.textContent = scope ? SCOPE[scope](sel, last) : view.selNote || pinnedNote;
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

/** Em Músicas do vídeo, o player mostra e toca o vídeo todo; nas etapas da música, só ela. */
const inVideo = () => view.area === 'video';

/** Abre o bloco `area` e recolhe o outro (o acordeão); o player segue o aberto. */
function setArea(area) {
  if (view.area === area) return;
  view.area = area;
  view.loop = null;
  view.loopOn = false;
  render();
}

/** O trecho que o player toca: a música em edição, ou o vídeo todo (em Trechos). */
function span() {
  const { range } = song();
  return inVideo() || !range ? { from: 0, to: videoDuration() } : range;
}

/**
 * A onda do som de uma música: a que a extensão manda ao calcular (completa, no rascunho, junto da
 * resposta do modelo) ou, numa correção, a publicada no acervo (leve, site/editor/waves.js).
 * Decodificada uma vez; sem cálculo nem onda publicada, não há onda. Na moderação, o arquivo baixado
 * leva só a transcrição: a onda já está no branch do envio.
 */
const decodedWaves = new WeakMap();
function waveOf(item) {
  // A do cálculo (completa) vale mais que a publicada no acervo (leve, numa correção).
  const encoded = item.model?.result?.wave ?? item.wave;
  if (!encoded) return null;
  if (!decodedWaves.has(encoded)) decodedWaves.set(encoded, decodeWave(encoded));
  return decodedWaves.get(encoded);
}

/** A onda do vídeo inteiro, ouvida antes de marcar as músicas (só no rascunho), ou null. */
function videoWave() {
  const encoded = doc.videoWave;
  if (!encoded) return null;
  if (!decodedWaves.has(encoded)) decodedWaves.set(encoded, decodeWave(encoded));
  return decodedWaves.get(encoded);
}

/** A onda que o player mostra da música: a dela ou, sem ela, a do vídeo inteiro. */
const playerWave = (item) => waveOf(item) ?? videoWave();

/** As ondas que vão com o envio: a leve de cada música (site/editor/waves.js), ou null. */
const sentWaves = () => doc.songs.map((item) => {
  const wave = waveOf(item);
  return wave ? encodeWave(lightWave(wave)) : null;
});

/** O loop que vale agora: o trecho marcado, se ainda cabe na escala do player. */
/**
 * A escala do player: em Músicas do vídeo, a visão geral (o vídeo todo, e o loop livre, até entre
 * músicas); nas etapas, só a música aberta, com a folga apagada nas pontas (`dim`).
 */
function playerScale() {
  return inVideo() ? { span: { from: 0, to: videoDuration() }, dim: null } : playerSpan({ range: song().range, duration: player.duration });
}

function shownLoop() {
  const { span: scale } = playerScale();
  return view.loop && loopFits(view.loop, scale) ? view.loop : null;
}

/** Marca o trecho na régua (ou apaga, com null) e liga a repetição; fora dele, o vídeo vai ao começo. */
function setLoop(loop) {
  view.loop = loop;
  view.loopOn = loop !== null;
  if (loop && !inLoop(currentTime(), loop)) player.seek(loop.from);
  renderPlayer();
}

/** O ↻: sem trecho, marca a parte que está tocando; com trecho, liga ou desliga a repetição. */
function toggleLoop() {
  const loop = shownLoop();
  if (loop && view.loopOn) {
    view.loopOn = false;
    renderPlayer();
    return;
  }
  const { timing, range } = song();
  const measures = timing ? measuresOf(timing).filter((m) => m.index >= 0) : [];
  setLoop(loop ?? partLoopAt(currentTime(), { parts: playerParts(), measures, range }));
}

/** O metrônomo segue a grade: só com o tempo calculado, nas etapas da música (não na visão geral). */
const metronomeReady = () => !inVideo() && !!song().timing;

function toggleMute() {
  player.setMuted(!player.muted);
  renderPlayer();
}

function renderPlayer() {
  const macro = inVideo();
  const { range, timing } = song();
  const { span: scale, dim } = playerScale();
  const parts = playerParts();
  const loop = shownLoop();
  // Antes de ouvir o vídeo (ou de escolher marcar sem ouvir), só o vídeo e o Ouvir o vídeo.
  ui.dock.hidden = !trechosReady();
  if (metronome.on && !metronomeReady()) metronome.toggle();
  playerBar.render({
    title: macro ? 'Vídeo todo' : null,
    songs: doc.songs.map((item, i) => ({ name: nameOf(i), range: item.range })),
    current: doc.current,
    span: scale,
    dim,
    loop: loop && { ...loop, label: loopName(loop, parts) },
    loopOn: view.loopOn && loop !== null,
    // Sem a grade, o metrônomo desliga (e o botão fica apagado até o cálculo do tempo).
    metronome: metronome.on,
    metronomeReady: metronomeReady(),
    muted: player.muted,
    rate: view.rate,
    parts,
    // Incremental (playerParts): a onda com a música calculada (ou o vídeo ouvido), as batidas com o
    // tempo concluído e as partes com as cifras concluídas. Na visão geral, a onda do vídeo e a de
    // cada música calculada, e as músicas no lugar das partes.
    waves: (macro ? [videoWave(), ...doc.songs.map(waveOf)] : [playerWave(song())]).filter(Boolean),
    marks: !macro && timing && tempoDone() ? gridOf(timing).beats : [],
    // O que o ↻ repete sem trecho marcado (toggleLoop).
    loopWhat: macro ? 'a música que está tocando' : parts.length ? 'a parte que está tocando' : timing ? `${FALLBACK_MEASURES} compassos a partir daqui` : 'a música',
  });
  tempoGrid.setLoop(loop, view.loopOn);
  // Em Músicas do vídeo, o loop vale no vídeo todo (não só dentro da escala do player).
  songTrack.setLoop(view.loop, view.loopOn);
}

/** As partes da música de agora, em segundos, para a trilha do player (nenhuma sem cifra ou tempo). */
/**
 * As partes da música aberta, em segundos, para o player. O player é incremental: cada camada aparece
 * quando o dado dela está confirmado (a etapa concluída); enquanto ele é editado, quem mostra é o
 * painel da etapa. As partes, então, só com as cifras concluídas.
 */
function playerParts() {
  // Na visão geral (Músicas do vídeo), as faixas são as músicas.
  if (inVideo()) return doc.songs.flatMap((item, i) => (item.range ? [{ label: String(i + 1), name: nameOf(i), song: true, from: item.range.from, to: item.range.to }] : []));
  const { timing, cifra } = song();
  if (!timing || !cifra || !cifraDone()) return [];
  const measures = measuresOf(timing).filter((m) => m.index >= 0);
  const count = measures.length;
  return partsOf(cifra, count)
    .filter((part) => part.start < count)
    .map(({ label, name, start, end }) => ({ label, name, from: measures[start].start, to: measures[Math.min(end, count) - 1].end }));
}

// ---------------------------------------------------------------------------
// A cada quadro

/**
 * A ponte avisa a posição a cada 50 ms com o vídeo tocando. Sem aviso por mais que isto, com o vídeo
 * tocando, ela caiu (a extensão foi atualizada ou recarregada com o editor aberto).
 */
const BRIDGE_SILENCE_MS = 1500;
/** Quando a aba voltou a aparecer: em segundo plano, a ponte para de avisar sem ter caído. */
let visibleSince = performance.now();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) visibleSince = performance.now();
});
let bridgeLost = false;

/**
 * Com uma escuta em andamento, a ponte pode ficar calada por segundos sem ter caído: no fim, a
 * extensão prepara o som ouvido (o espectrograma) no próprio player, que trava enquanto isso, e o
 * aviso de pausa do player chega só depois. Numa música longa, isso passa de BRIDGE_SILENCE_MS.
 */
const LISTEN_SILENCE_MS = 60000;

/** A ponte parou de avisar com o vídeo tocando: volta para o player e avisa que a conexão caiu. */
function checkBridge(now) {
  if (!bridgeTime || now - visibleSince < BRIDGE_SILENCE_MS) return;
  if (now - bridgeTime.at < (bridge.listening ? LISTEN_SILENCE_MS : BRIDGE_SILENCE_MS)) return;
  if (bridgeTime.paused && !player.playing) return;
  bridgeTime = null;
  bridgeLost = true;
  bridge.reset();
  renderExt(true);
}

/** Posição atual do vídeo: a da ponte, interpolada entre avisos; senão, a do player, também interpolada. */
function currentTime() {
  checkBridge(performance.now());
  if (!bridgeTime) return player.position();
  const { time, paused, rate, at } = bridgeTime;
  const estimate = paused ? time : time + ((performance.now() - at) / 1000) * rate;
  // Com um pulo pendente, a ponte ainda fala do ponto antigo: vale onde foi pedido (o player já foi
  // para lá). Senão, logo depois de marcar um loop longe da agulha, ela parecia ter saído dele e a
  // repetição desligava.
  return player.awaitingSeek(estimate) ? player.position() : estimate;
}

/** Tocando de verdade (não durante a escuta, quando o vídeo corre a 2x sem som). */
function isPlaying() {
  return bridgeTime ? !bridgeTime.paused && !bridgeTime.listening : player.playing;
}

function whereText(time) {
  const clock = formatClock(time, 1);
  if (inVideo()) {
    const index = songIndexAt(doc.songs, time);
    return `${clock} · ${index < 0 ? 'entre músicas' : `em ${nameOf(index)}`}`;
  }
  const { range, timing } = song();
  if (!timing) return range ? clock : 'Marque a música em Trechos do vídeo';
  const measure = measureAt(timing, time);
  if (measure === null) return clock;
  return `${clock} · ${measure < 0 ? 'anacruse' : `compasso ${measure + 1}`}`;
}

/**
 * Repetindo um trecho: no fim dele, volta ao começo; levado para fora, para de repetir (o trecho fica
 * marcado). Sem repetir, o player para no fim da música (em Trechos, toca o vídeo todo).
 */
function holdInSong(time, playing) {
  if (!playing || job) return;
  const loop = view.loopOn ? shownLoop() : null;
  if (loop) {
    const step = loopStep(time, loop);
    if (step === 'wrap') player.seek(loop.from);
    if (step !== 'leave') return;
    view.loopOn = false;
    renderPlayer();
  }
  const { range } = song();
  if (inVideo() || !range || time < range.to) return;
  player.pause();
}

function frame() {
  if (doc) {
    const playing = isPlaying();
    const time = needleClock.read(currentTime(), { playing, rate: bridgeTime?.rate ?? player.rate });
    songTrack.follow(time, playing);
    tempoGrid.follow(time, playing);
    playerBar.follow({ time, playing, where: whereText(time), badge: panels.current === 'cifras' ? cview.nowChord : null });
    holdInSong(time, playing);
    const { timing } = song();
    if (timing) {
      const grid = gridOf(timing);
      if (metronomeReady()) metronome.tick({ time, rate: bridgeTime?.rate ?? player.rate, playing, beats: grid.beats, kindOf: (i) => beatKind(i, grid) });
      if (song().cifra) followCifra(time, playing, grid);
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
  const time = currentTime();
  const loop = view.loopOn ? shownLoop() : null;
  // Parado no fim do trecho que repete, ou fora da música, começa do início.
  if (loop) {
    if (time >= loop.to - 0.2 && time < loop.to + 0.75) player.seek(loop.from);
  } else {
    const { from, to } = span();
    if (time < from || time >= to - 0.2) player.seek(from);
  }
  player.play();
}

// ---------------------------------------------------------------------------
// Painel 1: as músicas no vídeo e o cálculo

// A música nova nasce onde está a agulha (newSongRange): a pessoa põe a agulha no começo dela.
ui.videoAdd.addEventListener('click', () => addSong(newSongRange(doc.songs, videoDuration(), currentTime())));
ui.confirmAll.addEventListener('click', () => confirmSongs(doc.songs.map((_, i) => i)));
ui.rTitle.addEventListener('change', () => updateSong({ title: ui.rTitle.value.trim() }));




/** Quanto uma espera leva, em palavras: "42 s", "2 min", "2 min 30 s" (não "0:42", que parece hora). */
function waitText(seconds) {
  const total = Math.max(5, Math.round(seconds / 5) * 5);
  if (total < 60) return `${total} s`;
  const min = Math.floor(total / 60);
  const sec = Math.round((total % 60) / 10) * 10;
  return sec ? `${min} min ${sec} s` : `${min} min`;
}

/**
 * Pede à ponte para ouvir `span` para a música `index` (e, ao recalcular, os compassos `selection`).
 * `say` mostra o andamento e os erros. Devolve o resultado da ponte, ou null.
 */
async function listenTo(span, index, say, selection = undefined, { waveOnly = false } = {}) {
  cancelRequested = false;
  const what = selection ? `${measuresText(selection.from, selection.to)} de ${nameOf(index)}` : nameOf(index);
  // Cada espera diz o que a extensão faz e para quê: a onda do vídeo todo (o primeiro passo) não é
  // o cálculo do tempo de uma música, e a pessoa não deve achar que é a mesma escuta de novo.
  const length = span.to - span.from;
  const wait = waitText(length / 2);
  busy.show(waveOnly ? 'Ouvindo o vídeo inteiro' : selection ? `Ouvindo de novo: ${what}` : `Calculando o tempo de ${what}`, {
    wave: waveOnly,
    // Só a onda é a extensão medindo o som; o tempo (e o ouvir de novo) é o modelo.
    ai: !waveOnly,
    note: waveOnly
      ? `Só para desenhar a onda do vídeo: as pausas entre as músicas aparecem nela, e fica fácil marcar cada uma. A extensão ouve em velocidade dobrada e sem som; leva uns ${wait}, e o editor fica esperando.`
      : selection
        ? `A extensão ouve de novo só estes compassos (${formatClock(span.from)}–${formatClock(span.to)}) para refazer as batidas deles; o resto da música fica como está. Leva uns ${wait}.`
        : `Agora é o tempo desta música: a extensão ouve só o trecho dela (${formatClock(span.from)}–${formatClock(span.to)}), em velocidade dobrada e sem som, procurando cada batida; depois acha o andamento, os compassos e a anacruse. Leva uns ${wait}.`,
  });
  const tell = (text) => {
    busy.say(text);
    say(text);
  };
  const progress = (value) => busy.progress(value);
  let parts = [];
  let stalled = null;
  try {
    tell('Preparando o vídeo…');
    // O clique libera o som; o player precisa ter tocado no trecho para a extensão ouvir.
    const ready = await player.cue(Math.max(0, span.from - 1));
    if (cancelRequested) {
      say('Cancelado.');
      return null;
    }
    if (!ready) {
      say('O vídeo não tocou no começo do trecho. Dê play nele uma vez e tente de novo.');
      return null;
    }
    const onWavePart = (part) => {
      parts = [...parts, decodeWave(part)];
      busy.wave(parts, span.to);
    };
    // Ouviu tudo: a barra vira espera e o texto diz o que vem (o modelo leva uns segundos).
    const processing = () => {
      progress(null);
      tell(waveOnly ? 'Ouviu tudo. Desenhando a onda…' : 'Ouviu tudo. Calculando o andamento e os compassos…');
    };
    const { id, promise } = bridge.listen(span.from, span.to, (heard) => {
      clearTimeout(stalled);
      if (heard >= 1) {
        processing();
        return;
      }
      progress(heard);
      // O andamento dentro do que se ouve (o trecho da música, não o vídeo todo).
      const step = waveOnly ? 'Ouvindo o vídeo' : 'Procurando as batidas';
      tell(`${step}: ${Math.round(heard * 100)}% (${formatClock(heard * length)} de ${formatClock(length)})`);
      // Perto do fim, avisos que param querem dizer que a escuta acabou e a extensão já calcula (a
      // extensão de antes do protocolo novo não manda o 100%): sem isso, os números ficam parados.
      if (heard >= STALL_FROM) stalled = setTimeout(processing, STALL_MS);
    }, { waveOnly, onWavePart });
    job = { id, index, selection, waveOnly };
    progress(0);
    tell('Ouvindo…');
    render();
    return await promise;
  } catch (error) {
    say(error instanceof BridgeError ? error.message : String(error));
    return null;
  } finally {
    clearTimeout(stalled);
    job = null;
    busy.hide();
    render();
  }
}

/** A partir de quanto da escuta (0 a 1), avisos parados por STALL_MS ms querem dizer que ela acabou. */
const STALL_FROM = 0.85;
const STALL_MS = 1500;

/** Onde fica guardado que a pessoa já leu o aviso sobre o som (a loja pede o aviso na própria tela). */
const SOUND_KEY = 'chorobook-editor:aviso-do-som';

/** Na primeira vez, explica o que acontece com o som do vídeo e só segue se a pessoa aceitar. */
async function soundAccepted() {
  if (localStorage.getItem(SOUND_KEY) === '1') return true;
  const ok = await ask.confirm(
    'Para encontrar os tempos, a extensão ouve o trecho do vídeo: ele toca acelerado e sem som, e o áudio é analisado só neste computador. Nada é gravado em arquivo nem enviado a ninguém; ficam guardados só os tempos encontrados.',
    'Entendi, calcular',
  );
  if (ok) localStorage.setItem(SOUND_KEY, '1');
  return ok;
}

/**
 * O Calcular vai até este tanto por música (s): mais que isso pesa no rascunho e no acervo (a onda e o
 * que o modelo ouviu crescem com a duração). A onda do vídeo inteiro (Ouvir o vídeo) não tem limite.
 */
const MAX_COMPUTE_SECONDS = 15 * 60;

ui.compute.addEventListener('click', async () => {
  const index = doc.current;
  const { range, timing, timeSignature } = song();
  if (range && range.to - range.from > MAX_COMPUTE_SECONDS) {
    ui.calcResult.textContent = `O trecho tem ${formatClock(range.to - range.from)}: o Calcular vai até ${MAX_COMPUTE_SECONDS / 60} minutos por música, para não pesar no rascunho nem no acervo. Reabra os trechos e encurte este (um show inteiro vira uma música por trecho).`;
    return;
  }
  const unlocks = song().locks.length > 0 ? ' Os cadeados dos compassos saem.' : '';
  if (!(await soundAccepted())) return;
  if (timing && !(await ask.confirm(`Os tempos atuais serão substituídos pelos calculados.${unlocks}`, 'Calcular toda a música'))) return;
  // Ainda no clique: o som do metrônomo, que liga sozinho quando o cálculo termina.
  metronome.prime();
  ui.compute.disabled = true;
  const result = await listenTo(range, index, (text) => {
    ui.calcResult.textContent = text;
  });
  if (!result) return;
  const placed = placeAndRepair(newModel(result), timeSignature);
  const seconds = (result.millis / 1000).toFixed(1).replace('.', ',');
  const fixed = placed.changed > 0 ? `, ${placed.changed} trechos corrigidos` : '';
  ui.calcResult.textContent = '';
  // Para conferir de ouvido: o metrônomo liga no player (desligado pela pessoa, fica assim até o
  // próximo cálculo).
  const metro = index === doc.current && !metronome.on;
  change({ ...placed, locks: [] }, `${nameOf(index)}: ${placed.timing.beats.length} tempos calculados em ${seconds} s${fixed}.${metro ? ' Metrônomo ligado: dê play e confira se os cliques batem com a música.' : ''}`, index);
  if (metro && metronomeReady()) {
    metronome.toggle();
    renderPlayer();
  }
});


// A onda do vídeo inteiro, antes de marcar as músicas: ouvida só para isso (sem os tempos), ela
// aparece na régua de Trechos e sugere as músicas pelos silêncios (silence.js).

/**
 * A sugestão das músicas pelos silêncios, escondida por enquanto: ainda erra demais (precisa
 * melhorar). O código fica; para religar, é só voltar para true.
 */
const SUGGEST_BY_SILENCE = false;

/** As músicas sugeridas pelos silêncios da onda do vídeo (guardadas por onda), ou []. */
const suggested = new WeakMap();
function suggestions() {
  if (!SUGGEST_BY_SILENCE) return [];
  const wave = videoWave();
  if (!wave || videoDuration() <= 0) return [];
  if (!suggested.has(wave)) suggested.set(wave, suggestRanges(wave, videoDuration()));
  return suggested.get(wave);
}

/** As sugestões já são as músicas marcadas (a menos de meio segundo em cada ponta). */
const sameAsSongs = (ranges) =>
  ranges.length === doc.songs.length && ranges.every((range, i) => {
    const mine = doc.songs[i].range;
    return mine && Math.abs(mine.from - range.from) < 0.5 && Math.abs(mine.to - range.to) < 0.5;
  });

/**
 * A linha embaixo da faixa: ouvir o vídeo (sem onda ainda), o andamento da escuta (com Cancelar) ou
 * usar as músicas sugeridas. Num vídeo novo (a música ainda é o vídeo todo), ouvir é a ação principal.
 */
function renderVideoWave() {
  const open = !job && videoDuration() > 0;
  // Ainda falta a onda: nem ouvida, nem dispensada (Marcar sem ouvir), nem a música começada.
  const lead = open && !trechosReady();
  // As sugestões trocam todas as músicas: só antes de calcular ou confirmar alguma.
  const ranges = open && doc.videoWave && doc.songs.every((item) => !item.timing && !isConfirmed(item)) ? suggestions() : [];
  const offer = ranges.length > 0 && !sameAsSongs(ranges);
  ui.vwaveRow.hidden = !lead && !offer;
  ui.vwaveRow.classList.toggle('vwave-row--lead', lead);
  ui.listenWave.hidden = !lead;
  ui.listenWave.disabled = !bridge.canWave;
  ui.skipWave.hidden = !lead;
  ui.suggestSongs.hidden = !offer;
  if (lead) {
    const wait = waitText(videoDuration() / 2);
    ui.vwaveNote.textContent = !bridge.connected
      ? 'Para ouvir o vídeo, instale a extensão ChoroBook Play; ou marque as músicas sem ouvir.'
      : !bridge.canWave
        ? 'Para ouvir o vídeo inteiro, atualize a extensão do ChoroBook; ou marque as músicas sem ouvir.'
        : `Comece ouvindo o vídeo inteiro: a onda mostra onde estão as músicas. Leva uns ${wait} (metade da duração, acelerado e sem som), e o editor fica esperando até acabar.`;
  } else if (offer) {
    ui.vwaveNote.textContent = `Pelos silêncios, a onda sugere ${ranges.length === 1 ? '1 música' : `${ranges.length} músicas`}: ${ranges.map((r) => `${formatClock(r.from)}–${formatClock(r.to)}`).join(', ')}.`;
  }
}

ui.listenWave.addEventListener('click', async () => {
  if (!(await soundAccepted())) return;
  const duration = videoDuration();
  const result = await listenTo({ from: 0, to: duration }, doc.current, (text) => {
    ui.vwaveNote.textContent = text;
  }, undefined, { waveOnly: true });
  if (!result?.wave) return;
  doc = { ...doc, videoWave: encodeWave(lightWave(decodeWave(result.wave))) };
  save('Vídeo ouvido: a onda aparece na régua. Marque, ajuste e nomeie as músicas.');
});

// Sem a extensão (ou sem querer esperar): a régua aparece sem a onda, e as músicas se marcam ali.
ui.skipWave.addEventListener('click', () => {
  doc = { ...doc, noWave: true };
  save('Marque as músicas na régua: arraste no vazio para marcar uma.');
});

ui.suggestSongs.addEventListener('click', () => {
  const ranges = suggestions();
  if (!ranges.length || doc.songs.some(isConfirmed)) return;
  history.push({ songs: doc.songs, current: doc.current });
  // Os nomes e créditos já digitados ficam, na ordem; os trechos são os sugeridos.
  doc = { ...doc, current: 0, songs: ranges.map((range, i) => ({ ...(doc.songs[i] ?? blankSong()), range })) };
  view.sel = null;
  view.selNote = '';
  resetCifraView();
  save(`${ranges.length === 1 ? '1 música marcada' : `${ranges.length} músicas marcadas`} pelos silêncios: ajuste as pontas na régua (Ctrl+Z desfaz).`);
});

/** O que se perde ao trocar o rascunho, em palavras ('trechos, tempos e cifras'), ou '' se não há nada. */
function draftWork(songs) {
  const kinds = [
    ['trechos', (item) => item.range],
    ['títulos', (item) => item.title || item.performers?.length || item.key],
    ['tempos', (item) => item.timing],
    ['cifras', (item) => item.cifra?.chords.length],
  ].filter(([, has]) => songs.some(has)).map(([name]) => name);
  return kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} e ${kinds.at(-1)}` : kinds.join('');
}

/** Troca as músicas do rascunho pelas do acervo, com os tempos de cada uma. */
/** Troca o rascunho pela versão publicada (perguntando antes, se houver trabalho que se perderia). */
async function importFromAcervo() {
  const lost = draftWork(doc.songs);
  const question = isCorrection(doc)
    ? ['O rascunho volta a ser a versão publicada no acervo: as suas mudanças saem, e o Desfazer não volta.', 'Voltar à versão publicada']
    : [`O rascunho será trocado pela versão do acervo: ${lost} saem, e o Desfazer não volta.`, 'Trazer do acervo'];
  if (lost && !(await ask.confirm(...question))) return;
  try {
    const document = await loadFromAcervo(doc.videoId);
    const waves = await loadWaves(doc.videoId, document.songs.length);
    const { songs, transcriber, revisers, version } = document;
    history.clear();
    // O autor da transcrição fica; quem estava no rascunho passa a quem corrige (se não for o próprio autor).
    const mine = doc.reviser || (doc.transcriber !== transcriber ? doc.transcriber : '');
    doc = {
      ...doc,
      transcriber: transcriber || doc.transcriber,
      revisers,
      reviser: transcriber ? mine : doc.reviser,
      acervoVersion: version,
      current: 0,
      // As etapas vêm concluídas: só reabre uma etapa quem for mexer em tempo ou cifra.
      songs: songsFromDocument(document, { keepCompleted: true, waves }).map((item) => ({ ...blankSong(), ...item, confirmed: true })),
    };
    view.area = 'song';
    save(songs.length > 1 ? `${songs.length} músicas trazidas do acervo.` : 'Tempos trazidos do acervo.');
    openCurrentStep();
  } catch (error) {
    ui.result.textContent = `Não foi possível trazer do acervo: ${error.message}`;
  }
}
ui.importButton.addEventListener('click', importFromAcervo);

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
ui.startHere.addEventListener('click', async () => {
  // A agulha de quando se clicou: o vídeo pode andar enquanto a pergunta está aberta.
  const time = currentTime();
  const at = formatClock(time, 2);
  const warning = `O compasso 1 passa a começar em ${at}, onde está a agulha, e todos os compassos se deslocam junto.${song().cifra?.chords.length ? ' Os acordes ficam presos aos compassos e se deslocam também.' : ''} Dá para desfazer com Ctrl+Z.`;
  if (!(await ask.confirm(warning, 'Começar na agulha'))) return;
  change(onSong(startAt, time), `O compasso 1 começa na agulha (${at}).`);
});

ui.repair.addEventListener('click', () => {
  const { timing, model } = song();
  const next = repairDoubtful(timing, model);
  change(next, next.changed > 0 ? `${next.changed} trechos refeitos.` : 'Nada mudou: o cálculo não achou um jeito melhor.');
});

ui.undo.addEventListener('click', undo);
/** Escrevendo num campo: as teclas são do campo, não atalhos. */
const isTyping = (target) => target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;

document.addEventListener('keydown', (event) => {
  if (isTyping(event.target) || !doc || menu.open || busy.open) return;
  // Espaço: play e pausa em qualquer lugar (num botão em foco também, no lugar de apertá-lo).
  if (event.code === 'Space' && !event.ctrlKey && !event.metaKey && !event.altKey && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    if (!event.repeat) togglePlay();
    return;
  }
  // M: tira ou devolve o som do vídeo, como no YouTube.
  if (event.key.toLowerCase() === 'm' && !event.ctrlKey && !event.metaKey && !event.altKey && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    toggleMute();
    return;
  }
  // Com compassos selecionados, as setas andam com a seleção (selectionkeys.js); sem, ficam com o player.
  if (event.key.startsWith('Arrow') && !inVideo() && !document.querySelector('dialog[open]')) {
    const actions = panels.current === 'tempo' ? tempoKeys(event) : panels.current === 'cifras' ? cifraKeys(event) : null;
    if (actions?.selection && selectionKey(event, actions)) return;
  }
  // Shift+← e Shift+→: a agulha anda um passo pequeno, que acompanha o zoom da grade de tempo.
  const fine = (event.key === 'ArrowLeft' || event.key === 'ArrowRight') && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
  if (fine && !event.target.closest?.('input, textarea, [role="slider"]') && !document.querySelector('dialog[open]') && song()?.timing) {
    event.preventDefault();
    player.seek(Math.max(0, currentTime() + (event.key === 'ArrowLeft' ? -1 : 1) * tempoGrid.fineStep));
    return;
  }
  // ← e →: 5 s para trás e para a frente, como no YouTube (a trilha do player, em foco, já trata).
  const arrow = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
  if (arrow && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !event.target.closest?.('[role="slider"]') && !document.querySelector('dialog[open]')) {
    playerBar.key(event);
    return;
  }
  // Em Músicas do vídeo, Delete (ou Backspace) apaga o trecho da música aberta, como o Remover.
  if (inVideo() && (event.key === 'Delete' || event.key === 'Backspace') && !event.ctrlKey && !event.metaKey && !event.altKey && trechosReady() && job === null) {
    event.preventDefault();
    if (isConfirmed()) ui.result.textContent = `${nameOf(doc.current)} está confirmada: clique em Ajustar para poder apagá-la.`;
    else if (doc.songs.length < 2) ui.result.textContent = 'É a única música do vídeo: ajuste o trecho dela na régua.';
    else removeSong();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    undo();
    return;
  }
  // As teclas da seleção vão para a etapa aberta (selectionkeys.js), cada uma com as ações dela.
  if (inVideo()) return;
  if (panels.current === 'tempo') selectionKey(event, tempoKeys(event));
  else if (panels.current === 'cifras') selectionKey(event, cifraKeys(event));
});

/** O que as teclas da seleção fazem no Tempo (nada com o tempo concluído). */
function tempoKeys() {
  if (tempoDone() || !song().timing) return { selection: null };
  return {
    selection: view.sel,
    clear: clearSelection,
    // Sempre responde: apaga, ou diz por que não dá (no meio da música, com travados, ouvindo).
    remove: () => {
      const blocked = deleteBlock();
      if (blocked) editSelection({ error: blocked });
      else deleteSelection();
    },
    edit: (index) => tempoGrid.startEdit(index),
    // Digitar um número com um compasso selecionado já escreve o andamento dele.
    typeable: (key) => /^\d$/.test(key),
    type: (index, key) => tempoGrid.startEdit(index, key),
    moveX: (delta, extend) => tempoGrid.picker.step(delta, extend),
    lock: toggleLock,
  };
}

/** O que as teclas da seleção fazem nas Cifras (com a cifra aberta para editar). */
function cifraKeys(event) {
  if (!song().cifra || cifraDone()) return { selection: null };
  if (cview.view.mode === 'reading') return readingKeys();
  // Enter num compasso da faixa já é tratado por ela.
  const onBar = event.target instanceof Element && event.target.closest('.cby-m');
  // O campo abre na visão em foco (a grade ou a linear); fora delas, na que estiver à vista.
  const where = event.target.closest?.('#c-grid') ? 'grid' : event.target.closest?.('#chord-strip') ? 'played' : null;
  return {
    selection: cview.sel,
    clearable: cview.part !== null,
    // Com uma parte escolhida pela etiqueta, o Delete remove a parte (e não apaga os acordes dela).
    removable: cview.part !== null,
    clear: clearCifraSelection,
    remove: cview.part !== null ? removeSelectedPart : clearCifraMeasures,
    edit: onBar && event.key === 'Enter' ? null : (index) => startEditing(index, null, where),
    // Digitar com um compasso selecionado já escreve nele, no lugar do que havia (como numa planilha).
    typeable: (key) => key !== ' ',
    type: (index, key) => startEditing(index, null, where, key),
    moveX: (delta, extend) => cifraPicker().step(delta, extend),
    moveY: (dir, extend) => {
      if (cifraPicker() === measureGrid.picker) measureGrid.picker.moveTo(measureGrid.neighbor(measureGrid.picker.cursorIndex(), dir), extend);
    },
    copy: () => copySelection(),
    cut: () => copySelection(true),
    paste: pasteSelection,
  };
}

/** O seletor das setas nas Cifras: o da grade, se ela está à vista (↑ e ↓ trocam de linha), ou o da linear. */
const cifraPicker = () => (cview.view.grid && !ui.cGrid.hidden ? measureGrid.picker : chordStrip.picker);

// ---------------------------------------------------------------------------
// Painel 2: os compassos selecionados

/**
 * Uma operação de selection.js nos tempos da música em edição: os tempos novos entram no histórico
 * (o modelo fica, sem as estimativas antigas), null não muda nada e { error } só avisa.
 */
function editSelection(result, note, index = doc.current, heardModel = undefined) {
  if (!result) return;
  if (result.error) {
    view.selNote = `${result.error} Nada mudou.`;
    renderSelection();
    return;
  }
  const { range } = doc.songs[index];
  const model = heardModel === undefined ? doc.songs[index].model : heardModel;
  // Esticar para a esquerda (presa a um travado) pode fazer a música começar antes do trecho.
  const from = Math.floor(result.beats[0] * 10) / 10;
  const earlier = range && from < range.from;
  if (earlier && !fitsBetween(doc.songs, index, { ...range, from }, videoDuration())) {
    editSelection({ error: 'Não cabe: a música passaria a começar dentro da música anterior ou antes do vídeo.' }, note, index);
    return;
  }
  view.selNote = earlier ? `${note} A música agora começa em ${formatClock(from, 1)}.` : note;
  change({ timing: result, model: model && { ...model, estimated: [] }, range: earlier ? { ...range, from } : null }, '', index);
}

const selected = () => ({ ...view.sel, timing: song().timing });
/** O índice do último compasso dos tempos dados (da música em edição, por padrão). */
const lastMeasure = (timing = song().timing) => measuresOf(timing).filter((m) => m.index >= 0).length - 1;

/** O andamento escrito (texto do campo) nos compassos `target` ({ from, to }). */
function applyBpm(text, target) {
  const { timing } = song();
  if (!target || !timing || tempoDone()) return;
  const bpm = Number(String(text).replace(',', '.'));
  const { from, to } = target;
  editSelection(keepLocks(timing, withTempo(timing, from, to, bpm), song().locks, target), `${measuresText(from, to)} agora a ♩ ${Math.round(bpm)}.`);
}

/**
 * A borda de um compasso puxada na grade de tempo (stretch.js): empurra (o compasso estica ou encolhe
 * e os outros andam) ou, com Alt, aperta o vizinho. Durante o arraste devolve a prévia e o andamento;
 * ao soltar, aplica (e seleciona o compasso puxado, para a barra mostrar o resultado).
 */
function pullBorder({ measure, side, border, time, squeeze, done }) {
  const { timing, locks } = song();
  if (!timing || tempoDone()) return null;
  const all = measuresOf(timing);
  const before = all.find((m) => m.index === measure);
  if (!before) return null;
  // A primeira e a última borda não têm os dois vizinhos: sempre esticam.
  const count = all.filter((m) => m.index >= 0).length;
  squeeze = squeeze && border > 0 && border < count;
  const result = squeeze
    ? moveBorder(timing, border, time, locks)
    : stretchMeasure(timing, measure, side === 'end' ? time - before.start : before.end - time, side, locks);
  if (done) {
    if (!result) return null;
    const changed = squeeze ? `${measuresText(border - 1, border)} apertados` : `${measuresText(measure, measure)} esticado`;
    // A seleção não muda: ela é só dos cliques nas células.
    editSelection(result, `${changed}.`);
    return null;
  }
  if (!result) return { measures: null };
  if (result.error) return { error: result.error };
  const after = measuresOf(result);
  const bpm = (index) => {
    const m = after.find((x) => x.index === index);
    return m?.free ? 'livre' : `♩ ${Math.round(m?.rawBpm ?? 0)}`;
  };
  const tip = squeeze ? `${border}: ${bpm(border - 1)} · ${border + 1}: ${bpm(border)}` : `${measure + 1}: ${bpm(measure)}`;
  return { measures: after, tip };
}

/** Um compasso depois do último, sem ouvir de novo; estica o fim da música se ele passar. */
function addMeasureAtEnd() {
  const { timing, range } = song();
  if (!timing || tempoDone() || job !== null) return;
  // O aviso sai na barra da seleção: o último compasso fica selecionado.
  const refuse = (text) => {
    const last = lastMeasure();
    select({ from: last, to: last });
    editSelection({ error: text });
  };
  const result = withMeasuresAtEnd(timing);
  if (result.error) {
    refuse(result.error);
    return;
  }
  // O fim da música vai até onde o compasso novo termina, arredondado para cima em décimos.
  const to = Math.max(range.to, Math.ceil(result.end * 10) / 10);
  if (to > range.to && !fitsBetween(doc.songs, doc.current, { ...range, to }, videoDuration())) {
    refuse('Não cabe mais um compasso: o vídeo acaba ou começa a próxima música logo depois.');
    return;
  }
  const added = lastMeasure(result.timing);
  const longer = to > range.to;
  view.sel = { from: added, to: added };
  view.selNote = `Compasso ${added + 1} acrescentado no fim.${longer ? ` A música agora termina em ${formatClock(to, 1)}.` : ''}`;
  const { model } = song();
  change({ timing: result.timing, model: model && { ...model, estimated: [] }, range: longer ? { ...range, to } : null });
}

/** Se a seleção encosta numa ponta da música só (no começo ou no fim, não nas duas). */
const atEdge = ({ from, to }) => (from === 0) !== (to === lastMeasure());
/** Por que a seleção não pode ser apagada agora, ou null: só nas pontas, sem travados nela, e não enquanto a extensão ouve. */
const deleteBlock = () => {
  if (job !== null) return 'Espere a extensão terminar de ouvir.';
  if (!atEdge(view.sel)) return 'Só no começo ou no fim da música: no meio o som continua.';
  return locksWithout(song().locks, view.sel.from, view.sel.to).error ?? null;
};
const canDelete = () => deleteBlock() === null;

/** Põe ou tira o cadeado dos compassos selecionados (L). */
function toggleLock() {
  const { timing, model, locks } = song();
  if (!view.sel || !timing || tempoDone() || job !== null) return;
  const { from, to } = view.sel;
  const next = toggleLocks(locks, from, to);
  const on = next.length > locks.length;
  view.selNote = on ? `Cadeado em ${measuresText(from, to)}: ficam onde estão; mudanças antes se encaixam no compasso vizinho.` : `Cadeado tirado de ${measuresText(from, to)}.`;
  change({ timing, model, locks: next });
}

/**
 * Um compasso antes do compasso 1, sem ouvir de novo: todos passam a contar de 2 (a cifra e os
 * cadeados andam junto), e o começo da música recua se ele passar.
 */
function addMeasureAtStart() {
  const { timing, range, model, cifra, locks } = song();
  if (!timing || tempoDone() || job !== null) return;
  const refuse = (text) => {
    select({ from: 0, to: 0 });
    editSelection({ error: text });
  };
  const result = withMeasureAtStart(timing);
  if (result.error) {
    refuse(result.error);
    return;
  }
  // O começo da música vem até onde o compasso novo começa, arredondado para baixo em décimos.
  const from = Math.min(range.from, Math.floor(result.start * 10) / 10);
  const earlier = from < range.from;
  if (earlier && !fitsBetween(doc.songs, doc.current, { ...range, from }, videoDuration())) {
    refuse('Não cabe mais um compasso: o vídeo começa ou termina a música anterior logo antes.');
    return;
  }
  const pickup = timing.pickupBeats > 0 ? ' A anacruse entrou nele.' : '';
  view.sel = { from: 0, to: 0 };
  view.selNote = `Compasso 1 acrescentado no início; os outros passam a contar de 2.${pickup}${earlier ? ` A música agora começa em ${formatClock(from, 1)}.` : ''}`;
  change({
    timing: result.timing,
    model: model && { ...model, estimated: [] },
    locks: locks.map((m) => m + 1),
    range: earlier ? { ...range, from } : null,
    ...(cifra && { cifra: cifraWithMeasureAtStart(cifra) }),
  });
}

async function deleteSelection() {
  const { from, to, timing } = selected();
  const { model, cifra, locks } = song();
  const result = withoutSelection(timing, from, to);
  const kept = locksWithout(locks, from, to);
  if (result.error || kept.error) {
    editSelection(result.error ? result : kept);
    return;
  }
  // Os acordes dos compassos apagados saem; os seguintes recuam junto com a grade.
  const lost = cifra?.chords.filter((c) => c.measure >= from && c.measure <= to).length ?? 0;
  if (lost > 0) {
    const what = from === to ? `O compasso ${from + 1} tem acordes` : `Os compassos ${from + 1} a ${to + 1} têm acordes`;
    const after = from === 0 ? ' Os acordes seguintes recuam junto com os compassos.' : '';
    if (!(await ask.confirm(`${what} na cifra (${lost}). Eles saem junto.${after} Dá para desfazer com Ctrl+Z.`, from === to ? 'Apagar o compasso' : 'Apagar os compassos'))) return;
  }
  view.sel = null;
  view.selNote = `${measuresText(from, to)}: os tempos saíram da grade.`;
  change({ timing: result, model: model && { ...model, estimated: [] }, locks: kept.locks, ...(cifra && { cifra: withoutMeasures(cifra, from, to) }) });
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
  const span = listenSpan(timing, from, to, range);
  const result = await listenTo(span, index, say, { from, to });
  if (!result) return;
  // Os tempos de agora (a música pode ter mudado durante a escuta).
  const now = doc.songs[index].timing;
  const done = to === measuresOf(timing).filter((m) => m.index >= 0).length - 1 ? `do compasso ${from + 1} ao fim` : measuresText(from, to);
  const heard = relistened(now, from, to, newModel(result).beats);
  editSelection(keepLocks(now, heard, doc.songs[index].locks, { from, to }), `Ouvido de novo: ${done}.`, index, withReheard(doc.songs[index].model, span, result));
}

ui.selClear.addEventListener('click', clearSelection);
ui.selToEnd.addEventListener('change', () => select(toEnd(song().timing, view.sel)));
ui.selApply.addEventListener('click', () => selStepper.commit());
ui.selRecalc.addEventListener('click', recalcSelection);

ui.selLock.addEventListener('click', toggleLock);
ui.selFree.addEventListener('click', () => {
  const { from, to, timing } = selected();
  const result = withFree(timing, from, to);
  const on = result.freeMeasures.length > timing.freeMeasures.length;
  editSelection(result, on ? `${measuresText(from, to)} livre: sem andamento e sem metrônomo.` : `${measuresText(from, to)} deixou de ser livre.`);
});
// A linha de baixo da barra explica o botão em foco ou sob o mouse.
for (const [control, scope] of [
  [ui.selApply, 'apply'],
  [ui.selBpm, 'apply'],
  [ui.selRecalc, 'recalc'],
  [ui.selMeters, 'meter'],
  [ui.selFree, 'free'],
  [ui.selLock, 'lock'],
]) {
  for (const name of ['mouseenter', 'focusin']) control.addEventListener(name, () => renderSelection(scope));
  for (const name of ['mouseleave', 'focusout']) control.addEventListener(name, () => renderSelection());
}

ui.conclude.addEventListener('click', () => {
  history.clear();
  clearSelection();
  // Concluir só marca a etapa: a pessoa abre a próxima quando quiser.
  updateSong({ completed: [...new Set([...song().completed, 'tempo'])] }, `Tempo de ${nameOf(doc.current)} concluído. Fica neste computador até você enviar.`);
});

// Recomeçar o tempo: de volta ao que o modelo calculou (o resultado guardado, sem ouvir de novo).
ui.restart.addEventListener('click', async () => {
  const { model, timeSignature } = song();
  if (!model || tempoDone()) return;
  if (!(await ask.confirm('Os ajustes nos compassos, os trechos ouvidos de novo e os cadeados saem: o tempo volta ao que o modelo calculou. O Desfazer ainda volta atrás.', 'Recomeçar o tempo'))) return;
  clearSelection();
  const placed = placeAndRepair(newModel(model.result), timeSignature);
  change({ ...placed, locks: [] }, 'Tempo recomeçado: de volta ao que o modelo calculou.');
});

ui.reopen.addEventListener('click', async () => {
  const { cifra } = song();
  if (cifra?.chords.length && !(await ask.confirm('Esta música tem cifras: mudar a grade pode tirar acordes do lugar, e as cifras voltam a ficar em edição.', 'Reabrir o tempo'))) return;
  history.clear();
  clearCifraSelection();
  updateSong({ completed: without('tempo', 'chart') }, `Tempo de ${nameOf(doc.current)} reaberto.`);
});

// ---------------------------------------------------------------------------
// Painel 3: cifras

function resetCifraView() {
  Object.assign(cview, { sel: null, part: null, importing: false, note: '' });
  reading.selected = null;
}

/** Tempos de cada compasso e quantos compassos tem a música em edição. */
function cifraGrid() {
  const beatsOf = measureBeats(song().timing);
  return { beatsOf, count: beatsOf.length };
}

function sayCifra(text) {
  cview.note = text;
  ui.cNote.textContent = text;
}

/** Uma mudança nas cifras que dá para desfazer; { error } só avisa e null não muda nada. */
function changeCifra(next, note = '') {
  if (!next) return;
  if (next.error) {
    sayCifra(`${next.error} Nada mudou.`);
    return;
  }
  history.push({ index: doc.current, cifra: song().cifra });
  cview.note = note;
  const { parts, chords, endings } = next;
  updateSong({ cifra: { parts, chords, endings } });
}

const cifraText = ({ from, to }) => (from === to ? `compasso ${from + 1}` : `compassos ${from + 1} a ${to + 1}`);
const clipText = (clip) => (clip.length === 1 ? '1 compasso' : `${clip.length} compassos`);

function renderCifras() {
  const { timing, cifra } = song();
  const ready = !!timing && tempoDone();
  ui.cGate.hidden = ready;
  ui.cArea.hidden = !ready;
  // Sem cifra, a faixa fica só com os compassos, para escolher onde a importação começa.
  ui.cArea.classList.toggle('carea--preview', ready && !cifra);
  renderImporter();
  if (!ready) {
    ui.cGate.textContent = timing
      ? `Conclua o tempo de ${nameOf(doc.current)} (painel 2) para escrever as cifras: os acordes ficam presos aos compassos.`
      : `Calcule ${nameOf(doc.current)} primeiro: as cifras vão sobre os compassos.`;
    panels.set('cifras', { done: false, summary: timing ? 'conclua o tempo primeiro' : 'calcule a música primeiro' });
    return;
  }
  if (!cifra) {
    const { count } = cifraGrid();
    if (cview.sel && cview.sel.to >= count) cview.sel = null;
    chordStrip.render({ lines: readingLines(song()), spans: [], count, selection: cview.sel, part: null });
    renderCifraView(false);
    panels.set('cifras', { done: false, summary: 'sem cifra (opcional)' });
    return;
  }
  const done = cifraDone();
  const { beatsOf, count } = cifraGrid();
  cview.beatsOf = beatsOf;
  const parts = partsOf(cifra, count);
  if (done) Object.assign(cview, { sel: null, part: null });
  if (cview.sel && cview.sel.to >= count) cview.sel = null;
  if (cview.part !== null && !parts.some((p) => p.start === cview.part)) cview.part = null;
  chordStrip.render({ lines: readingLines(song()), spans: parts, count, selection: cview.sel, part: cview.part });
  renderCifraView(true);
  ui.cFrozen.hidden = !done;
  ui.cConclude.hidden = done;
  ui.cConclude.disabled = cifra.chords.length === 0;
  ui.cRestart.hidden = done;
  const filled = new Set(cifra.chords.map((c) => c.measure)).size;
  ui.cInfo.textContent = `${filled} de ${count} compassos com acorde · ${parts.length} ${parts.length === 1 ? 'parte' : 'partes'}`;
  renderCifraBars();
  panels.set('cifras', {
    done,
    summary: `${parts.map((p) => p.label).join(' ') || 'sem partes'} · ${filled} de ${count} com acorde`,
  });
}

/** As barras da parte e dos compassos selecionados e o aviso, sem redesenhar a faixa. */
function renderCifraBars() {
  const { cifra } = song();
  // Sem cifra começada, a faixa só tem os compassos: a seleção diz onde a importação começa.
  if (!cifra) {
    measureField.pad.hide();
    if (tempoDone()) {
      chordStrip.select(cview.sel);
      renderImporter();
    }
    return;
  }
  const { beatsOf, count } = cifraGrid();
  chordStrip.select(cview.sel);
  chordStrip.selectPart(cview.part);
  measureGrid.selectPart(cview.part);
  const sel = cview.sel;
  measureGrid.show(sel ? Array.from({ length: sel.to - sel.from + 1 }, (_, k) => sel.from + k) : null);
  renderCifraSelection(cifra, beatsOf);
  renderPad();
  ui.cNote.textContent = cview.note;
  renderImporter();
}

/** O menu de importar, com a seleção de agora (de onde ele começa). Só com o tempo concluído e as cifras abertas. */
function renderImporter() {
  const { cifra, timing } = song();
  const available = !!timing && tempoDone() && !cifraDone();
  if (!available) cview.importing = false;
  ui.cReimport.setAttribute('aria-expanded', String(cview.importing));
  // Fechado, o importar é uma linha no topo das Cifras; aberto, o importador toma o lugar dela.
  ui.cReimport.hidden = !available || !cifra || cview.importing;
  importer.render({
    available,
    open: cview.importing,
    cifra,
    count: available ? cifraGrid().count : 0,
    selection: cview.sel,
    title: nameOf(doc.current),
  });
}

/** O cabeçalho da seleção (no topo do teclado de símbolos): o que está selecionado e o colar. */
function renderCifraSelection(cifra, beatsOf) {
  const sel = cview.sel;
  if (!sel) return;
  const single = sel.from === sel.to;
  const chords = cifra.chords.filter((c) => c.measure >= sel.from && c.measure <= sel.to);
  ui.cSelTitle.textContent = single ? `Compasso ${sel.from + 1}` : `Compassos ${sel.from + 1} a ${sel.to + 1}`;
  // A barra de escrever: com um compasso, o que está nele (para corrigir ali); com vários, só quantos.
  if (document.activeElement !== ui.cSelText) {
    ui.cSelText.value = single ? textOfChords(chords, beatsOf[sel.from]) : '';
    ui.cSelText.classList.remove('mfield--bad');
  }
  ui.cSelText.disabled = !single;
  ui.cSelText.placeholder = single ? 'sem acorde: escreva aqui (Enter grava)' : `${chords.length} acordes nos ${sel.to - sel.from + 1} compassos`;
  ui.cPaste.disabled = !cview.clip;
  ui.cPaste.title = cview.clip ? `Colar ${clipText(cview.clip)} a partir do compasso ${sel.from + 1} (Ctrl+V)` : 'Copie compassos primeiro (Ctrl+C)';
  ui.cPaste.setAttribute('aria-label', ui.cPaste.title);
}

/**
 * As linhas da seleção no teclado: marcar a parte e a casa. As partes (A a E, Intro, Coda) ficam numa
 * lista que abre no clique: soltas no teclado, o A e o B se confundiam com as notas. A casa é uma tecla
 * só, que já sabe qual vem (depois da 1., a 2.); acesa, tira a casa. O clique direito tem as duas.
 */
function selectionRows() {
  const { from, to } = cview.sel;
  const ending = endingFor(song().cifra, from, to);
  const where = from === to ? `a partir do compasso ${from + 1}` : `nos compassos ${from + 1} a ${to + 1}`;
  return [
    ['Parte', [
      {
        text: 'Marcar parte ▾',
        cls: 'chordpad__key--wide',
        title: `A parte que começa ${where}`,
        run: (button) => {
          const box = button.getBoundingClientRect();
          showPartMenu(box.left, box.top);
        },
      },
      // Com os compassos de uma parte selecionados (ou a parte escolhida): remover e mover o começo.
      ...partKeys(),
    ]],
    ['Casa', [{
      text: `${ending.number}. casa`,
      pressed: ending.on,
      title: ending.on ? `Tira a casa ${ending.number}. (${where})` : `Casa ${ending.number}. ${where} (colchete como na partitura; a outra, no clique direito)`,
      run: () => toggleEnding(ending.number),
    }]],
  ];
}

/** A cada quadro: agulha da faixa e os acordes de agora e do próximo. */
function followCifra(time, playing, grid) {
  const { cifra } = song();
  const position = positionInGrid(time, grid);
  const at = position && position.measure >= 0 ? position.measure : null;
  const offset = at === null ? null : position.offset;
  if (cview.view.mode === 'reading') reading.follow(offset, playing);
  else if (cview.view.grid) measureGrid.follow(offset, playing);
  chordStrip.follow(position && position.measure >= 0 ? position.offset : null, playing);
  // O tempo contínuo dentro do compasso (os acordes podem cair no contratempo).
  const beat = position && position.measure >= 0 ? (position.offset - position.measure) * cview.beatsOf[position.measure] : 0;
  const { now } = position ? chordsAround(cifra, position.measure, beat) : { now: null };
  cview.nowChord = now?.name ?? null;
}

function selectCifra(selection) {
  if (cifraDone()) return;
  reading.selected = null;
  Object.assign(cview, { sel: selection, part: null, note: '' });
  renderCifraBars();
}

function clearCifraSelection() {
  reading.selected = null;
  Object.assign(cview, { sel: null, part: null });
  renderCifraBars();
}

/** Escolher a parte (a etiqueta, o rótulo na grade) seleciona os compassos dela, com o anel na etiqueta. */
function pickPart(start) {
  if (cifraDone() || !song().cifra) return;
  const part = partsOf(song().cifra, cifraGrid().count).find((p) => p.start === start);
  if (!part) return;
  Object.assign(cview, { sel: { from: part.start, to: part.end - 1 }, part: start, note: '' });
  renderCifraBars();
}

/**
 * A parte cujos compassos são exatamente os selecionados (escolhida pela etiqueta ou selecionada à
 * mão), com o que dá para fazer com ela: { part, index, parts, canEarlier, canLater }; senão, null.
 */
function selectedPart() {
  const sel = cview.sel;
  if (!sel || !song()?.cifra) return null;
  const { count } = cifraGrid();
  const parts = partsOf(song().cifra, count);
  const index = parts.findIndex((p) => p.start === sel.from && p.end - 1 === sel.to);
  if (index < 0) return null;
  const part = parts[index];
  return { part, index, parts, canEarlier: part.start > (parts[index - 1]?.start ?? -1) + 1, canLater: part.start + 1 < count };
}

/**
 * Abre o campo de escrever o compasso sobre a célula dele, na linear ou na grade (`where`; sem ele, a
 * que estiver à vista), com o cursor no acorde do tempo `beat`; com `typed` (o que foi digitado com o
 * compasso selecionado), o campo começa com ele, no lugar do que havia. Tab grava e segue para o vizinho.
 */
function startEditing(measure, beat = null, where = null, typed = null) {
  if (cifraDone() || !song().cifra) return;
  const { beatsOf, count } = cifraGrid();
  if (measure < 0 || measure >= count) return;
  const view = where ?? (cview.view.played ? 'played' : 'grid');
  if (view === 'grid' ? ui.cGrid.hidden : ui.cStrip.hidden) return;
  Object.assign(cview, { sel: { from: measure, to: measure }, part: null, note: '' });
  renderCifraBars();
  const cell = view === 'grid' ? measureGrid.cellOf(measure) : chordStrip.cellOf(measure);
  if (!cell) return;
  const text = textOfChords(song().cifra.chords.filter((c) => c.measure === measure), beatsOf[measure]);
  measureField.open({
    cell,
    container: view === 'grid' ? ui.cGrid : cell.parentElement,
    anchor: padAnchor(),
    text: typed ?? text,
    check: textProblem,
    caret: typed !== null ? [typed.length, typed.length] : beat === null ? null : wordRange(text, beat, beatsOf[measure]),
    label: `Acordes do compasso ${measure + 1}`,
    onClose: (value, step) => {
      if (value !== null && value.trim() !== text.trim()) writeMeasure(measure, value);
      if (step) startEditing(measure + step, null, view);
    },
  });
}

/** O teclado de símbolos fica embaixo da última visão à vista (a grade ou a linear), sem pular de lugar. */
const padAnchor = () => (cview.view.grid && !ui.cGrid.hidden ? ui.cGrid : ui.cStrip);

/**
 * Com um compasso selecionado (editando as cifras), o teclado fica à vista, com as ações da seleção no
 * topo e nas linhas Parte e Casa: uma tecla de acorde abre o campo do compasso, vazio, e escreve nele
 * (↶ desfaz a última mudança, ⌫ só vale no campo).
 */
function renderPad() {
  const pad = measureField.pad;
  const editing = !!song()?.cifra && !cifraDone() && cview.view.mode === 'edit' && cview.sel !== null;
  if (!editing) {
    pad.hide();
    return;
  }
  ui.cSelBar.hidden = false;
  pad.idle({
    anchor: padAnchor(),
    head: ui.cSelBar,
    rows: selectionRows(),
    single: cview.sel.from === cview.sel.to,
    onPress: (key) => {
      if (key.add === 'undo') undo();
      else if (key.add !== 'back' && cview.sel) {
        startEditing(cview.sel.from, null, null, '');
        pad.press(key);
      }
    },
  });
}

/** Grava o texto escrito no compasso (vazio apaga); o que não cabe só avisa. */
function writeMeasure(measure, text) {
  const result = withMeasureText(song().cifra, measure, text, cifraGrid().beatsOf[measure]);
  if (result.error) {
    sayCifra(`${result.error} Nada mudou.`);
    renderCifras();
    return;
  }
  changeCifra(result, `Compasso ${measure + 1}: ${text.trim() || 'sem acorde'}.`);
}

function copySelection(cut = false) {
  const sel = cview.sel;
  cview.clip = copyMeasures(song().cifra, sel.from, sel.to, cifraGrid().beatsOf);
  const plural = sel.from === sel.to ? '' : 's';
  if (cut) changeCifra(clearMeasures(song().cifra, sel.from, sel.to), `${cifraText(sel)} recortado${plural}.`);
  else sayCifra(`${cifraText(sel)} copiado${plural}: selecione onde colar e use Colar (Ctrl+V).`);
}

function pasteSelection() {
  if (!cview.clip) return;
  const { from, to } = cview.sel;
  const pasted = pasteMeasures(song().cifra, cview.clip, from, to, cifraGrid().beatsOf);
  cview.sel = { from, to: pasted.end };
  changeCifra(pasted, `Colado nos compassos ${from + 1} a ${pasted.end + 1}.`);
}

function clearCifraMeasures() {
  changeCifra(clearMeasures(song().cifra, cview.sel.from, cview.sel.to), `${cifraText(cview.sel)}: acordes apagados.`);
}

function toggleEnding(number) {
  const { from, to } = cview.sel;
  changeCifra(withEnding(song().cifra, from, to, number), `Casa ${number}. em ${cifraText(cview.sel)}.`);
}

function markSelection(label) {
  const { from, to } = cview.sel;
  const result = markPart(song().cifra, from, to, label, cifraGrid().count);
  if (!result.error) Object.assign(cview, { sel: null, part: from });
  changeCifra(result, `Parte ${label.trim()} a partir do compasso ${from + 1}.`);
}

/** A parte selecionada começa um compasso antes ou depois (com as seguintes junto, se marcado). */
function moveSelectedPart(delta) {
  const found = selectedPart();
  if (!found) return;
  const start = found.part.start;
  const result = movePart(song().cifra, start, delta, cview.withNext, cifraGrid().count);
  const moved = result && !result.error;
  if (moved) Object.assign(cview, { part: start + delta, sel: null });
  changeCifra(result, `A parte agora começa no compasso ${start + delta + 1}.`);
  // A seleção acompanha a parte, agora com os compassos novos dela.
  if (moved) pickPart(start + delta);
}

/** Clique direito na etiqueta de uma parte (já escolhida): mover e remover, como no teclado. */
function partMenu(start, x, y) {
  if (cifraDone() || cview.part !== start) return;
  const found = selectedPart();
  if (!found) return;
  const { part, canEarlier, canLater } = found;
  menu.show(x, y, `Parte ${part.name} · compassos ${part.start + 1} a ${part.end}`, [
    { label: 'Um compasso antes', run: () => moveSelectedPart(-1), disabled: !canEarlier },
    { label: 'Um compasso depois', run: () => moveSelectedPart(1), disabled: !canLater },
    'sep',
    { label: 'Remover a parte', key: 'Delete', run: removeSelectedPart, title: 'Tira a etiqueta; os acordes ficam e o trecho passa à parte anterior' },
    'sep',
    { label: 'Desfazer', key: 'Ctrl+Z', run: undo, disabled: !history.canUndo },
    { label: 'Tirar a seleção', key: 'Esc', run: clearCifraSelection },
  ]);
}

/** Clique direito na faixa das cifras: as ações dos compassos selecionados. */
/** As teclas da parte selecionada (nenhuma, se a seleção não é exatamente uma parte). */
function partKeys() {
  const found = selectedPart();
  if (!found) return [];
  const { part, canEarlier, canLater } = found;
  return [
    { text: 'Remover a parte', cls: 'chordpad__key--wide', title: `Tira a etiqueta ${part.name}; os acordes ficam e o trecho passa à parte anterior`, run: removeSelectedPart },
    { text: '‹', title: `A parte ${part.name} começa um compasso antes`, disabled: !canEarlier, run: () => moveSelectedPart(-1) },
    { text: '›', title: `A parte ${part.name} começa um compasso depois`, disabled: !canLater, run: () => moveSelectedPart(1) },
    {
      text: 'levar as seguintes',
      pressed: cview.withNext,
      title: 'Ao mover o começo, as partes seguintes vão junto',
      run: () => {
        cview.withNext = !cview.withNext;
        renderCifraBars();
      },
    },
  ];
}

/**
 * A lista das partes para os compassos selecionados: A a E, Intro, Coda ou outra (escrever e dar
 * Enter). A mesma no teclado (Marcar parte ▾) e no clique direito.
 */
function showPartMenu(x, y) {
  const { from, to } = cview.sel;
  const where = from === to ? `a partir do compasso ${from + 1}` : `nos compassos ${from + 1} a ${to + 1}`;
  menu.show(x, y, `Parte ${where}`, [
    ...PART_LABELS.map((label) => ({ label, run: () => markSelection(label) })),
    'sep',
    { field: { placeholder: 'Outra: Ponte (Enter)', label: 'Nome de outra parte', run: (name) => markSelection(name) } },
  ]);
}

function cifraMenu(x, y) {
  const sel = cview.sel;
  if (!sel || cifraDone() || !song().cifra) return;
  const single = sel.from === sel.to;
  const { endings } = song().cifra;
  const has = (number) => endings.some((e) => e.measure === sel.from && e.number === number);
  menu.show(x, y, single ? `Compasso ${sel.from + 1}` : `Compassos ${sel.from + 1} a ${sel.to + 1}`, [
    ...(single ? [{ label: 'Escrever acordes', key: 'Enter', run: () => startEditing(sel.from) }, 'sep'] : []),
    { label: 'Copiar', key: 'Ctrl+C', run: () => copySelection() },
    { label: 'Recortar', key: 'Ctrl+X', run: () => copySelection(true) },
    { label: cview.clip ? `Colar (${clipText(cview.clip)})` : 'Colar', key: 'Ctrl+V', run: pasteSelection, disabled: !cview.clip },
    { label: 'Apagar acordes', key: 'Delete', run: clearCifraMeasures },
    'sep',
    { label: 'Marcar parte…', run: () => showPartMenu(x, y) },
    'sep',
    { label: has(1) ? 'Tirar a casa 1.' : 'Casa 1.', run: () => toggleEnding(1) },
    { label: has(2) ? 'Tirar a casa 2.' : 'Casa 2.', run: () => toggleEnding(2) },
    'sep',
    { label: 'Desfazer', key: 'Ctrl+Z', run: undo, disabled: !history.canUndo },
    { label: 'Tirar a seleção', key: 'Esc', run: clearCifraSelection },
  ]);
}

/** Clique direito na grade do tempo: as ações dos compassos selecionados. */
function tempoMenu(x, y) {
  const sel = view.sel;
  if (!sel || tempoDone()) return;
  renderSelection();
  menu.show(x, y, sel.from === sel.to ? `Compasso ${sel.from + 1}` : `Compassos ${sel.from + 1} a ${sel.to + 1}`, [
    { label: 'Recalcular o trecho', run: recalcSelection, disabled: ui.selRecalc.disabled, title: 'A extensão ouve de novo os compassos selecionados' },
    { label: ui.selFree.getAttribute('aria-pressed') === 'true' ? 'Tirar o Livre' : 'Livre', run: () => ui.selFree.click(), disabled: ui.selFree.disabled },
    { label: ui.selLock.getAttribute('aria-pressed') === 'true' ? 'Tirar o cadeado' : 'Travar', key: 'L', run: toggleLock, disabled: ui.selLock.disabled },
    'sep',
    {
      label: sel.from === sel.to ? 'Apagar compasso' : 'Apagar compassos',
      key: 'Delete',
      run: deleteSelection,
      disabled: !canDelete(),
      title: deleteBlock() ?? 'Tira os tempos destes compassos da grade',
    },
    ...(sel.to === lastMeasure() ? [{ label: '+ compasso no fim', run: addMeasureAtEnd, disabled: job !== null, title: 'No andamento e na fórmula do último, sem ouvir de novo' }] : []),
    ...(sel.from === 0 ? [{ label: '+ compasso no início', run: addMeasureAtStart, disabled: job !== null, title: 'No andamento dos primeiros e na fórmula da música, sem ouvir de novo' }] : []),
    'sep',
    { label: 'Desfazer', key: 'Ctrl+Z', run: undo, disabled: !history.canUndo },
    { label: 'Tirar a seleção', key: 'Esc', run: clearSelection },
  ]);
}

// Importar
const importer = new Importer(localStorage, {
  async onSong(source, form, start) {
    const { cifra } = song();
    if (cifra?.chords.some((c) => c.measure >= start) && !(await ask.confirm(`Os acordes a partir do compasso ${start + 1} saem.`, `Importar ${source.title}`))) return;
    const imported = importSong(source, form, cifraGrid().beatsOf, start);
    resetCifraView();
    const where = start > 0 ? ` a partir do compasso ${start + 1}` : '';
    changeCifra(cifra ? keepBefore(cifra, imported.cifra, start) : imported.cifra, [`Cifra de ${source.title} importada${where}.`, ...imported.warnings].join(' '));
  },
  onPart(source, index, start) {
    const { beatsOf, count } = cifraGrid();
    const placed = placeSongPart(song().cifra ?? emptyCifra(), source, index, start, beatsOf);
    if (placed.error) {
      cview.note = placed.error;
      renderCifras();
      return null;
    }
    const label = source.parts[index].label;
    const note = `Parte ${label} de ${source.title} nos compassos ${start + 1} a ${placed.end}${placed.replaces ? ', no lugar do que havia' : ''}.`;
    // A seleção passa para o compasso seguinte: é dali que a próxima parte começa.
    Object.assign(cview, { importing: true, sel: placed.end < count ? { from: placed.end, to: placed.end } : null, part: null });
    changeCifra(placed.cifra, note);
    return placed.end;
  },
  onBlank() {
    resetCifraView();
    changeCifra(emptyCifra(), 'Cifra em branco: clique duplo num compasso para escrever os acordes.');
  },
  onClose() {
    cview.importing = false;
    renderImporter();
  },
  // O compasso escrito no campo: marcado na faixa, que vai até ele.
  onStart(measure) {
    selectCifra({ from: measure, to: measure });
    chordStrip.linear.scrollToMeasure(measure);
  },
});
ui.cReimport.addEventListener('click', () => {
  cview.importing = !cview.importing;
  renderImporter();
  if (cview.importing) ui.cImporter.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

// O teclado de símbolos fica preso logo acima do player: a altura dele vai para o CSS.
new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${ui.dock.offsetHeight}px`)).observe(ui.dock);

// Compassos e partes selecionados

// A barra de escrever (como a de fórmulas do Excel): o teclado de símbolos escreve nela também; Enter
// ou sair dela grava, Esc desiste.
// O compasso e o texto de quando o foco chegou: clicar noutro compasso troca a seleção antes do blur.
let barText = null;
let barMeasure = null;
ui.cSelText.addEventListener('focus', () => {
  barText = ui.cSelText.value;
  barMeasure = cview.sel?.from ?? null;
  measureField.pad.attach(ui.cSelText, { anchor: padAnchor() });
});
ui.cSelText.addEventListener('input', () => {
  const problem = textProblem(ui.cSelText.value);
  ui.cSelText.classList.toggle('mfield--bad', problem !== null);
  ui.cSelText.title = problem ?? '';
});
ui.cSelText.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') ui.cSelText.blur();
  else if (event.key === 'Escape') {
    event.stopPropagation();
    ui.cSelText.value = barText ?? '';
    ui.cSelText.blur();
  }
});
ui.cSelText.addEventListener('blur', () => {
  const text = barText;
  barText = null;
  if (text !== null && barMeasure !== null && ui.cSelText.value.trim() !== text.trim()) writeMeasure(barMeasure, ui.cSelText.value);
  else renderCifraBars();
});
ui.cSelClear.addEventListener('click', clearCifraSelection);
ui.cCopy.addEventListener('click', () => copySelection());
ui.cPaste.addEventListener('click', pasteSelection);
ui.cClear.addEventListener('click', clearCifraMeasures);

/** Tira a etiqueta da parte escolhida: os acordes ficam e o trecho passa à parte anterior. */
function removeSelectedPart() {
  const start = selectedPart()?.part.start ?? null;
  if (start === null || cifraDone()) return;
  Object.assign(cview, { part: null, sel: null });
  changeCifra(removePart(song().cifra, start), 'Parte removida: o trecho passou à parte anterior.');
}

// Recomeçar as cifras: a cifra sai e a importação volta (o Desfazer a traz de volta).
ui.cRestart.addEventListener('click', async () => {
  const { cifra } = song();
  if (!cifra || cifraDone()) return;
  if (!(await ask.confirm('A cifra desta música sai (acordes, partes e casas) e a importação volta a aparecer. O Desfazer ainda volta atrás.', 'Recomeçar as cifras'))) return;
  history.push({ index: doc.current, cifra });
  resetCifraView();
  cview.note = 'Cifras recomeçadas: importe uma cifra ou comece em branco.';
  updateSong({ cifra: null });
});

/**
 * Onde o ⏮ volta: no vídeo todo, ao começo dele; numa música com os tempos calculados, ao começo do
 * primeiro compasso (a anacruse, se houver); sem eles, ao começo do trecho da música.
 */
function startTime() {
  if (inVideo()) return 0;
  const first = song().timing ? measuresOf(song().timing)[0] : null;
  return first ? first.start : (song().range ?? span()).from;
}

function seekMeasure(measure) {
  const found = measuresOf(song().timing).find((m) => m.index === measure);
  if (found) player.seek(found.start);
}

/** Editar (a linear e a grade, cada uma com o olho de esconder) ou a Leitura, só de ler. */
function renderCifraView(hasCifra) {
  const { mode, played, grid: gridShown } = cview.view;
  const editing = !hasCifra || mode === 'edit';
  ui.cViewBar.hidden = !hasCifra;
  for (const button of ui.cMode.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  ui.cView.hidden = !editing;
  for (const button of ui.cView.querySelectorAll('[data-view]')) {
    const on = cview.view[button.dataset.view];
    button.setAttribute('aria-pressed', String(on));
    // A última à vista não se esconde: continua com cara de ligada (não opaca), só não responde.
    const last = on && !(played && gridShown);
    button.dataset.title ??= button.title;
    button.setAttribute('aria-disabled', String(last));
    button.title = last ? `${button.dataset.view === 'grid' ? 'A grade' : 'A linear'} é a única à vista: mostre a outra antes de esconder esta` : button.dataset.title;
    button.querySelector('.cview__eye')?.replaceWith(eyeIcon(on));
  }
  const stripShown = !hasCifra || (editing && played);
  const gridOn = hasCifra && editing && gridShown;
  ui.cStrip.hidden = !stripShown;
  ui.cGrid.hidden = !gridOn;
  ui.cStripHint.hidden = !hasCifra || !editing;
  ui.cReading.hidden = editing;
  ui.cReadingHint.hidden = editing;
  if (gridOn) measureGrid.draw(readingLines(song()));
  if (!editing) reading.draw(readingLines(song()));
  markBadChords();
}

/**
 * Os compassos com o que não é acorde (uma qualidade sem nota): a faixa vermelha embaixo, como os
 * compassos fora no Tempo, na linear, na grade e na Leitura; a dica diz o que está errado.
 */
function markBadChords() {
  const bad = new Map();
  for (const { measure, problem } of song()?.cifra ? badChords(song().cifra) : []) bad.set(measure, [...(bad.get(measure) ?? []), problem]);
  const cells = [...ui.cStrip.querySelectorAll('.cby-m[data-index]'), ...ui.cGrid.querySelectorAll('[data-measures]'), ...ui.cReading.querySelectorAll('.cby-cell[data-measures]')];
  for (const cell of cells) {
    const measures = (cell.dataset.index ?? cell.dataset.measures).split(' ').map(Number);
    const problems = measures.flatMap((m) => bad.get(m) ?? []);
    cell.classList.toggle('cell-bad', problems.length > 0);
    if (problems.length) cell.title = problems.join('\n');
  }
}

function eyeIcon(on) {
  const svg = icon(on ? 'eye' : 'eyeOff', 14);
  svg.classList.add('cview__eye');
  return svg;
}

function saveView(change) {
  cview.view = { ...cview.view, ...change };
  localStorage.setItem(CIFRA_VIEW_KEY, JSON.stringify(cview.view));
}

const playsText = (measures) => listText(measures.map((m) => m + 1));

/** O aviso do compasso escrito escolhido na leitura: quantas vezes ele é tocado. */
function sayReading(measures) {
  cview.note = measures.length === 1
    ? `Compasso ${measures[0] + 1}: tocado uma vez.`
    : `Tocado ${measures.length} vezes igual (compassos ${playsText(measures)}). Para escrever, use Editar.`;
  ui.cNote.textContent = cview.note;
}

/** As teclas na leitura, só de ler: Esc tira a seleção. */
function readingKeys() {
  const sel = reading.selected;
  return {
    selection: sel && { from: sel[0], to: sel[0] },
    clear: () => {
      reading.pick(null);
      cview.note = '';
      ui.cNote.textContent = '';
    },
  };
}

ui.cView.addEventListener('click', (event) => {
  const button = event.target.closest('[data-view]');
  const view = button?.dataset.view;
  if (!view || button.getAttribute('aria-disabled') === 'true') return;
  saveView({ [view]: !cview.view[view] });
  renderCifras();
});
ui.cMode.addEventListener('click', (event) => {
  const mode = event.target.closest('[data-mode]')?.dataset.mode;
  if (!mode || mode === cview.view.mode) return;
  saveView({ mode });
  // A seleção de um lado não vale no outro.
  Object.assign(cview, { sel: null, part: null, note: '' });
  reading.selected = null;
  renderCifras();
});

// Concluir e reabrir
ui.cConclude.addEventListener('click', () => {
  resetCifraView();
  cview.note = `Cifras de ${nameOf(doc.current)} concluídas. Ficam neste computador até você enviar.`;
  updateSong({ completed: [...new Set([...song().completed, 'chart'])] });
});
ui.cReopen.addEventListener('click', () => {
  cview.note = '';
  updateSong({ completed: without('chart') });
});

// ---------------------------------------------------------------------------
// Painel 4: revisão

const WHERE_TEXT = { tempo: 'Tempo e compassos', cifras: 'Cifras', dados: 'Dados da música' };
const META_INPUTS = { performers: ui.rArtist, key: ui.rKey, transcriber: ui.rTranscriber, reviser: ui.rReviser };
/** Os dados da revisão da música em edição: quem toca e tom são dela; quem transcreveu e quem corrige, do vídeo. */
const metaOf = () => ({ performers: performersText(song().performers), key: song().key, transcriber: doc.transcriber, reviser: doc.reviser });
/** O que falta preencher na música em edição (numa correção, também quem corrigiu). */
const missingNow = () => missingFor(metaOf(), { correction: isCorrection(doc), reviser: doc.reviser });

function renderReview() {
  const current = song();
  const { timing, model } = current;
  const done = reviewDone();
  ui.rGate.hidden = !!timing;
  ui.rArea.hidden = !timing;
  ui.rMeta.hidden = false;
  ui.rGate.textContent = `Calcule o tempo de ${nameOf(doc.current)} para ver a revisão.`;
  const meta = metaOf();
  const missing = missingNow();
  const correction = isCorrection(doc);
  for (const [field, input] of Object.entries(META_INPUTS)) {
    if (document.activeElement !== input) input.value = meta[field] ?? '';
    // Os dados ficam editáveis mesmo com a revisão concluída; numa correção, só o autor fica travado
    // (o crédito de quem começou não sai).
    input.disabled = field === 'transcriber' && correction;
    input.setAttribute('aria-invalid', String(rview.tried && missing.includes(field)));
  }
  if (document.activeElement !== ui.rTitle) ui.rTitle.value = song().title;
  if (document.activeElement !== ui.rArrangers) ui.rArrangers.value = listText(current.arrangers);
  if (document.activeElement !== ui.rSource) ui.rSource.value = current.source;
  ui.rTitle.placeholder = nameOf(doc.current);
  ui.rReviserField.hidden = !correction;
  ui.rCreditNote.hidden = !correction;
  composerField.render(current.composers, catalog, false);
  newComposerForm.render(unlistedNames([current], catalog), doc.newComposers ?? {});
  renderSuggestions(current);
  ui.rConcludeRow.hidden = done;
  ui.rDone.hidden = !done;
  ui.rDoneText.textContent = doneText(nameOf(doc.current), missing);
  ui.rDone.classList.toggle('frozen--warn', missing.length > 0);
  ui.rConclude.textContent = `Concluir a revisão de ${nameOf(doc.current)}`;
  ui.rConclude.disabled = !tempoDone() || !cifraDone();
  if (!timing) {
    ui.rHint.textContent = '';
    panels.set('revisao', { done: false, summary: 'depois de calcular o tempo' });
    for (const name of ['tempo', 'cifras', 'revisao']) panels.issues(name, 0);
    return;
  }
  const doubts = doubtful(timing, model);
  const { stats, issues } = reviewOf(current, creditName(doc), withChecked(measureStatus(timing, model, doubts), current.locks ?? []), { correction: isCorrection(doc) });
  ui.rStats.replaceChildren(...stats.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  renderIssues(issues);
  ui.rHint.classList.toggle('hint--bad', rview.tried && missing.length > 0);
  ui.rHint.textContent = reviewHint({ name: nameOf(doc.current), tempoDone: tempoDone(), cifraDone: cifraDone(), missing, issues });
  // Cada etapa mostra os pontos dela; a Revisão, os dos dados (a lista dela tem todos).
  const count = (where) => issues.filter((issue) => issue.where === where).length;
  panels.issues('tempo', count('tempo'));
  panels.issues('cifras', count('cifras'));
  panels.issues('revisao', count('dados'));
  panels.set('revisao', { done, summary: issues.length ? 'confira e envie ao acervo' : 'nada a conferir' });
}

function renderIssues(issues) {
  ui.rIssues.hidden = issues.length === 0;
  ui.rClean.hidden = issues.length > 0;
  ui.rIssuesTitle.textContent = `${issues.length} ${issues.length === 1 ? 'ponto' : 'pontos'} a conferir`;
  ui.rIssueList.replaceChildren(
    ...issues.map((issue) => {
      const item = document.createElement('li');
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'rissues__go';
      go.textContent = issue.text;
      go.title = issue.where === 'dados' ? 'Ir ao campo' : 'Ir ao compasso';
      go.addEventListener('click', () => goToIssue(issue));
      const where = document.createElement('span');
      where.className = 'rissues__where';
      where.textContent = WHERE_TEXT[issue.where];
      item.append(go, where);
      return item;
    }),
  );
}

/** Leva ao ponto: abre o painel, seleciona os compassos (se dá para editar) e põe a agulha. */
function goToIssue({ where, field, from, to }) {
  if (where === 'dados') {
    (field === 'title' ? ui.rTitle : isCorrection(doc) ? ui.rReviser : ui.rTranscriber).focus();
    return;
  }
  const panel = where === 'tempo' ? 'tempo' : 'cifras';
  panels.open(panel, true);
  if (from !== null) {
    if (where === 'tempo' && !tempoDone()) select({ from, to });
    if (where === 'cifras' && !cifraDone()) selectCifra({ from, to });
    const start = measuresOf(song().timing).find((m) => m.index === from)?.start;
    if (start !== undefined) player.seek(start);
  }
  document.querySelector(`[data-panel="${panel}"]`).scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** O vídeo no YouTube, a partir de `from` segundos. */
const watchUrl = (videoId, from) => `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.floor(from)}s`;

/** Manda as músicas calculadas para a extensão e abre o vídeo no YouTube, onde ela as mostra. */
async function previewOnYoutube() {
  ui.previewNote.textContent = '';
  try {
    const songs = doc.songs.filter((item) => item.timing && item.range);
    await bridge.preview(chartDocument(doc.videoId, songs, doc.transcriber, doc.acervoVersion, revisersOf(doc)));
    window.open(watchUrl(doc.videoId, song().range?.from ?? 0), '_blank', 'noopener');
    ui.previewNote.textContent = 'Prévia aberta numa aba nova. Mudou algo aqui? Clique de novo para atualizar.';
  } catch (error) {
    ui.previewNote.textContent = `Não deu para abrir a prévia: ${error.message}`;
  }
}

ui.preview.addEventListener('click', previewOnYoutube);

// Largura total: lembrada entre as visitas, neste computador.
const WIDE_KEY = 'chorobook-editor:wide';
function setWide(wide) {
  document.querySelector('.page').classList.toggle('page--wide', wide);
  ui.wide.setAttribute('aria-pressed', String(wide));
  localStorage.setItem(WIDE_KEY, wide ? '1' : '0');
}
setWide(localStorage.getItem(WIDE_KEY) === '1');
ui.wide.addEventListener('click', () => setWide(ui.wide.getAttribute('aria-pressed') !== 'true'));
/** Cada sugestão embaixo do campo dela, com "Usar"; "Usar todas as sugestões" quando há várias certas. */
function renderSuggestions(current) {
  const items = suggestionsFor(current, {
    catalog,
    author: player.author,
    saved: localStorage.getItem(TRANSCRIBER_KEY) ?? '',
    correction: isCorrection(doc),
    transcriber: doc.transcriber,
    reviser: doc.reviser,
  });
  const use = (list, text, label) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn--small', textContent: text });
    if (label) button.setAttribute('aria-label', label);
    button.addEventListener('click', () => applySuggestions(list));
    return button;
  };
  for (const hint of ui.rMeta.querySelectorAll('[data-hint]')) {
    const mine = items.filter((item) => item.field === hint.dataset.hint);
    hint.hidden = mine.length === 0;
    // Só redesenha o que mudou: sair de um campo redesenha tudo, e o botão trocado no meio do clique
    // perderia o clique.
    const signature = mine.map((item) => item.value).join('\n');
    if (hint.dataset.signature === signature) continue;
    hint.dataset.signature = signature;
    hint.replaceChildren(
      ...mine.map((item) => {
        const row = Object.assign(document.createElement('span'), { className: 'rhint__item' });
        const value = Object.assign(document.createElement('strong'), { textContent: item.value });
        row.append('Sugestão: ', value, ` (${item.why})`, use([item], 'Usar', `Usar a sugestão: ${item.value}`));
        return row;
      }),
    );
  }
  const sure = items.filter((item) => !item.choice);
  ui.rSuggest.hidden = sure.length < 2;
  const signature = sure.map((item) => item.value).join('\n');
  if (ui.rSuggest.dataset.signature === signature) return;
  ui.rSuggest.dataset.signature = signature;
  ui.rSuggest.replaceChildren(...(sure.length > 1 ? [use(sure, `Usar todas as sugestões (${sure.length})`)] : []));
}

/** Põe as sugestões escolhidas de uma vez. */
function applySuggestions(items) {
  const picked = items.map((item) => item.apply());
  const transcriber = picked.find((item) => item.transcriber)?.transcriber;
  if (transcriber) doc = { ...doc, transcriber };
  const reviser = picked.find((item) => item.reviser)?.reviser;
  if (reviser) doc = { ...doc, reviser };
  updateSong(Object.assign({}, ...picked.map((item) => item.song ?? {})));
}

// Quem toca é uma lista no formato; aqui, um texto só. Sem mudança no texto, a lista fica como está.
ui.rArtist.addEventListener('change', () => {
  if (ui.rArtist.value.trim() === performersText(song().performers)) return;
  updateSong({ performers: performersFromText(ui.rArtist.value) });
});
ui.rKey.addEventListener('change', () => {
  const key = normalizeKey(ui.rKey.value);
  if (key === null) {
    ui.rHint.textContent = `Não reconheci o tom "${ui.rKey.value.trim()}": escreva como Dm, Bb ou F#m.`;
    ui.rHint.classList.add('hint--bad');
    return;
  }
  updateSong({ key });
});
ui.rTranscriber.addEventListener('change', () => {
  doc = { ...doc, transcriber: ui.rTranscriber.value.trim() };
  if (doc.transcriber) localStorage.setItem(TRANSCRIBER_KEY, doc.transcriber);
  save();
});
// Arranjo e fonte da transcrição: opcionais, só da música em edição.
ui.rArrangers.addEventListener('change', () => {
  if (ui.rArrangers.value.trim() === listText(song().arrangers)) return;
  updateSong({ arrangers: [...new Set(namesFromText(ui.rArrangers.value))] });
});
ui.rSource.addEventListener('change', () => updateSong({ source: ui.rSource.value.trim() }));
ui.rReviser.addEventListener('change', () => {
  doc = { ...doc, reviser: ui.rReviser.value.trim() };
  if (doc.reviser) localStorage.setItem(TRANSCRIBER_KEY, doc.reviser);
  save();
});
ui.rConclude.addEventListener('click', () => {
  const missing = missingNow();
  if (missing.length) {
    rview.tried = true;
    renderReview();
    META_INPUTS[missing[0]].focus();
    return;
  }
  rview.tried = false;
  const done = nameOf(doc.current);
  updateSong({ completed: [...new Set([...song().completed, 'review'])] }, `Revisão de ${done} concluída.`);
  // Falta outra música confirmada: segue para ela, na etapa em que parou (o mesmo caminho, até
  // acabarem). Sem confirmar, ela espera em Músicas do vídeo.
  const next = doc.songs.findIndex((item, i) => i !== doc.current && isConfirmed(item) && !item.completed?.includes('review'));
  if (next >= 0) {
    selectSong(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    ui.result.textContent = `Revisão de ${done} concluída: agora ${nameOf(next)}.`;
    return;
  }
  if (!allConfirmed()) {
    ui.result.textContent = `Revisão de ${done} concluída: confirme as outras músicas em Músicas do vídeo.`;
    setArea('video');
    return;
  }
  // Pronto: a página volta ao topo, onde fica o envio (que brilha, se já dá para enviar).
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (!ui.send.disabled) flash(ui.send);
});

/** Um brilho rápido no botão, para chamar o olho até ele. */
function flash(button) {
  button.classList.remove('send--flash');
  void button.offsetWidth; // recomeça a animação se ela já tinha rodado
  button.classList.add('send--flash');
  button.addEventListener('animationend', () => button.classList.remove('send--flash'), { once: true });
}
ui.rReopen.addEventListener('click', () => updateSong({ completed: song().completed.filter((stage) => stage !== 'review') }));

// ---------------------------------------------------------------------------
// Envio ao acervo

/** O envio aberto na janela (de prepareSend), ou null. */
let sending = null;

function songLine(item) {
  const li = document.createElement('li');
  const title = document.createElement('strong');
  title.textContent = [item.title || 'Sem título', performersText(item.performers)].filter(Boolean).join(' · ');
  const detail = document.createElement('span');
  detail.className = 'small muted';
  const chords = item.chords.length ? `${item.chords.length} acordes, forma ${item.parts.map((part) => part.label).join(' ')}` : 'sem cifras';
  detail.textContent = [`tom ${item.key}`, item.timeSignature, `${formatClock(item.start)} a ${formatClock(item.end)}`, chords].join(' · ');
  li.append(title, detail);
  return li;
}

function openSend() {
  ui.sError.hidden = true;
  ui.sAgree.checked = false;
  try {
    sending = prepareSend({ ...doc, revisers: revisersOf(doc) }, lastExport(localStorage, draftKey(doc)));
  } catch (error) {
    sending = null;
    ui.sError.textContent = `O documento não está no formato do acervo: ${error.message}`;
    ui.sError.hidden = false;
  }
  renderSend();
  ui.sendDialog.showModal();
}

function renderSend() {
  const ready = sending !== null;
  ui.sSongs.replaceChildren(...(ready ? sending.document.songs.map(songLine) : []));
  if (ready) {
    const { document, fileName, unchanged } = sending;
    const fix = doc.acervoVersion > 0 ? ` · correção da versão ${doc.acervoVersion} do acervo` : '';
    const credit = creditText(document);
    ui.sFile.textContent = `${credit.charAt(0).toUpperCase()}${credit.slice(1)} · versão ${document.version}${fix} · ${fileName}`;
    ui.sDownloadNote.textContent = unchanged ? 'Igual ao último envio deste vídeo: baixe de novo se precisar.' : '';
  }
  ui.sFile.hidden = !ready;
  ui.sDownload.disabled = !ready || !ui.sAgree.checked;
  ui.sOpen.disabled = !ready || !ui.sAgree.checked;
}

/** O arquivo para o acervo; o do envio leva também a onda do som de cada música (`waves`). */
function downloadDocument({ document, fileName }, waves = null) {
  downloadText(fileName, exportText(document, waves));
}

function downloadText(fileName, content) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = Object.assign(window.document.createElement('a'), { href: url, download: fileName });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Para as Observações do envio: os compassos que o modelo marcava fora ou perto e quem transcreve
 * travou (conferiu à mão). Vazio se não houver.
 */
function checkedNote() {
  const lines = doc.songs.flatMap((item, index) => {
    if (!item.timing || !item.model) return [];
    const list = checkedByHand(measureStatus(item.timing, item.model, doubtful(item.timing, item.model)), item.locks ?? []);
    if (list.length === 0) return [];
    const spans = spansOf(list).map(([from, to]) => (from === to ? `${from + 1}` : `${from + 1}–${to + 1}`)).join(', ');
    return [doc.songs.length > 1 ? `${nameOf(index)}: ${spans}` : spans];
  });
  if (lines.length === 0) return '';
  return `Compassos conferidos à mão (o editor os marcava fora das batidas ouvidas; quem transcreveu travou): ${lines.join('; ')}.`;
}

ui.send.addEventListener('click', () => (doc.envio ? downloadEnvio() : openSend()));
ui.sAgree.addEventListener('change', renderSend);
ui.sDownload.addEventListener('click', () => {
  downloadDocument(sending, sentWaves());
  rememberExport(localStorage, draftKey(doc), sending.record);
  ui.sDownloadNote.textContent = `Baixado: ${sending.fileName}`;
});
ui.sOpen.addEventListener('click', () => {
  const registered = proposalsText(proposalsFor(unlistedNames(doc.songs, catalog), doc.newComposers ?? {}));
  const url = issueUrl(sending.document, { notes: [ui.sNotes.value.trim(), checkedNote(), registered].filter(Boolean).join('\n\n'), correction: doc.acervoVersion > 0 });
  window.open(url, '_blank', 'noopener');
});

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
  removeDraft(localStorage, draftKey(doc));
  open(doc.videoId, doc.envio);
});

ui.draftDownload.addEventListener('click', () => {
  const file = draftsFile(localStorage, { videoId: doc.videoId });
  if (file) downloadText(file.fileName, file.content);
});

// Na página inicial: todos os rascunhos num arquivo, e o caminho de volta.
ui.draftsExport.addEventListener('click', () => {
  const file = draftsFile(localStorage);
  if (!file) return;
  downloadText(file.fileName, file.content);
  ui.draftsNote.textContent = `Baixado: ${file.fileName}. No outro computador, use "Abrir rascunhos de um arquivo".`;
});
ui.draftsImport.addEventListener('click', () => ui.draftsFile.click());
ui.draftsFile.addEventListener('change', async () => {
  const [file] = ui.draftsFile.files;
  ui.draftsFile.value = '';
  if (!file) return;
  try {
    ui.draftsNote.textContent = importText(importDrafts(localStorage, await file.text()));
    showHome();
  } catch (error) {
    ui.draftsNote.textContent = error.message;
  }
});

function disarmDiscard() {
  clearTimeout(discardArmed);
  discardArmed = null;
  ui.discard.textContent = 'Descartar o rascunho';
  ui.discard.classList.remove('link--armed');
}

const params = new URLSearchParams(location.search);
const initial = parseVideoId(params.get('v') ?? '');
if (initial) {
  ui.video.value = initial;
  const envio = Number.parseInt(params.get('envio') ?? '', 10);
  open(initial, Number.isInteger(envio) && envio > 0 ? envio : null, { correct: params.has('corrigir') });
} else {
  showHome();
}
