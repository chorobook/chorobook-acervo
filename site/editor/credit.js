// O crédito no editor: numa transcrição nova, quem transcreve; numa correção de uma transcrição do
// acervo, o autor fica (o crédito de quem começou não sai) e quem corrige entra nas correções.
// Sem DOM, para ter testes.

import { withReviser } from '../vendor/chorobook.js';

/** Correção: o rascunho veio do acervo (não é um envio em moderação) e a transcrição já tem autor. */
export function isCorrection({ envio = null, acervoVersion = 0, transcriber = '' }) {
  return !envio && acervoVersion > 0 && transcriber.trim() !== '';
}

/** O nome que a revisão pede: o de quem transcreve, numa transcrição nova; o de quem corrige, numa correção. */
export function creditName(doc) {
  return isCorrection(doc) ? (doc.reviser ?? '') : (doc.transcriber ?? '');
}

/** Quem corrigiu, para o documento: numa correção, com quem corrige agora no fim (sem repetir nem repetir o autor). */
export function revisersOf(doc) {
  const revisers = doc.revisers ?? [];
  return isCorrection(doc) ? withReviser(doc.transcriber, revisers, doc.reviser ?? '') : revisers;
}
