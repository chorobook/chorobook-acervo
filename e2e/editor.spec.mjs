// Os fluxos principais do editor, de ponta a ponta, com o player e a ponte de mentira (helpers.mjs):
// calcular e ajustar o tempo, a leitura das Cifras e a revisão até o arquivo do envio.
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { parseChart } from '../site/vendor/chorobook.js';
import { draft, DRAFT_KEY, expandSong, fakeYoutube, openDraft, song, step } from './helpers.mjs';

/** Os erros da página de cada teste: no fim, nenhum. */
let errors;
test.beforeEach(async ({ page }) => {
  errors = await fakeYoutube(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

/** Calcula a música aberta (a ponte responde com a escuta gravada) e espera a janela fechar. */
async function calculate(page) {
  await expandSong(page);
  await page.click('#compute');
  const ask = page.locator('dialog.askbox[open] button.btn--primary');
  if (await ask.count()) await ask.click();
  await expect(page.locator('#busy')).not.toHaveAttribute('open', { timeout: 30000 });
  // A grade só desenha os compassos à vista; o resumo da etapa conta todos.
  await expect(page.locator('.steps-bar [aria-label="Tempo"]')).toContainText('20 compassos');
  await page.evaluate(() => (document.querySelector('.dock').style.display = 'none'));
}

/** A cifra A A B A, cinco compassos por parte (o último A com um compasso diferente). */
function cifraAABA() {
  const A = [['Dm'], ['A7', 'A7/C#'], ['Dm'], ['Gm', 'A7'], ['Dm']];
  const B = [['F'], ['C7'], ['F'], ['Bb6', 'A7'], ['Dm']];
  const chords = [];
  const put = (start, list, tweak = {}) => list.forEach((names, i) => names.forEach((name, beat) => chords.push({ measure: start + i, beat, name: tweak[i]?.[beat] ?? name })));
  put(0, A);
  put(5, A);
  put(10, B);
  put(15, A, { 3: ['Gm6', 'A7'] });
  const parts = [0, 5, 10, 15].map((startMeasure, i) => ({ label: 'AABA'[i], startMeasure }));
  return { parts, chords, endings: [] };
}

/** Calcula, conclui o tempo e põe a cifra (e o que mais vier em `fields`) direto no rascunho. */
async function withTempoAndCifra(page, fields = {}) {
  await openDraft(page, [song()]);
  await calculate(page);
  await page.click('#conclude');
  await expect.poll(async () => (await draft(page)).songs[0].completed).toContain('tempo');
  await page.evaluate(
    ([key, cifra, fields]) => {
      const saved = JSON.parse(localStorage.getItem(key));
      Object.assign(saved.songs[0], { cifra, ...fields });
      localStorage.setItem(key, JSON.stringify(saved));
    },
    [DRAFT_KEY, cifraAABA(), fields],
  );
  await page.reload();
  await expandSong(page);
  // O player fixo embaixo cobre parte da página: fora do caminho dos cliques.
  await page.evaluate(() => (document.querySelector('.dock').style.display = 'none'));
}

test('Tempo: calcular monta os 20 compassos, Ctrl+Z desfaz o compasso apagado e concluir libera as Cifras', async ({ page }) => {
  await openDraft(page, [song()]);
  await calculate(page);
  const saved = await draft(page);
  expect(saved.songs[0].timing.timeSignature).toBe('2/4');
  // O metrônomo liga sozinho depois do cálculo e a escolha fica ao recarregar (ligado e desligado).
  const metro = page.locator('#p-metro');
  const reload = async () => {
    await page.reload();
    await expandSong(page);
    await page.evaluate(() => (document.querySelector('.dock').style.display = 'none'));
  };
  await expect(metro).toHaveAttribute('aria-pressed', 'true');
  await reload();
  await expect(metro).toHaveAttribute('aria-pressed', 'true');
  await metro.dispatchEvent('click');
  await expect(metro).toHaveAttribute('aria-pressed', 'false');
  await reload();
  await expect(metro).toHaveAttribute('aria-pressed', 'false');
  // Apagar o primeiro compasso (o Delete só apaga nas pontas) muda os tempos; Ctrl+Z volta ao que o modelo ouviu.
  const before = JSON.stringify(saved.songs[0].timing.beats);
  await page.locator('#grid-area .cell[data-index="0"]').click();
  await page.keyboard.press('Delete');
  await expect.poll(async () => JSON.stringify((await draft(page)).songs[0].timing.beats)).not.toBe(before);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => JSON.stringify((await draft(page)).songs[0].timing.beats)).toBe(before);
  // O ⏮ volta ao começo do primeiro compasso (não ao começo do trecho, antes dele).
  await page.locator('#grid-area .cell[data-index="5"]').click();
  await page.keyboard.press('Escape');
  // (O player fica escondido neste teste: o clique vai direto ao botão.)
  await page.locator('#p-start').dispatchEvent('click');
  await expect(page.locator('#p-where')).toContainText('compasso 1');
  // A visão geral (em cima, como nas Cifras): um clique leva a agulha ao compasso, sem selecionar.
  await page.locator('.tgrid__overview .cby-ov__m[data-from="7"]').click();
  await expect(page.locator('#p-where')).toContainText('compasso 8');
  await expect(page.locator('#grid-area .cell.msel')).toHaveCount(0);
  // Leitura, como nas Cifras: o clique num compasso só leva a agulha; as barras de editar saem.
  await page.click('#tempo-grid .switcher [data-value="reading"]');
  await expect(page.locator('#t-reading-hint')).toBeVisible();
  await page.locator('#grid-area .cell[data-index="2"]').click();
  await expect(page.locator('#p-where')).toContainText('compasso 3');
  await expect(page.locator('#grid-area .cell.msel')).toHaveCount(0);
  await expect(page.locator('#sel-bar')).toBeHidden();
  await expect(page.locator('#toolbar')).toBeHidden();
  await page.click('#tempo-grid .switcher [data-value="edit"]');
  await expect(page.locator('#toolbar')).toBeVisible();
  // O widget da seleção: o ♩ no cabeçalho; com vários compassos, o Aplicar grava em todos; a lixeira só
  // na ponta da música; o + compasso no fim só com o último selecionado.
  await page.locator('#grid-area .cell[data-index="2"]').click();
  await expect(page.locator('#sel-apply')).toBeHidden();
  await page.locator('#grid-area .cell[data-index="3"]').click({ modifiers: ['Shift'] });
  await page.fill('#sel-bpm', '60');
  await page.click('#sel-apply');
  await expect(page.locator('#grid-area .cell[data-index="3"] .cell__bpm')).toHaveText('♩60');
  await expect(page.locator('#sel-bar .selhead__actions [aria-label^="Só no começo"]')).toBeDisabled();
  await expect(page.locator('#sel-add-end')).toBeHidden();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  // A seleção: clique escolhe, Shift+clique e arrastar estendem, as setas andam (Shift estende).
  const sel = page.locator('#sel-title');
  await page.locator('#grid-area .cell[data-index="3"]').click();
  await expect(sel).toHaveText('Compasso 4');
  await page.locator('#grid-area .cell[data-index="6"]').click({ modifiers: ['Shift'] });
  await expect(sel).toHaveText('Compassos 4 a 7');
  await expect(page.locator('#grid-area .cell.msel')).toHaveCount(4);
  const cell = async (i) => {
    const box = await page.locator(`#grid-area .cell[data-index="${i}"]`).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  await page.mouse.move(...(await cell(1)));
  await page.mouse.down();
  await page.mouse.move(...(await cell(4)), { steps: 6 });
  await page.mouse.up();
  await expect(sel).toHaveText('Compassos 2 a 5');
  await page.keyboard.press('ArrowRight');
  await expect(sel).toHaveText('Compasso 6');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(sel).toHaveText('Compassos 6 a 7');
  await page.keyboard.press('Escape');
  await expect(page.locator('#sel-bar')).toBeHidden();
  // Selecionar um compasso e digitar um número abre o andamento dele com o número.
  await page.locator('#grid-area .cell[data-index="3"]').click();
  await page.keyboard.type('6');
  await expect(page.locator('.cell-edit__input')).toHaveValue('6');
  await page.keyboard.press('Escape');
  await page.click('#conclude');
  await expect.poll(async () => (await draft(page)).songs[0].completed).toContain('tempo');
  await expect(page.locator('.steps-bar [aria-label="Cifras"]')).toBeEnabled();
});

test('Cifras: a linear e a grade editam o mesmo compasso; a Leitura junta o A repetido e é só de ler', async ({ page }) => {
  await withTempoAndCifra(page);
  await step(page, 'Cifras');
  // A Leitura: a grade com a forma escrita, o A da 2ª vez junto com o da 1ª ("como o A acima").
  await page.click('#c-mode [data-value="reading"]');
  await expect(page.locator('#c-mode [data-value="reading"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#c-mode [data-value="edit"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#c-reading-hint')).toContainText('só de ler');
  await expect(page.locator('#c-reading .cby-row').filter({ hasText: 'como o A acima' })).toHaveCount(1);
  // Só de ler: o clique leva a agulha sem selecionar (nem na grade, nem na linear, que continua à vista), e o duplo clique não abre campo.
  await expect(page.locator('#chord-strip')).toBeVisible();
  const formCell = page.locator('#c-reading .cby-cell[data-measures]').nth(2);
  await formCell.click();
  await expect(page.locator('#p-where')).toContainText('compasso 3');
  await page.locator('#chord-strip .cby-m[data-index="3"]').click();
  await expect(page.locator('#p-where')).toContainText('compasso 4');
  await page.waitForTimeout(400);
  await expect(page.locator('#c-area .msel')).toHaveCount(0);
  await formCell.dblclick();
  await expect(page.locator('#c-area input.mfield, #c-reading input')).toHaveCount(0);
  await page.click('#c-mode [data-value="edit"]');
  // Clicar na grade seleciona o compasso também na linear.
  const cell = page.locator('#c-grid .cby-cell[data-measures="1"]');
  await cell.click();
  await expect(page.locator('#chord-strip .cby-m[data-index="1"]')).toHaveAttribute('aria-pressed', 'true');
  // Escrever na grade muda só aquele compasso (o 7, a mesma passagem no A repetido, fica).
  await cell.dblclick();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('E7 A7');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await draft(page)).songs[0].cifra.chords.filter((c) => [1, 6].includes(c.measure)).map((c) => `${c.measure + 1}:${c.name}`).join(' '))
    .toBe('2:E7 2:A7 7:A7 7:A7/C#');
  // Na linear, o duplo clique no 2º tempo do compasso 4 (Gm A7) põe o cursor no A7; Tab grava e abre o 5.
  await page.locator('#chord-strip .cby-m[data-index="3"] .cby-m__slot[data-beat="1"]').dblclick();
  const field = page.locator('#chord-strip .mfield');
  await expect(field).toBeFocused();
  expect(await field.evaluate((input) => input.value.slice(input.selectionStart, input.selectionEnd))).toBe('A7');
  await page.keyboard.type('C7');
  await page.keyboard.press('Tab');
  await expect(page.locator('#chord-strip .mfield')).toHaveAttribute('aria-label', 'Acordes do compasso 5');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await draft(page)).songs[0].cifra.chords.filter((c) => c.measure === 3).map((c) => c.name).join(' ')).toBe('Gm C7');
  // Arrastar na grade seleciona, também de uma linha para a outra (do compasso 4 ao 7), e a linear acompanha.
  const center = async (measure) => {
    const box = await page.locator(`#c-grid .cby-cell[data-measures="${measure}"]`).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  // O teclado fica preso embaixo da tela: a grade sobe para o topo, à vista inteira.
  await page.locator('#c-grid').evaluate((grid) => window.scrollTo(0, grid.getBoundingClientRect().top + window.scrollY - 60));
  await page.mouse.move(...(await center(3)));
  await page.mouse.down();
  await page.mouse.move(...(await center(5)), { steps: 4 });
  await page.mouse.move(...(await center(6)), { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#c-sel-title')).toHaveText('Compassos 4 a 7');
  await expect(page.locator('#chord-strip .cby-m[data-index="6"]')).toHaveAttribute('aria-pressed', 'true');
  // O clique direito abre as mesmas ações da linear; o rótulo da parte escolhe a parte.
  await page.locator('#c-grid .cby-cell[data-measures="12"]').click({ button: 'right' });
  await expect(page.locator('#c-sel-title')).toHaveText('Compasso 13');
  await expect(page.locator('.cmenu')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#c-grid .cby-row__label .cby-part-tag', { hasText: /^B$/ }).click();
  // Escolher a parte seleciona os compassos dela, e o teclado traz Remover a parte e o mover do começo.
  await expect(page.locator('#c-grid .cby-part-tag--picked')).toHaveText('B');
  await expect(page.locator('#c-sel-title')).toHaveText('Compassos 11 a 15');
  await expect(page.locator('.chordpad__key', { hasText: 'Remover a parte' })).toBeEnabled();
  // Com tudo preenchido, só dá para mover levando as seguintes junto.
  await page.locator('.chordpad__key', { hasText: 'levar as seguintes' }).click();
  await expect(page.locator('.chordpad__key', { hasText: 'levar as seguintes' })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.chordpad__key', { hasText: /^›$/ }).click();
  await expect.poll(async () => (await draft(page)).songs[0].cifra.parts.find((p) => p.label === 'B').startMeasure).toBe(11);
  await expect(page.locator('#c-sel-title')).toHaveText('Compassos 12 a 16');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await draft(page)).songs[0].cifra.parts.find((p) => p.label === 'B').startMeasure).toBe(10);
  // Selecionar à mão os compassos de uma parte também traz as teclas dela; um a mais, não.
  await page.locator('#c-grid .cby-cell[data-measures="10"]').click();
  await page.locator('#c-grid .cby-cell[data-measures="14"]').click({ modifiers: ['Shift'] });
  await expect(page.locator('.chordpad__key', { hasText: 'Remover a parte' })).toBeVisible();
  await page.locator('#c-grid .cby-cell[data-measures="15"]').click({ modifiers: ['Shift'] });
  await expect(page.locator('.chordpad__key', { hasText: 'Remover a parte' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // Como numa planilha: selecionar e digitar escreve no compasso, no lugar do que havia.
  await page.locator('#c-grid .cby-cell[data-measures="8"]').click();
  await page.keyboard.type('G7');
  await expect(page.locator('.mfield')).toHaveValue('G7');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await draft(page)).songs[0].cifra.chords.filter((c) => c.measure === 8).map((c) => c.name).join(' ')).toBe('G7');
  // As setas andam: → vai ao 10; na grade, ↓ vai à linha de baixo (o 15, na mesma coluna).
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#c-sel-title')).toHaveText('Compasso 10');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#c-sel-title')).toHaveText('Compasso 15');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(page.locator('#c-sel-title')).toHaveText('Compassos 14 a 15');
  // Com um compasso selecionado, o teclado de símbolos fica à vista: uma tecla já começa a escrever.
  await page.locator('#c-grid .cby-cell[data-measures="19"]').click();
  await expect(page.locator('.chordpad')).toBeVisible();
  // O alfinete solta o teclado (volta ao lugar dele na página) e prende de novo; a escolha fica guardada.
  await expect(page.locator('.chordpad')).toHaveClass(/chordpad--pinned/);
  await page.locator('.chordpad__pin').click();
  await expect(page.locator('.chordpad')).not.toHaveClass(/chordpad--pinned/);
  expect(await page.evaluate(() => localStorage.getItem('chorobook-editor:pad-pinned'))).toBe('false');
  await page.locator('.chordpad__pin').click();
  await expect(page.locator('.chordpad')).toHaveClass(/chordpad--pinned/);
  // Tocando, o compasso de agora fica laranja mesmo selecionado, na linear e na grade (a seleção não o cobre).
  const lit = await page.evaluate(() => {
    const strip = document.querySelector('#chord-strip .cby-m[data-index="19"]');
    const cell = document.querySelector('#c-grid .cby-cell[data-measures="19"]');
    strip.classList.add('cby-m--current');
    cell.classList.add('cby-cell--current');
    const colors = [strip, cell].map((node) => getComputedStyle(node).backgroundColor);
    strip.classList.remove('cby-m--current');
    cell.classList.remove('cby-cell--current');
    return colors;
  });
  expect(lit[0]).toBe(lit[1]);
  expect(lit[0]).not.toContain('0.22');
  // Uma qualidade sem nota não é acorde: o campo fica vermelho e, gravado, o compasso também (linear, grade e visão geral).
  await page.locator('#c-grid .cby-cell[data-measures="17"]').dblclick();
  await page.locator('.mfield').fill('m7');
  await expect(page.locator('.mfield')).toHaveClass(/mfield--bad/);
  await page.keyboard.press('Enter');
  await expect(page.locator('#c-grid .cby-cell[data-measures="17"]')).toHaveClass(/cell-bad/);
  await expect(page.locator('#chord-strip .cby-m[data-index="17"]')).toHaveClass(/cell-bad/);
  // Na visão geral, a barrinha dele fica vermelha.
  await expect(page.locator('#c-area .cby-ov__m[data-tone="bad"]')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(page.locator('#c-grid .cby-cell[data-measures="17"]')).not.toHaveClass(/cell-bad/);
  await expect(page.locator('#c-area .cby-ov__m[data-tone="bad"]')).toHaveCount(0);
  // Com vários compassos selecionados, o teclado só deixa o que vale para todos: as teclas de escrever
  // (e a ajuda delas) se recolhem.
  await page.locator('#c-grid .cby-cell[data-measures="16"]').click();
  await page.locator('#c-grid .cby-cell[data-measures="18"]').click({ modifiers: ['Shift'] });
  await expect(page.locator('.chordpad__key', { hasText: /^Cc$/ })).toBeHidden();
  await expect(page.locator('#chord-help')).toBeHidden();
  await expect(page.locator('.chordpad__key', { hasText: /\d\. casa/ })).toBeEnabled();
  await page.locator('#c-grid .cby-cell[data-measures="19"]').click();
  // As qualidades e as alterações só valem depois de uma nota: sem o campo aberto, ficam apagadas.
  await expect(page.locator('.chordpad__key', { hasText: 'sus4' })).toBeDisabled();
  await page.locator('.chordpad__key', { hasText: /^Gg$/ }).click();
  await expect(page.locator('.chordpad__key', { hasText: 'sus4' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('.chordpad__key', { hasText: 'sus4' })).toBeDisabled();
  await page.locator('.chordpad__key', { hasText: 'N.C.' }).click();
  await expect(page.locator('.mfield')).toHaveValue('N.C.');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await draft(page)).songs[0].cifra.chords.filter((c) => c.measure === 19).map((c) => c.name).join(' ')).toBe('N.C.');
  // As ações da seleção ficam no próprio teclado: a casa e a parte (desfeitas em seguida).
  await expect(page.locator('#c-sel-title')).toHaveText('Compasso 20');
  await page.locator('.chordpad__key', { hasText: '1. casa' }).click();
  await expect.poll(async () => (await draft(page)).songs[0].cifra.endings.some((e) => e.measure === 19 && e.number === 1)).toBe(true);
  await expect(page.locator('.chordpad__key', { hasText: '1. casa' })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.chordpad__key', { hasText: 'Marcar parte' }).click();
  await page.locator('.cmenu__item', { hasText: /^C$/ }).click();
  await expect.poll(async () => (await draft(page)).songs[0].cifra.parts.some((p) => p.label === 'C' && p.startMeasure === 19)).toBe(true);
  await expect(page.locator('.chordpad')).toBeHidden();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await draft(page)).songs[0].cifra.endings.length).toBe(0);
  // Outra parte: escrever o nome na própria lista e dar Enter.
  await page.locator('#c-grid .cby-cell[data-measures="19"]').click();
  await page.locator('.chordpad__key', { hasText: 'Marcar parte' }).click();
  await page.locator('.cmenu__field').fill('Ponte');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await draft(page)).songs[0].cifra.parts.some((p) => p.label === 'Ponte' && p.startMeasure === 19)).toBe(true);
  await page.keyboard.press('Control+z');
  // A barra de escrever (como a de fórmulas do Excel): mostra o compasso; escrever ali e dar Enter grava,
  // e o teclado de símbolos escreve nela.
  await page.locator('#c-grid .cby-cell[data-measures="16"]').click();
  const bar = page.locator('#c-sel-text');
  await expect(bar).toHaveValue('A7 A7/C#');
  await bar.fill('');
  await page.locator('.chordpad__key', { hasText: /^Ee$/ }).click();
  await page.locator('.chordpad__key', { hasText: /^m7$/ }).click();
  await expect(bar).toHaveValue('Em7');
  await bar.press('Enter');
  await expect.poll(async () => (await draft(page)).songs[0].cifra.chords.filter((c) => c.measure === 16).map((c) => c.name).join(' ')).toBe('Em7');
  await page.keyboard.press('Control+z');
  await page.locator('#c-grid .cby-cell[data-measures="19"]').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.chordpad')).toBeHidden();
  // O olho esconde a grade, e a linear (a última à vista) não se esconde.
  await page.click('#c-view [data-view="grid"]');
  await expect(page.locator('#c-grid')).toBeHidden();
  await expect(page.locator('#c-view [data-view="played"]')).toHaveAttribute('aria-disabled', 'true');
  await page.locator('#c-view [data-view="played"]').click({ force: true });
  await expect(page.locator('#chord-strip')).toBeVisible();
  await page.click('#c-view [data-view="grid"]');
});

test('Cifras: brk escreve o breque (a pausa certa pela duração), % repete o compasso e o arquivo leva o breque em marks', async ({ page }) => {
  await withTempoAndCifra(page);
  await step(page, 'Cifras');
  const edit = async (measure, text) => {
    await page.locator(`#c-grid .cby-cell[data-measures="${measure}"]`).dblclick();
    await page.keyboard.press('Control+a');
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
  };
  // Na grade: o compasso 11 com o breque no tempo 2; o 12 igual ao 11.
  await edit(10, 'F brk');
  await edit(11, '%');
  await expect.poll(async () => (await draft(page)).songs[0].cifra.chords.filter((c) => [10, 11].includes(c.measure)).map((c) => `${c.measure + 1}:${c.beat}:${c.name}`).join(' ')).toBe('11:0:F 11:1:breque 12:0:F 12:1:breque');
  // A grade mostra o 12, igual ao 11, como %: a pausa aparece uma vez, a de semínima (1 tempo em 2/4).
  const grid = page.locator('#c-grid');
  await expect(grid.locator('[data-measures="10"] .cby-chord--rest')).toHaveText('𝄽');
  await expect(grid.locator('[data-measures="11"]')).toContainText('%');
  // No arquivo, o breque sai dos acordes e vira marca.
  await page.click('#c-conclude');
  await expect.poll(async () => (await draft(page)).songs[0].completed).toContain('chart');
  await step(page, 'Revisão');
  for (const [id, value] of [['#r-artist', 'Regional de teste'], ['#r-key', 'Dm'], ['#r-transcriber', 'Pessoa de teste']]) {
    await page.fill(id, value);
    await page.locator(id).dispatchEvent('change');
  }
  await page.click('#r-conclude');
  await page.click('#send');
  await page.check('#s-agree');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#s-download')]);
  const [chart] = parseChart(JSON.parse(await readFile(await download.path(), 'utf8'))).songs;
  expect(chart.chords.some((c) => c.name === 'breque')).toBe(false);
  expect(chart.marks).toEqual([
    { measure: 10, beat: 1, type: 'breque', beats: 1 },
    { measure: 11, beat: 1, type: 'breque', beats: 1 },
  ]);
});

test('Revisão: preencher os dados, concluir e baixar um arquivo que o formato do acervo aceita', async ({ page }) => {
  await withTempoAndCifra(page, { completed: ['tempo', 'chart'] });
  await step(page, 'Revisão');
  await expect(page.locator('#r-hint')).toContainText('Falta preencher');
  for (const [id, value] of [['#r-artist', 'Regional de teste'], ['#r-key', 'Dm'], ['#r-transcriber', 'Pessoa de teste']]) {
    await page.fill(id, value);
    await page.locator(id).dispatchEvent('change');
  }
  await expect(page.locator('#r-hint')).not.toContainText('Falta preencher');
  await page.click('#r-conclude');
  await expect.poll(async () => (await draft(page)).songs[0].completed).toContain('review');
  await expect(page.locator('#send')).toBeEnabled();
  await page.click('#send');
  await page.check('#s-agree');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#s-download')]);
  const chart = parseChart(JSON.parse(await readFile(await download.path(), 'utf8')));
  expect(chart.videoId).toBe('kwuAtgst76A');
  expect(chart.songs[0]).toMatchObject({ key: 'Dm', performers: [{ name: 'Regional de teste' }] });
});
