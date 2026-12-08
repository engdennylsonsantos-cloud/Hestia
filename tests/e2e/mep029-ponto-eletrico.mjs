// Ponto elétrico na parede dentro de caixa (ficha M51), em Chrome real. Desenha uma parede, escolhe "Ponto elétrico" no painel
// Elétrico, clica na parede e confere caixa + tomada; Ctrl cria caixa nova; um undo desfaz. Atalho de programa: leitura do projeto
// por window.__hestia só para conferir o resultado.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5226/?debug=1' node tests/e2e/mep029-ponto-eletrico.mjs
import { chromium } from 'playwright-core';
import { CHROME_ARGS, chromeExecutable, clickWorld, makeReporter, pressTool } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5226/?debug=1';
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
const rep = makeReporter();
const comps = () => page.evaluate(() => Object.values(window.__hestia.editor.store.project.elements).filter((e) => e.kind === 'component').map((e) => ({ id: e.id, f: e.familyId, z: e.z, caixa: e.caixaId ?? null })));
const aba = async (nome) => { await page.locator('.ribbon-tabs .rtab:visible', { hasText: new RegExp(`^${nome}$`) }).first().click(); await page.waitForTimeout(150); };

await rep.step('1. abre o app e desenha uma parede de 4 m', async () => {
  await page.goto(APP);
  await page.waitForSelector('canvas', { timeout: 30_000 });
  await pressTool(page, 'w');
  await clickWorld(page, 0, 0);
  await clickWorld(page, 4, 0);
  await page.keyboard.press('Escape');
});
await rep.step('2. Sistemas > Elétrico > Ponto elétrico (Tomada) e clique na parede', async () => {
  await aba('Sistemas');
  await page.getByRole('button', { name: 'Tomada', exact: true }).first().click();
  await clickWorld(page, 2, 0.05);
  await page.waitForTimeout(250);
  const c = await comps();
  rep.check('uma tomada e uma caixa', c.filter((x) => x.f === 'fam_tomada_2p_t').length === 1 && c.filter((x) => x.f.startsWith('fam_caixa')).length === 1, JSON.stringify(c.map((x) => x.f)));
  rep.check('tomada aponta para a caixa', c.some((x) => x.f === 'fam_tomada_2p_t' && x.caixa), '');
});
await rep.step('3. Ctrl + clique: caixa nova, mesmo perto', async () => {
  await page.getByRole('button', { name: 'Tomada', exact: true }).first().click();
  await page.keyboard.down('Control');
  await clickWorld(page, 2.03, 0.05);
  await page.keyboard.up('Control');
  await page.waitForTimeout(250);
  rep.check('duas caixas', (await comps()).filter((x) => x.f.startsWith('fam_caixa')).length === 2, '');
});
await rep.step('4. um Ctrl+Z desfaz o último ponto inteiro (caixa e tomada)', async () => {
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  const c = await comps();
  rep.check('uma caixa e uma tomada', c.filter((x) => x.f.startsWith('fam_caixa')).length === 1 && c.filter((x) => x.f === 'fam_tomada_2p_t').length === 1, '');
});
await rep.step('5. sem erros de página', async () => { rep.check('sem erros', erros.length === 0, erros.join(' | ').slice(0, 300)); });
await browser.close();
rep.summary();
process.exit(rep.steps.some((x) => x.status === 'FAIL') ? 1 : 0);
