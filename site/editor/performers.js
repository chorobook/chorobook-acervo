// Quem toca no vídeo: o formato guarda uma lista ({ name, instrument? }), e o editor mostra e edita um
// texto só, como se lê ("Ana (flauta), Bruno e Carla"). Sem DOM, para ter testes.

import { performersText } from '../vendor/chorobook.js';

export { performersText };

/**
 * A lista a partir do texto: separa por vírgula e pelo último "e"; "(instrumento)" no fim de um nome
 * vira o instrumento dele. "Ana (flauta), Bruno e Carla" → Ana com flauta, Bruno e Carla.
 */
export function performersFromText(text) {
  return String(text ?? '')
    .split(/\s*,\s*|\s+e\s+/)
    .map((piece) => piece.trim())
    .filter(Boolean)
    .map((piece) => {
      const match = piece.match(/^(.*\S)\s*\(([^()]+)\)$/);
      return match ? { name: match[1].trim(), instrument: match[2].trim() } : { name: piece };
    });
}
