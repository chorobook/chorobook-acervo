// Busca, filtros, ordem e páginas da lista. Sem DOM, para ter testes.

/** Sem acentos nem maiúsculas: "Ingenuo" acha "Ingênuo". */
export function fold(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** O nome da música, sem o " | compositor" que vem no título do índice. */
export function songName(title) {
  return title.split(' | ')[0].trim();
}

/** A letra da lista de A a Z: a inicial do nome, sem acento; "#" para o que não começa com letra. */
export function initialOf(title) {
  const first = fold(songName(title)).replace(/^[^a-z0-9]+/, '')[0] ?? '';
  return /[a-z]/.test(first) ? first.toUpperCase() : '#';
}

/** Os nomes numa frase: "Pixinguinha", "Pixinguinha e Benedito Lacerda", "A, B e C". */
export function namesText(names = []) {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
}

/** Todas as palavras digitadas precisam aparecer, em qualquer ordem e em qualquer campo. */
export function select(charts, { query = '', key = '', time = '', letter = '', order = 'title' }) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const found = charts.filter((chart) => {
    if (key && chart.key !== key) return false;
    if (time && chart.timeSignature !== time) return false;
    if (letter && initialOf(chart.title) !== letter) return false;
    const text = fold(`${chart.title} ${(chart.composers ?? []).join(' ')} ${chart.artist} ${chart.transcriber} ${(chart.revisers ?? []).join(' ')}`);
    return words.every((word) => text.includes(word));
  });
  const byTitle = (a, b) => songName(a.title).localeCompare(songName(b.title), 'pt');
  const byDate = (a, b) => b.updatedAt.localeCompare(a.updatedAt) || byTitle(a, b);
  return found.sort(order === 'recent' ? byDate : byTitle);
}

/** Valores de um campo, sem repetir nem vazios, em ordem. */
export function valuesOf(charts, field) {
  return [...new Set(charts.map((chart) => chart[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
}

/** As letras que têm música, em ordem ("#" no fim). */
export function lettersOf(charts) {
  return [...new Set(charts.map((chart) => initialOf(chart.title)))].sort((a, b) => (a === '#') - (b === '#') || a.localeCompare(b));
}

/** A página `page` (contando de 1, ajustada ao que existe) de `perPage` itens. */
export function pageOf(items, page, perPage) {
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pages);
  return { items: items.slice((current - 1) * perPage, current * perPage), page: current, pages };
}
