// O compasso da faixa das cifras, desenhado: a fórmula grande colada na barra e os acordes em casas
// (uma por tempo, ou por colcheia quando há acorde no contratempo), com um pontilhado entre elas.
// Quais são as casas e a largura comum dos compassos vêm do vendor (slotsOf, measureWidth).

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
