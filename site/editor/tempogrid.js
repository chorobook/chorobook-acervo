// A grade de tempo (painel 1, Tempo), sobre a régua comum (TimeRuler, da extensão) e com uma linha
// compacta de compassos embaixo, na mesma escala (protótipo em docs/prototipos/regua-de-tempo, no
// repositório da extensão).
//   - Na régua: a onda, as batidas que o modelo ouviu (o botão liga e desliga), as bordas dos
//     compassos na cor da situação de cada um e o loop. A seleção fica só nas células (azuis).
//     Puxar uma borda move só aquele ponto (um vizinho aperta, o outro alarga); com Alt, estica o
//     compasso de antes e empurra os seguintes; a primeira e a última borda sempre esticam
//     (stretch.js); a lupa aparece, o Ctrl desacelera e a borda gruda nas batidas ouvidas (Shift
//     solta); Esc desiste. Um clique leva a agulha; Ctrl+roda dá zoom, Shift+roda anda de lado.
//   - Nos compassos: clique seleciona (e põe a agulha), Shift+clique ou arrastar estende; clique duplo
//     no andamento abre o campo ali mesmo, com as setas; clique direito abre o menu. Os tracejados
//     antes do primeiro e depois do último acrescentam um compasso.
//   - Embaixo de tudo, a visão geral da música inteira (OverviewView, a das Cifras): uma caixinha por
//     compasso na cor da situação, para achar o que está vermelho ou amarelo fora do zoom. Só
//     seleciona (clique, arrastar, Shift+clique: OverviewSelect), e a régua vai até lá; sem o
//     retângulo do que está à vista.

import { OverviewSelect, OverviewView, TimeRuler } from '../vendor/chorobook.js';
import { aiChip, icon } from './icons.js';
import { Stepper } from './stepper.js';
import { inSelection, markSelection } from './measureselect.js';
import { MeasureGestures } from './measuregestures.js';
import { setPressed } from './toggle.js';
import { formatClock } from './clock.js';

/** Margem antes do primeiro e depois do último compasso (segundos). */
const MARGIN_SECONDS = 1;
const STATUS_TEXT = { ok: 'alinhado', near: 'perto', off: 'fora ou em dúvida', checked: 'conferido à mão', unknown: 'sem batidas ouvidas' };
/** A folga, em px, em volta do andamento escrito para o clique duplo abrir o campo. */
const TEMPO_TEXT_PAD = 6;
/** A célula mostra o andamento a partir desta largura (px); o número, a partir de NUMBER_PX. */
const BPM_PX = 34;
const NUMBER_PX = 14;
/** Ao abrir uma música, a régua começa no zoom que dá pelo menos isto por segundo (px). */
const START_PX_PER_SECOND = 40;
/** Onde fica guardado se a onda aparece na régua de Tempo. */
const WAVE_KEY = 'chorobook-editor:onda-no-tempo';

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

/** O aviso na dica de "Batidas ouvidas" (e no "Como ajustar"): quem ouve é um modelo, e ele erra. */
export const MODEL_NOTE = 'Geradas automaticamente por um modelo que ouve o áudio: podem não ser precisas. Confira de ouvido.';
/** No lugar do olho, quando a música não tem o que o modelo ouviu (tempos vindos do acervo). */
export const NOT_HEARD = 'Sem batidas ouvidas: estes tempos vieram do acervo. Calcule para o modelo ouvir.';

/**
 * A borda `index` da régua como o editor conta (`pullBorder`): a do compasso 1 estica ele para trás
 * (o fim fica); nas outras, só a divisa anda (com Alt, o compasso de antes estica para frente e
 * empurra os seguintes).
 */
export function pullOf(index) {
  return index === 0 ? { measure: 0, side: 'start', border: 0 } : { measure: index - 1, side: 'end', border: index };
}

