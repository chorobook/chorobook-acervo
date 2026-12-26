// Rascunhos do editor no navegador (localStorage), um por vídeo. Nada sai do computador.

export const DRAFT_PREFIX = 'chorobook-editor:';
const PREFIX = DRAFT_PREFIX;
/** Sobe quando o formato do rascunho muda; rascunhos de outra versão são ignorados. */
const DRAFT_VERSION = 2;
const SONG_FIELDS = ['title', 'composers', 'performers', 'arrangers', 'source', 'tracks', 'key', 'range', 'timeSignature', 'timing', 'model', 'cifra', 'completed', 'locks', 'wave', 'confirmed'];

/**
 * Guarda as músicas do vídeo, quem transcreveu e a versão do acervo de onde vieram (0 se não vieram);
 * devolve o instante salvo, ou null se não deu.
 */
export function saveDraft(storage, videoId, { songs, current, transcriber = '', acervoVersion = 0, revisers = [], reviser = '', newComposers = {}, videoWave = null, noWave = false }) {
  const savedAt = new Date().toISOString();
  const draft = {
    version: DRAFT_VERSION,
    savedAt,
    current,
    transcriber,
    acervoVersion,
    revisers,
    reviser,
    newComposers,
    videoWave,
    noWave,
    songs: songs.map((song) => Object.fromEntries(SONG_FIELDS.map((field) => [field, song[field] ?? null]))),
  };
  try {
    storage.setItem(PREFIX + videoId, JSON.stringify(draft));
    return savedAt;
  } catch {
    // Sem espaço ou armazenamento bloqueado: o editor continua, só sem rascunho.
    return null;
  }
}

const validTiming = (timing) => Array.isArray(timing?.beats) && typeof timing.timeSignature === 'string';
const validCifra = (cifra) => ['parts', 'chords', 'endings'].every((field) => Array.isArray(cifra?.[field]));
const validWave = (wave) => typeof wave?.peaks === 'string' && Number.isFinite(wave.start) && Number.isFinite(wave.perSecond);
const validRange = (range) => Number.isFinite(range?.from) && Number.isFinite(range?.to) && range.to > range.from;

/** Uma música do rascunho, com os campos ausentes preenchidos; null se ela não serve. */
function readSong(song, legacyDone) {
  if (song?.timing != null && !validTiming(song.timing)) return null;
  if (song?.model != null && !Array.isArray(song.model.beats)) return null;
  return {
    title: typeof song.title === 'string' ? song.title : '',
    composers: Array.isArray(song.composers) ? song.composers.filter((name) => typeof name === 'string') : [],
    // Rascunhos de antes do formato 3 têm quem toca num texto só (`artist`): vira um item da lista.
    performers: Array.isArray(song.performers) ? song.performers.filter((p) => typeof p?.name === 'string') : typeof song.artist === 'string' && song.artist.trim() ? [{ name: song.artist.trim() }] : [],
    arrangers: Array.isArray(song.arrangers) ? song.arrangers.filter((name) => typeof name === 'string') : [],
    source: typeof song.source === 'string' ? song.source : '',
    tracks: Array.isArray(song.tracks) ? song.tracks : [],
    key: typeof song.key === 'string' ? song.key : '',
    range: validRange(song.range) ? song.range : null,
    timeSignature: song.timeSignature ?? song.timing?.timeSignature ?? null,
    // Rascunhos de antes do compasso variável não têm as mudanças nem os livres.
    timing: song.timing && { meterChanges: [], freeMeasures: [], ...song.timing },
    model: song.model ?? null,
    cifra: validCifra(song.cifra) ? song.cifra : null,
    completed: Array.isArray(song.completed) ? song.completed : [],
    locks: Array.isArray(song.locks) ? song.locks.filter(Number.isInteger) : [],
    // A onda do som publicada no acervo (site/editor/waves.js), numa correção.
    wave: validWave(song.wave) ? song.wave : null,
    // O trecho confirmado (Músicas do vídeo). Rascunhos de antes dele: confirmadas se os trechos já
    // estavam concluídos (`rangesDone`, ou o tempo de todas, nos mais antigos).
    confirmed: typeof song.confirmed === 'boolean' ? song.confirmed : legacyDone,
  };
}

/**
 * O rascunho do vídeo ({ savedAt, songs, current, transcriber, acervoVersion, revisers, reviser,
 * newComposers, videoWave, noWave }), ou null se não houver um válido.
 */
export function loadDraft(storage, videoId) {
  let draft;
  try {
    draft = JSON.parse(storage.getItem(PREFIX + videoId) ?? 'null');
  } catch {
    return null;
  }
  const stored = draft?.version === DRAFT_VERSION ? draft.songs : null;
  if (!Array.isArray(stored) || stored.length === 0) return null;
  const legacyDone = typeof draft.rangesDone === 'boolean' ? draft.rangesDone : stored.every((song) => Array.isArray(song?.completed) && song.completed.includes('tempo'));
  const songs = stored.map((song) => readSong(song, legacyDone));
  if (songs.includes(null)) return null;
  const current = Number.isInteger(draft.current) && draft.current < songs.length ? draft.current : 0;
  return {
    savedAt: draft.savedAt,
    songs,
    current,
    transcriber: typeof draft.transcriber === 'string' ? draft.transcriber : '',
    acervoVersion: Number.isInteger(draft.acervoVersion) ? draft.acervoVersion : 0,
    revisers: Array.isArray(draft.revisers) ? draft.revisers.filter((name) => typeof name === 'string') : [],
    reviser: typeof draft.reviser === 'string' ? draft.reviser : '',
    newComposers: readNewComposers(draft.newComposers),
    // A onda do vídeo inteiro (leve), ouvida antes de marcar as músicas; só no rascunho.
    videoWave: validWave(draft.videoWave) ? draft.videoWave : null,
    // Marcar sem ouvir: os trechos marcados sem a onda do vídeo (a régua aparece mesmo assim).
    noWave: draft.noWave === true,
  };
}

/** O cadastro dos compositores novos (nome → { aliases, link }, os dois em texto); {} se estragado. */
function readNewComposers(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const text = (item) => (typeof item === 'string' ? item : '');
  return Object.fromEntries(Object.entries(value).map(([name, record]) => [name, { aliases: text(record?.aliases), link: text(record?.link) }]));
}

export function removeDraft(storage, videoId) {
  storage.removeItem(PREFIX + videoId);
}

/** A etapa em que a música parou: trechos, tempo, cifras ou revisao. */
export function stepOf(song) {
  if (!song.timing) return 'trechos';
  if (!song.completed.includes('tempo')) return 'tempo';
  if (!song.completed.includes('chart')) return 'cifras';
  return 'revisao';
}

const VIDEO_ID = /^[\w-]{11}$/;

/**
 * Os rascunhos guardados ({ videoId, ...o que loadDraft devolve }), do mais recente ao mais antigo.
 * Os de envios em avaliação ficam de fora: abrem pelo link da moderação.
 */
export function listDrafts(storage) {
  const drafts = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(PREFIX)) continue;
    const videoId = key.slice(PREFIX.length);
    if (!VIDEO_ID.test(videoId)) continue;
    const draft = loadDraft(storage, videoId);
    if (draft) drafts.push({ videoId, ...draft });
  }
  return drafts.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
}
