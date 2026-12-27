// Cópia feita pelo repositório do site (npm run validador): mude lá, não aqui.
// A onda do som publicada no acervo: charts/<vídeo>.wave.json, ao lado da transcrição. Fica num
// arquivo à parte para o formato da cifra não mudar e para o leitor (a extensão) não baixar a onda:
// só o editor a carrega, ao corrigir ou avaliar um envio.
//
//   { "videoId": "…", "songs": [ { "start": 30.03, "perSecond": 50, "peaks": "<base64>" } | null, … ] }
//
// Uma onda por música, na ordem das músicas da transcrição (null: a música não tem onda). `peaks` são
// as pontas da onda leve (lightWave, na extensão): o mais baixo e o mais alto de cada fatia, um byte
// cada, intercalados.
//
// No envio, a onda vai no mesmo arquivo que quem transcreve baixa, como "waves"; o workflow do envio
// a separa (splitUpload) e grava os dois arquivos no branch. Sem DOM nem vendor: o editor e os
// scripts do acervo usam este mesmo módulo.

export const WAVES_SUFFIX = '.wave.json';
export const wavesFileName = (videoId) => `${videoId}${WAVES_SUFFIX}`;

/**
 * A duração máxima de uma música (s): o Calcular (no editor) não vai além, e a validação recusa uma
 * onda mais longa. Mais que isso pesa no rascunho e no acervo (a onda e o que o modelo ouviu crescem
 * com a duração). A onda do vídeo inteiro (Ouvir o vídeo) fica fora: só fica no rascunho.
 */
export const MAX_SONG_SECONDS = 15 * 60;

/** A resolução publicada (a da onda leve) e o tamanho máximo do arquivo. */
const PER_SECOND = 50;
const MAX_BYTES = 2_000_000;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** O texto do arquivo baixado: a transcrição e, se houver alguma, as ondas em "waves". */
export function exportText(document, waves) {
  const content = waves?.some(Boolean) ? { ...document, waves } : document;
  return `${JSON.stringify(content, null, 2)}\n`;
}

/**
 * Separa o arquivo enviado: o texto da transcrição (como o editor baixaria sem a onda) e as ondas, ou
 * null se não vieram. Um texto que não é JSON volta como veio, para a validação da transcrição dizer.
 */
export function splitUpload(text) {
  let content;
  try {
    content = JSON.parse(text);
  } catch {
    return { chartText: text, waves: null };
  }
  if (content === null || typeof content !== 'object' || !('waves' in content)) return { chartText: text, waves: null };
  const { waves, ...chart } = content;
  return { chartText: `${JSON.stringify(chart, null, 2)}\n`, waves };
}

/** Os erros de uma onda (null vale: a música sem onda). */
function waveErrors(wave, index) {
  if (wave === null) return [];
  const where = `a onda da música ${index + 1}`;
  if (typeof wave !== 'object') return [`${where} não está no formato.`];
  const errors = [];
  if (!Number.isFinite(wave.start) || wave.start < 0) errors.push(`${where} tem um início inválido.`);
  if (wave.perSecond !== PER_SECOND) errors.push(`${where} deve ter ${PER_SECOND} fatias por segundo.`);
  if (typeof wave.peaks !== 'string' || !BASE64.test(wave.peaks)) return [...errors, `${where} não tem as pontas em base64.`];
  const bytes = (wave.peaks.length / 4) * 3 - (wave.peaks.match(/=+$/)?.[0].length ?? 0);
  if (bytes % 2 !== 0) errors.push(`${where} tem as pontas pela metade.`);
  // Um segundo de folga: a última fatia arredondada para cima.
  if (bytes / 2 / PER_SECOND > MAX_SONG_SECONDS + 1) errors.push(`${where} passa de ${MAX_SONG_SECONDS / 60} minutos.`);
  return errors;
}

/** Os erros das ondas de uma transcrição com `songCount` músicas ([] se estão certas). */
export function checkWaves(waves, songCount) {
  if (!Array.isArray(waves)) return ['as ondas devem ser uma lista, uma por música.'];
  if (waves.length !== songCount) return [`as ondas são ${waves.length}, mas as músicas são ${songCount}.`];
  return waves.flatMap(waveErrors);
}

/** O texto de charts/<vídeo>.wave.json. */
export function wavesFile(videoId, waves) {
  return `${JSON.stringify({ videoId, songs: waves })}\n`;
}

/**
 * Confere um arquivo de ondas do acervo contra a transcrição do mesmo vídeo (`chart`, já validada, ou
 * null se ela não existe). Devolve { waves, errors }.
 */
export function checkWavesFile(fileName, text, chart) {
  if (text.length > MAX_BYTES) return { waves: null, errors: ['arquivo de ondas grande demais.'] };
  let content;
  try {
    content = JSON.parse(text);
  } catch {
    return { waves: null, errors: ['não é um JSON válido.'] };
  }
  if (!chart) return { waves: null, errors: ['não há transcrição deste vídeo.'] };
  const errors = [];
  if (content?.videoId !== chart.videoId || fileName !== wavesFileName(chart.videoId)) errors.push(`o arquivo deve se chamar ${wavesFileName(chart.videoId)}.`);
  errors.push(...checkWaves(content?.songs, chart.songs.length));
  return { waves: errors.length ? null : content.songs, errors };
}
