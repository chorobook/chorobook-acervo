// O teclado de símbolos das Cifras: as notas, as alterações, as qualidades mais comuns no choro e os
// símbolos (N.C., breque, %, "/" continua), para escrever sem decorar a grafia. Um teclado só serve ao
// campo do compasso (MeasureField), na linear e na grade: quem abre o campo chama attach, e o teclado
// aparece logo depois de `anchor`. As teclas não tiram o foco do campo, e o que elas escrevem entra no
// desfazer do próprio campo (Ctrl+Z). Embaixo, a ajuda dos acordes mais complicados (`help`).
//
// Com compassos selecionados e nenhum campo aberto (idle), o teclado é também o lugar das ações da
// seleção: quem chama entrega o cabeçalho (o que está selecionado, copiar, colar...) e as linhas dela
// (as partes, as casas), que valem para a seleção e ficam inertes enquanto se escreve num campo. O
// teclado fica preso embaixo da tela, à vista mesmo no fim de uma música longa; o alfinete no canto o
// solta (volta ao lugar dele na página) e prende de novo, e quem chama guarda a escolha (onPin).
//
// As linhas de Marca e de Duração ficam à vista, desativadas: mostram o que vem depois (fermata, segno,
// coda e a partitura), sem a pessoa procurar.

import { icon } from './icons.js';

/**
 * Cada linha: o rótulo e as teclas. `add` diz o que a tecla faz; `small`, o atalho que ela mostra.
 * `needs`: a tecla só vale depois de uma nota (`note`: ♭ e ♯, também no baixo) ou num acorde começado e
 * ainda sem baixo (`chord`: as qualidades e a barra do baixo); antes disso, fica apagada.
 */
const ROWS = [
  ['Nota', ['C', 'D', 'E', 'F', 'G', 'A', 'B'].map((note) => ({ text: note, small: note.toLowerCase(), add: 'word', value: note }))],
  ['Alteração', [
    { text: '♭', small: 'b', add: 'text', value: 'b', needs: 'note' },
    { text: '♯', small: '#', add: 'text', value: '#', needs: 'note' },
    { text: '/', small: '/', add: 'text', value: '/', title: 'O baixo: A7/C♯', needs: 'chord' },
  ]],
  ['Qualidade', [['m', '-'], ['7'], ['m7'], ['7M', '^'], ['6'], ['°', 'o'], ['ø', 'h', 'm7(b5)'], ['7(9)'], ['7(b9)'], ['sus4']].map(([text, small, value]) => ({
    text: text.replace('b9', '♭9'),
    small,
    add: 'text',
    value: value ?? text,
    needs: 'chord',
  }))],
  ['Símbolo', [
    { text: 'N.C.', small: 'nc', add: 'word', value: 'N.C.', cls: 'chordpad__key--nc', title: 'Sem acorde: a harmonia para e a melodia segue' },
    { text: '𝄽 breque', small: 'brk', add: 'word', value: 'breque', cls: 'chordpad__key--stop', title: 'Breque: todos param até o próximo acorde' },
    { text: '%', small: '%', add: 'word', value: '%', title: 'O compasso anterior de novo' },
    { text: '/ continua', small: '/', add: 'hold', cls: 'chordpad__key--wide', title: 'O acorde de antes continua neste tempo: "/ breque" põe o breque só no tempo 2' },
    { text: '␣ próximo tempo', small: 'espaço', add: 'next', cls: 'chordpad__key--wide' },
    { text: '⌫', small: '⌫', add: 'back', title: 'Apaga' },
    { text: '↶', small: 'Ctrl Z', add: 'undo', title: 'Desfaz' },
  ]],
  ['Marca · depois', ['𝄐 fermata', '𝄋 segno', '𝄌 coda', 'Fim'].map((text) => ({ text, later: 'Depois: vai para as marcas, como o breque' }))],
  ['Duração · partitura', ['𝅝', '𝅗𝅥', '♩', '♪', '𝅘𝅥𝅯', '𝄽 pausa', '.'].map((text) => ({ text, later: 'Com a partitura: a duração de cada nota' }))],
];

