// O loop do editor e a escala do player, sem DOM (docs/EIXOS.md, no repositório da extensão). O loop
// é um trecho de tempo marcado na régua do player; as regras de voltar e de sair do trecho são as da
// extensão (loopStep, inLoop, no vendor). Aqui fica o que é do editor: a escala por etapa, o trecho do
// ↻ sem trecho marcado e o nome do trecho.

import { clockText } from '../vendor/chorobook.js';

/** A folga apagada antes e depois da música aberta, na régua do player (s). */
export const SPAN_MARGIN_SECONDS = 1.5;
/** Sem partes, o ↻ repete este tanto de compassos a partir do atual. */
export const FALLBACK_MEASURES = 4;
/** Até quanto as pontas do trecho podem estar das de uma parte para ele ser "a parte". */
const SAME_EDGE_SECONDS = 0.04;

/**
 * A escala da régua: a música aberta com a folga nas pontas (sem passar do vídeo), em todas as etapas
 * (o vídeo todo fica na faixa de Trechos); sem trecho, o vídeo todo. `dim`: a música, fora da qual a
 * régua fica apagada.
 */
export function playerSpan({ range, duration }) {
  const video = { from: 0, to: Math.max(0, duration || 0) };
  if (!range) return { span: video, dim: null };
  const to = video.to > 0 ? Math.min(video.to, range.to + SPAN_MARGIN_SECONDS) : range.to + SPAN_MARGIN_SECONDS;
  return { span: { from: Math.max(0, range.from - SPAN_MARGIN_SECONDS), to }, dim: range };
}

/**
 * O trecho do ↻ sem trecho marcado: a parte que está tocando (`parts`, em segundos); sem partes, uns
 * compassos a partir do atual (`measures`: [{ start, end }] da música); sem compassos, a música toda.
 */
export function partLoopAt(time, { parts = [], measures = [], range = null }) {
  const part = parts.find((p) => time >= p.from && time < p.to) ?? (parts.length && time < parts[0].from ? parts[0] : null);
  if (part) return { from: part.from, to: part.to };
  if (measures.length) {
    let at = measures.findIndex((m) => time >= m.start && time < m.end);
    if (at < 0) at = time < measures[0].start ? 0 : measures.length - 1;
    const last = Math.min(at + FALLBACK_MEASURES, measures.length) - 1;
    return { from: measures[at].start, to: measures[last].end };
  }
  return range ? { from: range.from, to: range.to } : null;
}

/**
 * "a parte B" (o nome dela) quando o trecho é uma parte inteira; senão "0:33,2–0:47,0". Na visão
 * geral do player, as faixas são músicas (`song`): o nome vai sem "a parte".
 */
export function loopName(loop, parts = []) {
  const near = (a, b) => Math.abs(a - b) <= SAME_EDGE_SECONDS;
  const part = parts.find((p) => near(p.from, loop.from) && near(p.to, loop.to));
  if (!part) return `${clockText(loop.from)}–${clockText(loop.to)}`;
  return part.song ? part.name : `a parte ${part.name}`;
}

/** Se o trecho ainda cabe na escala (trocar de música ou mudar o trecho em Trechos pode deixá-lo fora). */
export const loopFits = (loop, span) => loop.from >= span.from - 0.01 && loop.to <= span.to + 0.01;