/** As bordas da régua: o começo de cada compasso e o fim do último, na cor do compasso que começa ali. */
/**
 * Os compassos tracejados (+) antes do primeiro e depois do último, do tamanho de um compasso
 * típico (a mediana; o último costuma vir cortado no fim da música). O de antes só existe se cabe
 * no vídeo: numa música que começa em 0:00 não há onde pôr um compasso antes. { from, seconds } ou null.
 */
export function edgeAdds(measures) {
  const real = measures.filter((m) => m.index >= 0);
  if (real.length === 0) return { start: null, end: null };
  const lengths = real.map((m) => m.end - m.start).sort((a, b) => a - b);
  const seconds = lengths[Math.floor(lengths.length / 2)];
  const from = measures[0].start - seconds;
  return { start: from >= 0 ? { from, seconds } : null, end: { from: real.at(-1).end, seconds } };
}

export function bordersOf(measures, statuses) {
  const real = measures.filter((m) => m.index >= 0);
  const tone = (m) => (m.free ? 'free' : statuses[m.index] ?? 'unknown');
  const borders = real.map((m) => ({ time: m.start, tone: tone(m), label: String(m.index + 1) }));
  const last = real.at(-1);
  if (last) borders.push({ time: last.end, tone: tone(last), label: null });
  return borders;
}

export class TempoGrid {
  /**
   * `onSeek(time)` num clique na régua ou num compasso; `onBeatsToggle(show)` no olho;
   * `onSelect(from, to)` quando a seleção de compassos muda (null, null: sem seleção); `onMenu(x, y)` no
   * clique direito num compasso (que entra na seleção, se ainda não estava); `onTempo(text)` quando o
   * andamento escrito na célula (clique duplo) é aplicado aos compassos selecionados; `onAddEnd()` no
   * compasso tracejado depois do último, `onAddStart()` no de antes do primeiro; `onLocked(index)` no
   * clique duplo num compasso travado. `onBorder({ measure, side, border, time, squeeze, done })`
   * enquanto uma borda é puxada na régua (pullOf): devolve { measures, tip } para a prévia, ou
   * { error }; com done, aplica. `onLoop(loop)`: o loop marcado na régua (arrastar no vazio, as
   * alças; null no duplo clique), como no player.
   */
  constructor(root, { onSeek, onBeatsToggle, onSelect, onMenu, onTempo, onAddEnd, onAddStart, onLocked, onBorder, onLoop, limits }) {
    this.onSeek = onSeek;
    this.onLoop = onLoop;
    this.onSelect = onSelect;
    this.onMenu = onMenu;
    this.onTempo = onTempo;
    this.onAddEnd = onAddEnd;
    this.onAddStart = onAddStart;
    this.onLocked = onLocked;
    this.onBorder = onBorder;
    this.limits = limits;
    /** O compasso com o andamento aberto para escrever, ou null. */
    this.editing = null;
    this.selection = null;
    /** Puxando uma borda: a prévia fica até soltar (o editor redesenha por outros motivos no meio). */
    this.pulling = false;
    this.measures = [];
    this.shown = [];
    this.current = -2;
    this.span = { from: 0, to: 0 };
    /** A música da régua (o zoom de partida vale ao abrir cada uma) e se ele ainda falta. */
    this.zoomKey = null;
    this.wantZoom = false;
    this.showWave = localStorage.getItem(WAVE_KEY) !== '0';
    this.ruler = new TimeRuler({
      onSeek: (time) => this.onSeek(time),
      onLoop: (loop) => this.onLoop?.(loop),
      onBorder: (pull) => this.pullBorder(pull),
      onBorderCancel: () => {
        this.pulling = false;
        this.draw();
      },
      onScale: () => this.drawCells(this.shown),
    }, { lens: 'above', zoom: true, needleText: (time) => formatClock(time, this.decimals) });
    this.ruler.element.classList.add('cby-reading', 'tgrid__ruler');
    this.buildHead(root, onBeatsToggle);
    // A visão geral em cima, como nas Cifras.
    this.buildOverview(root);
    root.append(this.ruler.element);
    this.buildCells(root);
    // A barra de rolagem do zoom vai para baixo dos compassos: rola a régua e eles juntos.
    this.ruler.zoom.bar.classList.add('cby-reading');
    root.append(this.ruler.zoom.bar);
  }

