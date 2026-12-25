// O cadastro dos compositores novos na Revisão (newcomposers.js): para cada nome que não está na
// lista do acervo, as outras grafias e um link de referência. Vai junto com o envio.

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

export class NewComposerForm {
  /** `onChange(name, { aliases, link })` a cada campo mudado. */
  constructor(root, { onChange }) {
    Object.assign(this, { root, onChange });
    this.shown = '';
    this.inputs = new Map();
  }

  /** Os nomes novos e o que já foi escrito para cada um (nome → { aliases, link }). */
  render(names, records) {
    this.root.hidden = names.length === 0;
    const signature = names.join('\n');
    // Refazer os campos tiraria o foco de quem escreve: só quando a lista de nomes muda.
    if (signature !== this.shown) {
      this.shown = signature;
      this.build(names);
    }
    for (const [name, fields] of this.inputs) {
      for (const field of ['aliases', 'link']) {
        if (document.activeElement !== fields[field]) fields[field].value = records[name]?.[field] ?? '';
      }
    }
  }

  build(names) {
    this.inputs.clear();
    const head = node('p', 'rnew__head small');
    head.append(
      node('strong', '', null, names.length === 1 ? 'Compositor novo na lista do acervo' : 'Compositores novos na lista do acervo'),
      ` · o cadastro vai junto com o envio, e a moderação confere antes de entrar.`,
    );
    const rows = names.map((name) => {
      const row = node('div', 'rnew__row');
      node('span', 'rnew__name', row, name);
      const field = (key, label, placeholder, type) => {
        const input = node('input', 'field rnew__input', row);
        input.type = type;
        input.autocomplete = 'off';
        input.placeholder = placeholder;
        input.setAttribute('aria-label', `${label} de ${name}`);
        input.addEventListener('change', () => this.changed(name));
        return input;
      };
      this.inputs.set(name, {
        aliases: field('aliases', 'Outras grafias', 'Outras grafias, separadas por ponto e vírgula', 'text'),
        link: field('link', 'Link de referência', 'Link de referência (Wikipédia, Dicionário Cravo Albin…)', 'url'),
      });
      return row;
    });
    this.root.replaceChildren(head, ...rows);
  }

  changed(name) {
    const fields = this.inputs.get(name);
    this.onChange(name, { aliases: fields.aliases.value, link: fields.link.value.trim() });
  }
}
