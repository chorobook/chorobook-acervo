// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// Confere todas as transcrições, a lista de compositores e a de quem transcreve. Uso: npm run validate
// (no repositório público, na raiz dele; no do site, na cópia em dados/).
import { join } from 'node:path';
import { readCharts, readWaves, report, reportWorks } from './charts.mjs';
import { COMPOSERS_FILE, readComposers } from './composers.mjs';
import { catalogOf } from './lib/composers.js';
import { PEOPLE_FILE, readPeople } from './people.mjs';

const root = process.argv[2] ?? '.';
const charts = readCharts(join(root, 'charts'));
if (!report(charts)) process.exitCode = 1;
const waves = readWaves(join(root, 'charts'), charts);
for (const { name, errors } of waves) for (const error of errors) console.error(`charts/${name}: ${error}`);
if (waves.some((w) => w.errors.length)) process.exitCode = 1;
else if (waves.length) console.log(`${waves.length} arquivos de ondas válidos.`);
const composers = readComposers(join(root, COMPOSERS_FILE));
if (!composers) process.exitCode = 1;
// A obra de cada música (work) precisa estar na lista, com os mesmos compositores, e o conjunto também.
else if (!reportWorks(charts, catalogOf(composers))) process.exitCode = 1;
if (!readPeople(join(root, PEOPLE_FILE))) process.exitCode = 1;
