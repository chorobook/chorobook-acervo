// Os gestos sobre os compassos, montados uma vez só para a linear e a grade das Cifras e as células
// do Tempo: a seleção (MeasureSelect: clique, Shift+clique, arrastar, clique direito), escolher um
// compasso leva a agulha, o duplo clique (ou o Enter num compasso em foco) escreve, e a etiqueta da
// parte escolhe a parte (clique direito: as ações dela). Só de ler (`editable()` falso), nada se
// seleciona nem se escreve: o clique num compasso só leva a agulha.
//
// Quem usa diz onde estão os compassos e as etiquetas (measureOf, measureAt, partOf) e o que cada
// gesto faz; o desenho da seleção continua com markSelection.

import { MeasureSelect } from './measureselect.js';

export class MeasureGestures {
  /**
   * @param {HTMLElement} host o elemento com os compassos (e as etiquetas, se `partHost` não vier)
   * @param {{
   *   measureOf: (target: Element | null) => number | null,
   *   measureAt: (event: PointerEvent | MouseEvent) => number | null,
   *   count: () => number,
   *   editable?: () => boolean,
   *   onSelect: (from: number | null, to: number | null) => void,
   *   onSeek: (measure: number) => void,
   *   onMenu?: (x: number, y: number) => void,
   *   onEdit?: (measure: number, event: MouseEvent | null) => void,
   *   enter?: boolean,
   *   ignore?: string,
   *   partHost?: HTMLElement,
   *   partOf?: (target: Element) => number | null,
   *   onPart?: (start: number) => void,
   *   onPartMenu?: (start: number, x: number, y: number) => void,
   * }} options
   *   `measureOf`: o compasso do elemento; `measureAt`: o compasso sob o ponteiro (com ele preso ao
   *   arrastar, o alvo é a linha toda); `onEdit(compasso, evento)`: o duplo clique (o evento, para
   *   achar a casa sob o ponteiro) ou, com `enter`, o Enter (null); `ignore`: onde o duplo clique
   *   não escreve (um campo já aberto). `partOf`: o compasso onde começa a parte da etiqueta sob o
   *   alvo; `onPart`: o clique nela (também só de ler: quem usa decide); `onPartMenu`: o clique direito.
   */
  constructor(host, options) {
    const { measureOf, measureAt, count, editable = () => true, onSelect, onSeek, onMenu = null, onEdit = null, enter = true, ignore = null } = options;
    this.editable = editable;
    const indexOf = (event) => (editable() ? measureOf(event.target) : null);
    this.picker = new MeasureSelect(host, { indexOf, indexAt: measureAt, count, onSelect, onPick: onSeek, onMenu });
    // Só de ler: o clique num compasso leva a agulha, sem selecionar.
    host.addEventListener('click', (event) => {
      const measure = measureOf(event.target);
      if (!editable() && measure !== null) onSeek(measure);
    });
    if (onEdit) {
      host.addEventListener('dblclick', (event) => {
        if (ignore && event.target.closest?.(ignore)) return;
        this.picker.reclick.cancel();
        const measure = measureAt(event) ?? measureOf(event.target);
        if (measure !== null && editable()) onEdit(measure, event);
      });
      if (enter) {
        host.addEventListener('keydown', (event) => {
          const measure = indexOf(event);
          if (event.key !== 'Enter' || measure === null) return;
          // O Enter num compasso (um botão) escreve, em vez de clicar.
          event.preventDefault();
          event.stopPropagation();
          const sel = this.picker.selection;
          if (sel?.from !== measure || sel?.to !== measure) this.picker.pick(measure);
          onEdit(measure, null);
        });
      }
    }
    this.listenParts(options.partHost ?? host, options);
  }

  listenParts(host, { partOf, onPart, onPartMenu }) {
    if (!partOf) return;
    host.addEventListener('click', (event) => {
      const start = partOf(event.target);
      if (start !== null) onPart?.(start);
    });
    host.addEventListener('contextmenu', (event) => {
      const start = partOf(event.target);
      if (start === null || !onPartMenu || !this.editable()) return;
      event.preventDefault();
      onPart?.(start);
      onPartMenu(start, event.clientX, event.clientY);
    });
  }
}