  /**
   * A visão geral em cima: a música inteira, com a situação de cada compasso. Os mesmos gestos da das
   * Cifras: arrastar seleciona um trecho; um clique leva a agulha ao compasso (sem selecionar).
   */
  buildOverview(root) {
    this.overview = new OverviewView(() => {});
    this.overview.element.classList.add('cby-reading', 'tgrid__overview');
    root.append(this.overview.element);
    // A régua vai até o começo do compasso, se ele não está à vista.
    const reveal = (index) => {
      const measure = this.measures.find((m) => m.index === index);
      if (measure) this.ruler.zoom?.reveal(measure.start);
      return measure;
    };
    const goTo = (index) => {
      const measure = reveal(index);
      if (measure) this.onSeek(measure.start);
    };
    new OverviewSelect(this.overview, {
      current: () => this.selection,
      // Só de ler (concluído ou na Leitura), arrastar não seleciona: leva a agulha, como o clique.
      onRange: (from, to) => {
        if (this.readOnly) return goTo(from);
        this.onSelect(from, to);
        reveal(from);
      },
      onGoTo: goTo,
    });
  }

  /** As caixinhas da visão geral: situação de cada compasso, travados e seleção. */
  drawOverview(measures) {
    const { statuses, locks } = this.data;
    const real = measures.filter((m) => m.index >= 0);
    this.overview.draw([], real.length);
    this.overview.setTones(real.map((m) => (m.free ? 'free' : statuses[m.index] ?? 'unknown')), ['off', 'near', 'unknown', 'free', 'checked', 'ok']);
    this.overview.setMarks(locks ?? []);
  }

  /**
   * Em cima, à esquerda, "Mostrar" e as camadas que ligam e desligam (botões com ícone: aceso,
   * aparece): as batidas ouvidas e a onda; à direita, o zoom da régua.
   */
  buildHead(root, onBeatsToggle) {
    const head = node('div', 'tgrid__top', root);
    // O que é do editor entra no começo, antes do "Mostrar" (o Editar/Leitura).
    this.top = head;
    const layers = node('span', 'tgrid__layers', head);
    node('span', 'tgrid__layers-label muted small', layers, 'Mostrar');
    this.beatsToggle = this.layerToggle(layers, 'beats', 'Batidas ouvidas', () => onBeatsToggle(this.beatsToggle.getAttribute('aria-pressed') !== 'true'));
    // O selo diz que quem ouviu foi o modelo (o aviso inteiro fica na dica), ao lado do botão.
    this.beatsToggle.after(aiChip());
    this.notHeard = node('span', 'tgrid__not-heard muted small', layers, NOT_HEARD);
    this.notHeard.hidden = true;
    // A onda também se esconde, para ver só as bordas e as batidas (e a régua fica mais baixa).
    this.waveToggle = this.layerToggle(layers, 'wave', 'Onda', () => {
      this.showWave = !this.showWave;
      localStorage.setItem(WAVE_KEY, this.showWave ? '1' : '0');
      this.drawToggles();
      if (this.data) this.drawRuler(this.pulling ? this.shown : this.measures);
    });
    head.append(this.ruler.zoom.element);
    this.drawToggles();
  }

  /** Um botão que liga e desliga uma camada da régua: o redondo em pílula, com o ícone e o nome, aceso quando ligado. */
  layerToggle(parent, iconName, text, onClick) {
    const button = node('button', 'round round--small round--label', parent);
    button.type = 'button';
    button.append(icon(iconName, 16, 2.2), node('span', '', null, text));
    button.addEventListener('click', onClick);
    return button;
  }

