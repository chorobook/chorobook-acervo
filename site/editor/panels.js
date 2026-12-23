// Painéis recolhíveis (1 Trechos, 2 Tempo, 3 Cifras, 4 Revisão): o cabeçalho abre e fecha o corpo e
// mostra o número da etapa (ou ✓ quando concluída) e um resumo.

import { icon } from './icons.js';

export class Panels {
  constructor(root = document) {
    this.panels = new Map();
    for (const section of root.querySelectorAll('[data-panel]')) {
      const head = section.querySelector('.panel__head');
      const body = section.querySelector('.panel__body');
      const badge = section.querySelector('.panel__badge');
      const panel = { head, body, badge, number: badge.textContent, summary: section.querySelector('.panel__summary') };
      head.addEventListener('click', () => this.open(section.dataset.panel, head.getAttribute('aria-expanded') !== 'true'));
      this.panels.set(section.dataset.panel, panel);
    }
  }

  open(name, open = true) {
    const { head, body } = this.panels.get(name);
    head.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
  }

  /** Etapa concluída: fecha o painel `done`, abre o `next` e rola até ele. */
  advance(done, next) {
    this.open(done, false);
    this.open(next, true);
    this.panels.get(next).head.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** Resumo do cabeçalho e se a etapa está concluída. */
  set(name, { summary, done }) {
    const panel = this.panels.get(name);
    if (summary !== undefined) panel.summary.textContent = summary;
    if (done === undefined || done === panel.done) return;
    panel.done = done;
    panel.badge.classList.toggle('panel__badge--done', done);
    panel.badge.replaceChildren(done ? icon('check', 14, 3) : panel.number);
    panel.badge.setAttribute('role', done ? 'img' : 'presentation');
    panel.badge.setAttribute('aria-label', done ? 'concluído' : '');
  }
}
