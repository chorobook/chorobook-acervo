// Confere todas as transcrições, a lista de compositores e a de quem transcreve. Uso: npm run validate
import { readCharts, report } from './charts.mjs';
import { readComposers } from './composers.mjs';
import { readPeople } from './people.mjs';

if (!report(readCharts('charts'))) process.exitCode = 1;
if (!readComposers()) process.exitCode = 1;
if (!readPeople()) process.exitCode = 1;
