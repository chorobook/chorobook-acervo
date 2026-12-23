// Página do acervo: lê o índice, filtra e desenha a lista. Os filtros ficam no endereço, para
// compartilhar uma busca.
import { buildNews } from './news.js';
import { select, valuesOf } from './search.js';

const byId = (id) => document.getElementById(id);
const fields = { query: byId('query'), key: byId('key'), time: byId('time'), order: byId('order') };
const status = byId('status');
const list = byId('list');
let charts = [];

/** Os dados vêm de outras pessoas: entram sempre como texto, nunca como HTML. */
function el(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function videoLink(chart, className, text) {
  const link = el('a', className, text);
  // O link abre no começo da música (num vídeo com várias, no de cada uma).
  const at = chart.start >= 1 ? `&t=${Math.floor(chart.start)}s` : '';
  link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(chart.videoId)}${at}`;
  return link;
}

function item(chart) {
  const link = videoLink(chart, 'item');
  const text = el('span', 'item__text');
  const date = new Date(chart.updatedAt).toLocaleDateString('pt-BR');
  const credit = el('div', 'item__detail', `Transcrição de ${chart.transcriber}, ${date}`);
  text.append(el('div', 'item__title', chart.title));
  if (chart.artist) text.append(el('div', 'item__detail', chart.artist));
  text.append(credit);
  const key = el('span', 'item__key', chart.key);
  if (chart.key) key.title = `Tom: ${chart.key}`;
  const time = el('span', 'item__time');
  time.setAttribute('role', 'img');
  time.setAttribute('aria-label', `Compasso ${chart.timeSignature}`);
  time.append(...chart.timeSignature.split('/').map((n) => el('span', '', n)));
  link.append(key, text, time);
  const row = document.createElement('li');
  row.append(link);
  return row;
}

function render() {
  const filters = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value]));
  const found = select(charts, filters);
  list.replaceChildren(...found.map(item));
  const count = (n) => `${n} ${n === 1 ? 'transcrição' : 'transcrições'}`;
  if (charts.length === 0) status.textContent = 'O acervo ainda está vazio.';
  else if (found.length === 0) status.textContent = 'Nada encontrado. Tente outra palavra ou tire os filtros.';
  else status.textContent = found.length === charts.length ? count(found.length) : `${found.length} de ${count(charts.length)}`;

  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value && !(name === 'order' && value === 'title')) params.set(name, value);
  }
  const search = params.size > 0 ? `?${params}` : location.pathname;
  history.replaceState(null, '', search + location.hash);
}

/** Quantas novidades ficam à vista e quantas músicas cada uma cita. */
const NEWS_SHOWN = 3;
const NEWS_SONGS = 5;

function newsItem({ date, kind, text, charts: songs = [] }) {
  const row = document.createElement('li');
  const time = el('time', '', date.split('-').reverse().join('/'));
  time.dateTime = date;
  const body = el('span', '', text);
  if (kind !== 'note') {
    const many = songs.length > 1;
    body.append(kind === 'added' ? (many ? 'Músicas novas: ' : 'Música nova: ') : many ? 'Corrigidas: ' : 'Corrigida: ');
    songs.slice(0, NEWS_SONGS).forEach((chart, i) => body.append(i > 0 ? ', ' : '', videoLink(chart, '', chart.title)));
    if (songs.length > NEWS_SONGS) body.append(` e mais ${songs.length - NEWS_SONGS}`);
  }
  row.append(time, body);
  return row;
}

async function showNews() {
  // Sem os avisos, as músicas novas ainda valem.
  const notes = await fetch('novidades.json').then((r) => (r.ok ? r.json() : []), () => []);
  const rows = buildNews(charts, notes).map(newsItem);
  const more = byId('more-news');
  rows.slice(NEWS_SHOWN).forEach((row) => (row.hidden = true));
  more.hidden = rows.length <= NEWS_SHOWN;
  more.addEventListener('click', () => {
    rows.forEach((row) => (row.hidden = false));
    more.hidden = true;
  });
  byId('news').replaceChildren(...rows);
  byId('novidades').hidden = rows.length === 0;
}

/** Um filtro com uma opção só não filtra nada: fica escondido. */
function fillFilter(name, values, all) {
  fields[name].replaceChildren(new Option(all, ''), ...values.map((value) => new Option(value, value)));
  byId(`${name}-field`).hidden = values.length < 2;
}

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
    field.addEventListener('input', render);
  }
  render();
  showNews().catch(console.error);
}

init().catch((error) => {
  console.error(error);
  status.textContent = 'Não consegui carregar o acervo. Recarregue a página para tentar de novo.';
});
