// Prepara um envio para a moderação. Roda no GitHub Actions quando quem modera manda, com o número
// da issue do formulário "Enviar transcrição" (.github/workflows/envio.yml):
//
// 1. acha o arquivo anexado (só anexos do próprio GitHub) e o valida como o acervo valida;
// 2. se está certo, põe em charts/ num branch envio/<nº da issue> (a onda do som, se veio em
//    "waves", vai para charts/<vídeo>.wave.json; site/editor/waves.js) e abre um PR para a main (o
//    workflow então roda os testes do acervo nesse branch, que aparecem no PR);
// 3. comenta na issue (um comentário só, atualizado a cada edição) com o resultado, o que mudou em
//    relação à versão publicada ("só dados" quando tempos e cifras são os mesmos) e o link para
//    avaliar no editor. Envio inválido, ou de quem já tem envios demais abertos, é fechado.
//    Para uma versão nova, quem enviou edita a issue e quem modera roda de novo.
// 4. confere o crédito com transcritores.json (scripts/people.mjs): o primeiro envio de uma conta
//    registra o nome dela, e os seguintes saem com o nome registrado.
//
// Nada daqui executa o conteúdo enviado: o arquivo só é lido como JSON e validado. Publicar é
// fazer o merge do PR, o que só quem mantém o acervo pode.

import { appendFileSync } from 'node:fs';
import { chartChanges, changesText } from './changes.mjs';
import { checkChart } from './charts.mjs';
import { COMPOSERS_FILE, withProposals } from './composers.mjs';
import { parseProposals } from '../site/editor/newcomposers.js';
import { checkWaves, splitUpload, wavesFile, wavesFileName } from '../site/editor/waves.js';
import { checkCredit, creditNote, EMPTY_PEOPLE, peopleErrors, PEOPLE_FILE } from './people.mjs';
import { creditText } from './vendor/chart.mjs';

export const SITE = 'https://chorobook.github.io/chorobook-acervo';
export const LABEL = 'envio';
export const FIRST_LABEL = 'primeiro envio';
/** Envios abertos por conta, contando o novo. */
export const MAX_OPEN = 3;
const MARKER = '<!-- chorobook-envio -->';
const MAX_DOWNLOAD = 1_000_000;
/** Anexos de issue: os novos (user-attachments) e os antigos (<dono>/<repo>/files). */
const ATTACHMENT = /https:\/\/github\.com\/(?:user-attachments\/files|[\w.-]+\/[\w.-]+\/files)\/\d+\/[^\s)<>"'\]]+/g;

/** Os anexos .json do texto da issue, na ordem. */
export function attachmentUrls(body) {
  return [...new Set(String(body ?? '').match(ATTACHMENT) ?? [])].filter((url) => /\.json$/i.test(url));
}

/** O arquivo enviado conferido: { document, errors }. O nome do arquivo não conta: quem mantém não renomeia mais. */
export function checkUpload(text) {
  let videoId = '';
  try {
    videoId = String(JSON.parse(text)?.videoId ?? '');
  } catch {
    // checkChart diz que não é JSON.
  }
  return checkChart(`${videoId}.chart.json`, text);
}

export const branchOf = (issue) => `envio/${issue}`;
export const reviewUrl = (videoId, issue) => `${SITE}/editor.html?v=${encodeURIComponent(videoId)}&envio=${issue}`;
const songsText = (document) => document.songs.map((song) => song.title).join(', ');

/**
 * O aviso de versão: o editor numera o envio como a versão publicada de onde partiu mais um. Se o
 * acervo já tem essa versão ou uma mais nova, a publicada mudou depois que o envio começou (ou o
 * envio partiu do zero num vídeo que já estava no acervo): o merge desfaria o que entrou depois.
 * Devolve as linhas do aviso, ou [] se está em dia.
 */
export function versionWarning(published, document) {
  if (!published || document.version > published.version) return [];
  return [
    `⚠️ **Versão desatualizada:** este envio é a versão ${document.version}, mas o acervo já publicou a versão ${published.version}. Ele partiu de uma versão anterior (ou do zero) e pode desfazer o que entrou depois. Antes do merge, compare as mudanças abaixo com a versão publicada; se preciso, peça um novo envio feito a partir dela.`,
  ];
}

