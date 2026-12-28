// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// A lista de compositores do acervo (compositores.json, na raiz do repositório): um nome por
// pessoa, com as outras grafias como apelidos, o nome de registro (`fullName`, opcional) e o item
// do Wikidata (`wikidata`, opcional, o link de referência), e as obras conhecidas com os seus
// compositores e um `id` fixo (o `work` das músicas no arquivo da transcrição liga a gravação à obra),
// e os conjuntos e regionais (`ensembles`, um nome por grupo, com as outras grafias como apelidos). O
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
 * Uma lista de nomes pronta para buscar com resolveName: { names, byKey (nome, apelido ou nome de
 * registro normalizado → nome) }.
 */
export function namesOf(items) {
  const byKey = new Map();
  // O nome de registro também acha a pessoa ("Alfredo da Rocha Vianna Filho" → Pixinguinha).
  for (const { name, aliases = [], fullName } of items) for (const text of [name, ...aliases, fullName].filter(Boolean)) byKey.set(normalizeName(text), name);
  return { names: items.map((item) => item.name), byKey };
}

/**
 * A lista pronta para buscar: { names, byKey (nome ou apelido normalizado → nome), works (título
 * normalizado → as obras com esse título, cada uma com os seus compositores), titles (título
 * normalizado → título como está na lista), byId (id → a obra), ensembles (os conjuntos, como
 * namesOf) }. Títulos repetidos são homônimos: obras diferentes, que os compositores (ou o `id`,
 * quando nem eles separam) distinguem.
 */
export function catalogOf(data) {
  const { names, byKey } = namesOf(data.composers);
  const works = new Map();
  for (const { title, composers } of data.works) {
    const key = normalizeName(title);
    works.set(key, [...(works.get(key) ?? []), composers]);
  }
  const titles = new Map(data.works.map(({ title }) => [normalizeName(title), title]));
  const byId = new Map(data.works.filter((work) => work.id).map((work) => [work.id, work]));
  return { names, byKey, works, titles, byId, ensembles: namesOf(data.ensembles ?? []) };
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
 * Os problemas da ligação de uma música com a obra dela (`work`): a obra precisa existir na lista, e
 * os compositores da música são os da obra (eles vêm dela no editor).
 */
export function workErrors(catalog, song) {
  if (!song.work) return [];
  const work = catalog.byId.get(song.work);
  if (!work) return [`a obra "${song.work}" não está na lista de obras (compositores.json).`];
  if (!sameComposers(work.composers, song.composers)) return [`os compositores devem ser os da obra "${work.title}": ${work.composers.join(', ')}.`];
  return [];
}

/** O conjunto da música precisa estar na lista, com o nome dela (o editor troca o apelido pelo nome). */
export function ensembleErrors(catalog, song) {
  if (!song.ensemble || catalog.ensembles.names.includes(song.ensemble)) return [];
  const found = resolveName(catalog.ensembles, song.ensemble).name;
  return [found ? `o conjunto deve ser escrito como na lista: "${found}".` : `o conjunto "${song.ensemble}" não está na lista de conjuntos (compositores.json).`];
}

/**
 * As obras da lista cujo título tem o texto escrito, para escolher: as que começam com ele antes, e
 * as de título mais curto antes (o "Cochichando" antes do "Cochichando no samba"). [] sem texto.
 */
export function worksMatching(catalog, text, limit = 6) {
  const key = normalizeName(text);
  if (!key) return [];
  const starts = [];
  const within = [];
  for (const work of catalog.byId.values()) {
    const title = normalizeName(work.title);
    if (title.startsWith(key)) starts.push(work);
    else if (title.includes(key)) within.push(work);
  }
  const order = (a, b) => a.title.length - b.title.length || a.title.localeCompare(b.title, 'pt-BR');
  return [...starts.sort(order), ...within.sort(order)].slice(0, limit);
}

/** O formato do `id` de uma obra: letras minúsculas, números e hífens, como gloria-valsa. */
export const WORK_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Um texto em letras minúsculas, números e hífens: "Três Estrelinhas" → tres-estrelinhas. */
const slug = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * O `id` de uma obra nova: o título; se já for de outra (`taken`, os ids da lista), o título com o
 * último nome do primeiro compositor (cochichando-pixinguinha); se ainda assim, com um número.
 */
export function workId(title, composers = [], taken = new Set()) {
  const base = slug(title) || 'obra';
  const last = slug(String(composers[0] ?? '').trim().split(/\s+/).pop() ?? '');
  const candidates = [base, last && `${base}-${last}`].filter(Boolean);
  const free = candidates.find((id) => !taken.has(id));
  if (free) return free;
  const stem = candidates[candidates.length - 1];
  let n = 2;
  while (taken.has(`${stem}-${n}`)) n++;
  return `${stem}-${n}`;
}

/** O mesmo grupo de compositores, em qualquer ordem e grafia. */
export const sameComposers = (a, b) => a.length === b.length && a.map(normalizeName).sort().join('|') === b.map(normalizeName).sort().join('|');

/** Os problemas da lista (nomes repetidos, apelido de dois nomes, obra com compositor de fora). */
export function catalogErrors(data) {
  const errors = [];
  if (data?.schemaVersion !== 1 || !Array.isArray(data.composers) || !Array.isArray(data.works)) return ['compositores.json: precisa de schemaVersion 1, composers e works.'];
  if (data.ensembles !== undefined && !Array.isArray(data.ensembles)) return ['compositores.json: "ensembles" deve ser uma lista.'];
  // Um nome (ou apelido) é de uma pessoa só, e de um conjunto só; um conjunto pode ter o nome de alguém.
  const repeated = (items) => {
    const owner = new Map();
    for (const { name, aliases = [], fullName } of items) {
      if (typeof name !== 'string' || !name.trim()) errors.push(`${JSON.stringify(name)}: "name" deve ser o nome.`);
      for (const text of [name, ...aliases, fullName].filter((text) => text !== undefined)) {
        const key = normalizeName(String(text));
        if (owner.has(key)) errors.push(`"${text}" repete "${owner.get(key)}".`);
        else owner.set(key, name);
      }
    }
  };
  repeated(data.composers);
  repeated(data.ensembles ?? []);
  for (const { name, fullName, wikidata } of data.composers) {
    if (fullName !== undefined && (typeof fullName !== 'string' || !fullName.trim())) errors.push(`${name}: "fullName" deve ser o nome de registro.`);
    if (wikidata !== undefined && !/^Q\d+$/.test(String(wikidata))) errors.push(`${name}: "wikidata" deve ser o id do item, como Q281086.`);
  }
  const names = new Set(data.composers.map((composer) => composer.name));
  // Cada obra tem um id único: o `work` das músicas aponta para ele, e ele separa os homônimos.
  const ids = new Set();
  for (const { title, composers, id } of data.works) {
    for (const name of composers) if (!names.has(name)) errors.push(`A obra "${title}" tem "${name}", que não está nos compositores.`);
    if (id === undefined) errors.push(`A obra "${title}" precisa de um "id" (letras minúsculas, números e hífens, como gloria-valsa).`);
    else if (!WORK_ID.test(String(id))) errors.push(`A obra "${title}": "id" deve ter só letras minúsculas, números e hífens, como gloria-valsa.`);
    else if (ids.has(id)) errors.push(`A obra "${title}": o id "${id}" já é de outra obra.`);
    else ids.add(id);
  }
  return errors;
}
