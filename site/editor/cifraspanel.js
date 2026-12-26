// As Cifras (painel 3 do editor): a linear e a grade de editar, a Leitura, o teclado de símbolos com
// o campo de escrever, a seleção de compassos e de partes, copiar e colar, o menu do botão direito,
// importar uma cifra, concluir e reabrir. O editor (editor.js) cria o painel uma vez com o que é dele
// (`ctx`: a interface, a música aberta, as mudanças, o desfazer, o player...) e usa o que volta
// (desenhar, seguir a agulha, as teclas da seleção). As funções do editor chegam como chamadas, lidas
// só na hora do uso: o painel nasce antes de algumas delas existirem.

import { positionInGrid, ReadingSheet } from '../vendor/chorobook.js';
import { ChordPad } from './chordpad.js';
import { ChordStrip } from './chordstrip.js';
import { CifraGrid } from './cifragrid.js';
import { badChords, chordsAround, clearMeasures, copyMeasures, emptyCifra, endingFor, importSong, keepBefore, markPart, measureBeats, movePart, PART_LABELS, partsOf, pasteMeasures, placeSongPart, removePart, textOfChords, textProblem, withEnding, withMeasureText, wordRange } from './cifras.js';
import { Importer } from './importer.js';
import { MeasureField } from './measurefield.js';
import { readingLines } from './review.js';
import { measuresOf } from './timing.js';
import { SelectionHead } from './selhead.js';
import { measuresText } from './selection.js';
import { editOrRead, Switcher } from './switcher.js';
import { setPressed } from './toggle.js';

/**
 * @param {{ ui: object, byId: (id: string) => HTMLElement, ask: object, history: object, menu: object,
 *   panels: object, player: object, doc: () => object, song: () => object, change: Function,
 *   updateSong: Function, undo: Function, cifraDone: Function, tempoDone: Function, without: Function,
 *   nameOf: (index: number) => string }} ctx
 */
