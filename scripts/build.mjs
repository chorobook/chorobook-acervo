// Gera dist/, o que vai para o GitHub Pages: index.json, charts/, compositores.json e a página (site/).
// Uso: npm run build
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readCharts, report } from './charts.mjs';
import { COMPOSERS_FILE, readComposers } from './composers.mjs';
import { publications } from './history.mjs';
import { buildIndex } from './index.mjs';

const entries = readCharts('charts');
const composers = readComposers();
if (!report(entries) || !composers) process.exit(1);
const index = buildIndex(entries, entries.length > 0 ? publications('.') : new Map());

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/charts', { recursive: true });
if (existsSync('site')) cpSync('site', 'dist', { recursive: true });
if (existsSync('dist/editor.html')) {
  writeFileSync('dist/editor.html', readFileSync('dist/editor.html', 'utf8').replaceAll('{{versao}}', version()));
}
for (const { name, document } of entries) writeFileSync(`dist/charts/${name}`, JSON.stringify(document));
writeFileSync('dist/index.json', JSON.stringify(index));
writeFileSync(`dist/${COMPOSERS_FILE}`, JSON.stringify(composers));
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
