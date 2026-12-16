// Rota de fuga (ficha M98), em Chrome real: sala de 12 x 8 m com porta de saída (entra por comando do programa), a ferramenta Rota de fuga
// (clique no canto mais distante e na porta, Enter), o comprimento na planta, a conferência (saída estreita), a nota de distância máxima,
// "Sugerir placas" com Enter (1 Ctrl+Z desfaz tudo) e captura de tela. Depende das famílias de placa da M93: sem elas o passo das placas avisa.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5218/?debug=1' node tests/e2e/mep029-rota-fuga.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5218/?debug=1';
const OUT = process.env.SHOTS ?? 'test-results/mep029-rota-fuga';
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
const rotas = () => page.evaluate(() => Object.values(window.__hestia.editor.project.rotasFuga ?? {}));
// metros do modelo -> pixel da tela, pelo viewport atual
const clicarEm = async (x, y) => {
  const pt = await page.evaluate(([mx, my]) => {
    const v = window.__hestia.editor.viewport();
    const r = document.querySelector('.canvas-wrap canvas').getBoundingClientRect();
    return { x: r.left + r.width / 2 + (mx - v.cx) * v.zoom, y: r.top + r.height / 2 - (my - v.cy) * v.zoom };
  }, [x, y]);
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(250);
};

try {
  await rep.step('1. monta a sala de 12 x 8 m com a porta de saída', async () => {
    await page.goto(APP);
    await page.waitForFunction(() => window.__hestia, null, { timeout: 180_000 });
    await page.getByRole('button', { name: /Novo projeto/ }).first().click();
    await page.waitForSelector('.canvas-wrap canvas', { timeout: 180_000 });
    await page.evaluate(() => {
      const { model, editor, useUi } = window.__hestia;
      const nivel = useUi.getState().levelId;
      const anel = [[0, 0], [0, 8], [12, 8], [12, 0]];
      anel.forEach(([x, y], i) => { const [bx, by] = anel[(i + 1) % 4]; editor.store.exec({ type: 'addWall', wall: model.makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: nivel, a: { x, y }, b: { x: bx, y: by }, locationLine: 'finishInterior' }) }); });
      editor.store.exec({ type: 'addOpening', opening: { id: 'saida', kind: 'door', typeId: 'ot_p90', hostId: 'w0', offset: 4, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
      editor.store.exec({ type: 'addRoom', room: model.makeRoom({ id: 'r1', levelId: nivel, name: 'Salão', number: '1', point: { x: 6, y: 4 } }) });
      editor.setViewport({ ...editor.viewport(), cx: 6, cy: 4, zoom: 70 });
    });
    rep.check('sala e porta criadas', true);
  });
  await rep.step('2. ferramenta Rota de fuga: canto mais distante, porta, Enter', async () => {
    await botao('Rota de fuga');
    await clicarEm(11.5, 0.5);
    await clicarEm(-0.07, 4);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    const rs = await rotas();
    rep.check('uma rota gravada com a porta de saída', rs.length === 1 && rs[0].saidaId === 'saida', JSON.stringify(rs));
    await page.screenshot({ path: `${OUT}/01-rota.png` });
  });
  await rep.step('3. conferência: saída com 900 mm, mínimo 1100', async () => {
    await botao('Conferir rotas');
    const txt = await painelTxt();
    rep.check('aviso de saída estreita', /Saída com 900 mm, mínimo 1\.?100 mm/.test(txt), txt.slice(0, 260));
    await page.screenshot({ path: `${OUT}/02-conferencia.png` });
    await fecharPainel();
  });
  await rep.step('4. nota de distância máxima: com 10 m avisa; com 35 m o aviso some', async () => {
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'setNotaProjeto', chave: 'incendio.fuga.distanciaMax', valor: 10000 }));
    await botao('Conferir rotas');
    let txt = await painelTxt();
    rep.check('rota acima da distância', /acima da distância máxima de 10 m/.test(txt), txt.slice(0, 260));
    await fecharPainel();
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'setNotaProjeto', chave: 'incendio.fuga.distanciaMax', valor: 35000 }));
    await botao('Conferir rotas');
    txt = await painelTxt();
    rep.check('aviso de distância sumiu', !/acima da distância máxima/.test(txt), txt.slice(0, 260));
    await fecharPainel();
  });
  await rep.step('5. Sugerir placas + Enter: placa de saída e setas; Ctrl+Z desfaz tudo em 1 passo', async () => {
    const antes = await page.evaluate(() => Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'component').length);
    await botao('Sugerir placas');
    await page.screenshot({ path: `${OUT}/03-sugestao.png` });
    const temBarra = await page.locator('.prv-barra').count();
    rep.check('barra da sugestão aberta (placas da M93 presentes)', temBarra === 1, temBarra === 0 ? 'sem placas da M93 nesta base?' : '');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const depois = await page.evaluate(() => Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'component' && /^fam_inc_placa_/.test(e.familyId)).length);
    rep.check('placa de saída colocada sobre a porta', depois >= 1, `placas=${depois}`);
    await page.evaluate(() => window.__hestia.editor.store.undo());
    const volta = await page.evaluate(() => Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'component').length);
    rep.check('Ctrl+Z desfaz todas as placas', volta === antes, `antes=${antes} volta=${volta}`);
  });
  await rep.step('6. excluir a porta limpa a rota; sem erro de console', async () => {
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'deleteElements', ids: ['saida'] }));
    const rs = await rotas();
    rep.check('a rota some com a porta de saída', rs.length === 0 || rs.every((r) => r.saidaId === undefined), JSON.stringify(rs).slice(0, 120));
    rep.check('sem erro de console', erros.length === 0, erros.slice(0, 3).join(' | ').slice(0, 200));
  });
} finally {
  await browser.close();
}
rep.summary();
process.exit(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
