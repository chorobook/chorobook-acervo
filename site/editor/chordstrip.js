// Faixa das cifras (painel 3): os mesmos componentes da extensão (do vendor, com o CSS em
// vendor/reading.css): em cima a visão geral (OverviewView: as partes e onde a agulha está; arrastar
// nela seleciona compassos), embaixo a linear (LinearView): a linha das
// partes com a etiqueta e os compassos com os acordes em casas, todos da mesma largura. Enquanto
// toca, a agulha fica a 30% da largura e a faixa rola por baixo; parado, dá para rolar à mão (ou com a
// roda de lado). Aqui fica a edição por cima:
//
// Clique seleciona um compasso (Shift+clique ou arrastar estende; de novo no único selecionado, tira
// a seleção). A seleção tem o contorno da extensão (RangeOutline), na cor da seleção, com uma alça em
// cada ponta: puxar uma alça muda aquela ponta. Num acorde (a casa de um tempo), o duplo clique
// escreve ali mesmo (Enter grava, Tab vai ao tempo seguinte, Esc desiste); fora dele, o duplo clique
// escreve o compasso todo. Clique direito abre as ações dos compassos. Clique numa parte (a etiqueta
// na faixa ou na visão geral) seleciona a parte; clique num compasso da visão geral rola a faixa até
// ele.

import { handleEdge, LinearView, OverviewBrowse, OverviewSelect, OverviewView, RangeOutline } from '../vendor/chorobook.js';
import { MeasureSelect } from './measureselect.js';

/** O nome da marca da seleção nos compassos (LinearView.markRange). */
const SELECTED = 'cby-m--sel';

