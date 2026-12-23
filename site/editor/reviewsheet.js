// A música em leitura (painel 4): uma linha por parte, com o rótulo à esquerda e os compassos em
// seguida. A fórmula fica grande à esquerda da barra onde começa ou muda; o número do compasso,
// pequeno no canto de cima à direita; a casa, num colchete em cima; o ♩, embaixo, só onde muda.
// Clicar num compasso leva a agulha; tocando, o compasso da agulha acende.

const PART_CLASSES = new Set(['A', 'B', 'C', 'D', 'E']);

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
        const label = node('span', `rline__label rline__label--${PART_CLASSES.has(line.part) ? line.part : 'other'}`, row, line.label);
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
    if (bar.meter) meterNode(bar.meter, button);
    const body = node('span', 'rbar__body', button);
    if (bar.ending) {
      button.classList.add('rbar--ending');
      if (bar.endingStart) {
        button.classList.add('rbar--ending-start');
        node('strong', 'rbar__ending', body, `${bar.ending}.`);
      }
    }
    node('span', 'rbar__num', body, String(bar.index + 1));
    node('span', bar.chords ? 'rbar__chords' : 'rbar__chords rbar__chords--empty', body, bar.chords || '·');
    if (bar.bpm) node('span', 'rbar__bpm', body, `♩ ${bar.bpm}`);
    const parts = [`Compasso ${bar.index + 1}`, bar.meter, bar.chords ? `: ${bar.chords}` : '', bar.ending ? `, casa ${bar.ending}` : ''];
    button.setAttribute('aria-label', `${parts.filter(Boolean).join(', ').replace(', :', ':')}. Pôr a agulha aqui.`);
    return button;
  }

  /** A cada quadro: acende o compasso da agulha. */
  follow(time) {
    const current = this.bars.findLast((bar) => bar.start <= time)?.index ?? null;
    if (current === this.current) return;
    this.root.querySelector('.rbar--current')?.classList.remove('rbar--current');
    if (current !== null) this.root.querySelector(`.rbar[data-index="${current}"]`)?.classList.add('rbar--current');
    this.current = current;
  }
}
