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
import { MeasureGestures } from './measuregestures.js';
import { inSelection, markSelection } from './measureselect.js';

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
    const { onEdit, onMenu, onSeek } = this.callbacks;
    // O tempo da casa sob o ponteiro (null fora de uma casa: na linha do número, por exemplo).
    const beatAt = (event) => {
      const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest('.cby-m__slot');
      return slot ? Number(slot.dataset.beat) : null;
    };
    // Os gestos: os mesmos da grade e das células do Tempo (measuregestures.js).
    this.gestures = new MeasureGestures(this.measureRow, {
      measureOf: (target) => {
        const index = Number(target?.closest?.('.cby-m')?.dataset.index);
        return Number.isInteger(index) ? index : null;
      },
      // Com o ponteiro preso ao arrastar, o duplo clique chega à linha, não ao compasso.
      measureAt: (event) => this.strip.indexAtX(event.clientX),
      count: () => this.strip.shown.length,
      editable: this.editable,
      onSelect: (from, to) => this.callbacks.onSelect(from, to),
      // Escolher um compasso volta a faixa para a agulha (depois de olhar outro trecho).
      onSeek: (index) => {
        this.linear.hold(false);
        const bar = this.strip.shown[index];
        if (bar) onSeek(bar.start);
      },
      onMenu: (x, y) => onMenu(x, y),
      onEdit: (index, event) => onEdit(index, event ? beatAt(event) : null),
      partHost: this.partRow,
      partOf: (target) => {
        const start = Number(target.closest('[data-start]')?.dataset.start);
        return Number.isInteger(start) ? start : null;
      },
      onPart: (start) => this.pickPart(start),
      onPartMenu: (start, x, y) => this.callbacks.onPartMenu(start, x, y),
    });
    this.picker = this.gestures.picker;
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