export class ChordPad {
  /**
   * @param {{ help?: HTMLElement, pinned?: boolean, onPin?: (pinned: boolean) => void }} options `help`: a
   * ajuda de escrever, embaixo das teclas; `pinned`: preso embaixo da tela (o alfinete muda e chama onPin).
   */
  constructor({ help, pinned = true, onPin = () => {} } = {}) {
    this.root = document.createElement('div');
    this.root.className = 'chordpad';
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Teclado de símbolos');
    this.root.hidden = true;
    this.input = null;
    // O cabeçalho e as linhas da seleção (idle) entram aqui: antes das teclas e depois dos símbolos.
    this.head = document.createElement('div');
    this.head.className = 'chordpad__head';
    this.pin = document.createElement('button');
    this.pin.type = 'button';
    this.pin.className = 'sq sq--small chordpad__pin';
    this.pin.append(icon('pin', 14));
    this.pin.addEventListener('click', () => {
      this.setPinned(!this.pinned);
      onPin(this.pinned);
    });
    this.setPinned(pinned);
    const top = document.createElement('div');
    top.className = 'chordpad__top';
    top.append(this.head, this.pin);
    this.selRows = document.createElement('div');
    this.selRows.className = 'chordpad__sel';
    this.writing = [];
    this.single = true;
    const rows = ROWS.map(([label, keys]) => this.row(label, keys));
    const symbols = ROWS.findIndex(([label]) => label === 'Símbolo') + 1;
    this.root.replaceChildren(top, ...rows.slice(0, symbols), this.selRows, ...rows.slice(symbols));
    if (help) this.root.append(help);
    // Nada no teclado tira o foco do campo (nem abrir a ajuda): o campo fecharia. Só os campos da
    // seleção (o nome de outra parte) recebem o foco.
    this.root.addEventListener('mousedown', (event) => {
      if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
    });
    this.onBlur = () => this.detach();
    // A cada tecla ou clique no campo, as teclas que pedem uma nota antes acendem ou apagam.
    this.onCaret = () => this.refresh();
  }

  /** Preso embaixo da tela ou no lugar dele na página. */
  setPinned(pinned) {
    this.pinned = pinned;
    this.root.classList.toggle('chordpad--pinned', pinned);
    this.pin.setAttribute('aria-pressed', String(pinned));
    this.pin.title = pinned ? 'Soltar o teclado (volta ao lugar dele, depois da grade)' : 'Prender o teclado embaixo da tela';
    this.pin.setAttribute('aria-label', this.pin.title);
  }

  /**
   * A tecla vale agora? Sem campo e com vários compassos selecionados, nenhuma que escreve (escrever é
   * num compasso só; ficam o desfazer e as ações da seleção). As que pedem uma nota antes, só com campo.
   */
  allows(key) {
    if (!this.input && !this.single && key.add !== 'undo') return false;
    const { needs } = key;
    if (!needs) return true;
    if (!this.input) return false;
    const chord = this.input.value.slice(0, this.input.selectionStart).split(/\s/).at(-1);
    if (needs === 'note') return /^[A-Ga-g]/.test(chord.split('/').at(-1));
    return /^[A-Ga-g]/.test(chord) && !chord.includes('/');
  }

  refresh() {
    for (const [button, key] of this.writing) button.disabled = !this.allows(key);
  }

  row(label, keys) {
    const row = document.createElement('div');
    row.className = 'chordpad__row';
    const name = document.createElement('span');
    name.className = 'chordpad__label';
    name.textContent = label;
    row.append(name, ...keys.map((key) => this.key(key)));
    return row;
  }

  key(key) {
    if (key instanceof Element) return key;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `chordpad__key ${key.cls ?? ''}`.trim();
    button.textContent = key.text;
    if (key.small) {
      const small = document.createElement('small');
      small.textContent = key.small;
      button.append(small);
    }
    button.title = key.later ?? key.title ?? '';
    button.disabled = Boolean(key.later || key.disabled);
    if (key.pressed !== undefined) button.setAttribute('aria-pressed', String(key.pressed));
    // As teclas que escrevem (as das linhas da seleção têm `run`): acendem e apagam conforme o campo.
    if (key.add && !key.later) this.writing.push([button, key]);
    if (key.needs) button.title ||= 'Depois de uma nota';
    button.addEventListener('click', () => (key.run ? key.run(button) : this.press(key)));
    return button;
  }

