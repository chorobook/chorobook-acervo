// O compasso das cifras e da grade da revisão: os acordes em casas (uma por tempo, ou por colcheia quando há
// acorde no contratempo), com um pontilhado entre elas. Todos os compassos de uma música têm a
// mesma largura: a que cabe o acorde mais comprido, até um teto (passou disso, o nome corta e fica
// inteiro na dica).

/** Largura mínima de uma casa e de um compasso, e o teto do compasso (px). */
const SLOT_PX = 40;
const MIN_MEASURE_PX = 88;
const MAX_MEASURE_PX = 220;
/** Quanto cada letra do acorde alarga a casa, e a folga da casa (px). */
const CHAR_PX = 10;
const SLOT_PADDING_PX = 14;

const slotWidth = (name) => Math.max(SLOT_PX, name.length * CHAR_PX + SLOT_PADDING_PX);

/** Casas de um compasso de `beats` tempos com os acordes `chords` ({ beat, name }). */
export function slotsOf(beats, chords) {
  const step = chords.some((c) => !Number.isInteger(c.beat)) ? 0.5 : 1;
  return Array.from({ length: Math.round(beats / step) }, (_, k) => {
    const beat = k * step;
    return { beat, name: chords.find((c) => c.beat === beat)?.name ?? '' };
  });
}

/** A largura comum dos compassos, dadas as casas de cada um (casas iguais dentro do compasso). */
export function measureWidth(slotLists) {
  const needed = slotLists.map((slots) => slots.length * Math.max(...slots.map((slot) => slotWidth(slot.name)), SLOT_PX));
  return Math.min(MAX_MEASURE_PX, Math.max(MIN_MEASURE_PX, ...needed));
}

/** A fórmula empilhada (2 sobre 4), grande e colada na barra, ou "livre". */
export function drawSignature(meter, parent) {
  const box = document.createElement('span');
  box.className = meter === 'livre' ? 'cbar__sig cbar__sig--free' : 'cbar__sig';
  if (meter === 'livre') box.textContent = 'livre';
  else box.append(...meter.split('/').map((number) => Object.assign(document.createElement('span'), { textContent: number })));
  parent.append(box);
}

/** As casas `slots` dentro de `parent`; em colcheias, a linha do meio de cada tempo mais apagada. */
export function drawSlots(slots, parent) {
  const row = document.createElement('span');
  row.className = slots[1]?.beat === 0.5 ? 'cbar__slots cbar__slots--eighths' : 'cbar__slots';
  for (const { beat, name } of slots) {
    const slot = document.createElement('span');
    slot.className = name ? 'cbar__slot' : 'cbar__slot cbar__slot--empty';
    slot.dataset.beat = String(beat);
    slot.textContent = name || '·';
    if (name) slot.title = name;
    row.append(slot);
  }
  parent.append(row);
  return row;
}