export function createCifras(ctx) {
  const { ui, byId, ask, history, menu, panels, player, change, updateSong, undo, song, cifraDone, tempoDone, without, nameOf } = ctx;
  /** Se o teclado de símbolos fica preso embaixo da tela (o alfinete dele): guardado neste navegador. */
  const PAD_PINNED_KEY = 'chorobook-editor:pad-pinned';
  /** O teclado de símbolos dos campos de escrever acordes (o do compasso, a casa da faixa e o da leitura). */
  const measureField = new MeasureField(
    new ChordPad({
      help: byId('chord-help'),
      pinned: localStorage.getItem(PAD_PINNED_KEY) !== 'false',
      onPin: (pinned) => localStorage.setItem(PAD_PINNED_KEY, String(pinned)),
    }),
  );
  const chordStrip = new ChordStrip(byId('chord-strip'), {
    onSelect: (from, to) => (from === null ? clearCifraSelection() : selectCifra({ from, to })),
    onPickPart: (start) => pickPart(start),
    onEdit: (measure, beat) => startEditing(measure, beat, 'played'),
    onMenu: (x, y) => cifraMenu(x, y),
    onPartMenu: (start, x, y) => partMenu(start, x, y),
    onSeek: (measure) => seekMeasure(measure),
    editable: () => cview.view.mode === 'edit',
  });
  /**
   * O que é só da tela nas cifras: compassos selecionados ({ from, to }) ou a parte selecionada (o
   * compasso onde começa), se está escrevendo acordes, o que foi copiado, a cifra escolhida para
   * importar e o aviso do painel.
   */
  /** `importing`: o menu de importar aberto pelo botão (sem cifra, ele fica sempre à vista). */
  /** A vista das Cifras guardada neste navegador (JSON de cview.view). */
  const CIFRA_VIEW_KEY = 'chorobook-editor:cifras-view';
  /**
   * A vista das Cifras: `mode` 'edit' (a linear e a grade, editáveis) ou 'reading' (só de ler: a linear
   * sem seleção e, na grade, a forma escrita); `played` e `grid` dizem quais estão à vista, pelo menos uma.
   */
  function savedView() {
    try {
      const saved = JSON.parse(localStorage.getItem(CIFRA_VIEW_KEY));
      if (saved && (saved.played || saved.grid)) return { mode: saved.mode === 'reading' ? 'reading' : 'edit', played: saved.played === true, grid: saved.grid === true };
    } catch {
      // O valor de antes ("played" ou "reading", sem JSON): volta ao padrão.
    }
    return { mode: 'edit', played: true, grid: true };
  }
  const cview = { sel: null, part: null, withNext: false, clip: null, importing: false, note: '', beatsOf: [], view: savedView() };
  // Editar ou Leitura (switcher.js), o mesmo do Tempo.
  const modeSwitch = new Switcher(ui.cMode, {
    label: 'Editar ou ler',
    options: editOrRead({
      edit: 'Editar: selecionar e escrever na linear e na grade, com todos os compassos',
      reading: 'Leitura: só de ler (o clique leva a agulha); a grade mostra a forma escrita, que junta as repetições',
    }),
    value: cview.view.mode,
    onChange: (mode) => {
      saveView({ mode });
      // A seleção não vale na Leitura (só de ler).
      Object.assign(cview, { sel: null, part: null, note: '' });
      renderCifras();
    },
  });
  // O cabeçalho da seleção (selhead.js), o mesmo do Tempo: copiar, colar, apagar e o × no canto.
  const selHead = new SelectionHead(ui.cSelBar, { onClose: () => clearCifraSelection() });
  selHead.action({ icon: 'copy', label: 'Copiar', key: 'Ctrl+C', run: () => copySelection() });
  const paste = selHead.action({ icon: 'paste', label: 'Colar', key: 'Ctrl+V', run: () => pasteSelection() });
  selHead.action({ icon: 'trash', label: 'Apagar os acordes e as casas', key: 'Delete', run: () => clearCifraMeasures() });

  /** A grade de editar: todos os compassos, com a mesma seleção da linear; escrever muda só aquele compasso. */
  const measureGrid = new CifraGrid(ui.cGrid, {
    onSeek: (measure) => seekMeasure(measure),
    onSelect: (from, to) => (from === null ? clearCifraSelection() : selectCifra({ from, to })),
    onMenu: (x, y) => cifraMenu(x, y),
    onPickPart: (start) => pickPart(start),
    onPartMenu: (start, x, y) => partMenu(start, x, y),
    // O duplo clique: o tempo pela posição entre os acordes da célula.
    onEdit: (measure, at) => startEditing(measure, at === null ? null : at * cifraGrid().beatsOf[measure], 'grid'),
    editable: () => !cifraDone() && !!song().cifra,
  });
  /** A grade na Leitura: a forma escrita, que junta as vezes em que um compasso é tocado igual; o clique só leva a agulha. */
  const reading = new ReadingSheet((measure) => seekMeasure(measure), ui.cReading);
  /** O que as teclas da seleção fazem nas Cifras (com a cifra aberta para editar). */
  function cifraKeys(event) {
    if (!song().cifra || cifraDone()) return { selection: null };
    if (cview.view.mode === 'reading') return { selection: null };
    // Enter num compasso da faixa já é tratado por ela.
    const onBar = event.target instanceof Element && event.target.closest('.cby-m');
    // O campo abre na visão em foco (a grade ou a linear); fora delas, na que estiver à vista.
    const where = event.target.closest?.('#c-grid') ? 'grid' : event.target.closest?.('#chord-strip') ? 'played' : null;
    return {
      selection: cview.sel,
      clearable: cview.part !== null,
      // Com uma parte escolhida pela etiqueta, o Delete remove a parte (e não apaga os acordes dela).
      removable: cview.part !== null,
      clear: clearCifraSelection,
      remove: cview.part !== null ? removeSelectedPart : clearCifraMeasures,
      edit: onBar && event.key === 'Enter' ? null : (index) => startEditing(index, null, where),
      // Digitar com um compasso selecionado já escreve nele, no lugar do que havia (como numa planilha).
      typeable: (key) => key !== ' ',
      type: (index, key) => startEditing(index, null, where, key),
      moveX: (delta, extend) => cifraPicker().step(delta, extend),
      moveY: (dir, extend) => {
        if (cifraPicker() === measureGrid.picker) measureGrid.picker.moveTo(measureGrid.neighbor(measureGrid.picker.cursorIndex(), dir), extend);
      },
      copy: () => copySelection(),
      cut: () => copySelection(true),
      paste: pasteSelection,
    };
  }

  /** O seletor das setas nas Cifras: o da grade, se ela está à vista (↑ e ↓ trocam de linha), ou o da linear. */
  const cifraPicker = () => (cview.view.grid && !ui.cGrid.hidden ? measureGrid.picker : chordStrip.picker);
  // ---------------------------------------------------------------------------
  // Painel 3: cifras

  function resetCifraView() {
    Object.assign(cview, { sel: null, part: null, importing: false, note: '' });
  }

  /** Tempos de cada compasso e quantos compassos tem a música em edição. */
  function cifraGrid() {
    const beatsOf = measureBeats(song().timing);
    return { beatsOf, count: beatsOf.length };
  }

  function sayCifra(text) {
    cview.note = text;
    ui.cNote.textContent = text;
  }

  /** Uma mudança nas cifras que dá para desfazer; { error } só avisa e null não muda nada. */
  function changeCifra(next, note = '') {
    if (!next) return;
    if (next.error) {
      sayCifra(`${next.error} Nada mudou.`);
      return;
    }
    history.push({ index: ctx.doc().current, cifra: song().cifra });
    cview.note = note;
    const { parts, chords, endings } = next;
    updateSong({ cifra: { parts, chords, endings } });
  }

  const clipText = (clip) => (clip.length === 1 ? '1 compasso' : `${clip.length} compassos`);

  function renderCifras() {
    const { timing, cifra } = song();
    const ready = !!timing && tempoDone();
    ui.cGate.hidden = ready;
    ui.cArea.hidden = !ready;
    // Sem cifra, a faixa fica só com os compassos, para escolher onde a importação começa.
    ui.cArea.classList.toggle('carea--preview', ready && !cifra);
    renderImporter();
    if (!ready) {
      ui.cGate.textContent = timing
        ? `Conclua o tempo de ${nameOf(ctx.doc().current)} (painel 2) para escrever as cifras: os acordes ficam presos aos compassos.`
        : `Calcule ${nameOf(ctx.doc().current)} primeiro: as cifras vão sobre os compassos.`;
      panels.set('cifras', { done: false, summary: timing ? 'conclua o tempo primeiro' : 'calcule a música primeiro' });
      return;
    }
    if (!cifra) {
      const { count } = cifraGrid();
      if (cview.sel && cview.sel.to >= count) cview.sel = null;
      chordStrip.render({ lines: readingLines(song()), spans: [], count, selection: cview.sel, part: null });
      renderCifraView(false);
      panels.set('cifras', { done: false, summary: 'sem cifra (opcional)' });
      return;
    }
    const done = cifraDone();
    const { beatsOf, count } = cifraGrid();
    cview.beatsOf = beatsOf;
    const parts = partsOf(cifra, count);
    if (done) Object.assign(cview, { sel: null, part: null });
    if (cview.sel && cview.sel.to >= count) cview.sel = null;
    if (cview.part !== null && !parts.some((p) => p.start === cview.part)) cview.part = null;
    chordStrip.render({ lines: readingLines(song()), spans: parts, count, selection: cview.sel, part: cview.part });
    renderCifraView(true);
    ui.cFrozen.hidden = !done;
    ui.cConclude.hidden = done;
    ui.cConclude.disabled = cifra.chords.length === 0;
    ui.cRestart.hidden = done;
    const filled = new Set(cifra.chords.map((c) => c.measure)).size;
    ui.cInfo.textContent = `${filled} de ${count} compassos com acorde · ${parts.length} ${parts.length === 1 ? 'parte' : 'partes'}`;
    renderCifraBars();
    panels.set('cifras', {
      done,
      summary: `${parts.map((p) => p.label).join(' ') || 'sem partes'} · ${filled} de ${count} com acorde`,
    });
  }

  /** As barras da parte e dos compassos selecionados e o aviso, sem redesenhar a faixa. */
  function renderCifraBars() {
    const { cifra } = song();
    // Sem cifra começada, a faixa só tem os compassos: a seleção diz onde a importação começa.
    if (!cifra) {
      measureField.pad.hide();
      if (tempoDone()) {
        chordStrip.select(cview.sel);
        renderImporter();
      }
      return;
    }
    const { beatsOf, count } = cifraGrid();
    chordStrip.select(cview.sel);
    chordStrip.selectPart(cview.part);
    measureGrid.selectPart(cview.part);
    measureGrid.show(cview.sel);
    renderCifraSelection(cifra, beatsOf);
    renderPad();
    ui.cNote.textContent = cview.note;
    renderImporter();
  }

  /** O menu de importar, com a seleção de agora (de onde ele começa). Só com o tempo concluído e as cifras abertas. */
  function renderImporter() {
    const { cifra, timing } = song();
    const available = !!timing && tempoDone() && !cifraDone();
    if (!available) cview.importing = false;
    ui.cReimport.setAttribute('aria-expanded', String(cview.importing));
    // Fechado, o importar é uma linha no topo das Cifras; aberto, o importador toma o lugar dela.
    ui.cReimport.hidden = !available || !cifra || cview.importing;
    importer.render({
      available,
      open: cview.importing,
      cifra,
      count: available ? cifraGrid().count : 0,
      selection: cview.sel,
      title: nameOf(ctx.doc().current),
    });
  }

  /** O cabeçalho da seleção (no topo do teclado de símbolos): o que está selecionado e o colar. */
  function renderCifraSelection(cifra, beatsOf) {
    const sel = cview.sel;
    if (!sel) return;
    const single = sel.from === sel.to;
    const chords = cifra.chords.filter((c) => c.measure >= sel.from && c.measure <= sel.to);
    selHead.setRange(sel.from, sel.to);
    // A barra de escrever: com um compasso, o que está nele (para corrigir ali); com vários, só quantos.
    if (document.activeElement !== ui.cSelText) {
      ui.cSelText.value = single ? textOfChords(chords, beatsOf[sel.from]) : '';
      ui.cSelText.classList.remove('mfield--bad');
    }
    ui.cSelText.disabled = !single;
    ui.cSelText.placeholder = single ? 'sem acorde: escreva aqui (Enter grava)' : `${chords.length} acordes nos ${sel.to - sel.from + 1} compassos`;
    paste.disabled = !cview.clip;
    if (cview.clip) SelectionHead.tip(paste, `Colar ${clipText(cview.clip)} a partir do compasso ${sel.from + 1}`, 'Ctrl+V');
    else SelectionHead.tip(paste, 'Copie compassos primeiro', 'Ctrl+C');
  }

  /**
   * As linhas da seleção no teclado: marcar a parte e a casa. As partes (A a E, Intro, Coda) ficam numa
   * lista que abre no clique: soltas no teclado, o A e o B se confundiam com as notas. A casa é uma tecla
   * só, que já sabe qual vem (depois da 1., a 2.); acesa, tira a casa. O clique direito tem as duas.
   */
  function selectionRows() {
    const { from, to } = cview.sel;
    const ending = endingFor(song().cifra, from, to);
    const where = from === to ? `a partir do compasso ${from + 1}` : `nos compassos ${from + 1} a ${to + 1}`;
    return [
      ['Parte', [
        {
          text: 'Marcar parte ▾',
          cls: 'chordpad__key--wide',
          title: `A parte que começa ${where}`,
          run: (button) => {
            const box = button.getBoundingClientRect();
            showPartMenu(box.left, box.top);
          },
        },
        // Com os compassos de uma parte selecionados (ou a parte escolhida): remover e mover o começo.
        ...partKeys(),
      ]],
      ['Casa', [{
        text: `${ending.number}. casa`,
        pressed: ending.on,
        title: ending.on ? `Tira a casa ${ending.number}. (${where})` : `Casa ${ending.number}. ${where} (colchete como na partitura; a outra, no clique direito)`,
        run: () => toggleEnding(ending.number),
      }]],
    ];
  }

  /**
   * As visões das Cifras que seguem a agulha: a linear (sempre: a visão geral dela fica à vista) e a
   * grade à vista (a de editar ou, na Leitura, a forma escrita). Todas com follow(offset, playing).
   */
  function cifraViews() {
    if (!cview.view.grid) return [chordStrip];
    return [chordStrip, cview.view.mode === 'reading' ? reading : measureGrid];
  }

  /** A cada quadro: agulha da faixa e os acordes de agora e do próximo. */
  function followCifra(time, playing, grid) {
    const { cifra } = song();
    const position = positionInGrid(time, grid);
    const offset = position && position.measure >= 0 ? position.offset : null;
    for (const view of cifraViews()) view.follow(offset, playing);
    // O tempo contínuo dentro do compasso (os acordes podem cair no contratempo).
    const beat = position && position.measure >= 0 ? (position.offset - position.measure) * cview.beatsOf[position.measure] : 0;
    const { now } = position ? chordsAround(cifra, position.measure, beat) : { now: null };
    cview.nowChord = now?.name ?? null;
  }

  function selectCifra(selection) {
    if (cifraDone()) return;
    Object.assign(cview, { sel: selection, part: null, note: '' });
    renderCifraBars();
  }

  function clearCifraSelection() {
    Object.assign(cview, { sel: null, part: null });
    renderCifraBars();
  }

  /** Escolher a parte (a etiqueta, o rótulo na grade) seleciona os compassos dela, com o anel na etiqueta. */
  function pickPart(start) {
    if (cifraDone() || !song().cifra) return;
    const part = partsOf(song().cifra, cifraGrid().count).find((p) => p.start === start);
    if (!part) return;
    Object.assign(cview, { sel: { from: part.start, to: part.end - 1 }, part: start, note: '' });
    renderCifraBars();
  }

  /**
   * A parte cujos compassos são exatamente os selecionados (escolhida pela etiqueta ou selecionada à
   * mão), com o que dá para fazer com ela: { part, index, parts, canEarlier, canLater }; senão, null.
   */
  function selectedPart() {
    const sel = cview.sel;
    if (!sel || !song()?.cifra) return null;
    const { count } = cifraGrid();
    const parts = partsOf(song().cifra, count);
    const index = parts.findIndex((p) => p.start === sel.from && p.end - 1 === sel.to);
    if (index < 0) return null;
    const part = parts[index];
    return { part, index, parts, canEarlier: part.start > (parts[index - 1]?.start ?? -1) + 1, canLater: part.start + 1 < count };
  }

  /**
   * Abre o campo de escrever o compasso sobre a célula dele, na linear ou na grade (`where`; sem ele, a
   * que estiver à vista), com o cursor no acorde do tempo `beat`; com `typed` (o que foi digitado com o
   * compasso selecionado), o campo começa com ele, no lugar do que havia. Tab grava e segue para o vizinho.
   */
  function startEditing(measure, beat = null, where = null, typed = null) {
    if (cifraDone() || !song().cifra) return;
    const { beatsOf, count } = cifraGrid();
    if (measure < 0 || measure >= count) return;
    const view = where ?? (cview.view.played ? 'played' : 'grid');
    if (view === 'grid' ? ui.cGrid.hidden : ui.cStrip.hidden) return;
    Object.assign(cview, { sel: { from: measure, to: measure }, part: null, note: '' });
    renderCifraBars();
    const cell = view === 'grid' ? measureGrid.cellOf(measure) : chordStrip.cellOf(measure);
    if (!cell) return;
    const text = textOfChords(song().cifra.chords.filter((c) => c.measure === measure), beatsOf[measure]);
    measureField.open({
      cell,
      container: view === 'grid' ? ui.cGrid : cell.parentElement,
      anchor: padAnchor(),
      text: typed ?? text,
      check: textProblem,
      caret: typed !== null ? [typed.length, typed.length] : beat === null ? null : wordRange(text, beat, beatsOf[measure]),
      label: `Acordes do compasso ${measure + 1}`,
      onClose: (value, step) => {
        if (value !== null && value.trim() !== text.trim()) writeMeasure(measure, value);
        if (step) startEditing(measure + step, null, view);
      },
    });
  }

  /** O teclado de símbolos fica embaixo da última visão à vista (a grade ou a linear), sem pular de lugar. */
  const padAnchor = () => (cview.view.grid && !ui.cGrid.hidden ? ui.cGrid : ui.cStrip);

  /**
   * Com um compasso selecionado (editando as cifras), o teclado fica à vista, com as ações da seleção no
   * topo e nas linhas Parte e Casa: uma tecla de acorde abre o campo do compasso, vazio, e escreve nele
   * (↶ desfaz a última mudança, ⌫ só vale no campo).
   */
  function renderPad() {
    const pad = measureField.pad;
    const editing = !!song()?.cifra && !cifraDone() && cview.view.mode === 'edit' && cview.sel !== null;
    if (!editing) {
      pad.hide();
      return;
    }
    ui.cSelBar.hidden = false;
    pad.idle({
      anchor: padAnchor(),
      head: ui.cSelBar,
      rows: selectionRows(),
      single: cview.sel.from === cview.sel.to,
      onPress: (key) => {
        if (!cview.sel) return;
        startEditing(cview.sel.from, null, null, '');
        pad.press(key);
      },
    });
  }

  /** Grava o texto escrito no compasso (vazio apaga); o que não cabe só avisa. */
  function writeMeasure(measure, text) {
    const result = withMeasureText(song().cifra, measure, text, cifraGrid().beatsOf[measure]);
    if (result.error) {
      sayCifra(`${result.error} Nada mudou.`);
      renderCifras();
      return;
    }
    changeCifra(result, `Compasso ${measure + 1}: ${text.trim() || 'sem acorde'}.`);
  }

  function copySelection(cut = false) {
    const sel = cview.sel;
    cview.clip = copyMeasures(song().cifra, sel.from, sel.to, cifraGrid().beatsOf);
    const plural = sel.from === sel.to ? '' : 's';
    if (cut) changeCifra(clearMeasures(song().cifra, sel.from, sel.to), `${measuresText(sel.from, sel.to)} recortado${plural}.`);
    else sayCifra(`${measuresText(sel.from, sel.to)} copiado${plural}: selecione onde colar e use Colar (Ctrl+V).`);
  }

  function pasteSelection() {
    if (!cview.clip) return;
    const { from, to } = cview.sel;
    const pasted = pasteMeasures(song().cifra, cview.clip, from, to, cifraGrid().beatsOf);
    cview.sel = { from, to: pasted.end };
    changeCifra(pasted, `Colado nos compassos ${from + 1} a ${pasted.end + 1}.`);
  }

  function clearCifraMeasures() {
    changeCifra(clearMeasures(song().cifra, cview.sel.from, cview.sel.to), `${measuresText(cview.sel.from, cview.sel.to)}: acordes apagados.`);
  }

  function toggleEnding(number) {
    const { from, to } = cview.sel;
    changeCifra(withEnding(song().cifra, from, to, number), `Casa ${number}. em ${measuresText(cview.sel.from, cview.sel.to)}.`);
  }

  function markSelection(label) {
    const { from, to } = cview.sel;
    const result = markPart(song().cifra, from, to, label, cifraGrid().count);
    if (!result.error) Object.assign(cview, { sel: null, part: from });
    changeCifra(result, `Parte ${label.trim()} a partir do compasso ${from + 1}.`);
  }

  /** A parte selecionada começa um compasso antes ou depois (com as seguintes junto, se marcado). */
  function moveSelectedPart(delta) {
    const found = selectedPart();
    if (!found) return;
    const start = found.part.start;
    const result = movePart(song().cifra, start, delta, cview.withNext, cifraGrid().count);
    const moved = result && !result.error;
    if (moved) Object.assign(cview, { part: start + delta, sel: null });
    changeCifra(result, `A parte agora começa no compasso ${start + delta + 1}.`);
    // A seleção acompanha a parte, agora com os compassos novos dela.
    if (moved) pickPart(start + delta);
  }

  /** Clique direito na etiqueta de uma parte (já escolhida): mover e remover, como no teclado. */
  function partMenu(start, x, y) {
    if (cifraDone() || cview.part !== start) return;
    const found = selectedPart();
    if (!found) return;
    const { part, canEarlier, canLater } = found;
    menu.show(x, y, `Parte ${part.name} · compassos ${part.start + 1} a ${part.end}`, [
      { label: 'Um compasso antes', run: () => moveSelectedPart(-1), disabled: !canEarlier },
      { label: 'Um compasso depois', run: () => moveSelectedPart(1), disabled: !canLater },
      'sep',
      { label: 'Remover a parte', key: 'Delete', run: removeSelectedPart, title: 'Tira a etiqueta; os acordes ficam e o trecho passa à parte anterior' },
      'sep',
      { label: 'Desfazer', key: 'Ctrl+Z', run: undo, disabled: !history.canUndo },
      { label: 'Tirar a seleção', key: 'Esc', run: clearCifraSelection },
    ]);
  }

  /** Clique direito na faixa das cifras: as ações dos compassos selecionados. */
  /** As teclas da parte selecionada (nenhuma, se a seleção não é exatamente uma parte). */
  function partKeys() {
    const found = selectedPart();
    if (!found) return [];
    const { part, canEarlier, canLater } = found;
    return [
      { text: 'Remover a parte', cls: 'chordpad__key--wide', title: `Tira a etiqueta ${part.name}; os acordes ficam e o trecho passa à parte anterior`, run: removeSelectedPart },
      { text: '‹', title: `A parte ${part.name} começa um compasso antes`, disabled: !canEarlier, run: () => moveSelectedPart(-1) },
      { text: '›', title: `A parte ${part.name} começa um compasso depois`, disabled: !canLater, run: () => moveSelectedPart(1) },
      {
        text: 'levar as seguintes',
        pressed: cview.withNext,
        title: 'Ao mover o começo, as partes seguintes vão junto',
        run: () => {
          cview.withNext = !cview.withNext;
          renderCifraBars();
        },
      },
    ];
  }

  /**
   * A lista das partes para os compassos selecionados: A a E, Intro, Coda ou outra (escrever e dar
   * Enter). A mesma no teclado (Marcar parte ▾) e no clique direito.
   */
  function showPartMenu(x, y) {
    const { from, to } = cview.sel;
    const where = from === to ? `a partir do compasso ${from + 1}` : `nos compassos ${from + 1} a ${to + 1}`;
    menu.show(x, y, `Parte ${where}`, [
      ...PART_LABELS.map((label) => ({ label, run: () => markSelection(label) })),
      'sep',
      { field: { placeholder: 'Outra: Ponte (Enter)', label: 'Nome de outra parte', run: (name) => markSelection(name) } },
    ]);
  }

  function cifraMenu(x, y) {
    const sel = cview.sel;
    if (!sel || cifraDone() || !song().cifra) return;
    const single = sel.from === sel.to;
    const { endings } = song().cifra;
    const has = (number) => endings.some((e) => e.measure === sel.from && e.number === number);
    menu.show(x, y, single ? `Compasso ${sel.from + 1}` : `Compassos ${sel.from + 1} a ${sel.to + 1}`, [
      ...(single ? [{ label: 'Escrever acordes', key: 'Enter', run: () => startEditing(sel.from) }, 'sep'] : []),
      { label: 'Copiar', key: 'Ctrl+C', run: () => copySelection() },
      { label: 'Recortar', key: 'Ctrl+X', run: () => copySelection(true) },
      { label: cview.clip ? `Colar (${clipText(cview.clip)})` : 'Colar', key: 'Ctrl+V', run: pasteSelection, disabled: !cview.clip },
      { label: 'Apagar acordes', key: 'Delete', run: clearCifraMeasures },
      'sep',
      { label: 'Marcar parte…', run: () => showPartMenu(x, y) },
      'sep',
      { label: has(1) ? 'Tirar a casa 1.' : 'Casa 1.', run: () => toggleEnding(1) },
      { label: has(2) ? 'Tirar a casa 2.' : 'Casa 2.', run: () => toggleEnding(2) },
      'sep',
      { label: 'Desfazer', key: 'Ctrl+Z', run: undo, disabled: !history.canUndo },
      { label: 'Tirar a seleção', key: 'Esc', run: clearCifraSelection },
    ]);
  }

  /** Clique direito na grade do tempo: as ações dos compassos selecionados. */
  // Importar
  const importer = new Importer(localStorage, {
    async onSong(source, form, start) {
      const { cifra } = song();
      if (cifra?.chords.some((c) => c.measure >= start) && !(await ask.confirm(`Os acordes a partir do compasso ${start + 1} saem.`, `Importar ${source.title}`))) return;
      const imported = importSong(source, form, cifraGrid().beatsOf, start);
      resetCifraView();
      const where = start > 0 ? ` a partir do compasso ${start + 1}` : '';
      changeCifra(cifra ? keepBefore(cifra, imported.cifra, start) : imported.cifra, [`Cifra de ${source.title} importada${where}.`, ...imported.warnings].join(' '));
    },
    onPart(source, index, start) {
      const { beatsOf, count } = cifraGrid();
      const placed = placeSongPart(song().cifra ?? emptyCifra(), source, index, start, beatsOf);
      if (placed.error) {
        cview.note = placed.error;
        renderCifras();
        return null;
      }
      const label = source.parts[index].label;
      const note = `Parte ${label} de ${source.title} nos compassos ${start + 1} a ${placed.end}${placed.replaces ? ', no lugar do que havia' : ''}.`;
      // A seleção passa para o compasso seguinte: é dali que a próxima parte começa.
      Object.assign(cview, { importing: true, sel: placed.end < count ? { from: placed.end, to: placed.end } : null, part: null });
      changeCifra(placed.cifra, note);
      return placed.end;
    },
    onBlank() {
      resetCifraView();
      changeCifra(emptyCifra(), 'Cifra em branco: clique duplo num compasso para escrever os acordes.');
    },
    onClose() {
      cview.importing = false;
      renderImporter();
    },
    // O compasso escrito no campo: marcado na faixa, que vai até ele.
    onStart(measure) {
      selectCifra({ from: measure, to: measure });
      chordStrip.linear.scrollToMeasure(measure);
    },
  });
  ui.cReimport.addEventListener('click', () => {
    cview.importing = !cview.importing;
    renderImporter();
    if (cview.importing) ui.cImporter.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  // O teclado de símbolos fica preso logo acima do player: a altura dele vai para o CSS.
  new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${ui.dock.offsetHeight}px`)).observe(ui.dock);

  // Compassos e partes selecionados

  // A barra de escrever (como a de fórmulas do Excel): o teclado de símbolos escreve nela também; Enter
  // ou sair dela grava, Esc desiste.
  // O compasso e o texto de quando o foco chegou: clicar noutro compasso troca a seleção antes do blur.
  let barText = null;
  let barMeasure = null;
  ui.cSelText.addEventListener('focus', () => {
    barText = ui.cSelText.value;
    barMeasure = cview.sel?.from ?? null;
    measureField.pad.attach(ui.cSelText, { anchor: padAnchor() });
  });
  ui.cSelText.addEventListener('input', () => {
    const problem = textProblem(ui.cSelText.value);
    ui.cSelText.classList.toggle('mfield--bad', problem !== null);
    ui.cSelText.title = problem ?? '';
  });
  ui.cSelText.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') ui.cSelText.blur();
    else if (event.key === 'Escape') {
      event.stopPropagation();
      ui.cSelText.value = barText ?? '';
      ui.cSelText.blur();
    }
  });
  ui.cSelText.addEventListener('blur', () => {
    const text = barText;
    barText = null;
    if (text !== null && barMeasure !== null && ui.cSelText.value.trim() !== text.trim()) writeMeasure(barMeasure, ui.cSelText.value);
    else renderCifraBars();
  });

  /** Tira a etiqueta da parte escolhida: os acordes ficam e o trecho passa à parte anterior. */
  function removeSelectedPart() {
    const start = selectedPart()?.part.start ?? null;
    if (start === null || cifraDone()) return;
    Object.assign(cview, { part: null, sel: null });
    changeCifra(removePart(song().cifra, start), 'Parte removida: o trecho passou à parte anterior.');
  }

  // Recomeçar as cifras: a cifra sai e a importação volta (o Desfazer a traz de volta).
  ui.cRestart.addEventListener('click', async () => {
    const { cifra } = song();
    if (!cifra || cifraDone()) return;
    if (!(await ask.confirm('A cifra desta música sai (acordes, partes e casas) e a importação volta a aparecer. O Desfazer ainda volta atrás.', 'Recomeçar as cifras'))) return;
    history.push({ index: ctx.doc().current, cifra });
    resetCifraView();
    cview.note = 'Cifras recomeçadas: importe uma cifra ou comece em branco.';
    updateSong({ cifra: null });
  });

  /**
   * Onde o ⏮ volta: no vídeo todo, ao começo dele; numa música com os tempos calculados, ao começo do
   * primeiro compasso (a anacruse, se houver); sem eles, ao começo do trecho da música.
   */
  function seekMeasure(measure) {
    const found = measuresOf(song().timing).find((m) => m.index === measure);
    if (found) player.seek(found.start);
  }

  /** A linear e a grade (cada uma com o olho de esconder), editáveis ou, com a Leitura acesa, só de ler. */
  function renderCifraView(hasCifra) {
    const { mode, played, grid: gridShown } = cview.view;
    const editing = !hasCifra || mode === 'edit';
    ui.cViewBar.hidden = !hasCifra;
    modeSwitch.set(editing ? 'edit' : 'reading');
    for (const button of ui.cView.querySelectorAll('[data-view]')) {
      const on = cview.view[button.dataset.view];
      setPressed(button, on);
      // A última à vista não se esconde: continua com cara de ligada (não opaca), só não responde.
      const last = on && !(played && gridShown);
      button.dataset.title ??= button.title;
      button.setAttribute('aria-disabled', String(last));
      button.title = last ? `${button.dataset.view === 'grid' ? 'A grade' : 'A linear'} é a única à vista: mostre a outra antes de esconder esta` : button.dataset.title;
    }
    const stripShown = !hasCifra || played;
    // A grade: com todos os compassos, para editar; na Leitura, a forma escrita.
    const gridOn = hasCifra && editing && gridShown;
    const formOn = hasCifra && !editing && gridShown;
    ui.cStrip.hidden = !stripShown;
    ui.cGrid.hidden = !gridOn;
    ui.cStripHint.hidden = !hasCifra || !editing;
    ui.cReading.hidden = !formOn;
    ui.cReadingHint.hidden = editing;
    if (gridOn) measureGrid.draw(readingLines(song()));
    if (formOn) reading.draw(readingLines(song()), true);
    markBadChords();
  }

  /**
   * Os compassos com o que não é acorde (uma qualidade sem nota): pintados de vermelho na linear, na
   * grade e na Leitura, e uma barrinha vermelha na visão geral; a dica diz o que está errado.
   */
  function markBadChords() {
    const bad = new Map();
    for (const { measure, problem } of song()?.cifra ? badChords(song().cifra) : []) bad.set(measure, [...(bad.get(measure) ?? []), problem]);
    const cells = [...ui.cStrip.querySelectorAll('.cby-m[data-index]'), ...ui.cGrid.querySelectorAll('[data-measures]'), ...ui.cReading.querySelectorAll('.cby-cell[data-measures]')];
    for (const cell of cells) {
      const measures = (cell.dataset.index ?? cell.dataset.measures).split(' ').map(Number);
      const problems = measures.flatMap((m) => bad.get(m) ?? []);
      cell.classList.toggle('cell-bad', problems.length > 0);
      if (problems.length) cell.title = problems.join('\n');
    }
    const count = song()?.cifra ? cifraGrid().count : 0;
    chordStrip.overview.setTones(Array.from({ length: count }, (_, m) => (bad.has(m) ? 'bad' : null)), ['bad']);
  }

  function saveView(change) {
    cview.view = { ...cview.view, ...change };
    localStorage.setItem(CIFRA_VIEW_KEY, JSON.stringify(cview.view));
  }

  ui.cView.addEventListener('click', (event) => {
    const button = event.target.closest('[data-view]');
    const view = button?.dataset.view;
    if (!view || button.getAttribute('aria-disabled') === 'true') return;
    saveView({ [view]: !cview.view[view] });
    renderCifras();
  });
;

  // Concluir e reabrir
  ui.cConclude.addEventListener('click', () => {
    resetCifraView();
    cview.note = `Cifras de ${nameOf(ctx.doc().current)} concluídas. Ficam neste computador até você enviar.`;
    updateSong({ completed: [...new Set([...song().completed, 'chart'])] });
  });
  ui.cReopen.addEventListener('click', () => {
    cview.note = '';
    updateSong({ completed: without('chart') });
  });


  return { cifraKeys, clearCifraSelection, cview, followCifra, importer, reading, renderCifras, resetCifraView, sayCifra, selectCifra };
}
