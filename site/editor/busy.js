// A janela de "processando" do cálculo: enquanto a extensão ouve o vídeo, ele está sendo usado por
// ela, e mexer em qualquer coisa atrapalha. Como janela modal (<dialog>), o resto da página fica
// inerte (cliques, foco e Tab); o Esc não fecha: só o Cancelar. O Chrome nem sempre deixa
// impedir o Esc (proteção contra páginas que prendem a pessoa), então, fechada no meio, ela reabre.
// Ouvindo o vídeo inteiro (só a onda), a onda vai aparecendo na janela enquanto chega. Quando quem
// trabalha é o modelo (o cálculo do tempo), a borda brilha girando e o título ganha o selo IA.

import { paintWave } from '../vendor/chorobook.js';

export class Busy {
  /** `onCancel()` no botão Cancelar. */
  constructor(dialog, { onCancel }) {
    this.dialog = dialog;
    this.title = dialog.querySelector('[data-busy=title]');
    this.text = dialog.querySelector('[data-busy=text]');
    this.bar = dialog.querySelector('[data-busy=bar]');
    this.cancel = dialog.querySelector('[data-busy=cancel]');
    this.waveCanvas = dialog.querySelector('[data-busy=wave]');
    this.note = dialog.querySelector('[data-busy=note]');
    this.chip = dialog.querySelector('.ai-chip');
    this.cancel.addEventListener('click', () => {
      this.cancel.disabled = true;
      this.say('Cancelando…');
      onCancel();
    });
    this.active = false;
    dialog.addEventListener('cancel', (event) => event.preventDefault());
    dialog.addEventListener('close', () => {
      if (this.active) dialog.showModal();
    });
  }

  get open() {
    return this.active;
  }

  /**
   * Abre com `title` e `note` (o que a extensão está fazendo e para quê); com `wave`, guarda lugar
   * para a onda que vai chegando (wave()); com `ai`, o modelo está trabalhando (borda e selo).
   */
  show(title, { wave = false, ai = false, note = '' } = {}) {
    this.title.textContent = title;
    this.chip.hidden = !ai;
    this.dialog.classList.toggle('busy--ai', ai);
    this.note.textContent = note;
    this.waveCanvas.hidden = !wave;
    this.dialog.classList.toggle('busy--wave', wave);
    this.cancel.disabled = false;
    this.say('');
    this.progress(null);
    this.active = true;
    if (!this.dialog.open) this.dialog.showModal();
  }

  say(text) {
    this.text.textContent = text;
  }

  /** De 0 a 1; null: sem barra (preparando ou calculando, sem medida). */
  progress(fraction) {
    this.dialog.classList.toggle('busy--listening', fraction !== null);
    this.bar.parentElement.classList.toggle('busy__track--waiting', fraction === null);
    this.bar.style.width = fraction === null ? '' : `${Math.round(fraction * 100)}%`;
  }

  /** A onda que já chegou (decodeWave), de 0 a `duration` s. */
  wave(waves, duration) {
    if (!this.waveCanvas.hidden) paintWave(this.waveCanvas, waves, 0, duration);
  }

  hide() {
    this.active = false;
    if (this.dialog.open) this.dialog.close();
  }
}
