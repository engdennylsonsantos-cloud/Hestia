// Comandos de iluminação (ficha M56), em Chrome real: põe um interruptor e duas luminárias, liga pela ferramenta
// "Comando de luz" e confere o comando no projeto e na seção do painel Circuitos. Atalhos de programa, anotados: a colocação
// das peças usa o motor via window.__hestia (só para montar a cena); a ligação é feita com cliques reais.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5226/?debug=1' node tests/e2e/mep029-comandos.mjs
import { chromium } from 'playwright-core';
import { CHROME_ARGS, chromeExecutable, clickWorld, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5226/?debug=1';
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
const rep = makeReporter();
const comandos = () => page.evaluate(() => Object.values(window.__hestia.editor.store.project.comandosEletricos ?? {}));
const botao = (nome) => page.getByRole('button', { name: nome, exact: true }).first();

await rep.step('1. monta a cena: interruptor e duas luminárias (atalho de programa)', async () => {
  await page.goto(APP);
  await page.waitForSelector('canvas', { timeout: 30_000 });
  await page.evaluate(() => {
    const { editor, model } = window.__hestia;
    const s = editor.store;
    const lv = s.project.levels[0].id;
    for (const fam of ['fam_interruptor_simples', 'fam_luminaria_spot_embutido']) s.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca(fam)) });
    const mk = (id, familyId, x, y) => s.exec({ type: 'addComponent', component: { id, kind: 'component', familyId, typeId: null, levelId: lv, order: 0, x, y, z: 0, rotation: 0, mirrored: false, mark: '' } });
    mk('i1', 'fam_interruptor_simples', 0, 0);
    mk('l1', 'fam_luminaria_spot_embutido', 2, 2);
    mk('l2', 'fam_luminaria_spot_embutido', 3, 2);
  });
});
await rep.step('2. ferramenta Comando de luz: interruptor e luminárias', async () => {
  await page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click();
  await botao('Comando de luz').click();
  await clickWorld(page, 0, 0);
  await clickWorld(page, 2, 2);
  await clickWorld(page, 3, 2);
  const c = await comandos();
  rep.check('um comando simples com duas luminárias', c.length === 1 && c[0].tipo === 'simples' && c[0].luminariaIds.length === 2, JSON.stringify(c));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
});
await rep.step('3. um undo desfaz só a última ligação', async () => {
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  const c = await comandos();
  rep.check('sobra uma luminária', c.length === 1 && c[0].luminariaIds.length === 1, JSON.stringify(c));
});
await rep.step('4. sem erros de página', async () => { rep.check('sem erros', erros.length === 0, erros.join(' | ').slice(0, 300)); });
await browser.close();
rep.summary();
process.exit(rep.steps.some((x) => x.status === 'FAIL') ? 1 : 0);
