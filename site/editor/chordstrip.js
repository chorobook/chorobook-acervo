// Faixa das cifras (painel 3): em cima as partes, embaixo os compassos com os acordes em casas
// (measurebox.js). Os compassos têm todos a mesma largura, não a duração no vídeo. Enquanto toca, a
// agulha fica a 30% da largura e a faixa rola por baixo.
//
// Clique seleciona um compasso (Shift+clique ou arrastar estende; de novo no único selecionado, tira
// a seleção). Num acorde (a casa de um tempo), o duplo clique escreve ali mesmo (Enter grava, Tab vai
// ao tempo seguinte, Esc desiste); fora dele, o duplo clique escreve o compasso todo. Clique direito
// abre as ações dos compassos. Clique numa parte seleciona a parte.

import { measureWidth, slotsOf } from '../vendor/chorobook.js';
import { drawSignature, drawSlots } from './measurebox.js';
import { partClass } from './partcolor.js';
import { Reclick } from './reclick.js';

/** Onde a agulha fica enquanto toca (fração da largura visível). */
const NEEDLE_AT = 0.3;
/**
 * O espaço antes do compasso 1 (px): o compasso 1 começa onde a agulha fica ao tocar, e ali vai
 * aparecer a pré-contagem. Com a faixa escondida (sem largura), um mínimo.
 */
const MIN_LEAD_PX = 120;

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

export class ChordStrip {
  /**
   * `onSelect(from, to)` ao selecionar compassos; `onPickPart(start)` numa parte; `onEdit(measure)`
   * no duplo clique fora de um acorde; `onEditChord(measure, beat)` no duplo clique num acorde;
   * `onChord(measure, beat, text)` ao gravar o acorde da casa (text null: desistiu); `onMenu(x, y)`
   * no clique direito; `onSeek(time)` leva a agulha.
   */
  constructor(root, { onSelect, onPickPart, onEdit, onEditChord, onChord, onMenu, onSeek }) {
    this.callbacks = { onSelect, onPickPart, onEdit, onEditChord, onChord, onMenu, onSeek };
    this.boxes = [];
    this.selection = null;
    this.anchor = null;
    this.reclick = new Reclick(() => {
      this.anchor = null;
      onSelect(null, null);
    });
    this.scroll = node('div', 'cstrip__scroll', root);
    this.inner = node('div', 'cstrip__inner', this.scroll);
    this.partRow = node('div', 'cstrip__parts', this.inner);
    this.measureRow = node('div', 'cstrip__measures', this.inner);
    this.needle = node('span', 'cstrip__needle', this.inner);
    this.listen();
  }

  listen() {
    const { onPickPart, onEdit, onMenu } = this.callbacks;
    const indexOf = (event) => {
      const index = Number(event.target.closest('.cbar')?.dataset.index);
      return Number.isInteger(index) ? index : null;
    };
    // O tempo da casa sob o ponteiro (null fora de uma casa: na linha do número, por exemplo).
    const beatAt = (event) => {
      const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest('.cbar__slot');
      return slot ? Number(slot.dataset.beat) : null;
    };
    this.measureRow.addEventListener('pointerdown', (event) => {
      const index = indexOf(event);
      if (index === null || event.button !== 0 || event.target.closest('input')) return;
      if (this.reclick.press(index, this.selection, event)) return;
      this.dragging = true;
      this.measureRow.setPointerCapture?.(event.pointerId);
      if (event.shiftKey && this.anchor !== null) this.extendTo(index);
      else this.pick(index);
    });
    this.measureRow.addEventListener('pointermove', (event) => {
      if (this.dragging) this.extendTo(this.indexAtX(event.clientX));
    });
    this.measureRow.addEventListener('pointerup', () => {
      this.dragging = false;
    });
    this.measureRow.addEventListener('click', (event) => {
      this.reclick.click();
      const index = indexOf(event);
      if (event.detail === 0 && index !== null) this.pick(index);
    });
    // Com o ponteiro capturado ao arrastar, o duplo clique chega à linha, não ao compasso.
    this.measureRow.addEventListener('dblclick', (event) => {
      const index = this.indexAtX(event.clientX);
      this.reclick.cancel();
      if (index === null) return;
      const beat = beatAt(event);
      if (beat === null) onEdit(index);
      else this.callbacks.onEditChord(index, beat);
    });
    this.measureRow.addEventListener('keydown', (event) => {
      const index = indexOf(event);
      if (event.key === 'Enter' && index !== null) {
        event.preventDefault();
        if (this.selection?.from !== index || this.selection?.to !== index) this.pick(index);
        onEdit(index);
      }
    });
    this.measureRow.addEventListener('contextmenu', (event) => {
      const index = indexOf(event);
      if (index === null) return;
      event.preventDefault();
      const inside = this.selection && index >= this.selection.from && index <= this.selection.to;
      if (!inside) this.pick(index);
      onMenu(event.clientX, event.clientY);
    });
    this.partRow.addEventListener('click', (event) => {
      const start = Number(event.target.closest('.cpart')?.dataset.start);
      if (Number.isInteger(start)) onPickPart(start);
    });
  }

