// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// Quem transcreve (transcritores.json): uma ficha por pessoa, com um código fixo (`id`, o endereço da
// página dela no acervo), o nome do crédito, os nomes que ela já usou (`nomesAnteriores`) e, se quiser,
// a descrição breve e as redes (site/perfil.js). As transcrições guardam o crédito só como texto: a
// página de quem transcreve junta as que levam o nome atual ou um anterior, e por isso nenhum nome,
// atual ou anterior, pode ser de duas fichas. Quem envia pelo GitHub tem o usuário na ficha (`github`):
// o nome é escolhido no primeiro envio (o que a pessoa digitou em "Quem transcreveu") e, dali em
// diante, a automação Envio põe esse nome em todo envio da mesma conta, e um erro de digitação não
// vira outra pessoa. Trocar o nome é editar este arquivo (quem modera), com o velho em nomesAnteriores.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { normalDescricao, normalRedes } from './lib/perfil.js';

export const PEOPLE_FILE = 'transcritores.json';
export const EMPTY_PEOPLE = { schemaVersion: 2, people: [] };

/** O código de uma ficha: letras minúsculas, números e hífens, até 40. */
const FICHA_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Todos os nomes de uma ficha: o atual e os anteriores. */
export const namesOf = (person) => [person.name, ...(person.nomesAnteriores ?? [])];

/** A ficha de um nome de crédito (atual ou anterior), ou null. */
export const personByName = (people, name) => people.find((person) => namesOf(person).some((other) => foldName(other) === foldName(name))) ?? null;

/**
 * Um código novo para a ficha de `name`: o nome sem acento, em minúsculas, com hífens, e quatro letras
 * ao acaso (como ana-flauta-7f3k), diferente dos de `people`.
 */
