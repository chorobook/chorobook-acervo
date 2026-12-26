// O teclado de símbolos das Cifras: as notas, as alterações, as qualidades mais comuns no choro e os
// símbolos (N.C., breque, %, "/" continua), para escrever sem decorar a grafia. Um teclado só serve ao
// campo do compasso (MeasureField), na linear e na grade: quem abre o campo chama attach, e o teclado
// aparece logo depois de `anchor`. As teclas não tiram o foco do campo, e o que elas escrevem entra no
// desfazer do próprio campo (Ctrl+Z). Embaixo, a ajuda dos acordes mais complicados (`help`).
//
// As linhas de Marca e de Duração ficam à vista, desativadas: mostram o que vem depois (fermata, segno,
// coda e a partitura), sem a pessoa procurar.

/** Cada linha: o rótulo e as teclas. `add` diz o que a tecla faz; `small`, o atalho que ela mostra. */
const ROWS = [
  ['Nota', ['C', 'D', 'E', 'F', 'G', 'A', 'B'].map((note) => ({ text: note, small: note.toLowerCase(), add: 'word', value: note }))],
  ['Alteração', [
    { text: '♭', small: 'b', add: 'text', value: 'b' },
    { text: '♯', small: '#', add: 'text', value: '#' },
    { text: '/', small: '/', add: 'text', value: '/', title: 'O baixo: A7/C♯' },
  ]],
  ['Qualidade', [['m', '-'], ['7'], ['m7'], ['7M', '^'], ['6'], ['°', 'o'], ['ø', 'h', 'm7(b5)'], ['7(9)'], ['7(b9)'], ['sus4']].map(([text, small, value]) => ({
    text: text.replace('b9', '♭9'),
    small,
    add: 'text',
    value: value ?? text,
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
  ['Marca · depois', ['𝄐 fermata', '𝄋 segno', '𝄌 coda', 'Fim', '1. 2. casa'].map((text) => ({ text, later: 'Depois: vai para as marcas, como o breque' }))],
  ['Duração · partitura', ['𝅝', '𝅗𝅥', '♩', '♪', '𝅘𝅥𝅯', '𝄽 pausa', '.'].map((text) => ({ text, later: 'Com a partitura: a duração de cada nota' }))],
];

export class ChordPad {
  /** @param {{ help?: HTMLElement }} options `help`: a ajuda de escrever, embaixo das teclas. */
  constructor({ help } = {}) {
    this.root = document.createElement('div');
    this.root.className = 'chordpad';
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Teclado de símbolos');
    this.root.hidden = true;
    this.input = null;
    this.root.replaceChildren(...ROWS.map(([label, keys]) => this.row(label, keys)));
    if (help) this.root.append(help);
    // Nada no teclado tira o foco do campo (nem abrir a ajuda): o campo fecharia.
    this.root.addEventListener('mousedown', (event) => event.preventDefault());
    this.onBlur = () => this.detach();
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
    button.disabled = Boolean(key.later);
    button.addEventListener('click', () => this.press(key));
    return button;
  }

  /**
   * Sem campo aberto, o teclado à vista depois de `anchor` (com um compasso selecionado): uma tecla
   * chama onPress(tecla), e o editor abre o campo e faz a tecla valer nele.
   */
  idle({ anchor, onPress }) {
    this.idleOptions = { anchor, onPress };
    if (this.input) return;
    anchor.after(this.root);
    this.root.hidden = false;
  }

  /** Sem seleção: o teclado some (fica só com um campo aberto). */
  hide() {
    this.idleOptions = null;
    if (!this.input) this.root.hidden = true;
  }

  /** Mostra o teclado para `input`, logo depois de `anchor`. */
  attach(input, { anchor }) {
    if (this.input) this.detach();
    this.input = input;
    anchor.after(this.root);
    this.root.hidden = false;
    input.addEventListener('blur', this.onBlur);
  }

  detach() {
    if (!this.input) return;
    this.input.removeEventListener('blur', this.onBlur);
    this.input = null;
    // Com a seleção ainda lá, o teclado continua à vista.
    if (this.idleOptions) this.idleOptions.anchor.after(this.root);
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
