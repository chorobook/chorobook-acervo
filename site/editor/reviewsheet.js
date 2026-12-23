// A música em leitura (painel 4, visão em grade), como no protótipo: uma linha por parte, com o
// rótulo na cor da parte à esquerda e os compassos em seguida, 8 por linha, em colunas iguais. A
// fórmula fica grande à esquerda da barra onde começa ou muda; a casa, num colchete em cima; os
// acordes no meio, cada um no tempo em que cai (como na faixa das cifras); embaixo o ♩ (só onde muda) e o
// número do compasso, pequeno, à direita. Como nas partituras: barra dupla onde a parte muda, barra
// final no fim e "%" no compasso que repete os acordes do anterior.
//
// Completa ou compacta (compact.js): na compacta, ritornelos, casas e linhas "como acima". Clicar
// num compasso leva a agulha (num compasso dobrado, à vez mais perto da agulha); tocando, o
// compasso da agulha acende, mostra o número de verdade e a grade rola para ele não ficar escondido.

import { compactLines, formOf } from './compact.js';
import { slotsOf } from './measurebox.js';
import { partClass } from './partcolor.js';

/** Ao rolar para o compasso aceso, quanto fica acima dele (uma linha anterior visível, px). */
const REVEAL_MARGIN_PX = 70;

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

/** A fórmula empilhada (2 sobre 4), ou "livre". */
function meterNode(meter, parent) {
  const box = node('span', meter === 'livre' ? 'rbar__meter rbar__meter--free' : 'rbar__meter', parent);
  if (meter === 'livre') {
    box.textContent = 'livre';
    return;
  }
  const [top, bottom] = meter.split('/');
  node('span', '', box, top);
  node('span', '', box, bottom);
}

export class ReviewSheet {
  /** `onSeek(time)` num clique num compasso. */
  constructor(root, { onSeek }) {
    this.root = root;
    this.starts = new Map();
    this.places = new Map();
    this.current = null;
    this.time = 0;
    root.addEventListener('click', (event) => {
      const target = event.target.closest('[data-measures]');
      if (!target) return;
      // Das vezes que o compasso mostrado representa, a mais perto da agulha.
      const times = target.dataset.measures.split(' ').map((m) => this.starts.get(Number(m)));
      const nearest = times.reduce((best, t) => (Math.abs(t - this.time) < Math.abs(best - this.time) ? t : best));
      onSeek(nearest + 0.001);
    });
  }

  /** `lines` de readingLines; `compact`: dobrada nas repetições. */
  render(lines, compact = false) {
    this.starts = new Map(lines.flatMap((line) => line.bars.map((bar) => [bar.index, bar.start])));
    this.places = new Map();
    this.current = null;
    const shown = compact ? compactLines(lines) : lines.map((line) => ({ ...line, bars: line.bars.map((bar) => ({ ...bar, indices: [bar.index] })) }));
    const rows = [];
    for (const line of shown) rows.push(line.ref ? this.refRow(line) : this.barRow(line));
    const form = formOf(shown);
    this.root.replaceChildren(...(compact && form ? [node('p', 'rform', null, `Forma: ${form}`)] : []), ...rows);
  }

  barRow(line) {
    const row = node('div', 'rline');
    if (line.part !== null) row.classList.add(partClass(line.part));
    const label = node('span', 'rline__label', row, line.label);
    label.title = line.label;
    const bars = node('div', 'rline__bars', row);
    for (const bar of line.bars) {
      const cell = this.barNode(bar);
      bars.append(cell);
      for (const m of bar.indices) this.places.set(m, { cell, row: null });
    }
    return row;
  }

