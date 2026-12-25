// Página do acervo: lê o índice, desenha os destaques e a lista (com busca, filtros, letra e
// páginas) e põe a demonstração para andar. Os filtros ficam no endereço, para compartilhar uma busca.
import { startDemo } from './demo.js';
import { buildFeatured } from './featured.js';
import { buildNews } from './news.js';
import { lettersOf, namesText, pageOf, select, songName, valuesOf } from './search.js';
import { creditText } from './vendor/chorobook.js';
import { dateText, ISSUES_URL, loadModeration } from './moderation.js';

/** Músicas por página da lista. */
const PER_PAGE = 25;
/** Com menos músicas que isto, a barra de A a Z não ajuda: fica escondida. */
const LETTERS_FROM = 20;

const byId = (id) => document.getElementById(id);
const fields = { query: byId('query'), key: byId('key'), time: byId('time'), order: byId('order') };
const status = byId('status');
const list = byId('list');
let charts = [];
/** Os envios esperando moderação (moderacao.json). */
let pending = [];
let letter = '';
let page = 1;

/** Os dados vêm de outras pessoas: entram sempre como texto, nunca como HTML. */
function el(tag, className, text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

function videoHref(chart) {
  // O link abre no começo da música (num vídeo com várias, no de cada uma).
  const at = chart.start >= 1 ? `&t=${Math.floor(chart.start)}s` : '';
  return `https://www.youtube.com/watch?v=${encodeURIComponent(chart.videoId)}${at}`;
}

/** Link para o vídeo, numa aba nova: o acervo fica aberto para escolher a próxima música. */
function videoLink(chart, className, text) {
  const link = el('a', className, text);
  link.href = videoHref(chart);
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

const SVG = 'http://www.w3.org/2000/svg';
function playIcon(size) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', 'M7 4l13 8-13 8z');
  svg.append(path);
  return svg;
}

// --- Lista -------------------------------------------------------------------

function row(chart) {
  const tr = document.createElement('tr');
  const name = document.createElement('th');
  name.scope = 'row';
  name.append(videoLink(chart, 'songs__name', songName(chart.title)));
  // No celular, a coluna do compositor some: ele vem embaixo do nome.
  if (chart.composers?.length) name.append(el('span', 'songs__composer', namesText(chart.composers)));
  const date = new Date(chart.updatedAt).toLocaleDateString('pt-BR');
  // Quem transcreveu fica sempre; quem corrigiu vem depois (índices antigos não têm revisers).
  const credit = creditText({ transcriber: chart.transcriber, revisers: chart.revisers ?? [] });
  const details = [chart.artist, credit && `${credit}, ${date}`].filter(Boolean).join(' · ');
  name.append(el('span', 'songs__detail', details));
  const fix = pending.find((item) => item.videoId === chart.videoId);
  if (fix) {
    const badge = issueLink(fix, 'badge-moderation', 'correção em moderação');
    badge.title = `Envio nº ${fix.issue}${fix.openedAt ? `, de ${dateText(fix.openedAt)}` : ''}: esperando a moderação`;
    name.querySelector('.songs__name').after(badge);
  }
  const play = videoLink(chart, 'button button--dark button--small', 'Tocar');
  play.prepend(playIcon(12));
  play.setAttribute('aria-label', `Tocar ${songName(chart.title)} no YouTube`);
  const cell = (text, className = '') => el('td', className, text);
  const playCell = cell('', 'songs__play');
  playCell.append(play);
  tr.append(name, cell(namesText(chart.composers)), cell(chart.key, 'songs__key'), cell(chart.timeSignature), playCell);
  return tr;
}

/** Link para a issue do envio, numa aba nova. */
function issueLink(item, className, text) {
  const link = el('a', className, text);
  link.href = ISSUES_URL + item.issue;
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

/** Embaixo da lista: os vídeos enviados que ainda não estão no acervo. */
function renderModeration() {
  const published = new Set(charts.map((chart) => chart.videoId));
  const fresh = pending.filter((item) => !published.has(item.videoId));
  byId('moderacao').hidden = fresh.length === 0;
  byId('moderacao-list').replaceChildren(
    ...fresh.map((item) => {
      const li = el('li');
      li.append(issueLink(item, '', item.title || `Envio nº ${item.issue}`));
      li.append(el('span', 'moderation__when', `envio nº ${item.issue}${item.openedAt ? `, de ${dateText(item.openedAt)}` : ''}`));
      return li;
    }),
  );
}

function renderLetters() {
  const nav = byId('letters');
  nav.hidden = charts.length < LETTERS_FROM;
  if (nav.hidden) return;
  const button = (label, value) => {
    const b = el('button', 'letters__item', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(letter === value));
    b.addEventListener('click', () => {
      letter = letter === value ? '' : value;
      page = 1;
      render();
    });
    return b;
  };
  nav.replaceChildren(button('Todas', ''), ...lettersOf(charts).map((l) => button(l, l)));
}

function render() {
  const filters = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value]));
  const found = select(charts, { ...filters, letter });
  const shown = pageOf(found, page, PER_PAGE);
  page = shown.page;
  list.replaceChildren(...shown.items.map(row));
  byId('table-box').hidden = found.length === 0;

  const count = (n) => `${n} ${n === 1 ? 'música' : 'músicas'}`;
  if (charts.length === 0) status.textContent = 'O acervo ainda está vazio.';
  else if (found.length === 0) status.textContent = 'Nada encontrado. Tente outra palavra ou tire os filtros.';
  else status.textContent = found.length === charts.length ? count(found.length) : `${found.length} de ${count(charts.length)}`;

  byId('pager').hidden = shown.pages < 2;
  byId('page-text').textContent = `Página ${shown.page} de ${shown.pages}`;
  byId('prev').disabled = shown.page <= 1;
  byId('next').disabled = shown.page >= shown.pages;
  renderLetters();

  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value && !(name === 'order' && value === 'title')) params.set(name, value);
  }
  if (letter) params.set('letter', letter);
  if (page > 1) params.set('page', String(page));
  const search = params.size > 0 ? `?${params}` : location.pathname;
  history.replaceState(null, '', search + location.hash);
}

