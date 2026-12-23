// A música em leitura (painel 4, visão em grade): o mesmo componente da faixa da extensão
// (ReadingSheet, do vendor, com o CSS em vendor/reading.css). Aqui só se traduz entre tempo e
// compasso: clicar num compasso leva a agulha ao começo dele; tocando, o compasso da agulha acende
// e a grade rola até ele.

import { ReadingSheet } from '../vendor/chorobook.js';

export class ReviewSheet {
  /** `onSeek(time)` num clique num compasso. */
  constructor(root, { onSeek }) {
    /** Os compassos em ordem: { index, start }. */
    this.bars = [];
    this.sheet = new ReadingSheet((index) => {
      const bar = this.bars.find((b) => b.index === index);
      if (bar) onSeek(bar.start + 0.001);
    }, root);
  }

  /** `lines` de readingLines; `compact`: dobrada nas repetições. */
  render(lines, compact = false) {
    this.bars = lines.flatMap((line) => line.bars).sort((a, b) => a.start - b.start);
    this.sheet.draw(lines, compact);
  }

  /** A cada quadro, com o tempo da agulha. */
  follow(time) {
    this.sheet.follow(this.bars.findLast((bar) => bar.start <= time)?.index ?? null);
  }
}
