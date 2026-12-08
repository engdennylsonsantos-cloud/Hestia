// Grade de chuveiros no ambiente e conferência (ficha M96), em Chrome real: sala de 6 x 6 m (entra por comando do programa), ferramenta
// Grade no ambiente (clique, Enter), 4 chuveiros a 1500 mm das paredes e a 150 mm do forro, Ctrl+Z em 1 passo, detectores só conferidos
// (2 a 9000 mm) e captura de tela. Depende de `fam_inc_sprinkler_pendente` (M91): sem ela o roteiro avisa e para.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5218/?debug=1' node tests/e2e/mep029-sprinklers.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5218/?debug=1';
const OUT = process.env.SHOTS ?? 'test-results/mep029-sprinklers';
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
const spks = () => page.evaluate(() => Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'component' && e.familyId === 'fam_inc_sprinkler_pendente'));
const clicarEm = async (x, y) => {
  const pt = await page.evaluate(([mx, my]) => {
    const v = window.__hestia.editor.viewport();
    const r = document.querySelector('.canvas-wrap canvas').getBoundingClientRect();
    return { x: r.left + r.width / 2 + (mx - v.cx) * v.zoom, y: r.top + r.height / 2 - (my - v.cy) * v.zoom };
  }, [x, y]);
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(300);
};

try {
  await rep.step('1. monta a sala de 6 x 6 m', async () => {
    await page.goto(APP);
    await page.waitForFunction(() => window.__hestia, null, { timeout: 180_000 });
    await page.getByRole('button', { name: /Novo projeto/ }).first().click();
    await page.waitForSelector('.canvas-wrap canvas', { timeout: 180_000 });
    const falta = await page.evaluate(() => {
      const { model, editor, useUi } = window.__hestia;
      if (!model.familiaDaBiblioteca('fam_inc_sprinkler_pendente')) return true;
      const nivel = useUi.getState().levelId;
      const anel = [[0, 0], [0, 6], [6, 6], [6, 0]];
      anel.forEach(([x, y], i) => { const [bx, by] = anel[(i + 1) % 4]; editor.store.exec({ type: 'addWall', wall: model.makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: nivel, a: { x, y }, b: { x: bx, y: by }, locationLine: 'finishInterior' }) }); });
      editor.store.exec({ type: 'addRoom', room: model.makeRoom({ id: 'r1', levelId: nivel, name: 'Sala', number: '1', point: { x: 3, y: 3 } }) });
      editor.setViewport({ ...editor.viewport(), cx: 3, cy: 3, zoom: 110 });
      return false;
    });
    rep.check('família do chuveiro (M91) na biblioteca', !falta, falta ? 'M91 ausente nesta base' : '');
    if (falta) throw new Error('sem a família da M91 o roteiro não segue');
  });
  await rep.step('2. Grade no ambiente: clicar na sala e Enter dão 4 chuveiros', async () => {
    await botao('Grade no ambiente');
    await clicarEm(3, 3);
    await page.screenshot({ path: `${OUT}/01-previa.png` });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const l = await spks();
    rep.check('4 chuveiros', l.length === 4, String(l.length));
    const xs = [...new Set(l.map((c) => Math.round(c.x * 1000)))].sort((a, b) => a - b);
    rep.check('a 1500 mm das paredes (x = 1,5 e 4,5 m)', xs.length === 2 && Math.abs(xs[0] - 1500) < 2 && Math.abs(xs[1] - 4500) < 2, JSON.stringify(xs));
    const forro = await page.evaluate(() => { const r = window.__hestia.engine.resolveRooms(window.__hestia.editor.project, window.__hestia.useUi.getState().levelId)[0]; return Math.round(r.ceilingHeight * 1000); });
    rep.check('hInst + bico + 150 = pé-direito', l.every((c) => Math.abs((c.values?.hInst ?? 0) + 90 + 150 - forro) <= 1), `forro=${forro} hInst=${l[0]?.values?.hInst}`);
    await page.screenshot({ path: `${OUT}/02-grade.png` });
  });
  await rep.step('3. conferência dos chuveiros: sem aviso de espaçamento ou parede', async () => {
    await botao('Conferir chuveiros e detectores');
    const txt = await painelTxt();
    rep.check('nada de espaçamento nem parede', !/espaçamento acima|da parede, acima|da parede, abaixo/.test(txt), txt.slice(0, 240));
    await fecharPainel();
  });
  await rep.step('4. Ctrl+Z desfaz a grade inteira', async () => {
    await page.evaluate(() => window.__hestia.editor.store.undo());
    rep.check('nenhum chuveiro', (await spks()).length === 0, '');
  });
  await rep.step('5. detectores só conferidos: 2 detectores a 9000 mm', async () => {
    const ok = await page.evaluate(() => {
      const { model, editor, useUi } = window.__hestia;
      const f = model.familiaDaBiblioteca('fam_inc_detector_fumaca');
      if (!f) return false;
      editor.store.exec({ type: 'upsertFamily', family: structuredClone(f) });
      const nivel = useUi.getState().levelId;
      for (const [id, x] of [['d1', 0.2], ['d2', 9.2]]) editor.store.exec({ type: 'addComponent', component: { id, kind: 'component', familyId: 'fam_inc_detector_fumaca', typeId: null, levelId: nivel, x, y: 3, z: 0, rotation: 0, mirrored: false, mark: id } });
      return true;
    });
    if (!ok) { rep.check('família de detector (M92) na biblioteca', false, 'M92 ausente nesta base'); return; }
    await botao('Conferir chuveiros e detectores');
    const txt = await painelTxt();
    rep.check('aviso de espaçamento do detector acima de 8000', /Detector .* espaçamento acima de 8\.?000 mm/.test(txt), txt.slice(0, 260));
    await page.screenshot({ path: `${OUT}/03-detectores.png` });
    await fecharPainel();
  });
  await rep.step('6. sem erro de console', async () => {
    rep.check('sem erro de console', erros.length === 0, erros.slice(0, 3).join(' | ').slice(0, 200));
  });
} finally {
  await browser.close();
}
rep.summary();
process.exit(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