  /** "A — como acima": a vez de uma parte já escrita; acende junto com os compassos de lá. */
  refRow(line) {
    const row = node('div', `rline rline--ref ${partClass(line.part)}`);
    node('span', 'rline__label', row, line.label);
    const first = line.ref.bars[0];
    const last = line.ref.bars.at(-1);
    const until = line.ref.partial ? `, até o compasso ${line.ref.of.at(-1) + 1}` : '';
    const button = node('button', 'rline__ref', row, `como o ${line.ref.label} acima${until} · compassos ${first + 1}–${last + 1}`);
    button.type = 'button';
    button.dataset.measures = String(first);
    // Cada compasso desta vez acende o compasso correspondente da parte escrita (que pode estar dobrada).
    line.ref.bars.forEach((m, k) => this.places.set(m, { ...this.places.get(line.ref.of[k]), row }));
    return row;
  }

  barNode(bar) {
    const button = node('button', 'rbar');
    button.type = 'button';
    button.dataset.measures = bar.indices.join(' ');
    if (bar.ending) node('span', bar.endingStart ? 'rbar__bracket rbar__bracket--start' : 'rbar__bracket', button);
    if (bar.repeatStart) button.classList.add('rbar--repeat-start');
    if (bar.repeatEnd) button.classList.add('rbar--repeat-end');
    if (bar.meter) meterNode(bar.meter, button);
    const body = node('span', 'rbar__body', button);
    node('strong', 'rbar__ending', body, bar.endingStart ? `${bar.ending}.` : '');
    if (bar.barline && !bar.repeatEnd) button.classList.add(`rbar--${bar.barline}`);
    const chords = node('span', bar.chords ? 'rbar__chords' : 'rbar__chords rbar__chords--empty', body, bar.chords ? '' : '·');
    if (bar.repeat) {
      chords.classList.add('rbar__chords--repeat');
      chords.textContent = '%';
      chords.title = `Os mesmos acordes do compasso anterior: ${bar.chords}`;
    } else if (bar.chords) {
      chords.title = bar.chords;
      for (const { name } of slotsOf(bar.beats, bar.marks)) node('span', 'rbar__chord', chords, name);
    }
    const foot = node('span', 'rbar__foot', body);
    node('span', 'rbar__bpm', foot, bar.bpm ? `♩ ${bar.bpm}` : '');
    node('span', 'rbar__num', foot, String(bar.index + 1));
    const numbers = bar.indices.map((m) => m + 1).join(' e ');
    const parts = [`Compasso ${numbers}`, bar.meter, bar.chords ? `: ${bar.chords}` : '', bar.ending ? `, casa ${bar.ending}` : ''];
    button.setAttribute('aria-label', `${parts.filter(Boolean).join(', ').replace(', :', ':')}. Pôr a agulha aqui.`);
    return button;
  }

  /** A cada quadro: acende o compasso da agulha (e a linha "como acima", se for dela). */
  follow(time) {
    this.time = time;
    let current = null;
    for (const [m, start] of this.starts) if (start <= time) current = m;
    if (current === this.current) return;
    this.light(this.places.get(this.current), false);
    const place = this.places.get(current);
    this.light(place, true, current);
    // Numa vez "como acima", a grade segue o compasso aceso na parte escrita (a linha fica acesa).
    const shown = place?.cell ?? place?.row;
    if (shown) this.reveal(shown);
    this.current = current;
  }

  /** Acende ou apaga um lugar; aceso, o número embaixo é o do compasso de verdade. */
  light(place, on, measure) {
    if (!place) return;
    place.row?.classList.toggle('rline--current', on);
    const { cell } = place;
    if (!cell) return;
    cell.classList.toggle('rbar--current', on);
    const number = cell.querySelector('.rbar__num');
    number.textContent = on ? String(measure + 1) : String(Number(cell.dataset.measures.split(' ')[0]) + 1);
  }

  /** Rola a grade (só ela, não a página) para o compasso aceso não ficar escondido. */
  reveal(bar) {
    const box = this.root.getBoundingClientRect();
    const { top, bottom } = bar.getBoundingClientRect();
    if (top >= box.top && bottom <= box.bottom) return;
    this.root.scrollTo({ top: this.root.scrollTop + top - box.top - REVEAL_MARGIN_PX, behavior: 'smooth' });
  }
}
