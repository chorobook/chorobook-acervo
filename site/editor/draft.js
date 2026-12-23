// Rascunhos do editor no navegador (localStorage), um por vídeo. Nada sai do computador.

const PREFIX = 'chorobook-editor:';
/** Sobe quando o formato do rascunho muda de um jeito que os antigos não servem mais. */
const DRAFT_VERSION = 1;

export function saveDraft(storage, videoId, { title, timing, model }) {
  const draft = { version: DRAFT_VERSION, savedAt: new Date().toISOString(), title, timing, model };
  try {
    storage.setItem(PREFIX + videoId, JSON.stringify(draft));
    return true;
  } catch {
    // Sem espaço ou armazenamento bloqueado: o editor continua, só sem rascunho.
    return false;
  }
}

/** O rascunho do vídeo, ou null se não houver um válido. */
export function loadDraft(storage, videoId) {
  let draft;
  try {
    draft = JSON.parse(storage.getItem(PREFIX + videoId) ?? 'null');
  } catch {
    return null;
  }
  if (draft?.version !== DRAFT_VERSION) return null;
  const { timing, model } = draft;
  if (!Array.isArray(timing?.beats) || typeof timing.timeSignature !== 'string' || !Array.isArray(model?.beats)) return null;
  return draft;
}

export function removeDraft(storage, videoId) {
  storage.removeItem(PREFIX + videoId);
}
