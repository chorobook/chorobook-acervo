// Menu do clique direito: uma lista de ações perto do ponteiro. Fecha com Esc, com um clique fora
// ou ao escolher uma ação. As setas andam pelas ações. Um item pode ser um campo (`field`): escrever e
// dar Enter faz a ação com o texto (o nome de outra parte, por exemplo).

function node(tag, className, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

export class ContextMenu {
  constructor() {
    this.root = node('div', 'cmenu');
    this.root.setAttribute('role', 'menu');
    this.root.hidden = true;
    document.body.append(this.root);
    this.root.addEventListener('keydown', (event) => this.onKey(event));
    document.addEventListener('pointerdown', (event) => {
      if (!this.root.hidden && !this.root.contains(event.target)) this.close();
    });
    window.addEventListener('blur', () => this.close());
    window.addEventListener('resize', () => this.close());
  }

  get open() {
    return !this.root.hidden;
  }

  /**
   * Abre em (x, y) da janela. `items`: { label, key, run, disabled, title }, 'sep' (separador) ou
   * { field: { placeholder, label, run(texto) } } (um campo: Enter faz `run` com o que foi escrito).
   * `label` é o título do menu (para leitores de tela e no topo).
   */
  show(x, y, label, items) {
    const head = node('div', 'cmenu__label', label);
    const entries = items.map((item) => {
      if (item === 'sep') {
        const sep = node('div', 'cmenu__sep');
        sep.setAttribute('role', 'separator');
        return sep;
      }
      if (item.field) return this.field(item.field);
      const button = node('button', 'cmenu__item');
      button.type = 'button';
      button.setAttribute('role', 'menuitem');
      button.disabled = !!item.disabled;
      if (item.title) button.title = item.title;
      button.append(node('span', 'cmenu__text', item.label), node('span', 'cmenu__key', item.key ?? ''));
      button.addEventListener('click', () => {
        this.close();
        item.run();
      });
      return button;
    });
    this.root.setAttribute('aria-label', label);
    this.root.replaceChildren(head, ...entries);
    this.root.hidden = false;
    // Dentro da janela, mesmo perto da borda.
    const { width, height } = this.root.getBoundingClientRect();
    this.root.style.left = `${Math.max(4, Math.min(x, innerWidth - width - 4))}px`;
    this.root.style.top = `${Math.max(4, Math.min(y, innerHeight - height - 4))}px`;
    this.buttons()[0]?.focus();
  }

  field({ placeholder, label, run }) {
    const input = node('input', 'field cmenu__field');
    input.type = 'text';
    input.autocomplete = 'off';
    input.maxLength = 16;
    input.placeholder = placeholder;
    input.setAttribute('aria-label', label);
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || !input.value.trim()) return;
      event.preventDefault();
      this.close();
      run(input.value.trim());
    });
    return input;
  }

  close() {
    this.root.hidden = true;
  }

  buttons() {
    return [...this.root.querySelectorAll('.cmenu__item:not(:disabled)')];
  }

  onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const buttons = this.buttons();
    const index = buttons.indexOf(document.activeElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
  }
}