  /** O estado dos botões das camadas (as batidas vêm do editor; a onda é guardada aqui). */
  drawToggles(showBeats = this.data?.showBeats ?? true) {
    const title = (on, what) => (on ? `Esconder ${what}` : `Mostrar ${what}`);
    // Na dica, o que são (traço alto: tempo 1) e o aviso de que um modelo ouviu.
    setPressed(this.beatsToggle, showBeats, `${title(showBeats, 'as batidas ouvidas')} (onde o modelo ouviu batidas; traço alto: tempo 1). ${MODEL_NOTE}`);
    setPressed(this.waveToggle, this.showWave, title(this.showWave, 'a onda'));
    this.ruler.element.classList.toggle('tgrid__ruler--no-wave', !this.showWave);
  }

  /** O zoom de partida, quando a música abriu (e a régua já tem largura: aberta, não recolhida). */
  startZoom() {
    const width = this.cells.clientWidth;
    if (!this.wantZoom || width <= 0 || !this.ruler.zoom) return;
    this.wantZoom = false;
    this.ruler.zoom.fit(START_PX_PER_SECOND, width);
  }

  buildCells(root) {
    this.cells = node('div', 'tgrid__cells', root);
    // Ctrl+roda (zoom) e Shift+roda (de lado) valem também sobre as células, como na régua.
    this.ruler.zoom.attach(this.cells, (clientX) => this.timeAt(clientX));
    // Os gestos: os mesmos da linear e da grade das Cifras (measuregestures.js). O duplo clique no
    // andamento (♩ 112) abre o campo; o ponteiro fica preso na faixa ao clicar: o compasso sai da
    // posição, não do alvo. O Enter fica com as teclas da seleção (selectionkeys.js).
    this.gestures = new MeasureGestures(this.cells, {
      measureOf: (target) => {
        const index = Number(target?.closest?.('.cell')?.dataset.index);
        return Number.isInteger(index) ? index : null;
      },
      measureAt: (event) => this.measureAt(event.clientX),
      count: () => this.measures.length,
      // Só de ler, o clique leva a agulha, sem selecionar.
      editable: () => !this.readOnly,
      onSelect: (from, to) => this.onSelect(from, to),
      onSeek: (index) => {
        const measure = this.measures.find((m) => m.index === index);
        if (measure) this.onSeek(measure.start);
      },
      onMenu: (x, y) => this.onMenu(x, y),
      onEdit: (index, event) => {
        if (event && this.onTempoText(index, event)) this.startEdit(index);
      },
      enter: false,
      ignore: '.cell-edit, .cell-add',
    });
    this.picker = this.gestures.picker;
  }

  /** Só de ler: o tempo concluído ou a Leitura (o editor manda `locked`). */
  get readOnly() {
    return !!this.data?.locked;
  }

  // --- a borda puxada na régua

  /** Pergunta ao editor como ficam os compassos com a borda em `time`; na prévia, redesenha com eles. */
  pullBorder({ index, time, squeeze, done }) {
    if (this.data?.locked || this.editing !== null) return null;
    const answer = this.onBorder({ ...pullOf(index), time, squeeze, done });
    if (done) {
      this.pulling = false;
      // O editor aplica e redesenha; se nada mudou, volta como estava.
      if (!answer) this.draw();
      return null;
    }
    this.pulling = true;
    if (answer?.measures) this.drawRuler(answer.measures);
    if (answer?.measures) this.drawCells(answer.measures);
    return answer ? { tip: answer.tip, error: answer.error } : null;
  }

  // --- o andamento escrito na célula

  /**
   * Abre o andamento do compasso para escrever (nada com o tempo concluído ou num compasso livre);
   * `typed`: o que foi digitado com o compasso selecionado, no lugar do andamento.
   */
  startEdit(index, typed = null) {
    const measure = this.measures.find((m) => m.index === index);
    if (this.data?.locked || !measure || measure.free) return;
    if (this.data.locks.includes(index)) {
      this.onLocked(index);
      return;
    }
    this.editing = index;
    this.typed = typed;
    this.drawEditor();
  }

  stopEdit() {
    if (this.drawing) return;
    // Tirar da página o campo em foco dispara o fechamento de novo: ele já não acha nada.
    const { editor } = this;
    this.editing = null;
    this.editor = null;
    editor?.remove();
    this.unmarkEditing();
  }

