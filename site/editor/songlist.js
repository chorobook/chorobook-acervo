// A lista das músicas do vídeo (Músicas do vídeo): uma linha por música (número, nome, início e fim),
// com a aberta em destaque e o Confirmar de cada uma. Confirmada, ganha um ✓: o início e o fim
// travam (o nome não), e Ajustar solta de novo. Os trechos também se ajustam na régua (SongTrack), e
// as duas mostram o mesmo.

import { formatClock, parseClock } from './clock.js';
import { icon } from './icons.js';

export class SongList {
  /**
   * Callbacks: onSelect(index), onTitle(index, title), onRange(index, range ou null se o texto não é
   * um tempo), onConfirm(index), onAdjust(index), onRemove(index), onAdd().
   */
  constructor(root, actions) {
    this.root = root;
    this.actions = actions;
    this.list = document.createElement('div');
    this.list.className = 'songs__list';
    this.list.setAttribute('role', 'list');
    this.add = document.createElement('button');
    this.add.type = 'button';
    this.add.className = 'link songs__add';
    this.add.textContent = '+ Outra música';
    this.add.addEventListener('click', () => actions.onAdd());
    root.append(this.list, this.add);
    this.rows = [];
  }

  /**
   * `songs`: [{ name, title, range, confirmed }]; `current`: a aberta; `titlesLocked`: nomes travados;
   * `busy`: calculando (nada muda); `canAdd`: cabe outra música.
   */
  render({ songs, current, titlesLocked, busy, canAdd }) {
    while (this.rows.length < songs.length) this.rows.push(this.row(this.rows.length));
    while (this.rows.length > songs.length) this.rows.pop().element.remove();
    songs.forEach(({ name, title, range, confirmed }, index) => {
      const row = this.rows[index];
      row.element.classList.toggle('song--current', index === current);
      row.element.classList.toggle('song--confirmed', confirmed);
      row.element.setAttribute('aria-current', String(index === current));
      if (row.num.dataset.shown !== String(confirmed)) {
        row.num.dataset.shown = String(confirmed);
        row.num.replaceChildren(confirmed ? icon('check', 14, 3) : String(index + 1));
      }
      row.num.title = confirmed ? 'Trecho confirmado' : '';
      if (document.activeElement !== row.title) row.title.value = title;
      row.title.placeholder = name;
      row.title.disabled = titlesLocked || busy;
      if (document.activeElement !== row.from) row.from.value = range ? formatClock(range.from) : '';
      if (document.activeElement !== row.to) row.to.value = range ? formatClock(range.to) : '';
      for (const input of [row.from, row.to]) input.disabled = confirmed || busy;
      row.confirm.hidden = confirmed;
      row.confirm.disabled = busy || !range;
      row.done.hidden = !confirmed;
      row.adjust.hidden = !confirmed;
      row.adjust.disabled = busy;
      row.remove.hidden = songs.length < 2 || confirmed;
      row.remove.disabled = busy;
    });
    this.add.disabled = busy || !canAdd;
  }

  row(index) {
    const element = document.createElement('div');
    element.className = 'song';
    element.setAttribute('role', 'listitem');
    const num = document.createElement('span');
    num.className = 'song__num';
    num.setAttribute('aria-hidden', 'true');
    const field = (className, label, mode) => {
      const input = document.createElement('input');
      input.className = `field ${className}`;
      input.type = 'text';
      input.autocomplete = 'off';
      input.setAttribute('aria-label', label);
      if (mode) input.inputMode = mode;
      return input;
    };
    const title = field('song__name', `Nome da música ${index + 1}`);
    title.maxLength = 80;
    const from = field('field--time', `Início da música ${index + 1} (minutos:segundos)`, 'decimal');
    const to = field('field--time', `Fim da música ${index + 1} (minutos:segundos)`, 'decimal');
    const until = document.createElement('span');
    until.className = 'muted';
    until.textContent = 'a';
    const button = (className, text) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = className;
      node.textContent = text;
      return node;
    };
    const acts = document.createElement('span');
    acts.className = 'song__acts';
    const confirm = button('btn btn--small btn--ok', 'Confirmar');
    confirm.title = 'Trava o início e o fim desta música; as etapas dela já podem seguir';
    const done = document.createElement('span');
    done.className = 'song__done';
    done.append(icon('lock', 13, 2.4), 'confirmada');
    const adjust = button('link', 'Ajustar');
    adjust.title = 'Solta o início e o fim para mudar o trecho';
    const remove = button('link', 'Remover');
    acts.append(confirm, done, adjust, remove);
    element.append(num, title, from, until, to, acts);
    this.list.append(element);

    // Clicar ou entrar na linha abre a música (no player e na régua).
    element.addEventListener('focusin', () => this.actions.onSelect(index));
    element.addEventListener('click', () => this.actions.onSelect(index));
    title.addEventListener('change', () => this.actions.onTitle(index, title.value.trim()));
    const onRange = () => {
      const a = parseClock(from.value);
      const b = parseClock(to.value);
      this.actions.onRange(index, a === null || b === null ? null : { from: a, to: b });
    };
    from.addEventListener('change', onRange);
    to.addEventListener('change', onRange);
    const act = (node, name) =>
      node.addEventListener('click', (event) => {
        event.stopPropagation();
        this.actions[name](index);
      });
    act(confirm, 'onConfirm');
    act(adjust, 'onAdjust');
    act(remove, 'onRemove');
    return { element, num, title, from, to, confirm, done, adjust, remove };
  }
}
