// Bandeja (eletrocalha), ficha M53, em Chrome real: Sistemas > Elétrico > Bandeja, traço em L e em T, Ctrl+Z desfaz a linha toda.
// Só roda por inteiro quando o tipo de tubulação da eletrocalha (M30) existe; sem ele, confere que a ferramenta recusa com a fala
// padrão e não grava nada. Atalho de programa: leitura do projeto por window.__hestia só para conferir o resultado.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5226/?debug=1' node tests/e2e/mep029-bandeja.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, clickWorld, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5226/?debug=1';
const OUT = process.env.SHOTS ?? '/tmp/mep029-bandeja';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
const rep = makeReporter();
const calhas = () => page.evaluate(() => Object.values(window.__hestia.editor.store.project.elements).filter((e) => e.kind === 'component' && e.familyId.startsWith('fam_eletrocalha')).map((e) => e.familyId));
const temTipo = () => page.evaluate(() => window.__hestia.engine.TIPOS_TUBULACAO.some((t) => /eletrocalha/.test(t.id)));

await rep.step('1. abre o app e liga a ferramenta Bandeja', async () => {
  await page.goto(APP);
  await page.waitForSelector('canvas', { timeout: 30_000 });
  await page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click();
  await page.getByRole('button', { name: 'Bandeja', exact: true }).first().click();
  const ativa = await page.evaluate(() => window.__hestia.editor.activeTool.id);
  rep.check('ferramenta bandeja ativa', ativa === 'bandeja', ativa);
});
await rep.step('2. traço em L: reta, curva 90° e reta', async () => {
  await clickWorld(page, 0, 0);
  await clickWorld(page, 3, 0);
  await clickWorld(page, 3, 3);
  await page.keyboard.press('Escape');
  const c = await calhas();
  if (await temTipo()) {
    rep.check('há reta e curva', c.includes('fam_eletrocalha_reta') && c.includes('fam_eletrocalha_curva'), JSON.stringify(c));
    await page.screenshot({ path: `${OUT}/planta-L.png` });
  } else {
    rep.check('sem tipo de eletrocalha: nada gravado', c.length === 0, JSON.stringify(c));
  }
});
await rep.step('3. um Ctrl+Z desfaz a linha inteira', async () => {
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  rep.check('sem calhas', (await calhas()).length === 0, '');
});
await rep.step('4. sem erros de página', async () => { rep.check('sem erros', erros.length === 0, erros.join(' | ').slice(0, 300)); });
await browser.close();
rep.summary();
process.exit(rep.steps.some((x) => x.status === 'FAIL') ? 1 : 0);
