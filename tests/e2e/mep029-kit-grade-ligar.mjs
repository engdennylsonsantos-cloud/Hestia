// Roteiro M45 + M96 em Chrome real: "Ligar à rede" via M13 no Kit de ambiente e na Grade de chuveiros.
import { mkdirSync } from 'node:fs';
import { abrirAppMep029 } from './mep029-vite.mjs';
import { makeReporter } from './helpers.mjs';

const OUT = process.env.SHOTS ?? 'test-results/mep029-kit-grade-ligar';
mkdirSync(OUT, { recursive: true });
const rep = makeReporter();

const { page, fechar, erros } = await abrirAppMep029({ width: 1600, height: 1000 });

try {
  await rep.step('1. M45: monta banheiro com redes e aplica kit com "Ligar à rede" marcado', async () => {
    await page.evaluate(() => {
      const { editor, engine, model, useUi } = window.__hestia;
      const lv = useUi.getState().levelId;
      for (const id of ['fam_tubo_esgoto', 'fam_tubo_agua_fria', 'fam_tubo_inc', 'fam_inc_sprinkler_pendente']) {
        if (!editor.project.componentFamilies?.[id]) {
          editor.store.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca(id)) });
        }
      }
      const wt = Object.keys(editor.project.wallTypes)[0] ?? 'wt_alv14';
      const pts = [{ x: 0, y: 0 }, { x: 0, y: 2.8 }, { x: 2.6, y: 2.8 }, { x: 2.6, y: 0 }];
      pts.forEach((a, i) => editor.store.exec({ type: 'addWall', wall: model.makeWall({ id: `w_ban_${i}`, typeId: wt, levelId: lv, a, b: pts[(i + 1) % 4], locationLine: 'finishInterior' }) }));
      editor.store.exec({ type: 'addRoom', room: model.makeRoom({ id: 'r_banho', levelId: lv, name: 'Banho Social', number: '1', point: { x: 1.3, y: 1.4 } }) });
      const fEsg = editor.project.componentFamilies.fam_tubo_esgoto;
      const fAf = editor.project.componentFamilies.fam_tubo_agua_fria;
      editor.store.exec({ type: 'addComponent', component: engine.trechoDeTubo([0.2, 0.2, 0.2], [2.4, 0.2, 0.2], fEsg, 100, { id: 'rede_esg_kit', levelId: lv }) });
      editor.store.exec({ type: 'addComponent', component: engine.trechoDeTubo([0.2, 0.2, 0.6], [2.4, 0.2, 0.6], fAf, 25, { id: 'rede_af_kit', levelId: lv }) });
      useUi.setState({ dialog: 'aparelhoSanitario', dialogArg: null });
    });
    await page.waitForTimeout(300);

    await page.getByRole('tab', { name: 'Kits' }).click();
    await page.waitForTimeout(200);
    const toggle = page.getByRole('checkbox', { name: 'Ligar à rede' });
    const visivel = await toggle.isVisible();
    rep.check('M45: opção "Ligar à rede" visível na aba Kits', visivel, '');
    await toggle.click();
    const btnAplicar = page.locator('[data-aba="kits"] button').filter({ hasText: /Aplicar/ }).first();
    const estadoBtn = await btnAplicar.evaluate((el) => ({ text: el.textContent, disabled: el.hasAttribute('disabled') }));
    rep.check('M45: botão Aplicar habilitado', !estadoBtn.disabled, JSON.stringify(estadoBtn));
    await btnAplicar.click({ timeout: 5000 });
    await page.waitForTimeout(400);

    const resKit = await page.evaluate(() => {
      const { editor } = window.__hestia;
      const comps = Object.values(editor.project.elements).filter((e) => e.kind === 'component');
      const loucas = comps.filter((c) => editor.project.componentFamilies?.[c.familyId]?.categoria === 'loucas');
      const ligadas = loucas.filter((c) => Object.keys(c.ligacoes ?? {}).length > 0);
      const tubos = comps.filter((c) => /fam_tubo_esgoto|fam_tubo_agua_fria/.test(c.familyId));
      return { nLoucas: loucas.length, ligadas: ligadas.length, nTubos: tubos.length };
    });
    rep.check('M45: kit aplicado e ligado à rede via M13', resKit.nLoucas >= 2 && resKit.ligadas >= 1 && resKit.nTubos > 2, JSON.stringify(resKit));
  });

  await rep.step('2. M96: cria sala 6x3 com tubo de incêndio, ativa "Ligar à rede" e confirma Grade no ambiente', async () => {
    await page.evaluate(() => {
      const { editor, engine, model, useUi } = window.__hestia;
      const lv = useUi.getState().levelId;
      const wt = Object.keys(editor.project.wallTypes)[0] ?? 'wt_alv14';
      useUi.setState({ dialog: null, dialogArg: null, selection: [], propsOpen: true });
      const anel = [[10, 0], [10, 3], [16, 3], [16, 0]];
      anel.forEach(([x, y], i) => {
        const [bx, by] = anel[(i + 1) % 4];
        editor.store.exec({ type: 'addWall', wall: model.makeWall({ id: `w_inc_${i}`, typeId: wt, levelId: lv, a: { x, y }, b: { x: bx, y: by }, locationLine: 'finishInterior' }) });
      });
      editor.store.exec({ type: 'addRoom', room: model.makeRoom({ id: 'r_inc', levelId: lv, name: 'Salão', number: '2', point: { x: 13, y: 1.5 } }) });
      const rInfo = engine.ambientesDoNivel(editor.project, lv).find((r) => r.id === 'r_inc');
      const zRede = (engine.alturaBaseDoBicoMm(editor.project, rInfo?.peDireito ?? 2.8) + 90) / 1000 + 0.35;
      const fInc = editor.project.componentFamilies.fam_tubo_inc;
      editor.store.exec({ type: 'addComponent', component: engine.trechoDeTubo([10.5, 2.4, zRede], [15.5, 2.4, zRede], fInc, 25, { id: 'rede_inc_m96', levelId: lv }) });
      editor.setViewport({ ...editor.viewport(), cx: 13, cy: 1.5, zoom: 90 });
    });

    await page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click({ timeout: 8000 });
    await page.waitForTimeout(300);
    const btnGrade = page.getByRole('button', { name: 'Grade no ambiente', exact: true }).first();
    await btnGrade.evaluate((el) => el.scrollIntoView({ inline: 'center', block: 'nearest' })).catch(() => {});
    if (!(await btnGrade.isVisible().catch(() => false))) {
      await page.getByRole('button', { name: 'Mais painéis' }).first().click({ timeout: 5000 });
      await page.waitForTimeout(200);
    }
    await btnGrade.click({ timeout: 8000 });
    await page.evaluate(() => window.__hestia.useUi.setState({ propsOpen: true, selection: [] }));
    await page.waitForTimeout(300);

    const propToggle = page.getByRole('checkbox', { name: 'Ligar à rede' });
    const visivel = await propToggle.isVisible();
    rep.check('M96: painel Grade mostra "Ligar à rede"', visivel, '');
    await propToggle.click({ timeout: 8000 });

    const pt = await page.evaluate(() => {
      const v = window.__hestia.editor.viewport();
      const r = document.querySelector('.canvas-wrap canvas').getBoundingClientRect();
      return { x: r.left + r.width / 2 + (13 - v.cx) * v.zoom, y: r.top + r.height / 2 - (1.5 - v.cy) * v.zoom };
    });
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(250);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/grade-ligada.png` });

    const resGrade = await page.evaluate(() => {
      const { editor } = window.__hestia;
      const comps = Object.values(editor.project.elements).filter((e) => e.kind === 'component');
      const spks = comps.filter((c) => c.familyId === 'fam_inc_sprinkler_pendente');
      const tubos = comps.filter((c) => c.familyId === 'fam_tubo_inc');
      return {
        nSpk: spks.length,
        todosLigados: spks.length === 2 && spks.every((s) => Object.keys(s.ligacoes ?? {}).length === 1),
        nTubos: tubos.length,
      };
    });
    rep.check('M96: chuveiros colocados e conectados ao tubo de incêndio', resGrade.nSpk === 2 && resGrade.todosLigados && resGrade.nTubos > 1, JSON.stringify(resGrade));

    await page.evaluate(() => window.__hestia.editor.store.undo());
    await page.waitForTimeout(250);
    const spksPosUndo = await page.evaluate(() => Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'component' && e.familyId === 'fam_inc_sprinkler_pendente').length);
    rep.check('M96: 1 undo desfaz grade + tubos juntos', spksPosUndo === 0, String(spksPosUndo));
  });

  await rep.step('3. sem erros de página', async () => {
    rep.check('0 erros no navegador', erros.length === 0, erros.join(' | ').slice(0, 300));
  });
} finally {
  await fechar();
}

rep.summary();
if (rep.steps.some((s) => s.status !== 'PASS')) process.exit(1);
