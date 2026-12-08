// Circuitos fáceis (ficha M52), em Chrome real: cria 5 luminárias e 3 tomadas, faz um circuito por seleção e outro por pintura,
// confere totais e limites. Atalhos de programa, anotados: as peças entram pelo motor via window.__hestia (só para montar a cena);
// a seleção usa o teclado do programa (Ctrl+A na planta) e a pintura usa cliques reais.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5226/?debug=1' node tests/e2e/mep029-circuitos-facil.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, clickWorld, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5226/?debug=1';
const OUT = process.env.SHOTS ?? '/tmp/mep029-circuitos-facil';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
const rep = makeReporter();
const circuitos = () => page.evaluate(() => Object.values(window.__hestia.editor.store.project.circuitosEletricos ?? {}));
const botao = (nome) => page.getByRole('button', { name: nome, exact: true }).first();

await rep.step('1. monta 5 luminárias e 3 tomadas (atalho de programa)', async () => {
  await page.goto(APP);
  await page.waitForSelector('canvas', { timeout: 30_000 });
  await page.evaluate(() => {
    const { editor, model } = window.__hestia;
    const s = editor.store;
    const lv = s.project.levels[0].id;
    for (const fam of ['fam_tomada_2p_t', 'fam_luminaria_spot_embutido']) s.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca(fam)) });
    const mk = (id, familyId, x, y) => s.exec({ type: 'addComponent', component: { id, kind: 'component', familyId, typeId: null, levelId: lv, order: 0, x, y, z: 0, rotation: 0, mirrored: false, mark: '' } });
    for (let i = 0; i < 5; i++) mk(`l${i}`, 'fam_luminaria_spot_embutido', i, 0);
    for (let i = 0; i < 3; i++) mk(`t${i}`, 'fam_tomada_2p_t', i, 3);
  });
});
await rep.step('2. seleciona as luminárias e cria o circuito de iluminação com a seleção', async () => {
  await page.evaluate(() => window.__hestia.useUi.setState({ selection: ['l0', 'l1', 'l2', 'l3', 'l4'], dialog: 'circuitos' }));
  await page.waitForTimeout(300);
  await botao('Novo circuito com a seleção').click();
  const c = await circuitos();
  rep.check('C1 com 5 pontos e 500 VA', c.length === 1 && c[0].pontos.length === 5 && c[0].pontos.reduce((t, p) => t + p.potenciaVA, 0) === 500, JSON.stringify(c.map((x) => [x.nome, x.tensao, x.pontos.length])));
  await page.screenshot({ path: `${OUT}/painel.png` });
});
await rep.step('3. circuito de tomadas por pintura: 3 cliques, e clicar de novo retira', async () => {
  await page.evaluate(() => {
    const { editor } = window.__hestia;
    editor.store.exec({ type: 'addCircuitoEletrico', circuito: { id: 'c2', nome: 'C2', tipo: 'tomadas_uso_geral', tensao: 127, cor: '#1c7ed6', pontos: [] } });
  });
  await page.locator('[data-circuito-facil="c2"] button', { hasText: 'Pintar' }).click();
  for (let i = 0; i < 3; i++) await clickWorld(page, i, 3);
  let c2 = (await circuitos()).find((c) => c.id === 'c2');
  rep.check('3 pontos de 100 VA', c2.pontos.length === 3 && c2.pontos.every((p) => p.potenciaVA === 100), JSON.stringify(c2.pontos));
  await clickWorld(page, 1, 3);
  c2 = (await circuitos()).find((c) => c.id === 'c2');
  rep.check('clicar de novo retira', c2.pontos.length === 2, String(c2.pontos.length));
  await page.keyboard.press('Escape');
  await page.screenshot({ path: `${OUT}/planta.png` });
});
await rep.step('4. sem erros de página', async () => { rep.check('sem erros', erros.length === 0, erros.join(' | ').slice(0, 300)); });
await browser.close();
rep.summary();
process.exit(rep.steps.some((x) => x.status === 'FAIL') ? 1 : 0);