/** Um filtro com uma opção só não filtra nada: fica escondido. */
function fillFilter(name, values, all) {
  fields[name].replaceChildren(new Option(all, ''), ...values.map((value) => new Option(value, value)));
  byId(`${name}-field`).hidden = values.length < 2;
}

function turn(delta) {
  page += delta;
  render();
  byId('todas').scrollIntoView({ block: 'start' });
}

// --- Destaques -----------------------------------------------------------------

function card({ kind, label, title, text, charts: songs }, big) {
  const link = videoLink(songs[0], `card card--${big ? 'big' : kind === 'song' ? 'song' : 'set'}`);
  link.append(el('span', 'card__tag', label), el('span', 'card__title', title));
  if (text) link.append(el('span', 'card__text', text));
  if (kind === 'song') {
    const chart = songs[0];
    link.append(el('span', 'card__meta', [chart.key, chart.timeSignature].filter(Boolean).join(' · ')));
    if (chart.artist) link.append(el('span', 'card__detail', chart.artist));
  }
  const action = el('span', 'card__action', kind === 'song' ? 'Tocar junto no YouTube' : `${songs.length} ${songs.length === 1 ? 'música transcrita' : 'músicas transcritas'} · tocar junto`);
  action.prepend(playIcon(14));
  link.append(action);
  return link;
}

async function showFeatured() {
  const items = await fetch('destaques.json').then((r) => (r.ok ? r.json() : []), () => []);
  const featured = buildFeatured(charts, items);
  byId('featured').replaceChildren(...featured.map((item, i) => card(item, i === 0)));
  byId('destaques').hidden = featured.length === 0;
}

// --- Novidades -----------------------------------------------------------------

/** Quantas novidades ficam à vista e quantas músicas cada uma cita. */
const NEWS_SHOWN = 3;
const NEWS_SONGS = 5;

function newsItem({ date, kind, text, charts: songs = [] }) {
  const item = document.createElement('li');
  const time = el('time', '', date.split('-').reverse().join('/'));
  time.dateTime = date;
  const body = el('span', '', text);
  if (kind !== 'note') {
    const many = songs.length > 1;
    body.append(kind === 'added' ? (many ? 'Músicas novas: ' : 'Música nova: ') : many ? 'Corrigidas: ' : 'Corrigida: ');
    songs.slice(0, NEWS_SONGS).forEach((chart, i) => body.append(i > 0 ? ', ' : '', videoLink(chart, '', songName(chart.title))));
    if (songs.length > NEWS_SONGS) body.append(` e mais ${songs.length - NEWS_SONGS}`);
  }
  item.append(time, body);
  return item;
}

async function showNews() {
  // Sem os avisos, as músicas novas ainda valem.
  const notes = await fetch('novidades.json').then((r) => (r.ok ? r.json() : []), () => []);
  const items = buildNews(charts, notes).map(newsItem);
  const more = byId('more-news');
  items.slice(NEWS_SHOWN).forEach((item) => (item.hidden = true));
  more.hidden = items.length <= NEWS_SHOWN;
  more.addEventListener('click', () => {
    items.forEach((item) => (item.hidden = false));
    more.hidden = true;
  });
  byId('news').replaceChildren(...items);
  byId('novidades').hidden = items.length === 0;
}

// --- Início --------------------------------------------------------------------

async function init() {
  const response = await fetch('index.json');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const index = await response.json();
  if (index.schemaVersion !== 1) throw new Error('formato desconhecido');
  charts = index.charts;
  fillFilter('key', valuesOf(charts, 'key'), 'Todos');
  fillFilter('time', valuesOf(charts, 'timeSignature'), 'Todos');
  byId('order-field').hidden = charts.length < 2;

  const params = new URLSearchParams(location.search);
  for (const [name, field] of Object.entries(fields)) {
    const value = params.get(name);
    if (value !== null && (name === 'query' || [...field.options].some((o) => o.value === value))) field.value = value;
    field.addEventListener('input', () => {
      page = 1;
      render();
    });
  }
  letter = lettersOf(charts).includes(params.get('letter')) ? params.get('letter') : '';
  page = Number(params.get('page')) || 1;
  byId('prev').addEventListener('click', () => turn(-1));
  byId('next').addEventListener('click', () => turn(1));
  render();
  // A marca de moderação chega depois da lista: sem ela, a lista já está completa.
  loadModeration()
    .then((items) => {
      pending = items;
      render();
      renderModeration();
    })
    .catch(console.error);
  showFeatured().catch(console.error);
  showNews().catch(console.error);
}

init().catch((error) => {
  console.error(error);
  status.textContent = 'Não consegui carregar o acervo. Recarregue a página para tentar de novo.';
});

// A demonstração não depende do índice: se falhar, a seção só não aparece.
startDemo({ root: byId('demo'), strip: byId('demo-strip'), title: byId('demo-title'), toggle: byId('demo-toggle') }).catch(console.error);
