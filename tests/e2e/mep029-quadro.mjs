// Quadro de distribuição fácil (ficha M54), em Chrome real: parede, quadro (menu Ponto elétrico), dois circuitos com a seleção e
// "Ligar todos os circuitos ao quadro". Atalhos de programa, anotados: a parede e as peças entram pelo motor via window.__hestia
// (só para montar a cena); o quadro e a ligação usam cliques reais.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5226/?debug=1' node tests/e2e/mep029-quadro.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, clickWorld, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5226/?debug=1';
const OUT = process.env.SHOTS ?? '/tmp/mep029-quadro';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
const rep = makeReporter();
const botao = (nome) => page.getByRole('button', { name: nome, exact: true }).first();
const elementos = () => page.evaluate(() => Object.values(window.__hestia.editor.store.project.elements).filter((e) => e.kind === 'component').map((e) => ({ id: e.id, f: e.familyId, z: e.z, mark: e.mark })));

await rep.step('1. parede de 6 m e duas caixas com tomada (atalho de programa)', async () => {
  await page.goto(APP);
  await page.waitForSelector('canvas', { timeout: 30_000 });
  await page.evaluate(() => {
    const { editor, model } = window.__hestia;
    const s = editor.store;
    const lv = s.project.levels[0].id;
    s.exec({ type: 'addWall', wall: model.makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: lv, a: { x: 0, y: 0 }, b: { x: 6, y: 0 }, height: 2.8 }) });
    for (const fam of ['fam_caixa_4x4', 'fam_tomada_2p_t']) s.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca(fam)) });
    const mk = (id, familyId, x, extra = {}) => s.exec({ type: 'addComponent', component: { id, kind: 'component', familyId, typeId: null, levelId: lv, order: 0, x, y: 0.1, z: 0.3, rotation: 0, mirrored: false, mark: '', ...extra } });
    mk('cx1', 'fam_caixa_4x4', 3); mk('t1', 'fam_tomada_2p_t', 3, { caixaId: 'cx1' });
    mk('cx2', 'fam_caixa_4x4', 5); mk('t2', 'fam_tomada_2p_t', 5, { caixaId: 'cx2' });
  });
});
await rep.step('2. quadro pelo menu Ponto elétrico: um clique na parede', async () => {
  await page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click();
  await botao('Quadro de distribuição').click();
  await clickWorld(page, 0.8, 0);
  const q = (await elementos()).find((e) => e.f === 'fam_quadro_distribuicao_eletrico');
  rep.check('quadro QD1 a 1250 mm de base (centro 1500)', q && q.mark === 'QD1' && Math.abs(q.z - 1.25) < 0.001, JSON.stringify(q));
});
await rep.step('3. um circuito por tomada e "Ligar todos os circuitos ao quadro"', async () => {
  await page.evaluate(() => {
    const { editor } = window.__hestia;
    const quadro = Object.values(editor.store.project.elements).find((e) => e.familyId === 'fam_quadro_distribuicao_eletrico').id;
    for (const [id, pt] of [['C1', 't1'], ['C2', 't2']]) {
      editor.store.exec({ type: 'addCircuitoEletrico', circuito: { id, nome: id, tipo: 'tomadas_uso_geral', tensao: 127, cor: '#1c7ed6', quadroId: quadro, pontos: [{ componenteId: pt, potenciaVA: 100 }] } });
    }
    window.__hestia.useUi.setState({ dialog: 'circuitos' });
  });
  await page.waitForTimeout(300);
  await botao('Ligar todos os circuitos ao quadro').click();
  await page.waitForTimeout(500);
  const linhas = await page.locator('[data-ligacao]').count();
  rep.check('uma linha de resumo por circuito', linhas === 2, String(linhas));
  const tubos = (await elementos()).filter((e) => /eletroduto|tubo/.test(e.f)).length;
  rep.check('eletrodutos criados', tubos >= 2, String(tubos));
  await page.screenshot({ path: `${OUT}/quadro.png` });
});
await rep.step('4. um Ctrl+Z desfaz a ligação inteira', async () => {
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  const tubos = (await elementos()).filter((e) => /eletroduto|tubo/.test(e.f)).length;
  rep.check('sem eletrodutos', tubos === 0, String(tubos));
});
await rep.step('5. sem erros de página', async () => { rep.check('sem erros', erros.length === 0, erros.join(' | ').slice(0, 300)); });
await browser.close();
rep.summary();
process.exit(rep.steps.some((x) => x.status === 'FAIL') ? 1 : 0);
