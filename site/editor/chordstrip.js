// Faixa das cifras (painel 3): os mesmos componentes da extensão (do vendor, com o CSS em
// vendor/reading.css): em cima a visão geral (OverviewView: as partes e onde a agulha está; arrastar
// nela seleciona compassos), embaixo a linear (LinearView): a linha das
// partes com a etiqueta e os compassos com os acordes em casas, todos da mesma largura. Enquanto
// toca, a agulha fica a 30% da largura e a faixa rola por baixo; parado, dá para rolar à mão (ou com a
// roda de lado). Aqui fica a edição por cima:
//
// Clique seleciona um compasso (Shift+clique ou arrastar estende; de novo no único selecionado, tira
// a seleção). A seleção tem a cara da do Tempo: o fundo e a borda azuis em cada compasso. Duplo
// clique (ou Enter) escreve o compasso (onEdit, com o tempo da casa sob o ponteiro, para o cursor cair
// no acorde dele). Clique direito abre as ações dos compassos. Clique numa parte (a etiqueta na faixa
// ou na visão geral) seleciona a parte; clique num compasso da visão geral rola a faixa até ele.
// Só de ler (`editable()` falso, a Leitura): o clique num compasso ou numa parte só leva a agulha.

import { LinearView, OverviewBrowse, OverviewSelect, OverviewView } from '../vendor/chorobook.js';
import { inSelection, markSelection, MeasureSelect } from './measureselect.js';

export class ChordStrip {
  /**
   * `onSelect(from, to)` ao selecionar compassos; `onPickPart(start)` numa parte; `onEdit(measure,
   * beat)` no duplo clique ou Enter num compasso (beat: o tempo da casa sob o ponteiro, ou null);
   * `onMenu(x, y)` no clique direito; `onPartMenu(start, x, y)` no clique direito na etiqueta de uma
   * parte; `onSeek(time)` leva a agulha. `editable()` falso: só de ler.
   */
  constructor(root, { onSelect, onPickPart, onEdit, onMenu, onPartMenu, onSeek, editable = () => true }) {
    this.callbacks = { onSelect, onPickPart, onEdit, onMenu, onPartMenu, onSeek };
    this.editable = editable;
    this.overview = new OverviewView((start) => this.pickPart(start));
    // As cores (e as das partes) vêm da classe cby-reading, que a faixa já tem.
    this.overview.element.classList.add('cby-reading');
    root.before(this.overview.element);
    // O clique num compasso já é tratado aqui (seleciona e leva a agulha).
    this.linear = new LinearView(() => {}, root);
    this.strip = this.linear.strip;
    this.partRow = this.strip.parts;
    this.measureRow = this.strip.measures;
    new OverviewBrowse(this.linear, this.overview);
    // Visão geral: arrastar seleciona vários compassos (como no Tempo), Shift+clique estende, as
    // alças mudam as pontas; um clique leva a agulha ao compasso (como no Tempo) e a faixa até ele.
    new OverviewSelect(this.overview, {
      current: () => this.selection,
      onRange: (from, to) => {
        if (!this.editable()) return;
        this.picker.range(from, to);
        const seen = this.linear.visibleRange();
        if (!seen || from > seen.to || to < seen.from) this.linear.scrollToMeasure(from);
      },
      onGoTo: (measure) => {
        this.linear.hold(false);
        this.linear.scrollToMeasure(measure);
        const bar = this.strip.shown[measure];
        if (bar) onSeek(bar.start);
      },
    });
    this.playing = false;
    this.pickedPart = null;
    this.selection = null;
    this.listen();
  }

