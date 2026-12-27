// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// A lista de compositores do acervo (compositores.json, na raiz do repositório): um nome por
// pessoa, com as outras grafias como apelidos, o nome de registro (`fullName`, opcional) e o item
// do Wikidata (`wikidata`, opcional, o link de referência), e as obras conhecidas com os seus
// compositores. O
// editor escolhe daqui para não duplicar ("Zequinha Abreu" e "Zequinha de Abreu"); o validador do
// acervo confere a lista. Sem DOM, para ter testes.

/** Nomes com pelo menos esta semelhança (0 a 1, depois de normalizar) contam como parecidos. */
const SIMILAR = 0.82;
const PARTICLES = /\b(de|da|do|das|dos|e)\b/g;

/** O nome para comparar: sem acento, caixa, pontuação, "de/da/do" e espaços sobrando. */
export function normalizeName(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(PARTICLES, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Semelhança entre dois textos (1 = iguais), pela distância de edição. */
function similarity(a, b) {
  if (a === b) return 1;
  const previous = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length, 1);
}

/**
 * A lista pronta para buscar: { names, byKey (nome ou apelido normalizado → nome), works (título
 * normalizado → as obras com esse título, cada uma com os seus compositores), titles (título
 * normalizado → título como está na lista) }. Títulos repetidos são homônimos: obras diferentes, que
 * os compositores (ou o `id`, quando nem eles separam) distinguem.
 */
export function catalogOf(data) {
  const names = data.composers.map((composer) => composer.name);
  const byKey = new Map();
  // O nome de registro também acha a pessoa ("Alfredo da Rocha Vianna Filho" → Pixinguinha).
  for (const { name, aliases = [], fullName } of data.composers) for (const text of [name, ...aliases, fullName].filter(Boolean)) byKey.set(normalizeName(text), name);
  const works = new Map();
  for (const { title, composers } of data.works) {
    const key = normalizeName(title);
    works.set(key, [...(works.get(key) ?? []), composers]);
  }
  const titles = new Map(data.works.map(({ title }) => [normalizeName(title), title]));
  return { names, byKey, works, titles };
}

/** A lista vazia: o editor funciona sem ela (os nomes ficam como a pessoa escreve). */
export const EMPTY_CATALOG = catalogOf({ composers: [], works: [] });

/**
 * O nome escrito, conferido na lista: { name } (o da lista, também pelo apelido), { similar: [...] }
 * (nomes parecidos, os mais parecidos antes) ou { unknown: true }.
 */
export function resolveName(catalog, text) {
  const key = normalizeName(text);
  if (!key) return { unknown: true };
  const name = catalog.byKey.get(key);
  if (name) return { name };
  const scored = [...catalog.byKey].map(([other, name]) => ({ name, score: similarity(key, other) })).filter((item) => item.score >= SIMILAR);
  scored.sort((a, b) => b.score - a.score);
  const similar = [...new Set(scored.map((item) => item.name))];
  return similar.length ? { similar } : { unknown: true };
}

/**
 * Os compositores das obras conhecidas com esse título, uma lista por obra (mais de uma quando há
 * homônimos), ou null.
 */
export const composersOf = (catalog, title) => catalog.works.get(normalizeName(title)) ?? null;

/** O mesmo grupo de compositores, em qualquer ordem e grafia. */
const sameComposers = (a, b) => a.length === b.length && a.map(normalizeName).sort().join('|') === b.map(normalizeName).sort().join('|');

/** Os problemas da lista (nomes repetidos, apelido de dois nomes, obra com compositor de fora). */
export function catalogErrors(data) {
  const errors = [];
  if (data?.schemaVersion !== 1 || !Array.isArray(data.composers) || !Array.isArray(data.works)) return ['compositores.json: precisa de schemaVersion 1, composers e works.'];
  const owner = new Map();
  for (const { name, aliases = [], fullName, wikidata } of data.composers) {
    for (const text of [name, ...aliases, fullName].filter((text) => text !== undefined)) {
      const key = normalizeName(String(text));
      if (owner.has(key)) errors.push(`"${text}" repete "${owner.get(key)}".`);
      else owner.set(key, name);
    }
    if (fullName !== undefined && (typeof fullName !== 'string' || !fullName.trim())) errors.push(`${name}: "fullName" deve ser o nome de registro.`);
    if (wikidata !== undefined && !/^Q\d+$/.test(String(wikidata))) errors.push(`${name}: "wikidata" deve ser o id do item, como Q281086.`);
  }
  const names = new Set(data.composers.map((composer) => composer.name));
  const seen = new Map();
  const ids = new Set();
  for (const { title, composers, id } of data.works) {
    for (const name of composers) if (!names.has(name)) errors.push(`A obra "${title}" tem "${name}", que não está nos compositores.`);
    if (id !== undefined) {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(id))) errors.push(`A obra "${title}": "id" deve ter só letras minúsculas, números e hífens, como gloria-valsa.`);
      else if (ids.has(id)) errors.push(`A obra "${title}": o id "${id}" já é de outra obra.`);
      ids.add(id);
    }
    // Homônimos valem, desde que os compositores (ou o id) separem uma obra da outra.
    const key = normalizeName(title);
    const twins = (seen.get(key) ?? []).filter((other) => sameComposers(other.composers, composers) && (other.id === undefined || id === undefined || other.id === id));
    if (twins.length) errors.push(`A obra "${title}" repete outra com os mesmos compositores; se forem obras diferentes, dê um "id" a cada uma.`);
    seen.set(key, [...(seen.get(key) ?? []), { composers, id }]);
  }
  return errors;
}
