// Busca, filtros e ordem da lista. Sem DOM, para ter testes.

/** Sem acentos nem maiúsculas: "Ingenuo" acha "Ingênuo". */
export function fold(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Todas as palavras digitadas precisam aparecer, em qualquer ordem e em qualquer campo. */
export function select(charts, { query = '', key = '', time = '', order = 'title' }) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const found = charts.filter((chart) => {
    if (key && chart.key !== key) return false;
    if (time && chart.timeSignature !== time) return false;
    const text = fold(`${chart.title} ${chart.artist} ${chart.transcriber}`);
    return words.every((word) => text.includes(word));
  });
  const byTitle = (a, b) => a.title.localeCompare(b.title, 'pt');
  const byDate = (a, b) => b.updatedAt.localeCompare(a.updatedAt) || byTitle(a, b);
  return found.sort(order === 'recent' ? byDate : byTitle);
}

/** Valores de um campo, sem repetir nem vazios, em ordem. */
export function valuesOf(charts, field) {
  return [...new Set(charts.map((chart) => chart[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
}