  /**
   * Sem campo aberto, o teclado à vista depois de `anchor` (com um compasso selecionado): uma tecla
   * chama onPress(tecla), e o editor abre o campo e faz a tecla valer nele. `head` (um elemento) vai no
   * topo; `rows` ([rótulo, teclas]) são as ações da seleção: cada tecla com `run(botão)`, ou um elemento.
   * `single`: um compasso só selecionado (com vários, as teclas de escrever ficam apagadas).
   */
  idle({ anchor, onPress, head = null, rows = [], single = true }) {
    this.idleOptions = { anchor, onPress };
    this.single = single;
    // O mesmo cabeçalho fica onde está (recolocá-lo tiraria o foco da barra de escrever).
    if (this.head.firstChild !== head) this.head.replaceChildren(...(head ? [head] : []));
    this.selRows.replaceChildren(...rows.map(([label, keys]) => this.row(label, keys)));
    if (this.input) return;
    this.refresh();
    this.place(anchor);
    this.root.hidden = false;
  }

  /** Sem seleção: o teclado some (fica só com um campo aberto) e leva as ações da seleção. */
  hide() {
    this.idleOptions = null;
    this.head.replaceChildren();
    this.selRows.replaceChildren();
    if (!this.input) this.root.hidden = true;
  }

  /**
   * Escrevendo num campo, as ações da seleção não valem (ficam à vista, apagadas); menos o próprio
   * campo, quando ele mora no cabeçalho (a barra de escrever, como a de fórmulas do Excel).
   */
  typing(on) {
    this.head.inert = on && !this.head.contains(this.input);
    this.selRows.inert = on;
  }

  /** O teclado logo depois de `anchor`; já estando lá, não se move (mover tiraria o foco do campo). */
  place(anchor) {
    if (anchor.nextElementSibling !== this.root) anchor.after(this.root);
  }

  /** Mostra o teclado para `input`, logo depois de `anchor`. */
  attach(input, { anchor }) {
    if (this.input) this.detach();
    this.input = input;
    this.typing(true);
    this.place(anchor);
    this.root.hidden = false;
    input.addEventListener('blur', this.onBlur);
    for (const type of ['input', 'keyup', 'mouseup', 'select']) input.addEventListener(type, this.onCaret);
    this.refresh();
  }

  detach() {
    if (!this.input) return;
    this.input.removeEventListener('blur', this.onBlur);
    for (const type of ['input', 'keyup', 'mouseup', 'select']) this.input.removeEventListener(type, this.onCaret);
    this.input = null;
    this.typing(false);
    this.refresh();
    // Com a seleção ainda lá, o teclado continua à vista.
    if (this.idleOptions) this.place(this.idleOptions.anchor);
    else this.root.hidden = true;
  }

  /** O cursor está no começo de um acorde (depois de espaço, do "/" do baixo ou no começo do campo). */
  atWordStart() {
    return /(^|[\s/])$/.test(this.input.value.slice(0, this.input.selectionStart));
  }

  /** Escreve no lugar do cursor como se digitado: entra no desfazer do campo. */
  type(text) {
    if (!document.execCommand('insertText', false, text)) this.input.setRangeText(text, this.input.selectionStart, this.input.selectionEnd, 'end');
  }

  press(key) {
    const input = this.input;
    if (!input) {
      this.idleOptions?.onPress(key);
      return;
    }
    input.focus();
    if (key.add === 'undo') document.execCommand('undo');
    else if (key.add === 'back') document.execCommand('delete');
    else if (key.add === 'next') this.type(' ');
    else if (key.add === 'hold') this.type(`${this.atWordStart() ? '' : ' '}/ `);
    // Um acorde novo começa depois de um espaço (o texto selecionado é trocado, como ao digitar).
    else if (key.add === 'word') this.type(this.atWordStart() || input.selectionStart !== input.selectionEnd ? key.value : ` ${key.value}`);
    else this.type(key.value);
  }
}
