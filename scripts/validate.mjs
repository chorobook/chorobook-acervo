// Confere todas as transcrições. Uso: npm run validate
import { readCharts, report } from './charts.mjs';

if (!report(readCharts('charts'))) process.exitCode = 1;