  listen() {
    const { onEdit, onMenu } = this.callbacks;
    const measureOf = (event) => {
      const index = Number(event.target.closest('.cby-m')?.dataset.index);
      return Number.isInteger(index) ? index : null;
    };
    // Só de ler, nenhum compasso se seleciona: o clique só leva a agulha.
    const indexOf = (event) => (this.editable() ? measureOf(event) : null);
    this.measureRow.addEventListener('click', (event) => {
      const index = measureOf(event);
      if (this.editable() || index === null) return;
      this.linear.hold(false);
      const bar = this.strip.shown[index];
      if (bar) this.callbacks.onSeek(bar.start);
    });
    // O tempo da casa sob o ponteiro (null fora de uma casa: na linha do número, por exemplo).
    const beatAt = (event) => {
      const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest('.cby-m__slot');
      return slot ? Number(slot.dataset.beat) : null;
    };
    // A seleção: os mesmos gestos das células do Tempo e da grade (measureselect.js).
    this.picker = new MeasureSelect(this.measureRow, {
      indexOf,
      indexAt: (event) => this.strip.indexAtX(event.clientX),
      count: () => this.strip.shown.length,
      onSelect: (from, to) => this.callbacks.onSelect(from, to),
      onPick: (index) => {
        // Escolher um compasso volta a faixa para a agulha (depois de olhar outro trecho).
        this.linear.hold(false);
        const bar = this.strip.shown[index];
        if (bar) this.callbacks.onSeek(bar.start);
      },
      onMenu: (x, y) => onMenu(x, y),
    });
    // Com o ponteiro capturado ao arrastar, o duplo clique chega à linha, não ao compasso.
    this.measureRow.addEventListener('dblclick', (event) => {
      const index = this.strip.indexAtX(event.clientX);
      this.picker.reclick.cancel();
      if (index === null || !this.editable()) return;
      onEdit(index, beatAt(event));
    });
    this.measureRow.addEventListener('keydown', (event) => {
      const index = indexOf(event);
      if (event.key === 'Enter' && index !== null) {
        event.preventDefault();
        if (this.selection?.from !== index || this.selection?.to !== index) this.picker.pick(index);
        onEdit(index, null);
      }
    });
    this.partRow.addEventListener('click', (event) => {
      const start = Number(event.target.closest('[data-start]')?.dataset.start);
      if (Number.isInteger(start)) this.pickPart(start);
    });
    // Clique direito na etiqueta: escolhe a parte e mostra as ações dela (mover, remover).
    this.partRow.addEventListener('contextmenu', (event) => {
      const start = Number(event.target.closest('[data-start]')?.dataset.start);
      if (!Number.isInteger(start) || !this.callbacks.onPartMenu || !this.editable()) return;
      event.preventDefault();
      this.callbacks.onPickPart(start);
      this.callbacks.onPartMenu(start, event.clientX, event.clientY);
    });
  }

  /** A célula do compasso `index` na linear (para o campo de escrever), ou null. */
  cellOf(index) {
    return this.strip.cell(index) ?? null;
  }

  /** A etiqueta de uma parte (na visão geral ou na linear): escolhe a parte e leva a agulha ao começo dela. */
  pickPart(start) {
    if (this.editable()) this.callbacks.onPickPart(start);
    this.linear.hold(false);
    const bar = this.strip.shown[start];
    if (bar) this.callbacks.onSeek(bar.start);
  }

  /**
   * `lines`: de readingLines; `spans`: as partes (partSpans) e `count` os compassos, para a visão
   * geral; `selection`: { from, to } ou null; `part`: início da parte selecionada ou null.
   */
  render({ lines, spans, count, selection, part }) {
    this.linear.draw(lines, 'off');
    const tagTitle = this.editable() ? 'Clique para mover ou remover a parte (clique direito: as ações)' : 'Clique para levar a agulha ao começo da parte';
    for (const tag of this.partRow.querySelectorAll('.cby-lin__tag')) tag.title = tagTitle;
    this.overview.draw(spans, count);
    this.select(selection);
    this.selectPart(part);
  }

  /** Marca a seleção nos compassos já desenhados, com o contorno e as alças. */
  select(selection) {
    this.selection = selection;
    this.picker.select(selection);
    markSelection([...this.measureRow.querySelectorAll('.cby-m[data-index]')], (bar) => inSelection(selection, Number(bar.dataset.index)));
    this.overview.setRange(selection, false);
  }

  /** Marca a parte selecionada (pelo compasso onde começa), sem redesenhar. */
  selectPart(start) {
    // O mesmo anel na linear e na visão geral (cby-part-tag--picked, como na grade).
    for (const tag of [...this.partRow.querySelectorAll('.cby-lin__tag'), ...this.overview.element.querySelectorAll('.cby-ov__label[data-start]')]) {
      tag.classList.toggle('cby-part-tag--picked', Number(tag.dataset.start) === start);
    }
    // Escolhida agora (na visão geral, por exemplo): a faixa rola até o começo dela.
    if (start !== null && start !== this.pickedPart) this.linear.scrollToMeasure(start);
    this.pickedPart = start;
  }

  /**
   * A cada quadro, com a posição contínua em compassos (null fora deles): tocando (e sem arrastar),
   * a faixa segue a agulha; parada, só se a agulha mudou e saiu da vista.
   */
  follow(offset, playing) {
    // Ao começar a tocar, a faixa volta a seguir a agulha (depois de olhar outro trecho).
    if (playing && !this.playing) this.linear.hold(false);
    this.playing = playing;
    this.linear.follow(offset, playing && !this.picker.dragging, playing);
    const measure = offset === null ? null : Math.floor(offset);
    this.overview.setMeasure(measure !== null && measure >= 0 ? measure : null);
  }
}
