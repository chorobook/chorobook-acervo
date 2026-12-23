// A música em leitura (painel 4, visão em grade), como no protótipo: uma linha por parte, com o
// rótulo na cor da parte à esquerda e os compassos em seguida, 8 por linha, em colunas iguais. A fórmula fica grande à esquerda da
// barra onde começa ou muda; a casa, num colchete em cima; os acordes no meio, cada um no tempo em
// que cai (como no linear); embaixo o ♩ (só onde
// muda) e o número do compasso, pequeno, à direita. Clicar num compasso leva a agulha; tocando, o
// compasso da agulha acende e a grade rola para ele não ficar escondido. Como nas partituras: barra
// dupla onde a parte muda, barra final no fim e "%" no compasso que repete os acordes do anterior.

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
    this.bars = [];
    this.current = null;
    root.addEventListener('click', (event) => {
      const index = Number(event.target.closest('.rbar')?.dataset.index);
      const bar = this.bars.find((item) => item.index === index);
      if (bar) onSeek(bar.start + 0.001);
    });
  }

  /** `lines` de readingLines. */
  render(lines) {
    this.bars = lines.flatMap((line) => line.bars);
    this.current = null;
    this.root.replaceChildren(
      ...lines.map((line) => {
        const row = node('div', 'rline');
        if (line.part !== null) row.classList.add(partClass(line.part));
        const label = node('span', 'rline__label', row, line.label);
        label.title = line.label;
        const bars = node('div', 'rline__bars', row);
        for (const bar of line.bars) bars.append(this.barNode(bar));
        return row;
      }),
    );
  }

  barNode(bar) {
    const button = node('button', 'rbar');
    button.type = 'button';
    button.dataset.index = String(bar.index);
    if (bar.ending) node('span', bar.endingStart ? 'rbar__bracket rbar__bracket--start' : 'rbar__bracket', button);
    if (bar.meter) meterNode(bar.meter, button);
    const body = node('span', 'rbar__body', button);
    node('strong', 'rbar__ending', body, bar.endingStart ? `${bar.ending}.` : '');
    if (bar.barline) button.classList.add(`rbar--${bar.barline}`);
    const chords = node('span', bar.chords ? 'rbar__chords' : 'rbar__chords rbar__chords--empty', body, bar.chords ? '' : '·');
    if (bar.repeat) {
      chords.classList.add('rbar__chords--repeat');
      chords.textContent = '%';
      chords.title = `Os mesmos acordes do compasso ${bar.index}: ${bar.chords}`;
    } else if (bar.chords) {
      chords.title = bar.chords;
      for (const { name } of slotsOf(bar.beats, bar.marks)) node('span', 'rbar__chord', chords, name);
    }
    const foot = node('span', 'rbar__foot', body);
    node('span', 'rbar__bpm', foot, bar.bpm ? `♩ ${bar.bpm}` : '');
    node('span', 'rbar__num', foot, String(bar.index + 1));
    const parts = [`Compasso ${bar.index + 1}`, bar.meter, bar.chords ? `: ${bar.chords}` : '', bar.ending ? `, casa ${bar.ending}` : ''];
    button.setAttribute('aria-label', `${parts.filter(Boolean).join(', ').replace(', :', ':')}. Pôr a agulha aqui.`);
    return button;
  }

  /** A cada quadro: acende o compasso da agulha. */
  follow(time) {
    const current = this.bars.findLast((bar) => bar.start <= time)?.index ?? null;
    if (current === this.current) return;
    this.root.querySelector('.rbar--current')?.classList.remove('rbar--current');
    const bar = current === null ? null : this.root.querySelector(`.rbar[data-index="${current}"]`);
    bar?.classList.add('rbar--current');
    if (bar) this.reveal(bar);
    this.current = current;
  }

  /** Rola a grade (só ela, não a página) para o compasso aceso não ficar escondido. */
  reveal(bar) {
    const box = this.root.getBoundingClientRect();
    const { top, bottom } = bar.getBoundingClientRect();
    if (top >= box.top && bottom <= box.bottom) return;
    this.root.scrollTo({ top: this.root.scrollTop + top - box.top - REVEAL_MARGIN_PX, behavior: 'smooth' });
  }
}
