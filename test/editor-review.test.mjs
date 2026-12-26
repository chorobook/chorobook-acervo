import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dataGaps, doneText, keyFromCifra, missingFor, missingMeta, readingLines, reviewHint, reviewOf, spansOf, suggestionsFor } from '../site/editor/review.js';
import { EMPTY_CATALOG } from '../site/editor/composers.js';
import { checkedByHand, withChecked } from '../site/editor/timing.js';

const round = (t) => Math.round(t * 1000) / 1000;
/** 2/4 a ♩ 120: compasso m começa em 10 + m s; `slow` deixa um compasso com o dobro da duração. */
function timing({ count = 8, slow = null, ...extra } = {}) {
  const beats = [];
  let t = 10;
  for (let m = 0; m <= count; m++) {
    for (let b = 0; b < 2; b++) {
      beats.push(round(t));
      t += m === slow ? 1 : 0.5;
    }
  }
  return { timeSignature: '2/4', meterChanges: [], freeMeasures: [], beats: beats.slice(0, count * 2), pickupBeats: 0, ...extra };
}
const chord = (measure, beat, name) => ({ measure, beat, name });
const ok = (n) => Array(n).fill('ok');

test('revisão: trechos seguidos e dados que faltam', () => {
  assert.deepEqual(spansOf([2, 3, 4, 7]), [[2, 4], [7, 7]]);
  assert.deepEqual(spansOf([]), []);
  assert.deepEqual(missingMeta({ performers: [{ name: 'Conjunto' }], key: ' ', transcriber: undefined }), ['key', 'transcriber']);
});

test('revisão: resumo e pontos do tempo', () => {
  const { count, stats, issues } = reviewOf({ timing: timing({ slow: 4 }), cifra: null }, 'Ana', ['ok', 'off', 'off', 'ok', 'ok', 'ok', 'ok', 'ok']);
  assert.equal(count, 8);
  assert.deepEqual(stats.slice(0, 3), ['8 compassos', '♩ 60–120', 'em 2/4']);
  assert.equal(stats.at(-1), 'sem cifras');
  assert.deepEqual(issues.map((i) => [i.where, i.from, i.to]), [['tempo', 1, 2], ['tempo', 4, 4]]);
  assert.match(issues[0].text, /Compassos 2 a 3 fora das batidas/);
  assert.match(issues[1].text, /irregular no compasso 5/);
  // Sem quem transcreveu: um ponto dos dados.
  assert.equal(reviewOf({ timing: timing(), cifra: null }, '', ok(8)).issues.at(-1).where, 'dados');
  // Compositor no nome ("Ingênuo | Pixinguinha"): ponto dos dados que leva ao campo do nome.
  const piped = reviewOf({ timing: timing(), cifra: null, title: 'Ingênuo | Pixinguinha' }, 'Ana', ok(8)).issues;
  assert.deepEqual(piped.map((i) => [i.where, i.field]), [['dados', 'title']]);
  assert.equal(reviewOf({ timing: timing(), cifra: null, title: 'Ingênuo' }, 'Ana', ok(8)).issues.length, 0);
});

test('revisão: o cadeado vale como conferido', () => {
  const raw = ['ok', 'off', 'off', 'near', 'ok', 'ok', 'ok', 'ok'];
  // Travados 2 (fora), 3 (perto) e 4 (ok): os dois primeiros viram conferidos; o ok continua ok.
  assert.deepEqual(withChecked(raw, [2, 3, 4]), ['ok', 'off', 'checked', 'checked', 'ok', 'ok', 'ok', 'ok']);
  assert.deepEqual(checkedByHand(raw, [4, 3, 2]), [2, 3]);
  // Na revisão: o fora travado sai dos pontos, e o travado não entra no andamento irregular.
  const statuses = withChecked(['ok', 'off', 'off', 'ok', 'ok', 'ok', 'ok', 'ok'], [2, 4]);
  const { issues } = reviewOf({ timing: timing({ slow: 4 }), cifra: null, locks: [2, 4] }, 'Ana', statuses);
  assert.deepEqual(issues.map((i) => [i.where, i.from, i.to]), [['tempo', 1, 1]]);
});

test('revisão: pontos das cifras', () => {
  const cifra = {
    parts: [{ label: 'A', startMeasure: 0 }, { label: 'A', startMeasure: 4 }],
    chords: [chord(0, 0, 'Dm'), chord(1, 0, 'A7'), chord(3, 0, 'Dm'), chord(4, 0, 'Dm'), chord(5, 0, 'E7'), chord(6, 0, 'Gm'), chord(7, 0, 'Dm')],
    endings: [{ measure: 3, number: 1 }, { measure: 7, number: 2 }],
  };
  const { stats, issues } = reviewOf({ timing: timing(), cifra }, 'Ana', ok(8));
  assert.ok(stats.includes('forma A A'));
  assert.ok(stats.includes('7 acordes'));
  assert.deepEqual(issues.map((i) => [i.where, i.from, i.to]), [['cifras', 2, 2], ['cifras', 5, 5]]);
  assert.match(issues[0].text, /Compasso 3 sem acorde dentro da parte A/);
  assert.match(issues[1].text, /A \(2ª\).*difere.*no 2º compasso/);
});

