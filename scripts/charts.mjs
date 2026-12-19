// Leitura e validação das transcrições em charts/.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beatsPerMeasure, measureCount, parseChart } from './vendor/chart.mjs';

const SUFFIX = '.chart.json';
const MAX_TEXT = 120;
const MAX_CHORD = 20;
const MAX_BYTES = 500_000;

/**
 * Confere um arquivo do acervo. O formato é o da extensão; o acervo exige mais: nome do arquivo,
 * título, transcritor e conteúdo completo.
 * @returns {{ chart: object | null, errors: string[] }}
 */
export function checkChart(fileName, text) {
  if (Buffer.byteLength(text) > MAX_BYTES) return { chart: null, errors: ['arquivo grande demais.'] };
  let chart;
  try {
    chart = parseChart(JSON.parse(text));
  } catch (error) {
    return { chart: null, errors: [error instanceof SyntaxError ? 'não é um JSON válido.' : error.message] };
  }

  const errors = [];
  if (!/^[\w-]{11}$/.test(chart.videoId)) errors.push(`"${chart.videoId}" não é um ID de vídeo do YouTube.`);
  if (fileName !== chart.videoId + SUFFIX) errors.push(`o arquivo deve se chamar ${chart.videoId}${SUFFIX}.`);
  if (chart.title.trim() === '') errors.push('falta o nome da música.');
  if (chart.transcriber.trim() === '') errors.push('falta quem fez a transcrição.');
  for (const field of ['title', 'artist', 'transcriber']) {
    if (chart[field].length > MAX_TEXT) errors.push(`"${field}" passa de ${MAX_TEXT} caracteres.`);
  }

  const perMeasure = beatsPerMeasure(chart.timeSignature);
  const measures = measureCount({ beats: chart.beats, beatsPerMeasure: perMeasure, pickupBeats: chart.pickupBeats });
  if (measures === 0) errors.push('nenhum compasso marcado.');
  if (chart.parts.length === 0) errors.push('nenhuma parte marcada.');
  if (chart.chords.length === 0) errors.push('nenhum acorde.');
  const outside = (measure) => measure >= measures;
  if (chart.parts.some((p) => outside(p.startMeasure))) errors.push('há parte depois do último compasso.');
  if (chart.endings.some((e) => outside(e.measure))) errors.push('há casa depois do último compasso.');
  if (chart.chords.some((c) => outside(c.measure) || c.beat >= perMeasure)) errors.push('há acorde fora dos compassos.');
  if (chart.chords.some((c) => c.name.trim() === '' || c.name.length > MAX_CHORD)) {
    errors.push('há acorde vazio ou comprido demais.');
  }
  return { chart, errors };
}

/** Lê a pasta toda. Arquivo com outro nome também é erro: ficaria fora do índice sem ninguém notar. */
export function readCharts(folder) {
  return readdirSync(folder)
    .filter((name) => name !== '.gitkeep')
    .sort()
    .map((name) => {
      if (!name.endsWith(SUFFIX)) return { name, chart: null, errors: [`só são aceitos arquivos ${SUFFIX}.`] };
      return { name, ...checkChart(name, readFileSync(join(folder, name), 'utf8')) };
    });
}

/** Escreve os erros e diz se está tudo certo. */
export function report(entries) {
  const failed = entries.filter((e) => e.errors.length > 0);
  for (const { name, errors } of failed) for (const error of errors) console.error(`charts/${name}: ${error}`);
  console.log(`${entries.length - failed.length} de ${entries.length} transcrições válidas.`);
  return failed.length === 0;
}
