// A demonstração do alto da página: a faixa de verdade da extensão (ReadingStrip, do vendor) com a
// transcrição de Três estrelinhas, andando num relógio próprio pelos primeiros compassos, sem vídeo.
// Com "reduzir movimento", fica parada no começo da música; o botão pausa e retoma.

import { chartOf, gridOf, parseChart, positionInGrid, readingLines, ReadingStrip, timeOfMeasure } from './vendor/chorobook.js';
import { namesText, songName } from './search.js';

const VIDEO = 'h7j5bvbhBKs';
/** Quantos compassos a demonstração toca antes de voltar ao começo (a parte A). */
const MEASURES = 16;
/** Onde ela fica parada com "reduzir movimento": no meio do compasso 2. */
const STILL_OFFSET = 1.5;

export async function startDemo({ root, strip: stripRoot, title, toggle }) {
  const response = await fetch(`charts/${VIDEO}.chart.json`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const chart = chartOf(parseChart(await response.json()), 0);
  const grid = gridOf(chart);
  const from = grid.beats[0];
  const to = timeOfMeasure(MEASURES, grid);
  if (from === undefined || to === null) throw new Error('a demonstração não tem tempos');

  // O andamento fica só na faixa, compasso a compasso, como na extensão.
  title.textContent = [songName(chart.title), namesText(chart.composers), chart.key, chart.timeSignature].filter(Boolean).join(' · ');

  const strip = new ReadingStrip(stripRoot);
  strip.draw(readingLines(chart));
  root.hidden = false;

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let playing = !still.matches;
  let visible = true;
  let elapsed = 0;
  let last = null;
  let frame = null;

  const show = (offset) => strip.follow(offset, true);
  function tick(now) {
    elapsed += last === null ? 0 : (now - last) / 1000;
    last = now;
    let time = from + elapsed;
    if (time >= to) {
      // Volta ao começo da parte, com um piscar para não parecer um tranco.
      elapsed = 0;
      time = from;
      root.classList.remove('demo--rewind');
      void root.offsetWidth;
      root.classList.add('demo--rewind');
    }
    show(positionInGrid(time, grid)?.offset ?? 0);
    frame = requestAnimationFrame(tick);
  }
  function update() {
    const run = playing && visible;
    if (run && frame === null) {
      last = null;
      frame = requestAnimationFrame(tick);
    } else if (!run && frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    toggle.textContent = playing ? 'Pausar' : 'Tocar';
    toggle.setAttribute('aria-label', playing ? 'Pausar a demonstração' : 'Tocar a demonstração');
  }

  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    playing = !playing;
    update();
  });
  still.addEventListener('change', () => {
    playing = !still.matches;
    if (!playing) {
      elapsed = 0;
      show(STILL_OFFSET);
    }
    update();
  });
  // Fora da tela, não gasta quadro.
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(root);

  // Desenhada agora, a faixa ganha largura no quadro seguinte: só então a agulha tem lugar.
  requestAnimationFrame(() => {
    show(playing ? 0 : STILL_OFFSET);
    update();
  });
}
