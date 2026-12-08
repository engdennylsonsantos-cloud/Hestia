// Extintores: colocar, mostrar cobertura e conferir (ficha M94), em Chrome real. Casa 10 x 8 m com 3 cômodos (entra por comando do programa),
// 1 extintor num canto, Mostrar cobertura (verde só no ambiente do extintor), porta ligando os cômodos, nota com raio de 5 m e a conferência
// com "x % do piso sem cobertura". Depende das famílias da M90 e da M93 na biblioteca: sem elas, os passos avisam e param.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5218/?debug=1' node tests/e2e/mep029-extintores.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5218/?debug=1';
const OUT = process.env.SHOTS ?? 'test-results/mep029-extintores';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
const erros = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404|Failed to load resource/.test(m.text())) erros.push(m.text()); });
page.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
const rep = makeReporter();
const sistemas = () => page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click();
const botao = async (nome) => { await sistemas(); await page.getByRole('button', { name: nome, exact: true }).first().click(); await page.waitForTimeout(700); };
const previas = () => page.evaluate(async () => { const { usePreventivoUi } = await window.__hestia.preventivo(); const l = usePreventivoUi.getState().previas; return { total: l.length, verde: l.filter((x) => x.tone === 'covered').length, vermelho: l.filter((x) => x.tone === 'uncovered').length }; });
const fecharPainel = async () => { await page.locator('[role="dialog"]').last().locator('button.btn', { hasText: /^Fechar$/ }).click(); await page.waitForTimeout(250); };

