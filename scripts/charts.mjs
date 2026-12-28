// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// Leitura e validação das transcrições em charts/.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkWavesFile, WAVES_SUFFIX } from './lib/waves.js';
import { ensembleErrors, workErrors } from './lib/composers.js';
import { beatsPerMeasure, gridOf, measureCount, meterAt, NO_CHORD, parseChart } from './lib/chart.mjs';

const SUFFIX = '.chart.json';
const MAX_TEXT = 120;
const MAX_CHORD = 20;
const MAX_BYTES = 500_000;
/** Outras grafias de N.C. e do breque, que o editor padroniza (site/editor/cifras.js, chordName). */
const NO_CHORD_SPELLING = /^(n\.?\s?c\.?|pausa)$/i;
const BREQUE_SPELLING = /^(breque|brk|𝄽)$/i;

/**
 * Confere um arquivo do acervo. O formato é o da extensão; o acervo exige mais: nome do arquivo,
 * transcritor e, em cada música, título e conteúdo completo.
 * @returns {{ document: object | null, errors: string[] }}
 */
export function checkChart(fileName, text) {
  if (Buffer.byteLength(text) > MAX_BYTES) return { document: null, errors: ['arquivo grande demais.'] };
  let document;
  try {
    document = parseChart(JSON.parse(text));
  } catch (error) {
    return { document: null, errors: [error instanceof SyntaxError ? 'não é um JSON válido.' : error.message] };
  }

  const errors = [];
  if (!/^[\w-]{11}$/.test(document.videoId)) errors.push(`"${document.videoId}" não é um ID de vídeo do YouTube.`);
  if (fileName !== document.videoId + SUFFIX) errors.push(`o arquivo deve se chamar ${document.videoId}${SUFFIX}.`);
  if (document.transcriber.trim() === '') errors.push('falta quem fez a transcrição.');
  if (document.transcriber.length > MAX_TEXT) errors.push(`"transcriber" passa de ${MAX_TEXT} caracteres.`);
  for (const name of document.revisers) if (name.length > MAX_TEXT) errors.push(`um nome em "revisers" passa de ${MAX_TEXT} caracteres.`);
  const many = document.songs.length > 1;
  document.songs.forEach((song, i) => {
    for (const error of songErrors(song)) errors.push(many ? `música ${i + 1}: ${error}` : error);
  });
  return { document, errors };
}

/** O que falta ou não bate numa música. */
function songErrors(song) {
  const errors = [];
  if (song.title.trim() === '') errors.push('falta o nome da música.');
  const texts = [
    ['title', song.title],
    ['source', song.source],
    ['ensemble', song.ensemble],
    ...song.performers.flatMap((p) => [['performers', p.name], ['performers', p.instrument ?? '']]),
    ...song.arrangers.map((name) => ['arrangers', name]),
  ];
  for (const field of new Set(texts.filter(([, value]) => value.length > MAX_TEXT).map(([field]) => field))) errors.push(`"${field}" passa de ${MAX_TEXT} caracteres.`);
  const beatsAt = (measure) => beatsPerMeasure(meterAt(song, measure));
  const count = measureCount(gridOf(song));
  if (song.tracks.some((t) => t.chords.some((c) => c.measure >= count || c.beat >= beatsAt(c.measure)))) errors.push('há ponto de uma linha de instrumento fora dos compassos.');
  const measures = measureCount(gridOf(song));
  if (measures === 0) errors.push('nenhum compasso marcado.');
  if (song.parts.length === 0) errors.push('nenhuma parte marcada.');
  if (song.chords.length === 0) errors.push('nenhum acorde.');
  const outside = (measure) => measure >= measures;
  if (song.parts.some((p) => outside(p.startMeasure))) errors.push('há parte depois do último compasso.');
  if (song.endings.some((e) => outside(e.measure))) errors.push('há casa depois do último compasso.');
  if (song.meterChanges.some((c) => outside(c.measure))) errors.push('há mudança de compasso depois do último compasso.');
  if (song.freeMeasures.some(outside)) errors.push('há compasso livre depois do último compasso.');
  const beatsOf = (measure) => beatsPerMeasure(meterAt(song, measure));
  if (song.chords.some((c) => outside(c.measure) || c.beat >= beatsOf(c.measure))) errors.push('há acorde fora dos compassos.');
  if (song.chords.some((c) => c.name.trim() === '' || c.name.length > MAX_CHORD)) {
    errors.push('há acorde vazio ou comprido demais.');
  }
  // Uma grafia só para cada símbolo: o N.C. escrito como "N.C.", e o breque em marks.
  const odd = [...new Set(song.chords.map((c) => c.name.trim()).filter((name) => name !== NO_CHORD && NO_CHORD_SPELLING.test(name)))];
  if (odd.length) errors.push(`escreva sem acorde como "${NO_CHORD}" (achei ${odd.map((name) => `"${name}"`).join(', ')}).`);
  if (song.chords.some((c) => BREQUE_SPELLING.test(c.name.trim()))) errors.push('o breque vai em "marks", não nos acordes.');
  if (song.marks.some((m) => outside(m.measure) || m.beat >= beatsOf(m.measure))) errors.push('há marca fora dos compassos.');
  return errors;
}

/** Lê a pasta toda. Arquivo com outro nome também é erro: ficaria fora do índice sem ninguém notar. */
export function readCharts(folder) {
  return readdirSync(folder)
    .filter((name) => name !== '.gitkeep' && !name.endsWith(WAVES_SUFFIX))
    .sort()
    .map((name) => {
      if (!name.endsWith(SUFFIX)) return { name, document: null, errors: [`só são aceitos arquivos ${SUFFIX}.`] };
      return { name, ...checkChart(name, readFileSync(join(folder, name), 'utf8')) };
    });
}

/**
 * As ondas do som (charts/<vídeo>.wave.json, site/editor/waves.js), conferidas contra as transcrições
 * já lidas (`entries`, de readCharts): [{ name, waves, errors }].
 */
export function readWaves(folder, entries) {
  const charts = new Map(entries.filter((e) => e.document).map((e) => [e.document.videoId, e.document]));
  return readdirSync(folder)
    .filter((name) => name.endsWith(WAVES_SUFFIX))
    .sort()
    .map((name) => ({ name, ...checkWavesFile(name, readFileSync(join(folder, name), 'utf8'), charts.get(name.slice(0, -WAVES_SUFFIX.length)) ?? null) }));
}

/** Escreve os erros e diz se está tudo certo. */
export function report(entries) {
  const failed = entries.filter((e) => e.errors.length > 0);
  for (const { name, errors } of failed) for (const error of errors) console.error(`charts/${name}: ${error}`);
  console.log(`${entries.length - failed.length} de ${entries.length} transcrições válidas.`);
  return failed.length === 0;
}

/** Confere a obra de cada música das transcrições já lidas (`entries`) na lista (`catalog`); diz se está tudo certo. */
export function reportWorks(entries, catalog) {
  let ok = true;
  for (const { name, document } of entries) {
    if (!document) continue;
    const many = document.songs.length > 1;
    document.songs.forEach((song, i) => {
      for (const error of [...workErrors(catalog, song), ...ensembleErrors(catalog, song)]) {
        console.error(`charts/${name}: ${many ? `música ${i + 1}: ` : ''}${error}`);
        ok = false;
      }
    });
  }
  return ok;
}
