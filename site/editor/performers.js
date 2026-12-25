// Quem toca no vídeo: o formato guarda uma lista ({ name, instrument? }), e o editor mostra e edita um
// texto só, como se lê ("Ana (flauta), Bruno e Carla"). Sem DOM, para ter testes.

import { listText, performersText } from '../vendor/chorobook.js';

export { listText, performersText };

/**
 * A lista a partir do texto: separa por vírgula e pelo último "e"; "(instrumento)" no fim de um nome
 * vira o instrumento dele. "Ana (flauta), Bruno e Carla" → Ana com flauta, Bruno e Carla.
 */
export function performersFromText(text) {
  return namesFromText(text).map((piece) => {
      const match = piece.match(/^(.*\S)\s*\(([^()]+)\)$/);
    return match ? { name: match[1].trim(), instrument: match[2].trim() } : { name: piece };
  });
}

/** Nomes a partir do texto, separados por vírgula e pelo último "e": "Ana, Bruno e Carla". */
export function namesFromText(text) {
  return String(text ?? '')
    .split(/\s*,\s*|\s+e\s+/)
    .map((piece) => piece.trim())
    .filter(Boolean);
}
