// A grade compacta (painel 4), como num caderno de cifras: a música dobrada nas repetições. Sem
// DOM, para ter testes. Só dobra o que é igual (os mesmos acordes nos mesmos tempos), para a leitura
// não esconder diferença:
//
// - uma parte tocada duas vezes seguidas (o A de 32 compassos, 16 + 16) vira ritornelo; se só o fim
//   das duas metades muda, o fim vira as casas 1ª e 2ª vez;
// - uma parte igual a outra já escrita (o segundo A) vira uma linha "como acima"; se ela é só o
//   começo da escrita (o último A que vai para a Coda antes do fim), "como acima, até o compasso N".
//
// Cada compasso mostrado guarda `indices`: os compassos da música que ele representa, um por vez.

/** Menos que isto de compassos iguais no começo das metades não é repetição com casas. */
const MIN_SHARED = 0.5;

const sameBar = (a, b) =>
  a.beats === b.beats && a.marks.length === b.marks.length && a.marks.every((mark, k) => mark.beat === b.marks[k].beat && mark.name === b.marks[k].name);
/** `a` é o começo de `b` (ou igual a ele). */
const startsWith = (b, a) => a.length <= b.length && a.every((bar, k) => sameBar(bar, b[k]));

/**
 * A parte dobrada em ritornelo, ou null se as duas metades não se repetem. `bars`: os compassos
 * da linha (de readingLines).
 */
export function foldRepeat(bars) {
  const length = bars.length;
  if (length < 4 || length % 2 !== 0) return null;
  const half = length / 2;
  let shared = 0;
  while (shared < half && sameBar(bars[shared], bars[half + shared])) shared++;
  if (shared < Math.ceil(half * MIN_SHARED)) return null;
  const plain = (bar) => ({ ...bar, ending: 0, endingStart: false, barline: null, repeatStart: false, repeatEnd: false });
  const both = bars.slice(0, shared).map((bar, k) => ({ ...plain(bar), indices: [bar.index, bars[half + k].index] }));
  const casa = (list, number) => list.map((bar, k) => ({ ...plain(bar), indices: [bar.index], ending: number, endingStart: k === 0 }));
  const first = casa(bars.slice(shared, half), 1);
  const second = casa(bars.slice(half + shared), 2);
  const shown = [...both, ...first, ...second];
  shown[0].repeatStart = true;
  // O ritornelo fecha no fim da casa 1 (ou da parte, sem casas).
  shown[shared + first.length - 1].repeatEnd = true;
  shown.at(-1).barline = bars.at(-1).barline;
  return shown;
}

/** O "%" de novo, pela ordem mostrada: o compasso anterior na grade pode ter mudado. */
function withRepeats(bars) {
  return bars.map((bar, k) => ({ ...bar, repeat: k > 0 && !bar.endingStart && bar.marks.length > 0 && sameBar(bar, bars[k - 1]) }));
}

/**
 * As linhas da grade compacta. `lines`: de readingLines. Cada linha mostrada é como as de
 * readingLines (com `indices` em cada compasso e `repeated` se virou ritornelo) ou uma referência:
 * { label, part, ref: { line, label, bars, of, partial } }: o índice da linha escrita e o rótulo
 * dela, os compassos da música desta vez e os da parte escrita, um a um, e se esta vez para antes
 * do fim da escrita.
 */
export function compactLines(lines) {
  const shown = [];
  const written = [];
  for (const line of lines) {
    const same = line.part !== null && written.find((other) => other.line.part === line.part && startsWith(other.line.bars, line.bars));
    if (same) {
      const bars = line.bars.map((bar) => bar.index);
      const of = same.line.bars.slice(0, bars.length).map((bar) => bar.index);
      shown.push({ label: line.label, part: line.part, bars: [], ref: { line: same.at, label: same.line.label, bars, of, partial: bars.length < same.line.bars.length } });
      continue;
    }
    const folded = foldRepeat(line.bars);
    const bars = folded ?? line.bars.map((bar) => ({ ...bar, indices: [bar.index] }));
    written.push({ line, at: shown.length });
    shown.push({ ...line, bars: withRepeats(bars), repeated: folded !== null });
  }
  return shown;
}

/** A forma em uma linha: "Intro ‖: A :‖ ‖: B :‖ A Coda". */
export function formOf(compact) {
  return compact
    .filter((line) => line.part !== null)
    .map((line) => (line.repeated ? `‖: ${line.part} :‖` : line.part))
    .join(' ');
}
