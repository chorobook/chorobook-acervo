// Novidades: avisos escritos à mão (novidades.json) e músicas novas ou corrigidas, tiradas do índice.
// Sem DOM, para ter testes.

/** Dia no fuso de quem vê, como "2026-12-20". */
function dayOf(iso) {
  const date = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Uma novidade por aviso e, por dia, uma com as músicas novas e outra com as corrigidas: publicar
 * vinte músicas de uma vez não pode empurrar o resto para baixo.
 * @returns {{ date: string, kind: 'note' | 'added' | 'updated', text?: string, charts?: object[] }[]} da mais nova para a mais antiga
 */
export function buildNews(charts, notes) {
  const groups = new Map();
  for (const chart of [...charts].sort((a, b) => a.title.localeCompare(b.title, 'pt'))) {
    const kind = chart.revision === 1 ? 'added' : 'updated';
    const date = dayOf(chart.updatedAt);
    const id = `${date} ${kind}`;
    if (!groups.has(id)) groups.set(id, { date, kind, charts: [] });
    groups.get(id).charts.push(chart);
  }
  const order = ['note', 'added', 'updated'];
  return [...notes.map(({ date, text }) => ({ date, kind: 'note', text })), ...groups.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || order.indexOf(a.kind) - order.indexOf(b.kind),
  );
}
