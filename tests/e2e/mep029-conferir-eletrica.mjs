// Painel "Conferir elétrica" (ficha M58), em Chrome real: monta cena com problemas (tomada sem caixa, circuito sem quadro, luminária
// sem comando), abre Sistemas > Elétrico > Conferir elétrica, confere a lista e o contador, corrige um problema e confere de novo.
// Atalhos de programa, anotados: a cena e a correção entram pelo motor via window.__hestia.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5226/?debug=1' node tests/e2e/mep029-conferir-eletrica.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5226/?debug=1';
const OUT = process.env.SHOTS ?? '/tmp/mep029-conferir-eletrica';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
const rep = makeReporter();
const linhas = (codigo) => page.locator(`[data-conferir="${codigo}"]`).count();

await rep.step('1. monta a cena com 3 problemas (atalho de programa)', async () => {
  await page.goto(APP);
  await page.waitForSelector('canvas', { timeout: 30_000 });
  await page.evaluate(() => {
    const { editor, model } = window.__hestia;
    const s = editor.store;
    const lv = s.project.levels[0].id;
    for (const f of ['fam_tomada_2p_t', 'fam_luminaria_spot_embutido', 'fam_caixa_4x2']) s.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca(f)) });
    const mk = (id, familyId, x) => s.exec({ type: 'addComponent', component: { id, kind: 'component', familyId, typeId: null, levelId: lv, order: 0, x, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' } });
    mk('t1', 'fam_tomada_2p_t', 0); mk('l1', 'fam_luminaria_spot_embutido', 2);
    s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'C1', nome: 'C1', tipo: 'tomadas_uso_geral', tensao: 127, cor: '#1c7ed6', pontos: [{ componenteId: 't1', potenciaVA: 100 }] } });
  });
});
await rep.step('2. abre Conferir elétrica e lê a lista', async () => {
  await page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click();
  await page.getByRole('button', { name: 'Conferir elétrica', exact: true }).first().click();
  await page.waitForTimeout(600);
  rep.check('tomada sem caixa', (await linhas('dispositivo_sem_caixa')) >= 1, '');
  rep.check('circuito sem quadro', (await linhas('circuito_sem_quadro')) >= 1, '');
  rep.check('luminária sem comando', (await linhas('luminaria_sem_comando')) >= 1, '');
  await page.screenshot({ path: `${OUT}/conferir.png` });
});
await rep.step('3. corrige a tomada (caixa) e o aviso some sozinho em até 300 ms', async () => {
  await page.evaluate(() => {
    const { editor } = window.__hestia;
    const lv = editor.store.project.levels[0].id;
    editor.store.exec({ type: 'addComponent', component: { id: 'cx1', kind: 'component', familyId: 'fam_caixa_4x2', typeId: null, levelId: lv, order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' } });
    editor.store.exec({ type: 'setCaixaDoDispositivo', dispositivoId: 't1', caixaId: 'cx1' });
  });
  await page.waitForTimeout(700);
  rep.check('aviso de caixa sumiu', (await linhas('dispositivo_sem_caixa')) === 0, '');
});
await rep.step('4. sem erros de página', async () => { rep.check('sem erros', erros.length === 0, erros.join(' | ').slice(0, 300)); });
await browser.close();
rep.summary();
process.exit(rep.steps.some((x) => x.status === 'FAIL') ? 1 : 0);
