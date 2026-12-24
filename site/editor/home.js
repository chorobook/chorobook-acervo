// A página inicial do editor, antes de abrir um vídeo: os choros da pessoa (rascunhos deste
// navegador, envios aguardando aprovação e os que já estão no acervo) e, sem nenhum, as etapas do
// trabalho.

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
  return songsTitle(draft.songs);
}

export function songsTitle(songs) {
  const titles = songs.map((song) => song.title.trim()).filter(Boolean);
  if (titles.length === 0) return 'Vídeo sem título';
  if (titles.length <= 2) return titles.join(' · ');
  return `${titles.slice(0, 2).join(' · ')} e mais ${titles.length - 2}`;
}

export const STATUSES = [
  ['draft', 'Em andamento'],
  ['waiting', 'Aguardando aprovação'],
  ['published', 'No acervo'],
];
const STATUS_ORDER = Object.fromEntries(STATUSES.map(([name], index) => [name, index]));

/** Os nomes que a pessoa usou neste navegador, para achar os choros dela no acervo. */
export function knownNames(drafts, exports) {
  const names = [
    ...drafts.flatMap((draft) => [draft.transcriber, draft.reviser, ...(draft.revisers ?? [])]),
    ...exports.flatMap(({ document }) => [document.transcriber, ...(document.revisers ?? [])]),
  ];
  return new Set(names.map((name) => String(name ?? '').trim()).filter(Boolean));
}

const time = (date) => new Date(date ?? 0).getTime() || 0;

/**
 * Um item por vídeo, com a situação dele:
 * - `draft`: o rascunho mudou depois do último envio (ou nunca foi enviado);
 * - `waiting`: enviado depois da última publicação no acervo (ou ainda fora dele);
 * - `published`: no acervo, com o nome da pessoa no crédito, ou enviado e já publicado.
 * `inAcervo` diz se o vídeo está no acervo, mesmo com um rascunho em andamento.
 */
export function collectWork({ drafts = [], exports = [], acervo = [] }) {
  const names = knownNames(drafts, exports);
  const items = new Map();
  const item = (videoId) => {
    if (!items.has(videoId)) items.set(videoId, { videoId, draft: null, sent: null, entries: [] });
    return items.get(videoId);
  };
  for (const draft of drafts) item(draft.videoId).draft = draft;
  for (const sent of exports) item(sent.videoId).sent = sent;
  for (const entry of acervo) {
    const mine = names.has(entry.transcriber) || (entry.revisers ?? []).some((name) => names.has(name));
    if (mine || items.has(entry.videoId)) item(entry.videoId).entries.push(entry);
  }
  return [...items.values()]
    .map((work) => {
      const publishedAt = Math.max(0, ...work.entries.map((entry) => time(entry.updatedAt)));
      const sentAt = work.sent ? time(work.sent.date) : 0;
      const inAcervo = work.entries.length > 0;
      let status;
      if (work.draft && time(work.draft.savedAt) > Math.max(sentAt, publishedAt)) status = 'draft';
      else if (work.sent && sentAt > publishedAt) status = 'waiting';
      else if (inAcervo) status = 'published';
      else status = 'draft';
      const at = status === 'draft' ? time(work.draft?.savedAt) : status === 'waiting' ? sentAt : publishedAt;
      return { ...work, status, inAcervo, at };
    })
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.at - a.at);
}

