import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildNews } from '../site/news.js';

// Meio-dia sem fuso: o dia é o mesmo em qualquer lugar onde o teste rodar.
const chart = (title, day, revision = 1) => ({ title, revision, updatedAt: `${day}T12:00:00` });

test('junta as músicas do dia e mistura com os avisos, da mais nova para a mais antiga', () => {
  const news = buildNews(
    [chart('Zinha', '2026-12-21'), chart('Ábaco', '2026-12-21'), chart('Ingênuo', '2026-12-21', 2), chart('Velha', '2026-12-01')],
    [{ date: '2026-12-21', text: 'Aviso' }, { date: '2026-12-10', text: 'Antigo' }],
  );
  assert.deepEqual(
    news.map((n) => [n.date, n.kind, n.text ?? n.charts.map((c) => c.title).join()]),
    [
      ['2026-12-21', 'note', 'Aviso'],
      ['2026-12-21', 'added', 'Ábaco,Zinha'],
      ['2026-12-21', 'updated', 'Ingênuo'],
      ['2026-12-10', 'note', 'Antigo'],
      ['2026-12-01', 'added', 'Velha'],
    ],
  );
});

test('novidades.json está no formato certo', () => {
  const notes = JSON.parse(readFileSync('site/novidades.json', 'utf8'));
  assert.ok(Array.isArray(notes));
  for (const { date, text } of notes) {
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(!Number.isNaN(Date.parse(date)), date);
    assert.ok(typeof text === 'string' && text.trim() !== '' && text.length <= 200, text);
  }
});