/**
 * O que o envio cadastrou de compositores novos ({ added, skipped } de withProposals, com o link de
 * referência), em linhas para o comentário e o PR; [] sem cadastro.
 */
export function composersText(composers) {
  if (!composers || (composers.added.length === 0 && composers.skipped.length === 0)) return [];
  const added = composers.added.map(({ name, aliases, link }) =>
    [`- ${name}`, aliases.length ? ` (outras grafias: ${aliases.join('; ')})` : '', link ? ` · referência: ${link}` : ' · sem link de referência'].join(''),
  );
  const skipped = composers.skipped.map(({ name, as }) => `- ${name}: já está na lista${as === name ? '' : ` como ${as}`}; ficou de fora.`);
  return [
    `**Compositores novos:** ${composers.added.length ? `entram em \`${COMPOSERS_FILE}\` neste PR. Confira o nome e a referência antes do merge.` : 'nenhum entrou.'}`,
    ...added,
    ...skipped,
  ];
}

/** O comentário do robô: o que aconteceu e o que fazer. */
export function commentFor(result) {
  const lines = [MARKER];
  if (result.kind === 'ok') {
    const { document, issue, pull, changes = null, credit = null, warning = [], composers = null } = result;
    const registered = composersText(composers);
    lines.push(
      `Arquivo recebido e válido: **${songsText(document)}**, ${creditText(document)}, versão ${document.version}.`,
      '',
      ...warning.flatMap((line) => [line, '']),
      ...(registered.length ? [...registered, ''] : []),
      ...creditNote(credit).flatMap((line) => [line, '']),
      ...changesText(changes),
      '',
      `Para quem modera: [avaliar no editor](${reviewUrl(document.videoId, issue)}) · PR #${pull}. Para publicar, faça o merge do PR; para recusar, feche o PR e esta issue.`,
      '',
      'Para mandar outra versão, edite esta issue e troque o arquivo; o PR é atualizado na próxima avaliação.',
    );
  } else if (result.kind === 'missing') {
    lines.push('Não achei o arquivo `.chart.json` anexado. Edite a issue e arraste o arquivo para o campo **Arquivo exportado**.');
  } else if (result.kind === 'invalid') {
    lines.push('O arquivo não passou na conferência do acervo:', '', ...result.errors.map((error) => `- ${error}`), '', 'Corrija no editor, baixe de novo e troque o arquivo editando esta issue.');
  } else if (result.kind === 'too-many') {
    lines.push(`Você já tem ${MAX_OPEN - 1} envios esperando a moderação. Este foi fechado: mande de novo quando algum deles for avaliado.`);
  }
  return lines.join('\n');
}

