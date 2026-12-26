// Ajudantes dos testes de navegador: o player e a ponte de mentira no lugar do YouTube, e o rascunho
// pronto no localStorage.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';

const HERE = import.meta.dirname;
/** Uma escuta de verdade gravada da ponte: o trecho 1,579–50 s de um choro em 2/4, 20 compassos. */
export const ESCUTA = JSON.parse(readFileSync(join(HERE, 'fixtures', 'escuta.json'), 'utf8'));
export const VIDEO = ESCUTA.videoId;
export const DRAFT_KEY = `chorobook-editor:${VIDEO}`;
const EMBED = readFileSync(join(HERE, 'fake-embed.html'), 'utf8').replace('__ESCUTA__', () => JSON.stringify(ESCUTA));

/**
 * Põe o player de mentira no endereço do player do YouTube e corta o resto da internet: o teste não
 * depende de rede. Devolve os erros da página (devem ficar vazios).
 */
export async function fakeYoutube(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => {
    if (route.request().url().startsWith('https://www.youtube-nocookie.com/embed/')) {
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: EMBED });
    }
    return route.abort();
  });
  return errors;
}

/** Uma música do rascunho, com o que faltar preenchido. */
export const song = (fields = {}) => ({
  title: 'Teste',
  composers: [],
  performers: [],
  arrangers: [],
  source: '',
  tracks: [],
  key: '',
  range: { ...ESCUTA.range },
  timeSignature: '2/4',
  timing: null,
  model: null,
  cifra: null,
  completed: [],
  locks: [],
  wave: null,
  confirmed: true,
  ...fields,
});

/** Abre o editor no vídeo da escuta, com `songs` no rascunho (e `extra` no documento). */
export async function openDraft(page, songs, extra = {}) {
  await page.goto('/editor.html');
  await page.evaluate(
    ([key, draft]) => localStorage.setItem(key, JSON.stringify(draft)),
    [DRAFT_KEY, { version: 2, savedAt: new Date().toISOString(), current: 0, noWave: true, transcriber: '', ...extra, songs }],
  );
  await page.goto(`/editor.html?v=${VIDEO}`);
  await expect(page.locator('#song-toggle')).toBeVisible();
}

/** O rascunho guardado agora. */
export const draft = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), DRAFT_KEY);

/** Abre o cartão da música, se estiver recolhido. */
export async function expandSong(page) {
  if ((await page.getAttribute('#song-toggle', 'aria-expanded')) !== 'true') await page.click('#song-toggle');
}

/** Vai a uma etapa da música pela barra de etapas (concluída, o rótulo ganha ", concluída"). */
export const step = (page, name) => page.locator(`.steps-bar [aria-label^="${name}"]`).click();
