// O campo dos compositores (painel 4): os nomes escolhidos em etiquetas (× tira), e uma caixa que
// busca na lista do acervo. Enter (ou escolher da lista) põe o nome: o da lista, também quando se
// escreve um apelido; um nome parecido com um da lista pergunta "você quis dizer…?", para não
// duplicar; um nome novo entra como foi escrito.

import { resolveName } from './composers.js';

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

export class ComposerField {
  /** `onChange(names)` a cada nome posto ou tirado. */
  constructor({ chips, input, list, ask }, { onChange }) {
    Object.assign(this, { chips, input, list, ask, onChange });
    this.names = [];
    this.catalog = null;
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      this.take(input.value);
    });
    // Escolher uma opção da lista não aperta Enter: entra pelo valor igual a um nome dela.
    input.addEventListener('input', () => {
      if (this.catalog?.names.includes(input.value)) this.take(input.value);
    });
  }

  /** Os nomes da música, a lista do acervo e se dá para mudar (a revisão concluída trava). */
  render(names, catalog, disabled) {
    this.names = names;
    if (catalog !== this.catalog) {
      this.catalog = catalog;
      this.list.replaceChildren(...catalog.names.map((name) => Object.assign(document.createElement('option'), { value: name })));
    }
    this.input.disabled = disabled;
    this.chips.replaceChildren(...names.map((name) => this.chip(name, disabled)));
  }

  chip(name, disabled) {
    const chip = node('span', 'rcomposer', null, name);
    // Fora da lista (com a lista carregada): nome novo, cadastrado embaixo do campo.
    if (this.catalog?.names.length && !resolveName(this.catalog, name).name) {
      chip.classList.add('rcomposer--new');
      chip.title = 'Não está na lista do acervo: cadastre embaixo';
    }
    if (disabled) return chip;
    const remove = node('button', 'rcomposer__remove', chip, '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Tirar ${name}`);
    remove.addEventListener('click', () => this.onChange(this.names.filter((other) => other !== name)));
    return chip;
  }

  /** O nome escrito: da lista, parecido (pergunta) ou novo. */
  take(text) {
    const typed = text.trim();
    if (!typed) return;
    const found = resolveName(this.catalog, typed);
    if (found.similar) {
      this.askSimilar(typed, found.similar);
      return;
    }
    this.add(found.name ?? typed);
  }

  add(name) {
    this.input.value = '';
    this.ask.hidden = true;
    if (!this.names.includes(name)) this.onChange([...this.names, name]);
  }

  askSimilar(typed, similar) {
    const choice = (text, name, title) => {
      const button = node('button', 'btn btn--small', null, text);
      button.type = 'button';
      button.title = title;
      button.addEventListener('click', () => this.add(name));
      return button;
    };
    this.ask.replaceChildren(
      node('span', '', null, 'Você quis dizer'),
      ...similar.slice(0, 3).map((name) => choice(name, name, `Usar ${name}, da lista do acervo`)),
      node('span', '', null, 'ou'),
      choice(`"${typed}" mesmo`, typed, 'É outra pessoa: entra como foi escrito'),
    );
    this.ask.hidden = false;
  }
}
