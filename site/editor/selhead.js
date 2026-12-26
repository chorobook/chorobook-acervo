// O cabeçalho do widget de edição da seleção, o mesmo nas duas etapas: a barra da seleção do Tempo
// (#sel-bar) e o topo do teclado das Cifras (#c-sel-bar). O HTML de cada etapa traz o `.selhead` com o
// título (`.selhead__title`), o que é só dela no meio (a barra de escrever, o "até o fim") e o canto das
// ações (`.selhead__actions`); daqui vêm o título ("Compassos 3 a 5"), os botões das ações (o ícone, a
// dica com o atalho, aceso ou apagado) e o × de tirar a seleção, sempre por último. A moldura (a borda
// azul da seleção) é do CSS: `.selbar, .chordpad`.

import { icon } from './icons.js';
import { measuresTitle } from './selection.js';
import { setPressed } from './toggle.js';

/** A dica do botão: o nome e, se houver, o atalho ("Copiar (Ctrl+C)"). */
const tipOf = (label, key) => (key ? `${label} (${key})` : label);

export class SelectionHead {
  /**
   * @param {HTMLElement} root o `.selhead` da etapa.
   * @param {{ onClose: () => void }} options `onClose`: o × (e o Esc de quem chama) tira a seleção.
   */
  constructor(root, { onClose }) {
    this.root = root;
    this.title = root.querySelector('.selhead__title');
    this.actions = root.querySelector('.selhead__actions');
    this.close = this.button({ icon: 'close', label: 'Tirar a seleção', key: 'Esc', run: onClose });
    this.actions.append(this.close);
  }

  /** O título: "Compasso 3" ou "Compassos 3 a 5", contando de 1. */
  setRange(from, to) {
    this.title.textContent = measuresTitle(from, to);
  }

  /** Uma ação da seleção: um botão quadrado só com o ícone, antes do ×. */
  action({ icon: name, label, key, run }) {
    const button = this.button({ icon: name, label, key, run });
    this.close.before(button);
    return button;
  }

  /** Uma ação de ligar e desligar (o redondo, como no player), antes do ×: o estado vem de setPressed. */
  toggle({ icon: name, label, key, run }) {
    const button = this.button({ icon: name, label, key, run, cls: 'round round--small' });
    setPressed(button, false, tipOf(label, key));
    this.close.before(button);
    return button;
  }

  /** Troca a dica de uma ação (o que ela vai fazer agora). */
  static tip(button, label, key) {
    button.title = tipOf(label, key);
    button.setAttribute('aria-label', button.title);
  }

  button({ icon: name, label, key, run, cls = 'sq sq--small' }) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = cls;
    button.append(icon(name, 14));
    SelectionHead.tip(button, label, key);
    button.addEventListener('click', () => run());
    return button;
  }
}
