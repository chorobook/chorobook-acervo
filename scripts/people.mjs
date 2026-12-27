// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// Quem transcreve (transcritores.json): o crédito fixo de cada conta do GitHub. O nome é escolhido no
// primeiro envio (o que a pessoa digitou em "Quem transcreveu") e, dali em diante, a automação Envio
// põe esse nome em todo envio da mesma conta: um erro de digitação não vira outra pessoa. Trocar o
// nome é editar este arquivo (quem modera). Envio por e-mail não passa por aqui: quem modera preenche.
import { readFileSync } from 'node:fs';

export const PEOPLE_FILE = 'transcritores.json';
export const EMPTY_PEOPLE = { schemaVersion: 1, people: [] };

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
  if (data?.schemaVersion !== 1 || !Array.isArray(data.people)) return ['esperava { "schemaVersion": 1, "people": [...] }.'];
  const errors = [];
  const logins = new Set();
  const names = new Set();
  data.people.forEach((person, index) => {
    const where = `pessoa ${index + 1}`;
    if (typeof person?.github !== 'string' || !/^[A-Za-z0-9-]+$/.test(person.github)) errors.push(`${where}: "github" deve ser o usuário do GitHub.`);
    if (typeof person?.name !== 'string' || !person.name.trim()) errors.push(`${where}: falta "name", o nome do crédito.`);
    const login = String(person?.github ?? '').toLowerCase();
    if (logins.has(login)) errors.push(`${where}: o usuário ${person.github} aparece duas vezes.`);
    if (names.has(foldName(person?.name))) errors.push(`${where}: o nome "${person.name}" já é de outra pessoa.`);
    logins.add(login);
    names.add(foldName(person?.name));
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

const byLogin = (people, login) => people.find((person) => person.github.toLowerCase() === String(login).toLowerCase());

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
  const owner = people.find((other) => foldName(other.name) === foldName(typed));
  if (owner) return { document, people: null, credit: { kind: 'taken', name: typed, typed, author, owner: owner.github } };
  const name = typed.trim().replace(/\s+/g, ' ');
  return {
    document: name === typed ? document : withName(document, credited, name),
    people: [...people, { github: author, name }],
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
