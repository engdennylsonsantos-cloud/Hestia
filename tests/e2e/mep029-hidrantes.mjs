// Hidrantes e mangotinhos (ficha M95), em Chrome real: cena com 2 abrigos e uma caixa d'água (entram por comando do programa), Mostrar alcance
// (azul), a conferência (entrada aberta, registro, reserva técnica pela nota) e capturas da planta e do 3D. A ligação à prumada é a de
// "Ligar todas as portas" (M13) e a de família é a da M91/M42: sem essas famílias na biblioteca o roteiro avisa e para.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5218/?debug=1' node tests/e2e/mep029-hidrantes.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5218/?debug=1';
const OUT = process.env.SHOTS ?? 'test-results/mep029-hidrantes';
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
const previas = () => page.evaluate(async () => { const { usePreventivoUi } = await window.__hestia.preventivo(); const l = usePreventivoUi.getState().previas; return { total: l.length, azul: l.filter((x) => x.tone === 'reached').length, vermelho: l.filter((x) => x.tone === 'uncovered').length }; });

try {
  await rep.step('1. monta a casa (3 cômodos), 2 abrigos e a caixa d\'água', async () => {
    await page.goto(APP);
    await page.waitForFunction(() => window.__hestia, null, { timeout: 180_000 });
    await page.getByRole('button', { name: /Novo projeto/ }).first().click();
    await page.waitForSelector('.canvas-wrap canvas', { timeout: 180_000 });
    const r = await page.evaluate(() => {
      const { model, editor, useUi } = window.__hestia;
      const nivel = useUi.getState().levelId;
      const abrigo = model.familiaDaBiblioteca('fam_inc_hidrante_abrigo');
      const caixa = model.familiaDaBiblioteca('fam_caixa_dagua');
      if (!abrigo || !caixa) return { falta: [!abrigo && 'fam_inc_hidrante_abrigo (M91)', !caixa && 'fam_caixa_dagua (M42)'].filter(Boolean) };
      for (const f of [abrigo, caixa]) editor.store.exec({ type: 'upsertFamily', family: structuredClone(f) });
      const parede = (id, a, b, loc = 'finishInterior') => editor.store.exec({ type: 'addWall', wall: model.makeWall({ id, typeId: 'wt_alv14', levelId: nivel, a, b, locationLine: loc }) });
      const anel = [[0, 0], [0, 8], [10, 8], [10, 0]];
      anel.forEach(([x, y], i) => { const [bx, by] = anel[(i + 1) % 4]; parede(`ext${i}`, { x, y }, { x: bx, y: by }); });
      parede('divx', { x: 5, y: -0.05 }, { x: 5, y: 8.05 }, 'wallCenter');
      [['r1', 2.5, 4, 'Sala'], ['r2', 7.5, 4, 'Cozinha']].forEach(([id, x, y, nome]) => editor.store.exec({ type: 'addRoom', room: model.makeRoom({ id, levelId: nivel, name: nome, number: id, point: { x, y } }) }));
      const comp = (id, familyId, x, y, values) => editor.store.exec({ type: 'addComponent', component: { id, kind: 'component', familyId, typeId: null, levelId: nivel, x, y, z: 0, rotation: 0, mirrored: false, mark: id, ...(values ? { values } : {}) } });
      comp('h1', 'fam_inc_hidrante_abrigo', 2.5, 0.2);
      comp('h2', 'fam_inc_hidrante_abrigo', 7.5, 0.2, { hReg: 1500 });
      comp('cx', 'fam_caixa_dagua', 9, 7);
      editor.setViewport({ ...editor.viewport(), cx: 5, cy: 4, zoom: 70 });
      return { falta: [] };
    });
    rep.check('famílias de hidrante (M91) e de caixa d\'água (M42) na biblioteca', r.falta.length === 0, r.falta.join(', '));
    if (r.falta.length) throw new Error('sem as famílias das fichas dependentes o roteiro não segue');
  });
  await rep.step('2. Mostrar alcance: a sala do abrigo fica azul e a vizinha sem porta, vermelha', async () => {
    await botao('Mostrar alcance');
    const p = await previas();
    rep.check('há azul e vermelho', p.azul > 0 && p.vermelho > 0, JSON.stringify(p));
    await page.screenshot({ path: `${OUT}/01-alcance.png` });
  });
  await rep.step('3. conferência: entrada aberta e registro a 1500 mm', async () => {
    await botao('Conferir hidrantes');
    const txt = await painelTxt();
    rep.check('abrigo sem ligação à rede', /sem ligação à rede de incêndio/.test(txt), txt.slice(0, 260));
    rep.check('registro a 1.500 mm contra a nota de 1.300 mm', /Registro a 1\.?500 mm.*1\.?300 mm/.test(txt), txt.slice(0, 260));
    rep.check('diz que o dimensionamento está fora do escopo', /Dimensionamento hidráulico fora do escopo/.test(txt), '');
    await page.screenshot({ path: `${OUT}/02-conferencia.png` });
    await fecharPainel();
  });
  await rep.step('4. caixa d\'água com reserva 0 L e nota de 5000 L: aviso de reserva técnica', async () => {
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'setNotaProjeto', chave: 'incendio.reservaTecnicaL', valor: 5000 }));
    await botao('Conferir hidrantes');
    const txt = await painelTxt();
    rep.check('reserva técnica abaixo da nota', /Reserva técnica abaixo da nota/.test(txt), txt.slice(0, 260));
    await fecharPainel();
  });
  await rep.step('5. captura do 3D e sem erro de console', async () => {
    await page.evaluate(() => window.__hestia.editor.setView('3d'));
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/03-3d.png` });
    await page.evaluate(() => window.__hestia.editor.setView('plan'));
    rep.check('sem erro de console', erros.length === 0, erros.slice(0, 3).join(' | ').slice(0, 200));
  });
} finally {
  await browser.close();
}
rep.summary();
process.exit(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
