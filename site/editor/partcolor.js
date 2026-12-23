// A cor de cada parte, a mesma em toda a edição (faixa das cifras, etiquetas, trilha do player): a
// classe part-X define a variável --part, que cada lugar usa como quiser.

const KNOWN = new Set(['A', 'B', 'C', 'D', 'E', 'Intro', 'Coda']);

/** A classe da cor da parte `label` (part-other para um nome sem cor própria). */
export const partClass = (label) => `part-${KNOWN.has(label) ? label : 'other'}`;