  /** Sem redesenho (nada mudou), a célula volta a mostrar o andamento que o campo cobria. */
  unmarkEditing() {
    this.cells.querySelector('.cell--editing')?.classList.remove('cell--editing');
  }

  /** O campo sobre a célula, refeito depois de cada desenho enquanto estiver aberto. */
  drawEditor() {
    const typed = this.editor?.dataset.index === String(this.editing) ? this.editor.querySelector('input').value : this.typed ?? null;
    this.typed = null;
    this.editor?.remove();
    this.editor = null;
    this.unmarkEditing();
    const cell = this.cells.querySelector(`.cell[data-index="${this.editing}"]`);
    const measure = this.measures.find((m) => m.index === this.editing);
    if (!cell || !measure) {
      this.editing = null;
      return;
    }
    cell.classList.add('cell--editing');
    const box = node('div', 'cell-edit', this.cells);
    box.dataset.index = String(this.editing);
    Object.assign(box.style, { left: cell.style.left, width: cell.style.width });
    const input = node('input', 'cell-edit__input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', `Andamento do compasso ${this.editing + 1}`);
    input.value = String(Math.round(measure.rawBpm ?? 0));
    box.append(input);
    const stepper = new Stepper(input, { ...this.limits, onCommit: (text) => this.onTempo(text), onClose: () => this.stopEdit() });
    if (typed !== null && typed !== input.value) input.value = typed;
    box.prepend(node('span', 'cell-edit__label', null, '♩'));
    this.editor = box;
    input.focus();
    if (typed === null) input.select();
    else input.setSelectionRange(input.value.length, input.value.length);
    return stepper;
  }

  /** Se o ponteiro está sobre o andamento escrito na célula do compasso `index`, com folga. */
  onTempoText(index, { clientX, clientY }) {
    const box = this.cells.querySelector(`.cell[data-index="${index}"] .cell__bpm`)?.getBoundingClientRect();
    if (!box || box.width === 0) return false;
    const pad = TEMPO_TEXT_PAD;
    return clientX >= box.left - pad && clientX <= box.right + pad && clientY >= box.top - pad && clientY <= box.bottom + pad;
  }

  // --- seleção

  /** O compasso sob o ponteiro (o primeiro ou o último, fora deles). */
  measureAt(clientX) {
    const time = this.timeAt(clientX);
    const real = this.measures.filter((m) => m.index >= 0);
    if (real.length === 0) return null;
    return (real.findLast((m) => m.start <= time) ?? real[0]).index;
  }

  /** Marca a seleção nos compassos já desenhados (só nas células). */
  select(selection) {
    this.selection = selection;
    this.picker.select(selection);
    this.overview.setRange(selection, false);
    markSelection([...this.cells.querySelectorAll('.cell')], (cell) => inSelection(selection, Number(cell.dataset.index)));
  }

  // --- escala

  /** A parte da música à vista na régua (a janela do zoom). */
  get visible() {
    return this.ruler.visible;
  }

  /** Quantos px a régua dá a um segundo, no zoom de agora. */
  get pxPerSecond() {
    const { from, to } = this.visible;
    return (this.cells.clientWidth || 1) / (to - from || 1);
  }

  /** Onde fica `time` na linha dos compassos, em % da largura (fora da janela, além de 0 ou 100). */
  percent(time) {
    const { from, to } = this.visible;
    return ((time - from) / (to - from || 1)) * 100;
  }

  timeAt(clientX) {
    const box = this.cells.getBoundingClientRect();
    const { from, to } = this.visible;
    return from + ((clientX - box.left) / (box.width || 1)) * (to - from);
  }

  /** O passo de Shift+seta na agulha (s): uns 8 px no zoom de agora, em milésimos. */
  get fineStep() {
    return Math.max(0.005, Math.round((8 / this.pxPerSecond) * 1000) / 1000);
  }

