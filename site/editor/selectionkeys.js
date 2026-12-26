// As teclas da seleção de compassos, as mesmas em Tempo e em Cifras: cada etapa diz o que cada ação
// faz nela (as que não existem lá ficam de fora). Vão para a etapa aberta. Sem DOM, para ter testes.
//
//   Esc        clear     tira a seleção
//   ← →        moveX     andam com a seleção (Shift: estende); sem seleção, ficam com o player
//   ↑ ↓        moveY     na grade, a linha de cima ou de baixo (Shift: estende)
//   Delete     remove    apaga (Tempo: os compassos, nas pontas; Cifras: os acordes, ou a parte
//                        escolhida, sem compassos selecionados: `removable`)
//   Enter, F2  edit      abre o que está escrito no compasso (Tempo: o andamento; Cifras: os
//                        acordes), com um só
//   digitar    type      começa a escrever no compasso, com a tecla digitada (`typeable` diz quais)
//   Ctrl+C/X/V copy, cut, paste
//   L          lock      trava ou destrava (Tempo)

/**
 * Faz a ação da tecla de `event`, se a etapa tem: `actions` com { selection, clear, remove, edit, copy,
 * cut, paste, lock, moveX(passo, estender), moveY(direção, estender), type(compasso, tecla),
 * typeable(tecla) } (as que faltam não valem). Esc vale também sem seleção, com `clearable`, e Delete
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
  const single = selection.from === selection.to;
  if ((event.key === 'Enter' || event.key === 'F2') && !mod && single) return run(actions.edit && (() => actions.edit(selection.from)));
  if (!mod && !event.altKey) {
    const x = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (x) return run(actions.moveX && (() => actions.moveX(x, event.shiftKey)));
    const y = { ArrowUp: 'up', ArrowDown: 'down' }[event.key];
    if (y) return run(actions.moveY && (() => actions.moveY(y, event.shiftKey)));
  }
  // Uma tecla de escrever (um caractere, sem Ctrl/Alt) começa a escrever no compasso, como numa planilha.
  if (event.key.length === 1 && !mod && !event.altKey && single && actions.typeable?.(event.key)) return run(actions.type && (() => actions.type(selection.from, event.key)));
  if (mod && !event.altKey && !event.shiftKey) {
    if (key === 'c') return run(actions.copy);
    if (key === 'x') return run(actions.cut);
    if (key === 'v') return run(actions.paste);
  }
  if (key === 'l' && !mod && !event.altKey) return run(actions.lock);
  return false;
}
