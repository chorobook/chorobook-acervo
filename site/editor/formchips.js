// A forma da música em etiquetas (Intro A B A Coda), como na extensão: um clique leva a agulha ao
// começo da parte; a da agulha fica acesa.

const PART_CLASSES = new Set(['A', 'B', 'C', 'D', 'E']);

export class FormChips {
  /** `onJump(time)`: leva a agulha ao começo da parte. */
  constructor(root, { onJump }) {
    this.root = root;
    this.spans = [];
    this.current = null;
    root.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-time]');
      if (chip) onJump(Number(chip.dataset.time));
    });
  }

  /** `spans`: as partes de partsOf; `startOf(measure)`: onde o compasso começa no vídeo. */
  render(spans, startOf) {
    this.spans = spans;
    this.current = null;
    this.root.hidden = spans.length === 0;
    this.root.replaceChildren(
      ...spans.map((span) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `cform__chip cform__chip--${PART_CLASSES.has(span.label) ? span.label : 'other'}`;
        chip.textContent = span.label;
        chip.dataset.time = String(startOf(span.start));
        chip.title = `Ir para ${span.name} (compasso ${span.start + 1})`;
        return chip;
      }),
    );
  }

  /** A cada quadro: acende a parte do compasso `measure` (ou nenhuma). */
  follow(measure) {
    const index = measure === null ? -1 : this.spans.findLastIndex((s) => s.start <= measure && measure < s.end);
    if (index === this.current) return;
    this.root.children[this.current]?.classList.remove('cform__chip--now');
    this.root.children[index]?.classList.add('cform__chip--now');
    this.current = index;
  }
}
