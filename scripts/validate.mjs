// Confere todas as transcrições, a lista de compositores e a de quem transcreve. Uso: npm run validate
import { readCharts, readWaves, report } from './charts.mjs';
import { readComposers } from './composers.mjs';
import { readPeople } from './people.mjs';

const charts = readCharts('charts');
if (!report(charts)) process.exitCode = 1;
const waves = readWaves('charts', charts);
for (const { name, errors } of waves) for (const error of errors) console.error(`charts/${name}: ${error}`);
if (waves.some((w) => w.errors.length)) process.exitCode = 1;
else if (waves.length) console.log(`${waves.length} arquivos de ondas válidos.`);
if (!readComposers()) process.exitCode = 1;
if (!readPeople()) process.exitCode = 1;
