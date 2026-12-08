// Barra "Próximo passo" (ficha M62), em Chrome real: percorre uma casa seguindo só a barra (hidrossanitário e depois elétrico), confere o
// texto de cada passo, "Ignorar" (a próxima sugestão aparece e a escolha sobrevive a salvar e recarregar o objeto do projeto), "Ocultar
// guia" e o botão Próximo passo da aba Sistemas. Depende só do que já existe na base; passos de fichas ausentes aparecem como "sem botão".
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5218/?debug=1' node tests/e2e/mep029-proximo-passo.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5218/?debug=1';
const OUT = process.env.SHOTS ?? 'test-results/mep029-proximo-passo';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
const erros = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404|Failed to load resource/.test(m.text())) erros.push(m.text()); });
page.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
const rep = makeReporter();
const barra = async () => { await page.waitForTimeout(900); return (await page.locator('.pp-barra').count()) === 0 ? '' : (await page.locator('.pp-barra .pp-texto').innerText()).replace(/\s+/g, ' '); };
const disciplina = (d) => page.evaluate((x) => window.__hestia.useUi.setState({ minhaDisciplina: x }), d);

try {
  await rep.step('1. projeto novo: sem paredes, o guia pede as paredes (em qualquer disciplina)', async () => {
    await page.goto(APP);
    await page.waitForFunction(() => window.__hestia, null, { timeout: 180_000 });
    await page.getByRole('button', { name: /Novo projeto/ }).first().click();
    await page.waitForSelector('.canvas-wrap canvas', { timeout: 180_000 });
    await disciplina('hidrossanitario');
    const txt = await barra();
    rep.check('Desenhe as paredes primeiro', /Desenhe as paredes primeiro/.test(txt), txt);
    await page.screenshot({ path: `${OUT}/01-paredes.png` });
  });
  await rep.step('2. com paredes e ambiente (hidrossanitário): Coloque os aparelhos sanitários', async () => {
    await page.evaluate(() => {
      const { model, editor, useUi } = window.__hestia;
      const nivel = useUi.getState().levelId;
      const anel = [[0, 0], [0, 3], [3, 3], [3, 0]];
      anel.forEach(([x, y], i) => { const [bx, by] = anel[(i + 1) % 4]; editor.store.exec({ type: 'addWall', wall: model.makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: nivel, a: { x, y }, b: { x: bx, y: by }, locationLine: 'finishInterior' }) }); });
      editor.store.exec({ type: 'addRoom', room: model.makeRoom({ id: 'r1', levelId: nivel, name: 'Banheiro', number: '1', point: { x: 1.5, y: 1.5 } }) });
    });
    const txt = await barra();
    rep.check('Coloque os aparelhos sanitários', /Coloque os aparelhos sanitários/.test(txt), txt);
    await page.screenshot({ path: `${OUT}/02-aparelhos.png` });
  });
  await rep.step('3. colocar o vaso: o passo seguinte pede ligar as portas', async () => {
    await page.evaluate(() => {
      const { model, editor, useUi } = window.__hestia;
      editor.store.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca('fam_vaso_sanitario')) });
      editor.store.exec({ type: 'addComponent', component: { id: 'v1', kind: 'component', familyId: 'fam_vaso_sanitario', typeId: null, levelId: useUi.getState().levelId, x: 1.5, y: 1.2, z: 0, rotation: 0, mirrored: false, mark: 'V1' } });
    });
    const txt = await barra();
    rep.check('Ligue as portas dos aparelhos', /Ligue as portas dos aparelhos/.test(txt), txt);
  });
  await rep.step('4. Ignorar: a próxima sugestão aparece e a escolha fica no projeto', async () => {
    await page.locator('.pp-barra').getByRole('button', { name: 'Ignorar', exact: true }).click();
    const txt = await barra();
    rep.check('a sugestão mudou', !/Ligue as portas/.test(txt) && txt !== '', txt);
    const ig = await page.evaluate(() => window.__hestia.editor.project.proximoPassoIgnorados ?? []);
    rep.check('chave gravada em proximoPassoIgnorados', ig.includes('hidro.portas_abertas'), JSON.stringify(ig));
    await page.evaluate(() => window.__hestia.editor.store.undo());
    const volta = await barra();
    rep.check('Ctrl+Z traz a sugestão de volta', /Ligue as portas/.test(volta), volta);
  });
  await rep.step('5. disciplina Elétrico: pede os pontos, sem dizer onde', async () => {
    await disciplina('eletrico');
    const txt = await barra();
    rep.check('Coloque os pontos elétricos', /Coloque os pontos elétricos/.test(txt), txt);
    rep.check('sem posição no texto', !/\d/.test(txt.replace(/\(.*?\)/g, '')), txt);
    await page.screenshot({ path: `${OUT}/03-eletrico.png` });
  });
  await rep.step('6. Ocultar guia e mostrar de novo pelo botão da aba Sistemas', async () => {
    await page.locator('.pp-barra').getByRole('button', { name: 'Ocultar guia', exact: true }).click();
    rep.check('a barra some', (await page.locator('.pp-barra').count()) === 0, '');
    await page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click();
    await page.getByRole('button', { name: 'Próximo passo', exact: true }).first().click();
    const txt = await barra();
    rep.check('a barra volta', txt !== '', txt);
    rep.check('sem erro de console', erros.length === 0, erros.slice(0, 3).join(' | ').slice(0, 200));
  });
} finally {
  await browser.close();
}
rep.summary();
process.exit(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
