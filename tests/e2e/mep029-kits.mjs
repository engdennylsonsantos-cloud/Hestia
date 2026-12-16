// Kits de ambiente clicando na planta (ficha M45), em Chrome real. Casa térrea de 3 ambientes (entra por comando do programa):
// Aparelhos > Kits > escolhe o kit > "Aplicar clicando no ambiente" > clica no ambiente. Prévia ao vivo com R girando, 3 kits em
// 3 ambientes, contagem de componentes, Ctrl+Z e captura de tela. Kit NUNCA traz ponto elétrico.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5218/?debug=1' node tests/e2e/mep029-kits.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5218/?debug=1';
const OUT = process.env.SHOTS ?? 'test-results/mep029-kits';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
const erros = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404|Failed to load resource/.test(m.text())) erros.push(m.text()); });
page.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
const rep = makeReporter();
const sistemas = () => page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click();
const botao = async (nome) => { await sistemas(); await page.getByRole('button', { name: nome, exact: true }).first().click(); await page.waitForTimeout(700); };
const painel = () => page.locator('[role="dialog"]').last();
const comps = () => page.evaluate(() => Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'component').map((e) => e.familyId));
const pontoNaPlanta = (x, y) => page.evaluate(([mx, my]) => {
  const v = window.__hestia.editor.viewport();
  const r = document.querySelector('.canvas-wrap canvas').getBoundingClientRect();
  return { x: r.left + r.width / 2 + (mx - v.cx) * v.zoom, y: r.top + r.height / 2 - (my - v.cy) * v.zoom };
}, [x, y]);
const moverEm = async (x, y) => { const p = await pontoNaPlanta(x, y); await page.mouse.move(p.x, p.y); await page.waitForTimeout(250); };
const clicarEm = async (x, y) => { const p = await pontoNaPlanta(x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(400); };
const escolherKit = async (nome) => {
  await painel().getByRole('tab', { name: 'Kits', exact: true }).click();
  await painel().getByRole('button', { name: 'Kit', exact: true }).click();
  await page.getByRole('option', { name: nome, exact: true }).click();
  await page.waitForTimeout(200);
};
const aplicarClicando = async () => {
  await painel().getByRole('button', { name: 'Aplicar clicando no ambiente', exact: true }).click();
  await page.waitForTimeout(400);
};
const previa = () => page.evaluate(() => window.__hestia.editor.activeTool.preview().filter((i) => i.kind === 'polygon').map((i) => i.ring));

try {
  await rep.step('1. monta a casa térrea com 3 ambientes (banho, cozinha e serviço)', async () => {
    await page.goto(APP);
    await page.waitForFunction(() => window.__hestia, null, { timeout: 180_000 });
    await page.getByRole('button', { name: /Novo projeto/ }).first().click();
    await page.waitForSelector('.canvas-wrap canvas', { timeout: 180_000 });
    await page.evaluate(() => {
      const { model, editor, useUi } = window.__hestia;
      const nivel = useUi.getState().levelId;
      const parede = (id, a, b, loc = 'finishInterior') => editor.store.exec({ type: 'addWall', wall: model.makeWall({ id, typeId: 'wt_alv14', levelId: nivel, a, b, locationLine: loc }) });
      const anel = [[0, 0], [0, 2.4], [7.2, 2.4], [7.2, 0]];
      anel.forEach(([x, y], i) => { const [bx, by] = anel[(i + 1) % 4]; parede(`k${i}`, { x, y }, { x: bx, y: by }); });
      parede('kdiv1', { x: 2.4, y: -0.05 }, { x: 2.4, y: 2.45 }, 'wallCenter');
      parede('kdiv2', { x: 4.8, y: -0.05 }, { x: 4.8, y: 2.45 }, 'wallCenter');
      [['kb', 1.2, 1.2, 'Banho', '1'], ['kc', 3.6, 1.2, 'Cozinha', '2'], ['ks', 6, 1.2, 'Serviço', '3']]
        .forEach(([id, x, y, nome, numero]) => editor.store.exec({ type: 'addRoom', room: model.makeRoom({ id, levelId: nivel, name: nome, number: numero, point: { x, y } }) }));
      // Porta na divisória do banheiro: o kit não pode sobrepor a folha.
      editor.store.exec({ type: 'addOpening', opening: { id: 'kporta', kind: 'door', typeId: 'ot_p80', hostId: 'kdiv1', offset: 0.25, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
      editor.setViewport({ ...editor.viewport(), cx: 3.6, cy: 1.2, zoom: 90 });
    });
    await page.waitForTimeout(600);
    rep.check('3 ambientes', (await page.evaluate(() => window.__hestia.editor.project.elements && Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'room').length)) === 3, '');
  });

  await rep.step('2. banheiro: prévia ao vivo e R gira antes do clique', async () => {
    await botao('Aparelho sanitário');
    await escolherKit('Banheiro social');
    await aplicarClicando();
    await moverEm(1.2, 1.2);
    const a = await previa();
    rep.check('a prévia mostra os 3 aparelhos do kit', a.length === 3, String(a.length));
    await page.keyboard.press('r');
    await page.waitForTimeout(300);
    const b = await previa();
    rep.check('R gira a prévia', JSON.stringify(a) !== JSON.stringify(b), '');
    await page.screenshot({ path: `${OUT}/01-previa.png` });
    await clicarEm(1.2, 1.2);
    const l = await comps();
    rep.check('3 aparelhos no banheiro', l.length === 3 && l.includes('fam_vaso_sanitario') && l.includes('fam_lavatorio') && l.includes('fam_chuveiro_misturador'), JSON.stringify(l));
  });

  await rep.step('3. cozinha com pia clicando no ambiente', async () => {
    await botao('Aparelho sanitário');
    await escolherKit('Cozinha com pia');
    await aplicarClicando();
    await clicarEm(3.6, 1.2);
    const l = await comps();
    rep.check('entra a pia de cozinha', l.length === 4 && l.includes('fam_pia_cozinha'), JSON.stringify(l));
  });

  await rep.step('4. área de serviço clicando no ambiente', async () => {
    await botao('Aparelho sanitário');
    await escolherKit('Área de serviço');
    await aplicarClicando();
    await clicarEm(6, 1.2);
    const l = await comps();
    rep.check('entra o tanque e a máquina de lavar roupa', l.length === 6 && l.includes('fam_tanque_lavar') && l.includes('fam_maquina_lavar_roupa'), JSON.stringify(l));
    rep.check('nenhum ponto elétrico criado', (await page.evaluate(() => {
      const { editor, model } = window.__hestia;
      const proibidas = ['dispositivo_eletrico', 'luminaria', 'iluminacao'];
      return Object.values(editor.project.elements).filter((e) => e.kind === 'component').every((c) => {
        const f = editor.project.componentFamilies?.[c.familyId] ?? model.familiaDaBiblioteca(c.familyId);
        return !proibidas.includes(String(f?.categoria));
      });
    })) === true, '');
    await page.screenshot({ path: `${OUT}/02-tres-kits.png` });
  });

  await rep.step('5. Ctrl+Z desfaz o kit inteiro (2 aparelhos da área de serviço)', async () => {
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    const l = await comps();
    rep.check('sobram os 4 do banheiro e da cozinha', l.length === 4, JSON.stringify(l));
  });

  await rep.step('6. sem erro de console', async () => {
    rep.check('sem erro de console', erros.length === 0, erros.slice(0, 3).join(' | ').slice(0, 240));
  });
} finally {
  await browser.close();
}
rep.summary();
process.exit(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