export class ChordStrip {
  /**
   * `onSelect(from, to)` ao selecionar compassos; `onPickPart(start)` numa parte; `onEdit(measure)`
   * no duplo clique fora de um acorde; `onEditChord(measure, beat)` no duplo clique num acorde;
   * `onChord(measure, beat, text)` ao gravar o acorde da casa (text null: desistiu); `onMenu(x, y)`
   * no clique direito; `onPartMenu(start, x, y)` no clique direito na etiqueta de uma parte;
   * `onSeek(time)` leva a agulha; `onField(input)`, opcional, quando a casa abre o campo (para o
   * teclado de símbolos).
   */
  constructor(root, { onSelect, onPickPart, onEdit, onEditChord, onChord, onMenu, onPartMenu, onSeek, onField }) {
    this.callbacks = { onSelect, onPickPart, onEdit, onEditChord, onChord, onMenu, onPartMenu, onSeek, onField };
    this.overview = new OverviewView((start) => this.pickPart(start));
    // As cores (e as das partes) vêm da classe cby-reading, que a faixa já tem.
    this.overview.element.classList.add('cby-reading');
    root.before(this.overview.element);
    // O clique num compasso já é tratado aqui (seleciona e leva a agulha).
    this.linear = new LinearView(() => {}, root);
    this.strip = this.linear.strip;
    this.partRow = this.strip.parts;
    this.measureRow = this.strip.measures;
    this.outline = new RangeOutline('cby-outline--sel', 3);
    new OverviewBrowse(this.linear, this.overview);
    // Visão geral: arrastar seleciona vários compassos (como no Tempo), Shift+clique estende, as
    // alças mudam as pontas; um clique leva a agulha ao compasso (como no Tempo) e a faixa até ele.
    new OverviewSelect(this.overview, {
      current: () => this.selection,
      onRange: (from, to) => {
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
    const { onPickPart, onEdit, onMenu } = this.callbacks;
    const indexOf = (event) => {
      const index = Number(event.target.closest('.cby-m')?.dataset.index);
      return Number.isInteger(index) ? index : null;
    };
    // O tempo da casa sob o ponteiro (null fora de uma casa: na linha do número, por exemplo).
    const beatAt = (event) => {
      const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest('.cby-m__slot');
      return slot ? Number(slot.dataset.beat) : null;
    };
    // A seleção: os mesmos gestos das células do Tempo (measureselect.js), com as alças do contorno.
    this.picker = new MeasureSelect(this.measureRow, {
      indexOf,
      indexAt: (clientX) => this.strip.indexAtX(clientX),
      edge: (event) => handleEdge(event.target),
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
      if (index === null) return;
      const beat = beatAt(event);
      if (beat === null) onEdit(index);
      else this.callbacks.onEditChord(index, beat);
    });
    this.measureRow.addEventListener('keydown', (event) => {
      const index = indexOf(event);
      if (event.key === 'Enter' && index !== null) {
        event.preventDefault();
        if (this.selection?.from !== index || this.selection?.to !== index) this.picker.pick(index);
        onEdit(index);
      }
    });
    this.partRow.addEventListener('click', (event) => {
      const start = Number(event.target.closest('[data-start]')?.dataset.start);
      if (Number.isInteger(start)) this.pickPart(start);
    });
    // Clique direito na etiqueta: escolhe a parte e mostra as ações dela (mover, remover).
    this.partRow.addEventListener('contextmenu', (event) => {
      const start = Number(event.target.closest('[data-start]')?.dataset.start);
      if (!Number.isInteger(start) || !this.callbacks.onPartMenu) return;
      event.preventDefault();
      this.callbacks.onPickPart(start);
      this.callbacks.onPartMenu(start, event.clientX, event.clientY);
    });
  }

  /**
   * Escreve o acorde do tempo `beat` do compasso `index` na própria casa. `onChord(index, beat,
   * texto)` grava (e redesenha a faixa); Tab segue para a casa seguinte (Shift+Tab, a anterior).
   */
  editChord(index, beat, text) {
    const slot = this.strip.slotAt(index, beat);
    if (!slot) return;
    const input = document.createElement('input');
    input.className = 'cby-m__input';
    input.value = text;
    input.setAttribute('aria-label', `Acorde do compasso ${index + 1}, tempo ${beat + 1}`);
    slot.replaceChildren(input);
    slot.classList.add('cby-m__slot--editing');
    input.focus();
    input.select();
    this.callbacks.onField?.(input);
    let done = false;
    const finish = (save, step = 0) => {
      if (done) return;
      done = true;
      const next = step ? this.slotNear(index, beat, step) : null;
      if (save && input.value.trim() !== text) this.callbacks.onChord(index, beat, input.value);
      else this.callbacks.onChord(index, beat, null);
      if (next) this.callbacks.onEditChord(next.index, next.beat);
    };
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') finish(true);
      else if (event.key === 'Escape') finish(false);
      else if (event.key === 'Tab') {
        event.preventDefault();
        finish(true, event.shiftKey ? -1 : 1);
      }
    });
    input.addEventListener('blur', () => finish(true));
  }

  /** A casa `step` casas adiante (ou atrás) da do compasso `index`, tempo `beat`; null nas pontas. */
  slotNear(index, beat, step) {
    const all = this.strip.shown.flatMap((bar) => bar.slots.map((slot) => ({ index: bar.index, beat: slot.beat })));
    const at = all.findIndex((slot) => slot.index === index && slot.beat === beat);
    return all[at + step] ?? null;
  }

  /** A etiqueta de uma parte (na visão geral ou na linear): escolhe a parte e leva a agulha ao começo dela. */
  pickPart(start) {
    this.callbacks.onPickPart(start);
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
    for (const tag of this.partRow.querySelectorAll('.cby-lin__tag')) tag.title = 'Clique para mover ou remover a parte (clique direito: as ações)';
    this.overview.draw(spans, count);
    this.select(selection);
    this.selectPart(part);
  }

  /** Marca a seleção nos compassos já desenhados, com o contorno e as alças. */
  select(selection) {
    this.selection = selection;
    this.picker.select(selection);
    const box = this.linear.markRange(selection, SELECTED);
    if (box) this.outline.show(this.measureRow, [box], false);
    else this.outline.hide();
    for (const bar of this.measureRow.querySelectorAll('.cby-m')) bar.setAttribute('aria-pressed', String(bar.classList.contains(SELECTED)));
    this.overview.setRange(selection, false);
  }

  /** Marca a parte selecionada (pelo compasso onde começa), sem redesenhar. */
  selectPart(start) {
    for (const tag of this.partRow.querySelectorAll('.cby-lin__tag')) tag.classList.toggle('cby-lin__tag--picked', Number(tag.dataset.start) === start);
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
    this.linear.follow(offset, playing && !this.picker.dragging);
    const measure = offset === null ? null : Math.floor(offset);
    this.overview.setMeasure(measure !== null && measure >= 0 ? measure : null);
  }
}
