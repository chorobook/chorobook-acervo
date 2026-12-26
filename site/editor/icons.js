// Ícones do protótipo (traços de 24×24). São textos fixos daqui, nunca dados de fora.

const PATHS = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  upload: '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 21h14"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V17h14v-1.8a2 2 0 0 0-1.1-1.8l-1.8-.9a2 2 0 0 1-1.1-1.8V6a2 2 0 0 0 0-4H9a2 2 0 0 0 0 4z"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  pencil: '<path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2 3 21l4.8-.8z"/><path d="m15 5 4 4"/>',
  // As camadas da régua do Tempo: as batidas ouvidas (o traço alto é o tempo 1) e a onda do som.
  beats: '<path d="M4 4v16"/><path d="M10 10v10"/><path d="M16 10v10"/><path d="M22 4v16"/>',
  // As camadas da régua (o botão do player) e as partes (a faixa de cores embaixo da régua).
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>',
  parts: '<path d="M2 12h6"/><path d="M10 12h5"/><path d="M17 12h5"/><path d="M2 8v8"/><path d="M22 8v8"/>',
  wave: '<path d="M2 12h2"/><path d="M6 8v8"/><path d="M10 4v16"/><path d="M14 9v6"/><path d="M18 6v12"/><path d="M22 12h-2"/>',
  book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  // A linear e a grade: os mesmos desenhos dos botões da extensão (src/content/strip.ts).
  linear: '<path d="M2.5 7h13v10h-13z M9 7v10 M18.5 9l3 3-3 3"/>',
  grid: '<path d="M3 4h18v7H3z M3 13h18v7H3z M12 4v7 M12 13v7"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  redo: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  needle: '<path d="M12 3v18"/><path d="m8 3 4 4 4-4"/>',
  wide: '<path d="M3 12h18"/><path d="m7 8-4 4 4 4"/><path d="m17 8 4 4-4 4"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  loop: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  metronome: '<path d="M9 3h6l4 18H5z"/><path d="M12 16l5-10"/><path d="M8 16h8"/>',
  sound: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
  muted: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="m19 6-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  speed: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-5"/><path d="M12 8h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
};

/** Os de preenchimento cheio (play, pausa, voltar ao início). */
const FILLED = {
  play: '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>',
  playSmall: '<path d="M7 4.5v15l12-7.5z"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  toStart: '<rect x="5" y="5" width="2.5" height="14" rx="1"/><path d="M18.5 5.5 9.5 12l9 6.5z"/>',
  spark: '<path d="M12 1.5c.6 4.9 2.6 8.9 10.5 10.5C14.6 13.6 12.6 17.6 12 22.5 11.4 17.6 9.4 13.6 1.5 12 9.4 10.4 11.4 6.4 12 1.5z"/>',
};

const NS = 'http://www.w3.org/2000/svg';

/** Um <svg> decorativo (aria-hidden) com o ícone `name`. */
export function icon(name, size = 18, strokeWidth = 2) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  if (name in FILLED) {
    svg.setAttribute('fill', 'currentColor');
    svg.innerHTML = FILLED[name];
  } else {
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', String(strokeWidth));
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.innerHTML = PATHS[name];
  }
  return svg;
}

/**
 * O selo "✦ IA" (classe ai-chip, no editor.css): marca o que vem do modelo (as batidas ouvidas, o
 * cálculo do tempo), nunca o que a pessoa ajustou.
 */
export function aiChip() {
  const chip = document.createElement('span');
  chip.className = 'ai-chip';
  chip.append(icon('spark', 10), 'IA');
  return chip;
}

/** Põe os ícones estáticos da página: <span data-icon="nome" data-size="16">. */
export function placeIcons(root = document) {
  for (const slot of root.querySelectorAll('[data-icon]')) {
    slot.replaceWith(icon(slot.dataset.icon, Number(slot.dataset.size || 18), Number(slot.dataset.stroke || 2)));
  }
}
