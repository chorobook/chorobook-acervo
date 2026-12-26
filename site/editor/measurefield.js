// O campo de escrever os acordes de um compasso, aberto sobre a célula dele: o mesmo na linear e na
// grade das Cifras. Enter grava, Esc desiste, Tab grava e vai ao compasso seguinte (Shift+Tab, ao
// anterior); sair do campo também grava. `caret` põe o cursor numa palavra (a do tempo do duplo
// clique); sem ele, o texto todo fica selecionado. O teclado de símbolos (ChordPad) aparece com o
// campo, depois de `anchor`.

export class MeasureField {
  /** @param {import('./chordpad.js').ChordPad} pad */
  constructor(pad) {
    this.pad = pad;
  }

  /**
   * @param {{ cell: HTMLElement, container: HTMLElement, anchor: HTMLElement, text: string,
   *   caret?: [number, number] | null, label: string, onClose: (text: string | null, step: number) => void,
   *   check?: (text: string) => string | null }} `check`: o que está errado no texto (o campo fica vermelho)
   *   options `container`: o elemento posicionado onde o campo entra (ele rola junto com a célula);
   *   `anchor`: o teclado aparece depois dele; `onClose(texto, passo)`: texto null se desistiu,
   *   passo 1 ou -1 com Tab.
   */
  open({ anchor, ...options }) {
    const input = openField(options);
    this.pad.attach(input, { anchor });
    return input;
  }
}

function openField({ cell, container, text, caret = null, label, onClose, check = () => null }) {
  const input = document.createElement('input');
  input.className = 'field mfield';
  input.type = 'text';
  input.autocomplete = 'off';
  input.value = text;
  input.setAttribute('aria-label', label);
  const box = container.getBoundingClientRect();
  const rect = cell.getBoundingClientRect();
  Object.assign(input.style, {
    left: `${rect.left - box.left + container.scrollLeft}px`,
    top: `${rect.top - box.top + container.scrollTop}px`,
    width: `${Math.max(rect.width, 160)}px`,
    height: `${rect.height}px`,
  });
  container.append(input);
  // O que não é acorde (check diz o que está errado): o campo fica vermelho enquanto estiver assim.
  const validate = () => {
    const problem = check(input.value);
    input.classList.toggle('mfield--bad', problem !== null);
    input.setAttribute('aria-invalid', String(problem !== null));
    input.title = problem ?? '';
  };
  input.addEventListener('input', validate);
  validate();
  input.focus();
  if (caret) input.setSelectionRange(...caret);
  else input.select();
  let closed = false;
  const close = (save, step = 0) => {
    if (closed) return;
    closed = true;
    const value = input.value;
    input.remove();
    onClose(save ? value : null, step);
  };
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') close(true);
    else if (event.key === 'Escape') close(false);
    else if (event.key === 'Tab') {
      event.preventDefault();
      close(true, event.shiftKey ? -1 : 1);
    }
  });
  input.addEventListener('blur', () => close(true));
  return input;
}
