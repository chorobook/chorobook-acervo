// O estado de um botão de ligar e desligar (aria-pressed), e a dica que muda com ele. O desenho vem
// do CSS: o redondo (.round, como no player) para ligar e desligar; para escolher uma entre opções, o
// seletor (switcher.js).

/**
 * Aceso ou apagado; `title` (opcional): a dica, que também vira o nome para o leitor de tela quando o
 * botão é só um ícone (com texto, o nome é o texto).
 */
export function setPressed(button, on, title = null) {
  button.setAttribute('aria-pressed', String(on));
  if (title === null) return;
  button.title = title;
  if (!button.textContent.trim()) button.setAttribute('aria-label', title);
}
