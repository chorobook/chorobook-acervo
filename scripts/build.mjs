// Gera dist/, o que vai para o GitHub Pages: index.json, charts/, compositores.json, moderacao.json
// (os envios esperando moderação, só com GITHUB_TOKEN; sem ele, vazio) e a página (site/).
// Uso: npm run build
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readCharts, readWaves, report } from './charts.mjs';
import { COMPOSERS_FILE, readComposers } from './composers.mjs';
import { publications } from './history.mjs';
import { buildIndex } from './index.mjs';
import { fetchPending, MODERATION_FILE } from './moderation.mjs';

const entries = readCharts('charts');
const composers = readComposers();
if (!report(entries) || !composers) process.exit(1);
// As ondas do som (só o editor as carrega): uma onda errada não impede publicar, só fica de fora.
const waves = readWaves('charts', entries);
for (const { name, errors } of waves) for (const error of errors) console.warn(`charts/${name}: ${error} (fica de fora)`);
const index = buildIndex(entries, entries.length > 0 ? publications('.') : new Map());

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/charts', { recursive: true });
if (existsSync('site')) cpSync('site', 'dist', { recursive: true });
if (existsSync('dist/editor.html')) {
  writeFileSync('dist/editor.html', readFileSync('dist/editor.html', 'utf8').replaceAll('{{versao}}', version()));
}
for (const { name, document } of entries) writeFileSync(`dist/charts/${name}`, JSON.stringify(document));
for (const { name, waves: songs } of waves) if (songs) writeFileSync(`dist/charts/${name}`, JSON.stringify({ videoId: name.slice(0, -'.wave.json'.length), songs }));
writeFileSync('dist/index.json', JSON.stringify(index));
writeFileSync(`dist/${COMPOSERS_FILE}`, JSON.stringify(composers));
const pending = await fetchPending();
writeFileSync(`dist/${MODERATION_FILE}`, JSON.stringify({ schemaVersion: 1, pending: pending ?? [] }));
if (pending) console.log(`dist/${MODERATION_FILE}: ${pending.length} envios esperando moderação.`);
console.log(`dist/index.json: ${entries.length} vídeos, ${index.charts.length} músicas.`);

/** A versão do package.json e o commit, como "v0.1.0 · 1af4e5e": diz qual publicação está no ar. */
function version() {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return `v${version} · ${commit}`;
  } catch {
    return `v${version}`;
  }
}
