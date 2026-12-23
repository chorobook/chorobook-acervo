// A janela de "processando" do cálculo: enquanto a extensão ouve o vídeo, ele está sendo usado por
// ela, e mexer em qualquer coisa atrapalha. Como janela modal (<dialog>), o resto da página fica
// inerte (cliques, foco e Tab); o Esc não fecha: só o Cancelar. O Chrome nem sempre deixa
// impedir o Esc (proteção contra páginas que prendem a pessoa), então, fechada no meio, ela reabre.

export class Busy {
  /** `onCancel()` no botão Cancelar. */
  constructor(dialog, { onCancel }) {
    this.dialog = dialog;
    this.title = dialog.querySelector('[data-busy=title]');
    this.text = dialog.querySelector('[data-busy=text]');
    this.bar = dialog.querySelector('[data-busy=bar]');
    this.cancel = dialog.querySelector('[data-busy=cancel]');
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

  show(title) {
    this.title.textContent = title;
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

  hide() {
    this.active = false;
    if (this.dialog.open) this.dialog.close();
  }
}