export function newFichaId(name, people = [], random = () => randomBytes(3).toString('hex').slice(0, 4)) {
  const base = foldName(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '') || 'pessoa';
  const taken = new Set(people.map((person) => person.id));
  for (;;) {
    const id = `${base}-${random()}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * A lista com a ficha `id` criada ou posta em dia (o nome do crédito, a descrição e as redes), como o
 * envio do Painel pede. Um nome novo empurra o velho para nomesAnteriores. Devolve { people, created }
 * (`people` null se nada muda) ou { people: null, conflict } quando o nome é de outra ficha.
 */
export function withFicha(people, { id, name, descricao = '', redes = {} }) {
  const other = personByName(people, name);
  if (other && other.id !== id) return { people: null, conflict: other };
  const filled = Object.fromEntries(Object.entries(redes ?? {}).filter(([, value]) => value));
  const page = { ...(descricao && { descricao }), ...(Object.keys(filled).length && { redes: filled }) };
  const current = people.find((person) => person.id === id);
  if (!current) return { people: [...people, { id, name, ...page }], created: true };
  const before = current.name === name ? (current.nomesAnteriores ?? []) : [...new Set([...(current.nomesAnteriores ?? []), current.name])].filter((old) => foldName(old) !== foldName(name));
  const next = { id, name, ...(before.length && { nomesAnteriores: before }), ...(current.github && { github: current.github }), ...page };
  if (JSON.stringify(next) === JSON.stringify(current)) return { people: null, created: false };
  return { people: people.map((person) => (person.id === id ? next : person)), created: false };
}

/** Os problemas da descrição e das redes de uma ficha: as duas já na forma guardada (site/perfil.js). */
function pageErrors(person, where) {
  const errors = [];
  if (person.descricao !== undefined) {
    try {
      if (normalDescricao(person.descricao) !== person.descricao) errors.push(`${where}: "descricao" deve ser uma linha só, sem espaços sobrando.`);
    } catch (error) {
      errors.push(`${where}: ${error.message}`);
    }
  }
  if (person.redes !== undefined) {
    try {
      const keys = Object.keys(person.redes ?? {});
      const normal = normalRedes(person.redes);
      if (keys.some((key) => !(key in normal) || normal[key] !== person.redes[key] || !person.redes[key])) errors.push(`${where}: "redes" deve ter só instagram, youtube e site, preenchidos e na forma guardada.`);
    } catch (error) {
      errors.push(`${where}: ${error.message}`);
    }
  }
  return errors;
}

/** Para comparar nomes: sem acento, sem maiúscula e sem espaço sobrando. */
export const foldName = (name) =>
  String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Os problemas da lista ([] se está certa). */
export function peopleErrors(data) {
  if (data?.schemaVersion !== 2 || !Array.isArray(data.people)) return ['esperava { "schemaVersion": 2, "people": [...] }.'];
  const errors = [];
  const ids = new Set();
  const logins = new Set();
  const names = new Set();
  data.people.forEach((person, index) => {
    const where = `pessoa ${index + 1}`;
    if (typeof person?.id !== 'string' || !FICHA_ID.test(person.id) || person.id.length > 40) errors.push(`${where}: "id" deve ter letras minúsculas, números e hífens (até 40).`);
    else if (ids.has(person.id)) errors.push(`${where}: o id ${person.id} aparece duas vezes.`);
    ids.add(person?.id);
    if (typeof person?.name !== 'string' || !person.name.trim()) errors.push(`${where}: falta "name", o nome do crédito.`);
    const before = person?.nomesAnteriores;
    if (before !== undefined && (!Array.isArray(before) || !before.every((name) => typeof name === 'string' && name.trim()))) errors.push(`${where}: "nomesAnteriores" deve ser uma lista de nomes.`);
    if (person?.github !== undefined) {
      const login = String(person.github).toLowerCase();
      if (typeof person.github !== 'string' || !/^[A-Za-z0-9-]+$/.test(person.github)) errors.push(`${where}: "github" deve ser o usuário do GitHub.`);
      else if (logins.has(login)) errors.push(`${where}: o usuário ${person.github} aparece duas vezes.`);
      logins.add(login);
    }
    errors.push(...pageErrors(person ?? {}, where));
    for (const name of typeof person?.name === 'string' ? namesOf({ ...person, nomesAnteriores: Array.isArray(before) ? before : [] }) : []) {
      if (names.has(foldName(name))) errors.push(`${where}: o nome "${name}" já é de outra pessoa.`);
      names.add(foldName(name));
    }
  });
  return errors;
}

/** A lista, ou null depois de mostrar os problemas dela. */
export function readPeople(path = PEOPLE_FILE) {
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    console.error(`${path}: ${error.message}`);
    return null;
  }
  const errors = peopleErrors(data);
  for (const error of errors) console.error(`${path}: ${error}`);
  return errors.length ? null : data;
}

const byLogin = (people, login) => people.find((person) => person.github && person.github.toLowerCase() === String(login).toLowerCase());

/**
 * O nome que este envio credita a quem enviou: { field: 'transcriber' | 'reviser', name } ou null.
 * Transcrição nova (ou que troca quem transcreveu): o `transcriber`. Correção: o nome novo em
 * `revisers`. Uma versão nova de quem já é o `transcriber` não acrescenta crédito.
 */
export function creditedName(document, published) {
  if (!published || published.transcriber !== document.transcriber) return { field: 'transcriber', name: document.transcriber };
  const before = new Set(published.revisers ?? []);
  const added = (document.revisers ?? []).filter((name) => !before.has(name));
  return added.length === 1 ? { field: 'reviser', name: added[0] } : null;
}

/**
 * O crédito do envio conferido com a lista. Devolve { document, people, credit }:
 * - `document`: o envio, com o nome trocado pelo registrado quando a conta já tem um;
 * - `people`: a lista nova quando o envio registra a conta (primeiro envio), senão null;
 * - `credit`: o que dizer à moderação: null, ou { kind: 'registered' | 'fixed' | 'taken', name, typed, author }.
 *   `taken`: o nome digitado já é o crédito de outra conta; nada é registrado nem trocado.
 */
export function checkCredit({ document, published = null, author, people = EMPTY_PEOPLE.people }) {
  const credited = creditedName(document, published);
  if (!credited || !credited.name?.trim()) return { document, people: null, credit: null };
  const typed = credited.name;
  const person = byLogin(people, author);
  if (person) {
    if (person.name === typed) return { document, people: null, credit: null };
    return { document: withName(document, credited, person.name), people: null, credit: { kind: 'fixed', name: person.name, typed, author } };
  }
  const owner = personByName(people, typed);
  if (owner) return { document, people: null, credit: { kind: 'taken', name: typed, typed, author, owner: owner.github ?? owner.id } };
  const name = typed.trim().replace(/\s+/g, ' ');
  return {
    document: name === typed ? document : withName(document, credited, name),
    people: [...people, { id: newFichaId(name, people), name, github: author }],
    credit: { kind: 'registered', name, typed, author },
  };
}

function withName(document, { field, name: typed }, name) {
  if (field === 'transcriber') return { ...document, transcriber: name };
  return { ...document, revisers: document.revisers.map((reviser) => (reviser === typed ? name : reviser)) };
}

/** A frase do comentário do robô sobre o crédito. */
export function creditNote(credit) {
  if (!credit) return [];
  if (credit.kind === 'registered') {
    return [`Crédito: **${credit.name}**. É o primeiro envio de @${credit.author}, então este passa a ser o nome fixo da conta nos próximos envios (entra em \`${PEOPLE_FILE}\` neste PR). Para usar outro nome, avise aqui antes da publicação.`];
  }
  if (credit.kind === 'fixed') return [`O crédito veio como "${credit.typed}" e ficou **${credit.name}**, o nome registrado para @${credit.author}.`];
  return [`⚠️ Para quem modera: o nome **${credit.name}** já é o crédito de outra conta (\`${credit.owner}\`). Nada foi registrado; confira com quem enviou antes de publicar.`];
}
