// Confirmação na própria página, no lugar do window.confirm: numa aba em que se marcou "impedir
// esta página de criar caixas de diálogo", o navegador responde "não" ao confirm sem mostrar nada,
// e o botão parece não funcionar.

function node(tag, className, parent, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent?.append(element);
  return element;
}

export class Ask {
  constructor() {
    this.dialog = node('dialog', 'askbox', document.body);
    this.dialog.setAttribute('aria-labelledby', 'ask-text');
    const form = node('form', 'askbox__body', this.dialog);
    form.method = 'dialog';
    this.text = node('p', 'askbox__text', form);
    this.text.id = 'ask-text';
    const row = node('div', 'askbox__row', form);
    this.cancel = node('button', 'btn', row, 'Cancelar');
    this.cancel.value = 'cancel';
    this.ok = node('button', 'btn btn--primary', row);
    this.ok.value = 'ok';
    this.resolve = null;
    this.dialog.addEventListener('close', () => {
      this.resolve?.(this.dialog.returnValue === 'ok');
      this.resolve = null;
    });
  }

  /** Mostra `message` e espera: true com `ok` (o texto do botão), false com Cancelar ou Esc. */
  confirm(message, ok = 'Continuar') {
    this.resolve?.(false);
    this.text.textContent = message;
    this.ok.textContent = ok;
    this.dialog.returnValue = '';
    this.dialog.showModal();
    // Cancelar em foco: Enter por engano não apaga nada.
    this.cancel.focus();
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }
}