test('revisão: a música em leitura', () => {
  const cifra = { parts: [{ label: 'A', startMeasure: 1 }, { label: 'B', startMeasure: 4 }], chords: [chord(1, 0, 'Dm'), chord(1, 1, 'A7'), chord(2, 0, 'Dm'), chord(2, 1, 'A7'), chord(4, 0, 'Dm'), chord(4, 1, 'A7')], endings: [{ measure: 2, number: 1 }, { measure: 3, number: 1 }] };
  const t = timing({ meterChanges: [{ measure: 6, timeSignature: '3/4' }], freeMeasures: [4], count: 6 });
  t.beats = [...t.beats, round(t.beats.at(-1) + 0.5), round(t.beats.at(-1) + 1)];
  const lines = readingLines({ timing: t, cifra });
  assert.deepEqual(lines.map((l) => [l.label, l.part, l.bars.map((b) => b.index)]), [
    ['—', null, [0]],
    ['A', 'A', [1, 2, 3]],
    ['B', 'B', [4, 5, 6]],
  ]);
  const bars = lines.flatMap((l) => l.bars);
  assert.deepEqual(bars.map((b) => b.meter), ['2/4', null, null, null, 'livre', '2/4', '3/4']);
  assert.equal(bars[1].chords, 'Dm A7');
  assert.deepEqual([bars[1].beats, bars[1].marks], [2, [{ beat: 0, name: 'Dm' }, { beat: 1, name: 'A7' }]], 'cada acorde com o seu tempo');
  assert.deepEqual(bars.at(-1).beats, 3);
  assert.deepEqual(bars.map((b) => [b.ending, b.endingStart]).slice(1, 4), [[0, false], [1, true], [1, false]]);
  assert.equal(bars[0].bpm, 120);
  assert.equal(bars[2].bpm, null, 'o mesmo andamento não se repete');
  assert.deepEqual(bars.map((b) => b.barline), ['double', null, null, 'double', null, null, 'final'], 'dupla onde a parte muda, final no fim');
  assert.deepEqual(bars.map((b) => b.repeat), [false, false, true, false, false, false, false], '% só repetindo na mesma linha');
  // Sem cifra: uma linha por fórmula.
  assert.deepEqual(readingLines({ timing: t, cifra: null }).map((l) => l.label), ['2/4', '3/4']);
});

test('revisão: o tom pela cifra, pelo último acorde', () => {
  const cifra = (...names) => ({ parts: [], endings: [], chords: names.map((name, k) => ({ measure: Math.floor(k / 2), beat: k % 2, name })) });
  assert.equal(keyFromCifra(cifra('C7', 'F', 'Bb', 'F')), 'F');
  assert.equal(keyFromCifra(cifra('A7', 'Dm7')), 'Dm');
  assert.equal(keyFromCifra(cifra('G7', 'Cmaj7')), 'C', 'maj7 é maior');
  assert.equal(keyFromCifra(cifra('C7', 'F#m/A')), 'F#m');
  assert.equal(keyFromCifra(cifra()), null);
  assert.equal(keyFromCifra(null), null);
});

test('o que falta: numa correção, também quem corrigiu; no vídeo, por música', () => {
  const meta = { performers: 'Fulano', key: 'Dm', transcriber: 'Ana' };
  assert.deepEqual(missingFor(meta), []);
  assert.deepEqual(missingFor(meta, { correction: true, reviser: ' ' }), ['reviser']);
  assert.deepEqual(missingFor({ ...meta, key: '' }, { correction: true, reviser: 'Bia' }), ['key']);
  const doc = { songs: [{ performers: [{ name: 'X' }], key: '' }, { performers: [{ name: 'X' }], key: 'C' }], transcriber: 'Ana', reviser: '' };
  assert.deepEqual(dataGaps(doc, (i) => `M${i + 1}`), ['M1: o tom']);
  assert.deepEqual(dataGaps(doc, (i) => `M${i + 1}`, true), ['M1: o tom', 'quem corrigiu']);
  assert.match(doneText('Ingênuo', ['key', 'reviser']), /falta preencher: o tom, quem corrigiu\.$/);
  assert.match(doneText('Ingênuo', []), /continuam editáveis/);
});

test('a dica da revisão segue a ordem: tempo, cifras, dados, pontos', () => {
  const base = { name: 'Ingênuo', tempoDone: true, cifraDone: true, missing: [], issues: [] };
  assert.equal(reviewHint({ ...base, tempoDone: false, cifraDone: false }), 'Conclua o tempo de Ingênuo antes.');
  assert.match(reviewHint({ ...base, cifraDone: false }), /^Conclua as cifras de Ingênuo/);
  assert.equal(reviewHint({ ...base, missing: ['key'], issues: [{}] }), 'Falta preencher: o tom.');
  assert.match(reviewHint({ ...base, issues: [{}, {}] }), /^2 pontos ficaram abertos/);
  assert.equal(reviewHint(base), 'Tudo certo para concluir.');
});

test('sugestões: canal do vídeo, último nome usado (autor ou, numa correção, quem corrige)', () => {
  const current = { title: 'Ingênuo', composers: ['Pixinguinha'], key: 'C', performers: [], cifra: null };
  const fields = (list) => list.map((item) => [item.field, item.value]);
  const options = { catalog: EMPTY_CATALOG, author: 'Canal', saved: 'Ana' };
  assert.deepEqual(fields(suggestionsFor(current, options)), [['performers', 'Canal'], ['transcriber', 'Ana']]);
  assert.deepEqual(suggestionsFor(current, options)[1].apply(), { transcriber: 'Ana' });
  // Numa correção o autor fica; o último nome vira quem corrige, se não for o próprio autor.
  assert.deepEqual(fields(suggestionsFor(current, { ...options, correction: true, transcriber: 'Bia' })), [['performers', 'Canal'], ['reviser', 'Ana']]);
  assert.deepEqual(fields(suggestionsFor(current, { ...options, correction: true, transcriber: 'Ana' })), [['performers', 'Canal']]);
});
