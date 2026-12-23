// Rascunhos do editor no navegador (localStorage), um por vídeo. Nada sai do computador.

const PREFIX = 'chorobook-editor:';
/** Sobe quando o formato do rascunho muda de um jeito que os antigos não servem mais. */
const DRAFT_VERSION = 1;
const FIELDS = ['title', 'range', 'timeSignature', 'timing', 'model', 'completed'];

/** Guarda o que o editor tem do vídeo; devolve o instante salvo, ou null se não deu. */
export function saveDraft(storage, videoId, doc) {
  const savedAt = new Date().toISOString();
  const draft = { version: DRAFT_VERSION, savedAt };
  for (const field of FIELDS) draft[field] = doc[field] ?? null;
  try {
    storage.setItem(PREFIX + videoId, JSON.stringify(draft));
    return savedAt;
  } catch {
    // Sem espaço ou armazenamento bloqueado: o editor continua, só sem rascunho.
    return null;
  }
}

const validTiming = (timing) => Array.isArray(timing?.beats) && typeof timing.timeSignature === 'string';
const validRange = (range) => Number.isFinite(range?.from) && Number.isFinite(range?.to) && range.to > range.from;

/** O rascunho do vídeo, ou null se não houver um válido. Campos ausentes vêm como null. */
export function loadDraft(storage, videoId) {
  let draft;
  try {
    draft = JSON.parse(storage.getItem(PREFIX + videoId) ?? 'null');
  } catch {
    return null;
  }
  if (draft?.version !== DRAFT_VERSION) return null;
  if (draft.timing != null && !validTiming(draft.timing)) return null;
  if (draft.model != null && !Array.isArray(draft.model.beats)) return null;
  return {
    savedAt: draft.savedAt,
    title: typeof draft.title === 'string' ? draft.title : '',
    range: validRange(draft.range) ? draft.range : null,
    timeSignature: draft.timeSignature ?? draft.timing?.timeSignature ?? null,
    timing: draft.timing ?? null,
    model: draft.model ?? null,
    completed: Array.isArray(draft.completed) ? draft.completed : [],
  };
}

export function removeDraft(storage, videoId) {
  storage.removeItem(PREFIX + videoId);
}