  /** Quantas casas decimais o tempo da agulha merece no zoom de agora (milésimos de 4× em diante). */
  get decimals() {
    return (this.ruler.zoom?.level ?? 1) >= 4 ? 3 : 2;
  }

  // --- desenho

  /**
   * `measures` de measuresOf, `statuses` de measureStatus, `pulses` de heardBeats, `waves` a onda da
   * música (para a régua). `locked`: só de ler (o tempo concluído ou a Leitura). `locks`: os compassos
   * travados, com cadeado na célula. `selection`: { from, to } ou null. `key`: a música (ao mudar, a
   * régua volta ao zoom de partida).
   */
  render({ measures, statuses, pulses, heard = true, showBeats, locked, locks, selection, waves = [], key = null }) {
    this.data = { measures, statuses, pulses, showBeats, selection, locked, locks, waves };
    if (key !== this.zoomKey) {
      this.zoomKey = key;
      this.wantZoom = true;
    }
    // Sem o que o modelo ouviu, o olho não teria o que mostrar: no lugar, a linha diz por quê.
    this.beatsToggle.hidden = !heard;
    this.notHeard.hidden = heard;
    if (locked) this.editing = null;
    this.drawToggles(showBeats);
    // Puxando uma borda, a prévia fica: ao soltar, o editor redesenha com o resultado.
    if (this.pulling) return;
    this.draw();
  }

  draw() {
    const { measures } = this.data ?? { measures: [] };
    this.measures = measures;
    this.current = -2;
    if (measures.length === 0) return;
    // Destravada, a escala guarda antes do primeiro e depois do último o lugar dos tracejados.
    const adds = this.data.locked ? { start: null, end: null } : edgeAdds(measures);
    const from = adds.start?.from ?? measures[0].start;
    const to = adds.end ? adds.end.from + adds.end.seconds : measures.at(-1).end;
    this.span = { from: Math.max(0, from - MARGIN_SECONDS), to: to + MARGIN_SECONDS };
    this.drawRuler(measures);
    this.startZoom();
    // Refazer as células tira o campo aberto da página: o fechamento que isso dispara não conta.
    this.drawing = true;
    this.drawCells(measures);
    this.drawing = false;
    this.drawOverview(measures);
    this.select(this.data.selection ?? null);
    if (this.editing !== null) this.drawEditor();
    else this.editor = null;
  }

  /** A régua com as bordas de `measures` (as de agora, ou as da prévia de uma borda puxada). */
  drawRuler(measures) {
    const { statuses, pulses, showBeats, locked, waves } = this.data;
    this.ruler.render({
      span: this.span,
      parts: [],
      // O loop se marca aqui como no player (arrastar no vazio; perto de uma borda, a borda ganha).
      editable: true,
      waves: this.showWave ? waves : [],
      borders: {
        borders: bordersOf(measures, statuses),
        pulses: showBeats ? pulses : [],
        editable: !locked && this.editing === null,
      },
    });
  }

  /** O loop ({ from, to } em segundos, ou null) na régua; `on`: repetindo. A régua o guarda e redesenha. */
  setLoop(loop, on) {
    this.ruler.setLoop(loop, on);
  }

  /** Um compasso tracejado de `seconds`, a partir de `from` (s): um clique acrescenta um compasso ali. */
  addCell(from, seconds, atStart) {
    const add = node('button', 'cell-add');
    add.type = 'button';
    add.title = atStart ? 'Mais um compasso no início, no andamento dos primeiros e na fórmula da música' : 'Mais um compasso no fim, no andamento e na fórmula do último';
    add.setAttribute('aria-label', atStart ? 'Acrescentar um compasso no início' : 'Acrescentar um compasso no fim');
    this.place(add, from, from + seconds);
    add.append(icon('plus', 16));
    add.addEventListener('click', () => (atStart ? this.onAddStart() : this.onAddEnd()));
    return add;
  }

