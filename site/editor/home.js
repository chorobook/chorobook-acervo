// A página inicial do editor, antes de abrir um vídeo: os rascunhos guardados neste navegador e,
// sem nenhum, as etapas do trabalho.

import { stepOf } from './draft.js';

export const STEPS = [
  ['trechos', 'Trechos'],
  ['tempo', 'Tempo'],
  ['cifras', 'Cifras'],
  ['revisao', 'Revisão'],
];
const STEP_INDEX = Object.fromEntries(STEPS.map(([name], index) => [name, index]));

/**
 * Onde o rascunho parou: a etapa da música mais atrasada, quantas etapas estão feitas (0–4; 4 com a
 * revisão de todas concluída) e o texto para mostrar.
 */
export function draftProgress(draft) {
  const ready = draft.songs.every((song) => song.completed.includes('review'));
  if (ready) return { done: STEPS.length, label: 'Pronto para enviar', ready };
  const done = Math.min(...draft.songs.map((song) => STEP_INDEX[stepOf(song)]));
  return { done, label: STEPS[done][1], ready };
}

/** O nome do rascunho: os títulos das músicas (até dois e "mais N"), ou o id do vídeo. */
export function draftTitle(draft) {
  const titles = draft.songs.map((song) => song.title.trim()).filter(Boolean);
  if (titles.length === 0) return 'Vídeo sem título';
  if (titles.length <= 2) return titles.join(' · ');
  return `${titles.slice(0, 2).join(' · ')} e mais ${titles.length - 2}`;
}

/** Há quanto tempo, como "há 5 min", "ontem" ou "20 de dez.". */
export function savedAgo(savedAt, now = new Date()) {
  const then = new Date(savedAt);
  if (Number.isNaN(then.getTime())) return '';
  const minutes = Math.round((now - then) / 60000);
  if (minutes < 1) return 'agora há pouco';
  if (minutes < 60) return `há ${minutes} min`;
  const day = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((day(now) - day(then)) / 86400000);
  if (days === 0) return `há ${Math.round(minutes / 60)} h`;
  if (days === 1) return 'ontem';
  return then.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
}

const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

export class Home {
  /** `onOpen(videoId)`: abrir um rascunho; `onNew()`: começar outro vídeo. */
  constructor({ root, title, onOpen, onNew }) {
    this.root = root;
    this.title = title;
    this.onOpen = onOpen;
    this.onNew = onNew;
    this.steps = root.querySelector('[data-home="steps"]');
    this.lede = root.querySelector('[data-home="lede"]');
    this.drafts = root.querySelector('[data-home="drafts"]');
    this.list = root.querySelector('[data-home="list"]');
  }

  show(drafts) {
    const any = drafts.length > 0;
    this.title.replaceChildren(any ? 'Continue de onde ' : 'Transcreva um ', make('em', null, any ? 'parou' : 'choro'), '.');
    this.lede.hidden = any;
    this.steps.hidden = any;
    this.drafts.hidden = !any;
    this.list.replaceChildren(...drafts.map((draft) => this.card(draft)), this.newCard());
    this.setVisible(true);
  }

  setVisible(visible) {
    this.root.hidden = !visible;
    this.title.hidden = !visible;
  }

  card(draft) {
    const item = make('li');
    const button = make('button', 'draft');
    button.type = 'button';
    const thumb = make('img', 'draft__thumb');
    thumb.alt = '';
    thumb.loading = 'lazy';
    thumb.src = `https://i.ytimg.com/vi/${draft.videoId}/mqdefault.jpg`;
    thumb.addEventListener('error', () => thumb.classList.add('draft__thumb--none'), { once: true });
    const name = make('strong', 'draft__title ellipsis', draftTitle(draft));
    const composers = [...new Set(draft.songs.flatMap((song) => song.composers))];
    const by = make('span', 'draft__by small muted ellipsis', composers.join(', ') || draft.videoId);
    const progress = draftProgress(draft);
    const bar = make('span', 'draft__bar');
    for (let index = 0; index < STEPS.length; index++) {
      bar.append(make('i', index < progress.done ? 'is-done' : index === progress.done ? 'is-current' : null));
    }
    const songs = draft.songs.length > 1 ? ` · ${draft.songs.length} músicas` : '';
    const foot = make('span', 'draft__foot small muted');
    foot.append(make('span', progress.ready ? 'draft__ready' : null, progress.label + songs), make('span', null, savedAgo(draft.savedAt)));
    button.append(thumb, name, by, bar, foot);
    button.setAttribute('aria-label', `Continuar ${name.textContent}: ${progress.label}, ${savedAgo(draft.savedAt)}`);
    button.addEventListener('click', () => this.onOpen(draft.videoId));
    item.append(button);
    return item;
  }

  newCard() {
    const item = make('li');
    const button = make('button', 'draft draft--new');
    button.type = 'button';
    button.append(
      make('span', 'draft__plus', '+'),
      make('strong', null, 'Transcrever outro vídeo'),
      make('span', 'small muted', 'Cole o endereço acima, ou use Transcrever este vídeo embaixo do vídeo, na extensão.'),
    );
    button.addEventListener('click', () => this.onNew());
    item.append(button);
    return item;
  }
}