try {
  await rep.step('1. monta a casa de 3 cômodos e coloca 1 extintor no canto', async () => {
    await page.goto(APP);
    await page.waitForFunction(() => window.__hestia, null, { timeout: 180_000 });
    await page.getByRole('button', { name: /Novo projeto/ }).first().click();
    await page.waitForSelector('.canvas-wrap canvas', { timeout: 180_000 });
    const r = await page.evaluate(() => {
      const { model, editor, useUi } = window.__hestia;
      const nivel = useUi.getState().levelId;
      const fam = model.familiaDaBiblioteca('fam_inc_extintor_pqs');
      if (!fam) return { semFamilia: true };
      const pl = model.familiaDaBiblioteca('fam_inc_placa_extintor');
      for (const f of [fam, pl].filter(Boolean)) editor.store.exec({ type: 'upsertFamily', family: structuredClone(f) });
      const parede = (id, a, b, loc = 'finishInterior') => editor.store.exec({ type: 'addWall', wall: model.makeWall({ id, typeId: 'wt_alv14', levelId: nivel, a, b, locationLine: loc }) });
      const anel = [[0, 0], [0, 8], [10, 8], [10, 0]];
      anel.forEach(([x, y], i) => { const [bx, by] = anel[(i + 1) % 4]; parede(`ext${i}`, { x, y }, { x: bx, y: by }); });
      parede('divx', { x: 5, y: -0.05 }, { x: 5, y: 8.05 }, 'wallCenter');
      parede('divy', { x: 4.95, y: 4 }, { x: 10.05, y: 4 }, 'wallCenter');
      [['r1', 2.5, 4, 'Sala'], ['r2', 7.5, 2, 'Quarto'], ['r3', 7.5, 6, 'Cozinha']].forEach(([id, x, y, nome]) => editor.store.exec({ type: 'addRoom', room: model.makeRoom({ id, levelId: nivel, name: nome, number: id, point: { x, y } }) }));
      editor.store.exec({ type: 'addComponent', component: { id: 'ext1', kind: 'component', familyId: 'fam_inc_extintor_pqs', typeId: fam.tipoPadrao, levelId: nivel, x: 0.5, y: 0.5, z: 0, rotation: 0, mirrored: false, mark: 'E1' } });
      editor.setViewport({ ...editor.viewport(), cx: 5, cy: 4, zoom: 70 });
      return { semFamilia: false, comPlaca: Boolean(pl) };
    });
    rep.check('famílias de extintor da biblioteca (M90) presentes', r.semFamilia === false, r.semFamilia ? 'M90 ausente nesta base' : '');
    if (r.semFamilia) throw new Error('sem a família da M90 o roteiro não segue');
  });
  await rep.step('2. Mostrar cobertura (1 clique): o ambiente do extintor fica verde e os vizinhos sem porta, vermelhos', async () => {
    await botao('Mostrar cobertura');
    const p = await previas();
    rep.check('há verde e vermelho', p.verde > 0 && p.vermelho > 0, JSON.stringify(p));
    await page.screenshot({ path: `${OUT}/01-cobertura-sem-porta.png` });
  });
  await rep.step('3. conferência: x % do piso sem cobertura e lista com Ir para', async () => {
    await botao('Conferir extintores');
    const txt = (await page.locator('[role="dialog"]').last().innerText()).replace(/\s+/g, ' ');
    rep.check('diz % do piso sem cobertura', /\d+(,\d+)? % do piso sem cobertura/.test(txt), txt.slice(0, 200));
    rep.check('lista a Cozinha e o Quarto', /Quarto/.test(txt) && /Cozinha/.test(txt), txt.slice(0, 200));
    await page.screenshot({ path: `${OUT}/02-conferencia.png` });
    await fecharPainel();
  });
  await rep.step('4. portas ligam os cômodos: tudo fica verde (raio de 20 m)', async () => {
    await page.evaluate(() => {
      const { editor } = window.__hestia;
      const porta = (id, hostId, offset) => editor.store.exec({ type: 'addOpening', opening: { id, kind: 'door', typeId: 'ot_p90', hostId, offset, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
      porta('pd1', 'divx', 3.05);
      porta('pd2', 'divy', 2.05);
    });
    await page.waitForTimeout(1200);
    const p = await previas();
    rep.check('nenhum vermelho', p.vermelho === 0 && p.verde > 0, JSON.stringify(p));
    await page.screenshot({ path: `${OUT}/03-cobertura-com-portas.png` });
  });
  await rep.step('5. nota com raio de 5 m: parte fica vermelha e a conferência avisa', async () => {
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'setNotaProjeto', chave: 'incendio.extintor.raioCaminhamento', valor: 5000 }));
    await page.waitForTimeout(1200);
    const p = await previas();
    rep.check('há vermelho', p.vermelho > 0, JSON.stringify(p));
    await botao('Conferir extintores');
    const txt = (await page.locator('[role="dialog"]').last().innerText()).replace(/\s+/g, ' ');
    rep.check('aviso de cobertura com 5 m', /sem cobertura de extintor \(caminhamento de 5 m\)/.test(txt), txt.slice(0, 220));
    await page.screenshot({ path: `${OUT}/04-raio-5m.png` });
    await fecharPainel();
  });
  await rep.step('6. alça acima do limite: base a 1200 mm com cilindro de 500 mm', async () => {
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'updateComponent', id: 'ext1', patch: { values: { hBase: 1200, H: 500 } } }));
    await botao('Conferir extintores');
    const txt = (await page.locator('[role="dialog"]').last().innerText()).replace(/\s+/g, ' ');
    rep.check('alça a 1.700 mm contra 1.600 mm', /Alça do extintor a 1\.?700 mm.*1\.?600 mm/.test(txt), txt.slice(0, 260));
    await fecharPainel();
  });
  await rep.step('7. desligar a cobertura e Ctrl+Z; sem erro de console', async () => {
    await botao('Mostrar cobertura');
    const p = await previas();
    rep.check('cobertura desligada limpa a planta', p.total === 0, JSON.stringify(p));
    rep.check('sem erro de console', erros.length === 0, erros.slice(0, 3).join(' | ').slice(0, 200));
  });
} finally {
  await browser.close();
}
rep.summary();
process.exit(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
