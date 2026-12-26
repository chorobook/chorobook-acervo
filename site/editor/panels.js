// As etapas do editor (1 Trechos, 2 Tempo, 3 Cifras, 4 Revisão) numa barra horizontal acima delas:
// aparece uma etapa por vez, e a barra mostra o número de cada uma (ou ✓ quando concluída), o nome
// e um resumo. As etapas seguintes ficam apagadas até a anterior ser concluída, mas dá para abrir
// qualquer uma para olhar. O cabeçalho de cada seção fica só como título.

import { icon } from './icons.js';

/** Só o necessário para a barra, sem DOM: a etapa atual, as concluídas e quais ficam apagadas. */
export function stepStates(names, { current, done }) {
  return names.map((name, index) => ({
    name,
    current: name === current,
    done: done.has(name),
    // Apagada: ainda não é a vez dela (a anterior não está concluída) e não é a aberta.
    ahead: name !== current && index > 0 && !done.has(names[index - 1]),
  }));
}

export class Panels {
  constructor(root = document) {
    this.panels = new Map();
    this.current = null;
    const sections = [...root.querySelectorAll('[data-panel]')];
    this.bar = document.createElement('nav');
    this.bar.className = 'steps-bar';
    this.bar.setAttribute('aria-label', 'Etapas');
    sections[0]?.before(this.bar);
    sections.forEach((section, index) => {
      const head = section.querySelector('.panel__head');
      const body = section.querySelector('.panel__body');
      head.tabIndex = -1;
      head.setAttribute('aria-hidden', 'true');
      const step = document.createElement('button');
      step.type = 'button';
      step.className = 'step';
      const dot = document.createElement('span');
      dot.className = 'step__dot';
      dot.textContent = String(index + 1);
      const text = document.createElement('span');
      text.className = 'step__text';
      const label = document.createElement('strong');
      label.className = 'step__label';
      label.textContent = section.dataset.step ?? section.getAttribute('aria-label');
      const summary = document.createElement('span');
      summary.className = 'step__summary';
      text.append(label, summary);
      // Os pontos a conferir da etapa (a Revisão lista todos; cada etapa mostra os seus).
      const issues = document.createElement('span');
      issues.className = 'step__issues';
      issues.hidden = true;
      step.append(dot, text, issues);
      step.addEventListener('click', () => this.open(section.dataset.panel, true));
      if (index > 0) this.bar.append(Object.assign(document.createElement('span'), { className: 'steps-bar__link' }));
      this.bar.append(step);
      this.panels.set(section.dataset.panel, { section, head, body, step, label, dot, summary, issues, number: String(index + 1), done: false });
    });
  }

  /** Mostra a etapa `name`. Fechar não esconde a etapa aberta: sempre há uma à vista. */
  open(name, open = true) {
    if (!open) return;
    this.current = name;
    this.onOpen?.(name);
    for (const [key, panel] of this.panels) {
      panel.section.hidden = key !== name;
      panel.body.hidden = key !== name;
      panel.head.setAttribute('aria-expanded', String(key === name));
    }
    this.render();
  }

  /** Etapa concluída: mostra a `next` e traz a barra para a vista, se ela saiu da tela. */
  advance(done, next) {
    this.open(next, true);
    const top = this.bar.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) this.bar.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** Resumo da etapa e se ela está concluída. */
  set(name, { summary, done }) {
    const panel = this.panels.get(name);
    if (summary !== undefined) {
      panel.summary.textContent = summary;
      panel.step.title = summary;
    }
    if (done !== undefined && done !== panel.done) {
      panel.done = done;
      panel.dot.replaceChildren(done ? icon('check', 14, 3) : panel.number);
    }
    this.render();
  }

  /** Quantos pontos a conferir a etapa tem (0: nenhum, sem o número). */
  issues(name, count) {
    const panel = this.panels.get(name);
    if (!panel) return;
    panel.issues.hidden = count === 0;
    panel.issues.textContent = String(count);
    panel.issues.title = `${count} ${count === 1 ? 'ponto' : 'pontos'} a conferir`;
  }

  render() {
    const names = [...this.panels.keys()];
    const done = new Set(names.filter((name) => this.panels.get(name).done));
    for (const state of stepStates(names, { current: this.current, done })) {
      const { step, label } = this.panels.get(state.name);
      step.classList.toggle('step--done', state.done);
      step.classList.toggle('step--ahead', state.ahead);
      if (state.current) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
      step.setAttribute('aria-label', `${label.textContent}${state.done ? ', concluída' : ''}`);
    }
    const links = this.bar.querySelectorAll('.steps-bar__link');
    names.slice(0, -1).forEach((name, index) => links[index].classList.toggle('steps-bar__link--done', done.has(name)));
  }
}