/** Cliente mínimo da API do GitHub. */
export function github(token, repo, fetchImpl = fetch) {
  return async function api(method, path, body) {
    const response = await fetchImpl(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        ...(body && { 'content-type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    if (response.status === 404 && method === 'GET') return null;
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return response.status === 204 ? null : response.json();
  };
}

async function download(url, fetchImpl) {
  const response = await fetchImpl(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`não consegui baixar o anexo (${response.status}).`);
  const text = await response.text();
  if (Buffer.byteLength(text) > MAX_DOWNLOAD) throw new Error('o anexo é grande demais.');
  return text;
}

async function ensureLabel(api, name, color) {
  try {
    await api('POST', '/labels', { name, color });
  } catch {
    // Já existe.
  }
}

/** O comentário do robô na issue: cria ou atualiza. */
async function upsertComment(api, issue, body) {
  const comments = (await api('GET', `/issues/${issue}/comments?per_page=100`)) ?? [];
  const mine = comments.find((comment) => comment.body?.startsWith(MARKER));
  if (mine) await api('PATCH', `/issues/comments/${mine.id}`, { body });
  else await api('POST', `/issues/${issue}/comments`, { body });
}

/** Grava um arquivo no branch (cria ou substitui). */
async function putFile(api, branch, path, text, message) {
  const current = await api('GET', `/contents/${path}?ref=${encodeURIComponent(branch)}`);
  await api('PUT', `/contents/${path}`, {
    message,
    content: Buffer.from(text).toString('base64'),
    branch,
    ...(current?.sha && { sha: current.sha }),
  });
}

/**
 * Põe o arquivo no branch do envio (refeito a partir da main), com a lista de quem transcreve quando
 * o envio registra alguém, e abre o PR se ainda não houver.
 */
async function publishBranch(api, repo, issue, document, text, { changes = null, people = null, warning = [], composers = null, composersFile = null, waves = null } = {}) {
  const branch = branchOf(issue);
  const main = await api('GET', '/git/ref/heads/main');
  const existing = await api('GET', `/git/ref/heads/${branch}`);
  if (existing) await api('PATCH', `/git/refs/heads/${branch}`, { sha: main.object.sha, force: true });
  else await api('POST', '/git/refs', { ref: `refs/heads/${branch}`, sha: main.object.sha });
  await putFile(api, branch, `charts/${document.videoId}.chart.json`, text, `Envio #${issue}: ${songsText(document)}`);
  if (waves) await putFile(api, branch, `charts/${wavesFileName(document.videoId)}`, wavesFile(document.videoId, waves), `Envio #${issue}: onda do som`);
  if (composersFile) await putFile(api, branch, COMPOSERS_FILE, composersFile, `Envio #${issue}: compositores novos`);
  if (people) await putFile(api, branch, PEOPLE_FILE, `${JSON.stringify({ ...EMPTY_PEOPLE, people }, null, 2)}\n`, `Envio #${issue}: crédito fixo de quem enviou`);
  const [owner] = repo.split('/');
  const title = `Envio #${issue}${changes?.dataOnly ? ' (só dados)' : ''}: ${songsText(document)}`;
  const body = [
    `Transcrição enviada na issue #${issue} (${creditText(document)}).`,
    '',
    ...warning.flatMap((line) => [line, '']),
    ...(composersText(composers).length ? [...composersText(composers), ''] : []),
    ...changesText(changes),
    '',
    `[Avaliar no editor](${reviewUrl(document.videoId, issue)}). Os testes do acervo rodam neste branch (verificação Acervo). O merge publica; fechar recusa.`,
    '',
    `Closes #${issue}`,
  ].join('\n');
  const [open] = (await api('GET', `/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`)) ?? [];
  // Um envio trocado pode passar a ser (ou deixar de ser) só dados: o PR acompanha.
  if (open) {
    await api('PATCH', `/pulls/${open.number}`, { title, body });
    return open.number;
  }
  const pull = await api('POST', '/pulls', { title, head: branch, base: 'main', body });
  return pull.number;
}

/** O envio todo. `event`: { issue, author, body }. */
export async function handle({ issue, author, body }, { api, repo, fetchImpl = fetch }) {
  await ensureLabel(api, LABEL, 'e0a458');
  await api('POST', `/issues/${issue}/labels`, { labels: [LABEL] });
  const others = ((await api('GET', `/issues?state=all&labels=${encodeURIComponent(LABEL)}&creator=${encodeURIComponent(author)}&per_page=100`)) ?? []).filter(
    (item) => item.number !== issue && !item.pull_request,
  );
  if (others.filter((item) => item.state === 'open').length >= MAX_OPEN - 1) return finish(api, issue, { kind: 'too-many' });
  if (others.length === 0) {
    await ensureLabel(api, FIRST_LABEL, '6fb3d2');
    await api('POST', `/issues/${issue}/labels`, { labels: [FIRST_LABEL] });
  }
  const [url] = attachmentUrls(body);
  if (!url) return finish(api, issue, { kind: 'missing' });
  let text;
  try {
    text = await download(url, fetchImpl);
  } catch (error) {
    return finish(api, issue, { kind: 'invalid', errors: [error.message] });
  }
  // A onda do som vem junto, em "waves" (site/editor/waves.js): vai para um arquivo à parte. Uma onda
  // errada não recusa o envio, só fica de fora.
  const upload = splitUpload(text);
  text = upload.chartText;
  const checked = checkUpload(text);
  if (checked.errors.length > 0) return finish(api, issue, { kind: 'invalid', errors: checked.errors });
  const waves = upload.waves && checkWaves(upload.waves, checked.document.songs.length).length === 0 && upload.waves.some(Boolean) ? upload.waves : null;
  const published = await publishedChart(api, checked.document.videoId);
  const { document, people, credit } = checkCredit({ document: checked.document, published, author, people: await readPeopleFrom(api) });
  // Com o nome trocado, o arquivo vai como o editor baixa, com o nome registrado.
  if (document !== checked.document) {
    const { transcriber, revisers } = document;
    text = `${JSON.stringify({ ...JSON.parse(text), transcriber, ...(revisers && { revisers }) }, null, 2)}\n`;
  }
  const changes = chartChanges(published, document);
  const warning = versionWarning(published, document);
  const { composers, composersFile } = await newComposers(api, body);
  const pull = await publishBranch(api, repo, issue, document, text, { changes, people, warning, composers, composersFile, waves });
  return finish(api, issue, { kind: 'ok', document, issue, pull, changes, credit, warning, composers });
}

/**
 * Os compositores que o envio cadastrou (o bloco das Observações): o texto novo de compositores.json
 * (null se nada entra) e o resumo para o comentário. Sem cadastro, ou sem a lista na main, nada muda.
 */
async function newComposers(api, body) {
  const proposals = parseProposals(body);
  if (proposals.length === 0) return { composers: null, composersFile: null };
  const current = await readText(api, COMPOSERS_FILE);
  if (current === null) return { composers: null, composersFile: null };
  const { text, added, skipped } = withProposals(current, proposals);
  const linkOf = (name) => proposals.find((item) => item.name === name)?.link ?? '';
  return {
    composers: { added: added.map((item) => ({ ...item, link: linkOf(item.name) })), skipped },
    composersFile: added.length ? text : null,
  };
}

/** A lista de quem transcreve na main ([] se não houver ou não der para ler). */
async function readPeopleFrom(api) {
  const data = await readJson(api, `${PEOPLE_FILE}`);
  return data && peopleErrors(data).length === 0 ? data.people : [];
}

/** A transcrição publicada do vídeo (na main), ou null se não houver ou não der para ler. */
async function publishedChart(api, videoId) {
  return readJson(api, `charts/${videoId}.chart.json`);
}

/** Um arquivo de texto da main, ou null. */
async function readText(api, path) {
  const file = await api('GET', `/contents/${path}?ref=main`);
  return typeof file?.content === 'string' ? Buffer.from(file.content, 'base64').toString('utf8') : null;
}

/** Um JSON da main, ou null. */
async function readJson(api, path) {
  const file = await api('GET', `/contents/${path}?ref=main`);
  if (typeof file?.content !== 'string') return null;
  try {
    return JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

/** Comenta e deixa a issue aberta (envio bom) ou fechada (o resto). */
async function finish(api, issue, result) {
  await upsertComment(api, issue, commentFor(result));
  const open = result.kind === 'ok';
  await api('PATCH', `/issues/${issue}`, open ? { state: 'open' } : { state: 'closed', state_reason: 'not_planned' });
  return result.kind;
}

/** A issue pelo número, se for um envio: { issue, author, body }. Lança erro com o motivo se não for. */
export async function readIssue(api, number) {
  if (!/^\d+$/.test(String(number ?? '').trim())) throw new Error(`"${number}" não é um número de issue.`);
  const issue = await api('GET', `/issues/${Number(number)}`);
  if (!issue || issue.pull_request) throw new Error(`não há issue #${number}.`);
  return { issue: issue.number, author: issue.user.login, body: issue.body ?? '' };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { GITHUB_TOKEN, GITHUB_REPOSITORY, ISSUE_NUMBER, GITHUB_OUTPUT } = process.env;
  const api = github(GITHUB_TOKEN, GITHUB_REPOSITORY);
  const event = await readIssue(api, ISSUE_NUMBER);
  const kind = await handle(event, { api, repo: GITHUB_REPOSITORY });
  console.log(`Envio #${event.issue}: ${kind}`);
  // Para os passos seguintes do workflow: o resultado e o branch a testar.
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `kind=${kind}\nbranch=${branchOf(event.issue)}\n`);
}