  /**
   * Escreve o acorde do tempo `beat` do compasso `index` na própria casa. `onChord(index, beat,
   * texto)` grava (e redesenha a faixa); Tab segue para a casa seguinte (Shift+Tab, a anterior).
   */
  editChord(index, beat, text) {
    const slot = this.slotAt(index, beat);
    if (!slot) return;
    const input = document.createElement('input');
    input.className = 'cbar__input';
    input.value = text;
    input.setAttribute('aria-label', `Acorde do compasso ${index + 1}, tempo ${beat + 1}`);
    slot.replaceChildren(input);
    slot.classList.add('cbar__slot--editing');
    input.focus();
    input.select();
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

  slotAt(index, beat) {
    return this.measureRow.querySelector(`[data-index="${index}"] .cbar__slot[data-beat="${beat}"]`);
  }

  /** A casa `step` casas adiante (ou atrás) da do compasso `index`, tempo `beat`; null nas pontas. */
  slotNear(index, beat, step) {
    const all = this.boxes.flatMap((box) => box.slots.map((slot) => ({ index: box.index, beat: slot.beat })));
    const at = all.findIndex((slot) => slot.index === index && slot.beat === beat);
    return all[at + step] ?? null;
  }

  pick(index) {
    this.anchor = index;
    this.callbacks.onSelect(index, index);
    const box = this.boxes[index];
    if (box) this.callbacks.onSeek(box.start);
  }

  extendTo(index) {
    if (index === null || this.anchor === null) return;
    const from = Math.min(this.anchor, index);
    const to = Math.max(this.anchor, index);
    if (this.selection?.from !== from || this.selection?.to !== to) this.callbacks.onSelect(from, to);
  }

  indexAtX(clientX) {
    const x = clientX - this.inner.getBoundingClientRect().left;
    const found = this.boxes.findLastIndex((box) => box.x <= x);
    return found < 0 ? (this.boxes.length ? 0 : null) : found;
  }

  /**
   * `measures`: os compassos de measuresOf (só os de índice ≥ 0); `beatsOf`: tempos de cada um;
   * `cifra`: { parts, chords, endings }; `parts`: de partsOf; `reading`: os compassos de
   * readingLines, na ordem (o ♩ onde muda, a fórmula onde começa ou muda, a barra dupla ou final);
   * `selection`: { from, to } ou null; `part`: início da parte selecionada ou null.
   */
  render({ measures, beatsOf, cifra, parts, reading, selection, part }) {
    let x = Math.max(MIN_LEAD_PX, Math.round(this.scroll.clientWidth * NEEDLE_AT));
    const slotLists = measures.map((measure) => slotsOf(beatsOf[measure.index], cifra.chords.filter((c) => c.measure === measure.index)));
    const width = measureWidth(slotLists);
    this.boxes = measures.map((measure, k) => {
      const box = { ...measure, x, width, slots: slotLists[k] };
      x += width;
      return box;
    });
    this.inner.style.width = `${x + this.scroll.clientWidth * (1 - NEEDLE_AT)}px`;
    this.drawParts(parts, part);
    this.drawMeasures(cifra.endings, parts, reading);
    this.current = null;
    this.slot = null;
    this.select(selection);
  }

  drawParts(parts, selected) {
    this.partRow.replaceChildren(
      ...parts.map((span) => {
        const first = this.boxes[span.start];
        const last = this.boxes[Math.min(span.end, this.boxes.length) - 1];
        const button = node('button', `cpart ${partClass(span.label)}`);
        button.type = 'button';
        button.dataset.start = String(span.start);
        if (!first || !last) return button;
        Object.assign(button.style, { left: `${first.x}px`, width: `${last.x + last.width - first.x - 2}px` });
        node('strong', '', button, span.name);
        node('span', 'cpart__range', button, span.end - span.start > 1 ? `${span.start + 1}–${span.end}` : `${span.start + 1}`);
        button.setAttribute('aria-pressed', String(selected === span.start));
        button.setAttribute('aria-label', `Parte ${span.name}, compassos ${span.start + 1} a ${span.end}`);
        return button;
      }),
    );
  }

  drawMeasures(endings, parts, reading) {
    this.measureRow.replaceChildren(
      ...this.boxes.map((box) => {
        const bar = node('button', 'cbar');
        // A borda na cor da parte do compasso.
        const part = parts.findLast((p) => p.start <= box.index && box.index < p.end);
        if (part) bar.classList.add('cbar--in-part', partClass(part.label));
        if (part?.start === box.index) bar.classList.add('cbar--part-start');
        bar.type = 'button';
        bar.dataset.index = String(box.index);
        Object.assign(bar.style, { left: `${box.x}px`, width: `${box.width - 2}px` });
        const ending = endings.find((e) => e.measure === box.index);
        const head = node('span', 'cbar__head', bar);
        node('span', 'cbar__num', head, String(box.index + 1));
        if (ending) {
          bar.classList.add('cbar--ending');
          node('strong', 'cbar__ending', head, `${ending.number}.`);
        }
        const { bpm, meter, barline } = reading[box.index] ?? {};
        if (bpm) node('span', 'cbar__bpm', head, `♩ ${bpm}`);
        if (barline) bar.classList.add(`cbar--${barline}`);
        const body = node('span', 'cbar__body', bar);
        if (meter) drawSignature(meter, body);
        drawSlots(box.slots, body);
        const names = box.slots.filter((s) => s.name).map((s) => s.name);
        bar.setAttribute('aria-label', `Compasso ${box.index + 1}${ending ? `, casa ${ending.number}` : ''}: ${names.length ? names.join(' ') : 'sem acorde'}`);
        return bar;
      }),
    );
  }

  /** Marca a seleção nos compassos já desenhados. */
  select(selection) {
    this.selection = selection;
    if (!selection) this.anchor = null;
    else if (this.anchor === null || this.anchor < selection.from || this.anchor > selection.to) this.anchor = selection.from;
    for (const bar of this.measureRow.children) {
      const index = Number(bar.dataset.index);
      const chosen = selection !== null && index >= selection.from && index <= selection.to;
      bar.classList.toggle('cbar--sel', chosen);
      bar.setAttribute('aria-pressed', String(chosen));
    }
  }

  /** Marca a parte selecionada (pelo compasso onde começa), sem redesenhar. */
  selectPart(start) {
    for (const button of this.partRow.children) button.setAttribute('aria-pressed', String(Number(button.dataset.start) === start));
  }

  /** Posição na faixa de um instante do vídeo; null fora dos compassos. */
  xOf(time) {
    const box = this.boxes.findLast((b) => b.start <= time);
    if (!box || time > box.end) return null;
    return box.x + (box.width * (time - box.start)) / (box.end - box.start);
  }

  /** A cada quadro: agulha, compasso atual e rolagem. */
  follow(time, playing) {
    const x = this.xOf(time);
    this.needle.hidden = x === null;
    if (x === null) return;
    this.needle.style.left = `${x}px`;
    const width = this.scroll.clientWidth;
    const left = this.scroll.scrollLeft;
    const moved = time !== this.needleTime;
    this.needleTime = time;
    if ((playing && !this.dragging) || (moved && (x < left || x > left + width))) this.scroll.scrollLeft = x - width * NEEDLE_AT;
    const box = this.boxes.findLast((b) => b.start <= time);
    this.lightSlot(box, time);
    const current = box?.index ?? null;
    if (current === this.current) return;
    this.measureRow.querySelector('.cbar--current')?.classList.remove('cbar--current');
    if (current !== null) this.measureRow.querySelector(`[data-index="${current}"]`)?.classList.add('cbar--current');
    this.current = current;
  }

  /** Acende a casa (tempo ou colcheia) do compasso `box` onde está `time`. */
  lightSlot(box, time) {
    let slot = null;
    if (box && time <= box.end) {
      const { beats } = box;
      const k = Math.max(0, beats.findLastIndex((b) => b <= time));
      const next = beats[k + 1] ?? box.end;
      const beat = k + Math.min(1, (time - beats[k]) / Math.max(next - beats[k], 1e-6));
      const index = Math.min(box.slots.length - 1, Math.floor((beat * box.slots.length) / beats.length));
      slot = this.measureRow.querySelector(`[data-index="${box.index}"] .cbar__slots`)?.children[index] ?? null;
    }
    if (slot === this.slot) return;
    this.slot?.classList.remove('cbar__slot--now');
    slot?.classList.add('cbar__slot--now');
    this.slot = slot;
  }
}
