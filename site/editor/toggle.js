// O estado de um botão de ligar e desligar (aria-pressed), e a dica que muda com ele. O desenho vem
// do CSS: o redondo (.round, como no player) para ligar e desligar, e o seletor (.switcher) para
// escolher uma entre opções.

/** Aceso ou apagado; `title` (opcional): a dica, que também vira o nome para o leitor de tela. */
export function setPressed(button, on, title = null) {
  button.setAttribute('aria-pressed', String(on));
  if (title === null) return;
  button.title = title;
  button.setAttribute('aria-label', title);
}
