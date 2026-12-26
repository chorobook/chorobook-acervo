// As teclas da seleção de compassos, as mesmas em Tempo e em Cifras: cada etapa diz o que cada ação
// faz nela (as que não existem lá ficam de fora). Vão para a etapa aberta. Sem DOM, para ter testes.
//
//   Esc        clear     tira a seleção
//   Delete     remove    apaga (Tempo: os compassos, nas pontas; Cifras: os acordes, ou a parte
//                        escolhida, sem compassos selecionados: `removable`)
//   Enter      edit      escreve no compasso (Tempo: o andamento; Cifras: os acordes), com um só
//   Ctrl+C/X/V copy, cut, paste
//   L          lock      trava ou destrava (Tempo)

/**
 * Faz a ação da tecla de `event`, se a etapa tem: `actions` com { selection, clear, remove, edit, copy,
 * cut, paste, lock } (as que faltam não valem). Esc vale também sem seleção, com `clearable`, e Delete
 * com `removable`. Devolve
 * se tratou (e então a tecla não segue adiante).
 */
export function selectionKey(event, actions) {
  const { selection, clearable = false, removable = false } = actions;
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  const run = (action) => {
    if (!action) return false;
    event.preventDefault();
    action();
    return true;
  };
  if (event.key === 'Escape' && !mod) return selection || clearable ? run(actions.clear) : false;
  const remove = (event.key === 'Delete' || event.key === 'Backspace') && !mod && !event.altKey;
  // Sem compassos selecionados, o Delete ainda vale com `removable` (nas Cifras, a parte escolhida).
  if (remove && !selection && removable) return run(actions.remove);
  if (!selection) return false;
  if (remove) return run(actions.remove);
  if (event.key === 'Enter' && !mod && selection.from === selection.to) return run(actions.edit && (() => actions.edit(selection.from)));
  if (mod && !event.altKey && !event.shiftKey) {
    if (key === 'c') return run(actions.copy);
    if (key === 'x') return run(actions.cut);
    if (key === 'v') return run(actions.paste);
  }
  if (key === 'l' && !mod && !event.altKey) return run(actions.lock);
  return false;
}
