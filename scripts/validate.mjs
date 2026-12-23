// Confere todas as transcrições e a lista de compositores. Uso: npm run validate
import { readCharts, report } from './charts.mjs';
import { readComposers } from './composers.mjs';

if (!report(readCharts('charts'))) process.exitCode = 1;
if (!readComposers()) process.exitCode = 1;
