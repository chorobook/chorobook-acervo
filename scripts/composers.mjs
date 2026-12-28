// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// A lista de compositores (compositores.json): lê e confere. Usada pelo validador e pelo build.
import { readFileSync } from 'node:fs';
import { catalogErrors, normalizeName, sameComposers, workId } from './lib/composers.js';

export const COMPOSERS_FILE = 'compositores.json';

/** A lista, ou null depois de mostrar os problemas dela. */
export function readComposers(path = COMPOSERS_FILE) {
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    console.error(`${path}: ${error.message}`);
    return null;
  }
  const errors = catalogErrors(data);
  for (const error of errors) console.error(`${path}: ${error}`);
  return errors.length ? null : data;
}

/** Uma linha da lista, no formato do arquivo: {"name": "X", "aliases": ["Y"]}. */
const composerLine = ({ name, aliases }) =>
  `    {"name": ${JSON.stringify(name)}${aliases.length ? `, "aliases": [${aliases.map((alias) => JSON.stringify(alias)).join(', ')}]` : ''}}`;

/**
 * O texto de compositores.json com os nomes novos de um envio ({ name, aliases }) na lista `list`
 * (os compositores, ou os conjuntos em "ensembles"), cada um na sua linha, na ordem do arquivo. Um
 * nome (ou apelido) que já está na lista fica de fora: devolve { text, added, skipped: [{ name, as }] }.
 * Sem a lista no arquivo, ela entra no fim.
 */
export function withProposals(text, proposals, list = 'composers') {
  const data = JSON.parse(text);
  const owner = new Map();
  for (const { name, aliases = [], fullName } of data[list] ?? []) for (const item of [name, ...aliases, fullName].filter(Boolean)) owner.set(normalizeName(item), name);
  const added = [];
  const skipped = [];
  for (const proposal of proposals) {
    const taken = [proposal.name, ...proposal.aliases].map((item) => owner.get(normalizeName(item))).find(Boolean);
    if (taken) {
      skipped.push({ name: proposal.name, as: taken });
      continue;
    }
    for (const item of [proposal.name, ...proposal.aliases]) owner.set(normalizeName(item), proposal.name);
    added.push({ name: proposal.name, aliases: proposal.aliases });
  }
  if (added.length === 0) return { text, added, skipped };
  const lines = text.split('\n');
  if (!data[list]) {
    // A lista ainda não existe: entra antes do } do fim, depois da última lista.
    const end = lines.findLastIndex((line) => line.trim() === '}');
    const last = lines.findLastIndex((line, index) => index < end && line.trim() === ']');
    if (end < 0 || last < 0) throw new Error(`${COMPOSERS_FILE}: não achei onde pôr a lista "${list}".`);
    lines.splice(last, 1, '  ],', `  "${list}": [`, '  ]');
  }
  const open = lines.findIndex((line) => line.trim() === `"${list}": [`);
  const close = lines.findIndex((line, index) => index > open && line.trim().startsWith(']'));
  if (open < 0 || close < 0) throw new Error(`${COMPOSERS_FILE}: não achei a lista "${list}".`);
  const entries = lines.slice(open + 1, close).map((line) => line.replace(/,\s*$/, ''));
  for (const composer of added) {
    const line = composerLine(composer);
    // A mesma ordem do arquivo (a dos códigos das letras: os acentuados no fim).
    const at = entries.findIndex((entry) => JSON.parse(entry).name > composer.name);
    entries.splice(at < 0 ? entries.length : at, 0, line);
  }
  const body = entries.map((entry, index) => (index < entries.length - 1 ? `${entry},` : entry));
  return { text: [...lines.slice(0, open + 1), ...body, ...lines.slice(close)].join('\n'), added, skipped };
}

/** Uma obra da lista, no formato do arquivo: {"id": "x", "title": "X", "composers": ["A"]}. */
const workLine = ({ id, title, composers }) =>
  `    {"id": ${JSON.stringify(id)}, "title": ${JSON.stringify(title)}, "composers": [${composers.map((name) => JSON.stringify(name)).join(', ')}]}`;

/**
 * O texto de compositores.json com as obras novas de um envio ({ title, composers }), cada uma na sua
 * linha, na ordem do arquivo, com um `id` livre (workId). Uma obra que já está na lista, com o mesmo
 * nome e os mesmos compositores, não entra de novo: fica em `existing`, com o `id` dela, para a
 * música ser ligada a ela. Devolve { text, added: [{ id, title, composers }], existing }.
 */
export function withWorks(text, works) {
  const data = JSON.parse(text);
  const listed = [...data.works];
  const taken = new Set(listed.map((work) => work.id));
  const added = [];
  const existing = [];
  for (const work of works) {
    const same = listed.find((item) => normalizeName(item.title) === normalizeName(work.title) && sameComposers(item.composers, work.composers));
    if (same) {
      existing.push({ id: same.id, title: same.title, composers: same.composers });
      continue;
    }
    const id = workId(work.title, work.composers, taken);
    taken.add(id);
    const entry = { id, title: work.title, composers: work.composers };
    listed.push(entry);
    added.push(entry);
  }
  if (added.length === 0) return { text, added, existing };
  const lines = text.split('\n');
  const open = lines.findIndex((line) => line.trim() === '"works": [');
  const close = lines.findIndex((line, index) => index > open && line.trim().startsWith(']'));
  if (open < 0 || close < 0) throw new Error(`${COMPOSERS_FILE}: não achei a lista "works".`);
  const entries = lines.slice(open + 1, close).map((line) => line.replace(/,\s*$/, ''));
  for (const work of added) {
    // A mesma ordem do arquivo (a dos códigos das letras do título).
    const at = entries.findIndex((entry) => JSON.parse(entry).title > work.title);
    entries.splice(at < 0 ? entries.length : at, 0, workLine(work));
  }
  const body = entries.map((entry, index) => (index < entries.length - 1 ? `${entry},` : entry));
  return { text: [...lines.slice(0, open + 1), ...body, ...lines.slice(close)].join('\n'), added, existing };
}
