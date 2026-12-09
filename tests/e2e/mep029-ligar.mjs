// Roteiro M12 em Chrome real: vaso sanitário (fam_vaso_sanitario) + tubo esgoto, LG, 2 cliques, Tab, Enter e conferência no store.
import { mkdirSync } from 'node:fs';
import { abrirAppMep029 } from './mep029-vite.mjs';
import { clickWorld, makeReporter } from './helpers.mjs';

const OUT = process.env.SHOTS ?? 'test-results/mep029-ligar';
mkdirSync(OUT, { recursive: true });
const rep = makeReporter();

const { page, fechar, erros } = await abrirAppMep029({ width: 1440, height: 860 });

try {
  await rep.step('1. configura projeto com vaso sanitário e tubo esgoto DN 100 em Hidrossanitário', async () => {
    await page.evaluate(async () => {
      const { editor, model, useUi } = window.__hestia;
      const vFam = model.familiaDaBiblioteca('fam_vaso_sanitario');
      const tFam = model.familiaDaBiblioteca('fam_tubo_esgoto');
      if (!vFam || !tFam) throw new Error('Famílias da biblioteca ausentes');
      editor.store.transaction('setup-m12', () => {
        editor.store.exec({ type: 'upsertFamily', family: structuredClone(vFam) });
        editor.store.exec({ type: 'upsertFamily', family: structuredClone(tFam) });
        editor.store.exec({
          type: 'addComponent',
          component: {
            id: 'vaso_m12',
            kind: 'component',
            familyId: 'fam_vaso_sanitario',
            typeId: 'vaso360',
            levelId: useUi.getState().levelId,
            x: 3.5,
            y: 1.5,
            z: 0.6,
            rotation: 0,
            mirrored: false,
            values: { L: 360, P: 700, A: 400, hB: 200 },
            mark: 'VS-1',
          },
        });
        const tubo = window.__hestia.engine.trechoDeTubo([0, 0, 0.2], [2, 0, 0.2], tFam, 100, {
          id: 'tubo_m12',
          levelId: useUi.getState().levelId,
        });
        editor.store.exec({ type: 'addComponent', component: tubo });
      });
      useUi.setState({ viewDiscipline: 'hidrossanitario' });
      editor.setViewport({ ...editor.viewport(), cx: 2, cy: 1, zoom: 120 });
    });
    await page.waitForTimeout(250);
  });

  const snapAntes = await page.evaluate(() => JSON.stringify(window.__hestia.editor.store.project));

  await rep.step('2. aciona Ligar com atalho LG e executa 2 cliques, Tab e Enter', async () => {
    await page.keyboard.press('l');
    await page.keyboard.press('g');
    await page.waitForTimeout(150);
    const ativa = await page.evaluate(() => window.__hestia.useUi.getState().tool);
    rep.check('ferramenta ligar ativa por LG', ativa === 'ligar', ativa);

    await clickWorld(page, 2.0, 0.0);
    await clickWorld(page, 3.5 + 0.18, 1.5 + 0.245);
    await page.waitForTimeout(150);
    const info2 = await page.evaluate(() => ({
      n: window.__hestia.editor.activeTool.preview().length,
      st: window.__hestia.useUi.getState().status,
    }));
    rep.check('prévia visível após 2 cliques', info2.n > 0, `${info2.n} | ${JSON.stringify(info2.st)}`);

    await page.keyboard.press('Tab');
    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/ligar-ok.png` });
  });

  await rep.step('3. confere ligações, diagnóstico limpo e 1 Ctrl+Z', async () => {
    const res = await page.evaluate(() => {
      const { editor, engine } = window.__hestia;
      const p = editor.store.project;
      const vaso = p.elements['vaso_m12'];
      const errosRede = engine.diagnosticarRede(p).filter((d) =>
        ['conexao_afastada', 'incompativel', 'ligacao_incompativel', 'conexoes_coladas', 'conexao_invalida'].includes(d.codigo),
      );
      return {
        vasoLigado: Boolean(vaso && vaso.kind === 'component' && vaso.ligacoes?.esgoto),
        errosRede,
      };
    });
    rep.check('vaso ligado na ponta esgoto', res.vasoLigado);
    rep.check('Verificar rede sem erros', res.errosRede.length === 0, JSON.stringify(res.errosRede));

    await page.evaluate(() => window.__hestia.editor.store.undo());
    const snapDepoisUndo = await page.evaluate(() => JSON.stringify(window.__hestia.editor.store.project));
    rep.check('Ctrl+Z / undo restaura projeto', snapDepoisUndo === snapAntes);
  });

  await rep.step('4. zero erros no console', async () => {
    rep.check('zero erros no console', erros.length === 0, erros.join(' | '));
  });
} finally {
  await fechar();
}

rep.summary();
process.exit(rep.steps.some((s) => s.status !== 'PASS') ? 1 : 0);
