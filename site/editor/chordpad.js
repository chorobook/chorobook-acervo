// O teclado de símbolos das Cifras: as notas, as alterações, as qualidades mais comuns no choro e os
// símbolos (N.C., breque, %, "/" continua), para escrever sem decorar a grafia. Um teclado só serve aos
// três campos de escrever (o do compasso, a casa de um acorde na Tocada e o campo da Leitura): quem
// abre um campo chama attach, e o teclado aparece logo depois de `anchor`. As teclas não tiram o foco
// do campo, e o que elas escrevem entra no desfazer do próprio campo (Ctrl+Z).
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
    { text: '%', small: '%', add: 'word', value: '%', many: true, title: 'O compasso anterior de novo' },
    { text: '/ continua', small: '/', add: 'hold', many: true, cls: 'chordpad__key--wide', title: 'O acorde de antes continua neste tempo: "/ breque" põe o breque só no tempo 2' },
    { text: '␣ próximo tempo', small: 'espaço', add: 'next', cls: 'chordpad__key--wide' },
    { text: '⌫', small: '⌫', add: 'back', title: 'Apaga' },
    { text: '↶', small: 'Ctrl Z', add: 'undo', title: 'Desfaz' },
  ]],
  ['Marca · depois', ['𝄐 fermata', '𝄋 segno', '𝄌 coda', 'Fim', '1. 2. casa'].map((text) => ({ text, later: 'Depois: vai para as marcas, como o breque' }))],
  ['Duração · partitura', ['𝅝', '𝅗𝅥', '♩', '♪', '𝅘𝅥𝅯', '𝄽 pausa', '.'].map((text) => ({ text, later: 'Com a partitura: a duração de cada nota' }))],
];

export class ChordPad {
  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'chordpad';
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Teclado de símbolos');
    this.root.hidden = true;
    this.input = null;
    this.single = false;
    this.root.replaceChildren(...ROWS.map(([label, keys]) => this.row(label, keys)));
    // A nota no começo de um acorde sai maiúscula (c d e… escrevem C D E…): o b minúsculo depois dela é o bemol.
    this.onKey = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !/^[a-g]$/.test(event.key) || !this.atWordStart()) return;
      event.preventDefault();
      this.type(event.key.toUpperCase());
    };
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
    if (key.many) button.dataset.many = '';
    // Sem tirar o foco do campo.
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => this.press(key));
    return button;
  }

  /**
   * Mostra o teclado para `input`, logo depois de `anchor`. `single`: o campo leva um acorde só (a casa
   * de um tempo): % e "/ continua" ficam desativados, e "próximo tempo" vai à casa seguinte (Tab).
   */
  attach(input, { anchor, single = false }) {
    if (this.input) this.detach();
    this.input = input;
    this.single = single;
    for (const button of this.root.querySelectorAll('[data-many]')) button.disabled = single;
    anchor.after(this.root);
    this.root.hidden = false;
    input.addEventListener('keydown', this.onKey);
    input.addEventListener('blur', this.onBlur);
  }

  detach() {
    if (!this.input) return;
    this.input.removeEventListener('keydown', this.onKey);
    this.input.removeEventListener('blur', this.onBlur);
    this.input = null;
    this.root.hidden = true;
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
    if (!input) return;
    input.focus();
    if (key.add === 'undo') document.execCommand('undo');
    else if (key.add === 'back') document.execCommand('delete');
    else if (key.add === 'next') {
      if (this.single) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      else this.type(' ');
    } else if (key.add === 'hold') this.type(`${this.atWordStart() ? '' : ' '}/ `);
    else if (key.add === 'word') {
      // Um acorde novo: na casa de um tempo, troca o que havia (menos o baixo depois de "/").
      if (this.single && !this.atWordStart()) input.select();
      this.type(this.atWordStart() || (this.single && input.selectionStart === 0) ? key.value : ` ${key.value}`);
    } else this.type(key.value);
  }
}
