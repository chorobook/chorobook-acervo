// Importar a cifra (painel 3), em duas etapas: 1. escolher a cifra (do computador) ou começar em
// branco; 2. importar inteira, com a forma da gravação, ou uma parte de cada vez. As duas
// começam no compasso selecionado; sem seleção, no 1 (inteira) ou logo depois do que já foi
// importado (por partes).

import { nextFreeMeasure, parseSong, songParts } from '../vendor/chorobook.js';
import { Switcher } from './switcher.js';

/** "A A B A" ou "A B C Final": as partes da cifra na ordem. */
export const formOf = (song) => song.parts.map((part) => part.label).join(' ');
/** A lista das cifras usadas antes, que saiu do editor: apagada do navegador de quem a tinha. */
const OLD_SONGS_KEY = 'chorobook-editor:cifras';

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

function item(title, detail, onClick) {
  const button = node('button', 'importer__item');
  button.type = 'button';
  node('span', 'importer__item-title', button, title);
  node('span', 'importer__item-detail', button, detail);
  button.addEventListener('click', onClick);
  return button;
}

const songTitle = (song) => (song.key ? `${song.title} (${song.key})` : song.title);
const byId = (id) => document.getElementById(id);

export class Importer {
  /**
   * `onSong(song, form, start)` importa inteira; `onPart(song, index, start)` põe uma parte e
   * devolve o compasso seguinte a ela (ou null se não deu); `onBlank()` e `onClose()`;
   * `onStart(measure)` quando o compasso é escrito no campo (a faixa marca e vai até ele).
   */
  constructor(storage, handlers) {
    this.storage = storage;
    this.handlers = handlers;
    this.ui = {
      root: byId('c-importer'),
      title: byId('c-imp-title'),
      close: byId('c-imp-close'),
      chosen: byId('c-imp-chosen'),
      file: byId('c-file'),
      pick: byId('c-imp-pick'),
      info: byId('c-file-info'),
      step: byId('c-imp-step2'),
      modes: byId('c-imp-modes'),
      start: byId('c-imp-start'),
      startHint: byId('c-imp-start-hint'),
      whole: byId('c-imp-whole'),
      form: byId('c-form'),
      run: byId('c-do-import'),
      parts: byId('c-imp-parts'),
      blank: byId('c-blank'),
    };
    try {
      storage.removeItem(OLD_SONGS_KEY);
    } catch {
      // Sem acesso ao armazenamento: nada a apagar.
    }
    this.song = null;
    this.mode = 'song';
    /** O compasso escrito à mão (1, 2...), ou null para seguir a sugestão. */
    this.typed = null;
    this.state = { available: false, open: false, cifra: null, count: 0, selection: null, title: '' };
    this.bind();
  }

  bind() {
    const { ui } = this;
    ui.close.addEventListener('click', () => this.handlers.onClose());
    ui.pick.addEventListener('click', () => ui.file.click());
    ui.file.addEventListener('change', () => this.readFile());
    this.modes = new Switcher(ui.modes, {
      label: 'Como importar',
      options: [
        { value: 'song', text: 'Inteira', title: 'A cifra toda, na ordem da forma da gravação' },
        { value: 'part', text: 'Por partes', title: 'Uma parte de cada vez, onde você quiser' },
      ],
      value: this.mode,
      onChange: (mode) => {
        this.mode = mode;
        this.typed = null;
        this.render(this.state);
      },
    });
    ui.start.addEventListener('input', () => {
      const value = Number.parseInt(ui.start.value, 10);
      this.typed = Number.isInteger(value) && value >= 1 ? value : null;
      if (this.typed !== null) this.handlers.onStart?.(this.start());
    });
    ui.run.addEventListener('click', () => this.handlers.onSong(this.song, ui.form.value || ui.form.placeholder, this.start()));
    ui.blank.addEventListener('click', () => this.handlers.onBlank());
  }

  async readFile() {
    const [file] = this.ui.file.files;
    this.ui.file.value = '';
    if (!file) return;
    try {
      this.choose(parseSong(JSON.parse(await file.text())));
      this.ui.info.textContent = '';
    } catch (error) {
      this.ui.info.textContent = `Não consegui ler a cifra: ${error.message}`;
    }
    this.render(this.state);
  }

  choose(song) {
    this.song = song;
    this.typed = null;
    this.ui.form.value = '';
    this.ui.form.placeholder = formOf(song);
  }

  /** Onde começar, contado a partir de 0, e por quê. */
  suggestion() {
    const { cifra, selection } = this.state;
    if (selection) return { measure: selection.from, why: 'Do compasso selecionado na faixa. Clique noutro para mudar.' };
    if (this.mode === 'part' && cifra) {
      const next = nextFreeMeasure(cifra);
      if (next > 0) return { measure: next, why: 'Logo depois do que já foi importado.' };
    }
    return { measure: 0, why: this.mode === 'song' ? 'Para pular a introdução, clique no compasso na faixa abaixo.' : 'Clique na faixa abaixo no compasso onde a parte começa.' };
  }

  start() {
    const measure = this.typed === null ? this.suggestion().measure : this.typed - 1;
    return Math.min(Math.max(0, measure), Math.max(0, this.state.count - 1));
  }

  /** `available`: dá para importar agora; `open`: aberto pelo botão (sem cifra, fica sempre à vista). */
  render(state) {
    const selectionMoved = state.selection?.from !== this.state.selection?.from;
    this.state = state;
    if (selectionMoved && state.selection) this.typed = null;
    const { ui } = this;
    const visible = state.available && (state.open || !state.cifra);
    ui.root.hidden = !visible;
    if (!visible) return;
    ui.title.textContent = state.cifra ? `Importar para ${state.title}` : `Importar a cifra de ${state.title}`;
    ui.close.hidden = !state.cifra;
    // Em branco só enquanto não há cifra nem uma escolhida; depois, importar é para trocar ou completar.
    ui.blank.hidden = !!state.cifra || !!this.song;
    // Escolhida, ela fica em destaque (o cartão) e o Trocar, discreto.
    ui.pick.textContent = this.song ? 'Trocar…' : 'Do computador…';
    ui.pick.classList.toggle('btn--quiet', !!this.song);
    ui.chosen.hidden = !this.song;
    if (this.song) {
      ui.chosen.querySelector('[data-chosen=title]').textContent = songTitle(this.song);
      ui.chosen.querySelector('[data-chosen=form]').textContent = `Forma ${formOf(this.song)}`;
    }
    ui.step.hidden = !this.song;
    if (!this.song) return;
    this.modes.set(this.mode);
    ui.start.max = String(state.count);
    if (document.activeElement !== ui.start || this.typed === null) ui.start.value = String(this.start() + 1);
    ui.startHint.textContent = this.typed === null ? this.suggestion().why : '';
    ui.whole.hidden = this.mode !== 'song';
    ui.run.textContent = state.cifra?.chords.length ? 'Importar no lugar das atuais' : 'Importar';
    ui.parts.hidden = this.mode !== 'part';
    ui.parts.replaceChildren(
      ...songParts(this.song).map((part) => {
        const endings = part.endings.map((n) => ` · casa ${n}`).join('');
        return item(`Parte ${part.name}`, `${part.length} compassos${endings}`, () => {
          const end = this.handlers.onPart(this.song, part.index, this.start());
          if (end !== null) this.typed = null;
        });
      }),
    );
  }
}