  /** Põe `element` de `from` a `to` (s) na linha dos compassos (a linha leve da célula separa um do outro). */
  place(element, from, to) {
    const left = this.percent(from);
    element.style.left = `${left}%`;
    element.style.width = `${this.percent(to) - left}%`;
  }

  /** A linha dos compassos à vista (os de fora da janela não entram na página). */
  drawCells(measures) {
    if (!this.data || measures.length === 0) return;
    const { statuses, locks, locked } = this.data;
    const { from, to } = this.visible;
    const px = this.pxPerSecond;
    const cells = [];
    const firstMeter = measures.find((m) => m.meter)?.index;
    for (const measure of measures) {
      if (measure.end < from || measure.start > to) continue;
      const width = (measure.end - measure.start) * px;
      // A anacruse fica sem célula: a régua mostra onde o compasso 1 começa, e o "Tempo 1" diz quantos tempos ela tem.
      if (measure.index < 0) continue;
      const status = statuses[measure.index];
      const cell = node('button', `cell cell--${status}`);
      cell.type = 'button';
      cell.dataset.index = String(measure.index);
      this.place(cell, measure.start, measure.end);
      const bpm = Math.round(measure.rawBpm ?? 0);
      if (measure.free) cell.classList.add('cell--free');
      if (measure.index === this.current) cell.classList.add('cell--current');
      const pinned = locks.includes(measure.index);
      if (pinned) {
        cell.classList.add('cell--locked');
        if (width >= BPM_PX) {
          const lock = icon('lock', 11, 2.4);
          lock.classList.add('cell__lock');
          cell.append(lock);
        }
      }
      if (measure.meter && width >= BPM_PX) node('span', 'cell__meter', cell, measure.meter);
      if (width >= NUMBER_PX || measure.index % 4 === 0) node('span', 'cell__num', cell, String(measure.index + 1));
      if (width >= BPM_PX) node('span', 'cell__bpm', cell, measure.free ? 'livre' : bpm ? `♩${bpm}` : '');
      const tempo = measure.free ? 'livre' : `♩ ${bpm}`;
      const meter = measure.meter ? `, ${measure.index === firstMeter ? 'em' : 'passa a'} ${measure.meter}` : '';
      cell.title = `Compasso ${measure.index + 1} · ${tempo} · ${STATUS_TEXT[status]}${pinned ? ' · travado' : ''}`;
      cell.setAttribute('aria-label', `Compasso ${measure.index + 1}${meter}, ${tempo}, ${STATUS_TEXT[status]}${pinned ? ', travado' : ''}`);
      cells.push(cell);
    }
    markSelection(cells, (cell) => inSelection(this.selection, Number(cell.dataset.index)));
    if (!locked) {
      const { start, end } = edgeAdds(measures);
      if (start) cells.push(this.addCell(start.from, start.seconds, true));
      if (end) cells.push(this.addCell(end.from, end.seconds, false));
    }
    const editor = this.editor;
    this.cells.replaceChildren(...cells);
    // O campo aberto acompanha a célula quando a escala muda (zoom ou andar de lado).
    if (editor && this.editing !== null && !this.drawing) {
      const cell = this.cells.querySelector(`.cell[data-index="${this.editing}"]`);
      if (cell) {
        cell.classList.add('cell--editing');
        Object.assign(editor.style, { left: cell.style.left, width: cell.style.width });
        this.cells.append(editor);
      }
    }
    this.shown = measures;
  }

  /** A cada quadro: agulha, compasso atual e, com zoom, a janela atrás da agulha. */
  follow(time, playing) {
    if (this.measures.length === 0) return;
    this.startZoom();
    this.ruler.follow(time);
    this.ruler.keepInView(time, playing);
    const current = this.measures.find((m) => m.index >= 0 && time >= m.start && time < m.end)?.index ?? -1;
    if (current === this.current) return;
    this.overview.setMeasure(current >= 0 ? current : null);
    this.cells.querySelector('.cell--current')?.classList.remove('cell--current');
    this.cells.querySelector(`[data-index="${current}"]`)?.classList.add('cell--current');
    this.current = current;
  }
}