/** Títulos e compositores do item: do rascunho, do envio ou do acervo, nessa ordem. */
export function workSongs(work) {
  if (work.draft) return work.draft.songs;
  if (work.sent) return work.sent.document.songs;
  return [...work.entries].sort((a, b) => a.song - b.song);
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
  /**
   * `onOpen(videoId)`: abrir um choro; `onNew()`: começar outro vídeo. `back`: o link que volta à
   * página inicial, visível só fora dela.
   */
  constructor({ root, title, back = null, onOpen, onNew }) {
    this.root = root;
    this.title = title;
    this.back = back;
    this.onOpen = onOpen;
    this.onNew = onNew;
    this.steps = root.querySelector('[data-home="steps"]');
    this.lede = root.querySelector('[data-home="lede"]');
    this.drafts = root.querySelector('[data-home="drafts"]');
    this.list = root.querySelector('[data-home="list"]');
    this.filters = root.querySelector('[data-home="filters"]');
    this.filter = 'all';
    this.data = { drafts: [], exports: [], acervo: [] };
  }

  /** `drafts` e `exports` deste navegador; `acervo`, as entradas do índice (chegam depois). */
  show(data) {
    this.data = { ...this.data, ...data };
    this.work = collectWork(this.data);
    const any = this.work.length > 0;
    const waiting = this.work.some((work) => work.status !== 'published');
    this.title.replaceChildren(
      !any ? 'Transcreva um ' : waiting ? 'Continue de onde ' : 'Transcreva outro ',
      make('em', null, !any ? 'choro' : waiting ? 'parou' : 'choro'),
      '.',
    );
    this.lede.hidden = any;
    this.steps.hidden = any;
    this.drafts.hidden = !any;
    this.renderFilters();
    this.renderList();
    this.setVisible(true);
  }

  renderFilters() {
    const count = (status) => this.work.filter((work) => status === 'all' || work.status === status).length;
    if (this.filter !== 'all' && count(this.filter) === 0) this.filter = 'all';
    const options = [['all', 'Todos'], ...STATUSES].filter(([status]) => status === 'all' || count(status) > 0);
    this.filters.hidden = options.length <= 2;
    this.filters.replaceChildren(
      ...options.map(([status, label]) => {
        const button = make('button', 'tab');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(status === this.filter));
        button.append(label, make('span', 'home__count', String(count(status))));
        button.addEventListener('click', () => {
          this.filter = status;
          this.renderFilters();
          this.renderList();
        });
        return button;
      }),
    );
  }

  renderList() {
    const shown = this.work.filter((work) => this.filter === 'all' || work.status === this.filter);
    const tail = this.filter === 'all' || this.filter === 'draft' ? [this.newCard()] : [];
    this.list.replaceChildren(...shown.map((work) => this.card(work)), ...tail);
  }

  setVisible(visible) {
    this.root.hidden = !visible;
    this.title.hidden = !visible;
    if (this.back) this.back.hidden = visible;
  }

  card(work) {
    const item = make('li');
    const button = make('button', `draft draft--${work.status}`);
    button.type = 'button';
    const thumb = make('img', 'draft__thumb');
    thumb.alt = '';
    thumb.loading = 'lazy';
    thumb.src = `https://i.ytimg.com/vi/${work.videoId}/mqdefault.jpg`;
    thumb.addEventListener('error', () => thumb.classList.add('draft__thumb--none'), { once: true });
    const songs = workSongs(work);
    const name = make('strong', 'draft__title ellipsis', songsTitle(songs));
    const composers = [...new Set(songs.flatMap((song) => song.composers ?? []))];
    const by = make('span', 'draft__by small muted ellipsis', composers.join(', ') || work.videoId);
    const many = songs.length > 1 ? ` · ${songs.length} músicas` : '';
    const foot = make('span', 'draft__foot small muted');
    let label;
    let bar;
    if (work.status === 'draft' && work.draft) {
      const progress = draftProgress(work.draft);
      bar = make('span', 'draft__bar');
      for (let index = 0; index < STEPS.length; index++) {
        bar.append(make('i', index < progress.done ? 'is-done' : index === progress.done ? 'is-current' : null));
      }
      label = progress.label;
      foot.append(make('span', progress.ready ? 'draft__ready' : null, label + many), make('span', null, savedAgo(work.draft.savedAt)));
    } else {
      label = work.status === 'waiting' ? 'Enviado' : 'Publicado';
      foot.append(make('span', null, label + many), make('span', null, savedAgo(work.at)));
    }
    const status = STATUSES.find(([key]) => key === work.status)[1];
    const badges = make('span', 'draft__badges');
    badges.append(make('span', `draft__status draft__status--${work.status}`, status));
    if (work.status !== 'published' && work.inAcervo) badges.append(make('span', 'draft__status draft__status--published', 'No acervo'));
    button.append(thumb, badges, name, by, ...(bar ? [bar] : []), foot);
    button.setAttribute('aria-label', `${name.textContent}: ${status}, ${label}, ${savedAgo(work.at)}`);
    button.addEventListener('click', () => this.onOpen(work.videoId));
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
