// Faixa de compassos: cada compasso é uma caixa com largura proporcional à duração, com os tempos,
// o número e o ♩ quando o andamento muda. Enquanto o vídeo toca, a faixa anda e a agulha fica parada
// a 30% da largura; pausado, a agulha anda e a faixa só acompanha se ela sair da vista.

const PX_PER_SECOND = 90;
/** Onde a agulha fica enquanto toca (fração da largura visível). */
const NEEDLE_AT = 0.3;

function el(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export class Strip {
  /** `onSeek(time)` ao clicar num compasso. */
  constructor(viewport, { onSeek }) {
    this.viewport = viewport;
    this.track = el('div', 'strip__track');
    this.needle = el('div', 'strip__needle');
    this.track.append(this.needle);
    viewport.append(this.track);
    this.origin = 0;
    this.track.addEventListener('click', (event) => {
      const box = this.track.getBoundingClientRect();
      onSeek(this.timeAt(event.clientX - box.left));
    });
  }

  xOf(time) {
    return (time - this.origin) * PX_PER_SECOND;
  }

  timeAt(x) {
    return this.origin + x / PX_PER_SECOND;
  }

  /** Desenha os compassos (de `measuresOf`). Vazio esconde a faixa. */
  render(measures) {
    this.viewport.hidden = measures.length === 0;
    for (const node of this.track.querySelectorAll('.measure')) node.remove();
    if (measures.length === 0) return;
    // Espaço antes e depois para a agulha poder ficar a 30% no começo e no fim.
    const lead = (this.viewport.clientWidth * NEEDLE_AT) / PX_PER_SECOND;
    const tail = (this.viewport.clientWidth * (1 - NEEDLE_AT)) / PX_PER_SECOND;
    this.origin = measures[0].start - lead;
    this.track.style.width = `${this.xOf(measures.at(-1).end + tail)}px`;
    this.track.append(...measures.map((measure) => this.measureNode(measure)));
  }

  measureNode({ index, start, end, beats, bpm, doubtful }) {
    const node = el('div', 'measure');
    node.classList.toggle('measure--pickup', index < 0);
    node.classList.toggle('measure--doubtful', doubtful);
    node.style.left = `${this.xOf(start)}px`;
    node.style.width = `${(end - start) * PX_PER_SECOND}px`;
    if (doubtful) node.title = 'Em dúvida: confira ouvindo';
    if (index >= 0) node.append(el('span', 'measure__number', String(index + 1)));
    if (bpm !== null) node.append(el('span', 'measure__bpm', `♩ ${bpm}`));
    beats.forEach((time, k) => {
      const tick = el('span', k === 0 && index >= 0 ? 'measure__beat measure__beat--down' : 'measure__beat');
      tick.style.left = `${(time - start) * PX_PER_SECOND}px`;
      node.append(tick);
    });
    return node;
  }

  /** A cada quadro: põe a agulha no instante e rola a faixa. */
  follow(time, playing) {
    if (this.viewport.hidden) return;
    const x = this.xOf(time);
    this.needle.style.left = `${x}px`;
    const width = this.viewport.clientWidth;
    const left = this.viewport.scrollLeft;
    if (playing || x < left || x > left + width) this.viewport.scrollLeft = x - width * NEEDLE_AT;
  }
}
