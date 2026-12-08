// Alarme de incêndio e iluminação de emergência (ficha M97), em Chrome real: casa de 3 cômodos com a saída marcada numa rota de fuga,
// 1 central, 2 acionadores e 3 blocos de emergência colocados pelo roteiro (o programa não sugere posição), circuito de alarme e a
// conferência. Depende das famílias da M92: sem elas o roteiro avisa e para.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5218/?debug=1' node tests/e2e/mep029-alarme.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5218/?debug=1';
const OUT = process.env.SHOTS ?? 'test-results/mep029-alarme';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
const erros = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404|Failed to load resource/.test(m.text())) erros.push(m.text()); });
page.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
const rep = makeReporter();
const sistemas = () => page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click();
const botao = async (nome) => { await sistemas(); await page.getByRole('button', { name: nome, exact: true }).first().click(); await page.waitForTimeout(700); };
const painelTxt = async () => (await page.locator('[role="dialog"]').last().innerText()).replace(/\s+/g, ' ');
const fecharPainel = async () => { await page.locator('[role="dialog"]').last().locator('button.btn', { hasText: /^Fechar$/ }).click(); await page.waitForTimeout(250); };
const FAM = ['fam_inc_acionador_manual', 'fam_inc_central_alarme', 'fam_inc_bloco_emergencia'];

try {
  await rep.step('1. monta a casa, a saída marcada e os dispositivos colocados pelo roteiro', async () => {
    await page.goto(APP);
    await page.waitForFunction(() => window.__hestia, null, { timeout: 180_000 });
    await page.getByRole('button', { name: /Novo projeto/ }).first().click();
    await page.waitForSelector('.canvas-wrap canvas', { timeout: 180_000 });
    const falta = await page.evaluate((fam) => {
      const { model, editor, useUi } = window.__hestia;
      const ausentes = fam.filter((f) => !model.familiaDaBiblioteca(f));
      if (ausentes.length) return ausentes;
      for (const f of fam) editor.store.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca(f)) });
      const nivel = useUi.getState().levelId;
      const parede = (id, a, b, loc = 'finishInterior') => editor.store.exec({ type: 'addWall', wall: model.makeWall({ id, typeId: 'wt_alv14', levelId: nivel, a, b, locationLine: loc }) });
      const anel = [[0, 0], [0, 8], [10, 8], [10, 0]];
      anel.forEach(([x, y], i) => { const [bx, by] = anel[(i + 1) % 4]; parede(`ext${i}`, { x, y }, { x: bx, y: by }); });
      parede('divx', { x: 5, y: -0.05 }, { x: 5, y: 8.05 }, 'wallCenter');
      parede('divy', { x: 4.95, y: 4 }, { x: 10.05, y: 4 }, 'wallCenter');
      [['r1', 2.5, 4, 'Sala'], ['r2', 7.5, 2, 'Quarto'], ['r3', 7.5, 6, 'Cozinha']].forEach(([id, x, y, nome]) => editor.store.exec({ type: 'addRoom', room: model.makeRoom({ id, levelId: nivel, name: nome, number: id, point: { x, y } }) }));
      const porta = (id, hostId, offset) => editor.store.exec({ type: 'addOpening', opening: { id, kind: 'door', typeId: 'ot_p90', hostId, offset, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
      porta('saida', 'ext0', 4);
      porta('p1', 'divx', 3.05);
      porta('p2', 'divy', 2.05);
      editor.store.exec({ type: 'addRotaFuga', rota: { id: 'rf1', nivelId: nivel, nome: 'Rota 1', pontos: [[9000, 7000], [4000, 4000], [0, 4000]], saidaId: 'saida' } });
      const comp = (id, familyId, x, y, values) => editor.store.exec({ type: 'addComponent', component: { id, kind: 'component', familyId, typeId: null, levelId: nivel, x, y, z: 0, rotation: 0, mirrored: false, mark: id, ...(values ? { values } : {}) } });
      comp('c1', 'fam_inc_central_alarme', 0.3, 6, { hInst: 1500 });
      comp('a1', 'fam_inc_acionador_manual', 1, 0.1, { hInst: 1200 });
      comp('a2', 'fam_inc_acionador_manual', 9.9, 7, { hInst: 1200 });
      comp('b1', 'fam_inc_bloco_emergencia', 1, 1, { hInst: 2200 });
      comp('b2', 'fam_inc_bloco_emergencia', 9, 1, { hInst: 2200 });
      comp('b3', 'fam_inc_bloco_emergencia', 9, 7, { hInst: 2200 });
      editor.setViewport({ ...editor.viewport(), cx: 5, cy: 4, zoom: 70 });
      return [];
    }, FAM);
    rep.check('famílias da M92 na biblioteca', falta.length === 0, falta.join(', '));
    if (falta.length) throw new Error('sem as famílias da M92 o roteiro não segue');
  });
  await rep.step('2. conferência inicial: acionador longe da saída, blocos afastados e dispositivos sem circuito', async () => {
    await botao('Conferir alarme e emergência');
    const txt = await painelTxt();
    rep.check('acionador longe da saída', /Acionador a .* mm a pé da saída/.test(txt), txt.slice(0, 300));
    rep.check('dispositivo fora de circuito', /fora de circuito de alarme ou de emergência/.test(txt), '');
    rep.check('nenhuma posição sugerida (sem botão de sugerir)', !/[Ss]ugerir/.test(await page.locator('.ribbon').first().innerText().catch(() => '')), '');
    await page.screenshot({ path: `${OUT}/01-conferencia.png` });
    await fecharPainel();
  });
  await rep.step('3. nota maior para o acionador resolve; circuito de alarme tira o aviso de circuito', async () => {
    await page.evaluate(() => {
      const { editor } = window.__hestia;
      editor.store.exec({ type: 'setNotaProjeto', chave: 'incendio.acionador.distanciaSaida', valor: 30000 });
      editor.store.exec({ type: 'addCircuitoEletrico', circuito: { id: 'ca', nome: 'ALM1', tipo: 'alarme', tensao: 127, cor: '#d9480f', pontos: ['c1', 'a1', 'a2', 'b1', 'b2', 'b3'].map((componenteId) => ({ componenteId, potenciaVA: 10 })) } });
    });
    await botao('Conferir alarme e emergência');
    const txt = await painelTxt();
    rep.check('sem aviso de acionador longe', !/Acionador a .* mm a pé da saída/.test(txt), txt.slice(0, 300));
    rep.check('sem aviso de circuito', !/fora de circuito/.test(txt), '');
    await page.screenshot({ path: `${OUT}/02-conferencia-ok.png` });
    await fecharPainel();
  });
  await rep.step('4. sem erro de console', async () => {
    rep.check('sem erro de console', erros.length === 0, erros.slice(0, 3).join(' | ').slice(0, 200));
  });
} finally {
  await browser.close();
}
rep.summary();
process.exit(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
