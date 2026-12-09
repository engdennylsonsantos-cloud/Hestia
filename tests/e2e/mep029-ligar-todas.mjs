// Roteiro M13 em Chrome real: vaso sanitário + tubo esgoto, clique em "Ligar todas as portas", confere resumo no kit, rede limpa e 1 desfazer.
import { mkdirSync } from 'node:fs';
import { abrirAppMep029 } from './mep029-vite.mjs';
import { makeReporter } from './helpers.mjs';

const OUT = process.env.SHOTS ?? 'test-results/mep029-ligar-todas';
mkdirSync(OUT, { recursive: true });
const rep = makeReporter();

const { page, fechar, erros } = await abrirAppMep029({ width: 1440, height: 860 });

try {
  await rep.step('1. configura vaso sanitário e tronco de esgoto e abre painel de propriedades', async () => {
    await page.evaluate(() => {
      const { editor, engine, model, useUi } = window.__hestia;
      const vFam = model.familiaDaBiblioteca('fam_vaso_sanitario');
      const tFam = model.familiaDaBiblioteca('fam_tubo_esgoto');
      if (!vFam || !tFam) throw new Error('Famílias da biblioteca ausentes');
      const lv = useUi.getState().levelId;
      editor.store.transaction('setup-m13', () => {
        editor.store.exec({ type: 'upsertFamily', family: structuredClone(vFam) });
        editor.store.exec({ type: 'upsertFamily', family: structuredClone(tFam) });
        editor.store.exec({
          type: 'addComponent',
          component: { id: 'vs_m13', kind: 'component', familyId: 'fam_vaso_sanitario', typeId: 'vaso360', levelId: lv, x: 3.5, y: 1.5, z: 0.6, rotation: 0, mirrored: false, values: { L: 360, P: 700, A: 400, hB: 200 }, mark: 'VS-1' },
        });
        const tubo = engine.trechoDeTubo([0, 0, 0.2], [5, 0, 0.2], tFam, 100, { id: 'tronco_m13', levelId: lv });
        editor.store.exec({ type: 'addComponent', component: tubo });
      });
      useUi.setState({ viewDiscipline: 'hidrossanitario', selection: ['vs_m13'], propsOpen: true });
    });
    await page.waitForSelector('#btn-ligar-todas-portas', { timeout: 5000 });
  });

  const snapAntes = await page.evaluate(() => JSON.stringify(window.__hestia.editor.store.project));

  await rep.step('2. aciona Ligar todas as portas, confere diálogo de resumo, rede limpa e 1 Ctrl+Z', async () => {
    await page.click('#btn-ligar-todas-portas');
    await page.waitForSelector('.kit-aviso', { timeout: 5000 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${OUT}/ligar-todas.png` });

    const res = await page.evaluate(() => {
      const { editor, engine } = window.__hestia;
      const p = editor.store.project;
      const vaso = p.elements['vs_m13'];
      const avisos = document.querySelectorAll('.kit-aviso').length;
      const errosRede = engine.diagnosticarRede(p).filter((d) =>
        ['conexao_afastada', 'incompativel', 'ligacao_incompativel', 'conexoes_coladas', 'conexao_invalida'].includes(d.codigo),
      );
      return {
        esgotoLigado: Boolean(vaso?.kind === 'component' && vaso.ligacoes?.esgoto),
        avisos,
        errosRede,
      };
    });
    rep.check('porta esgoto ligada em lote', res.esgotoLigado);
    rep.check('resumo no kit exibiu itens', res.avisos >= 2, String(res.avisos));
    rep.check('Verificar rede sem erros', res.errosRede.length === 0, JSON.stringify(res.errosRede));

    await page.evaluate(() => window.__hestia.editor.store.undo());
    const snapDepois = await page.evaluate(() => JSON.stringify(window.__hestia.editor.store.project));
    rep.check('1 Ctrl+Z / undo desfaz o lote', snapDepois === snapAntes);
  });

  await rep.step('3. zero erros no console', async () => {
    rep.check('zero erros no console', erros.length === 0, erros.join(' | '));
  });
} finally {
  await fechar();
}

rep.summary();
const falhou = rep.steps.some((s) => s.status === 'FAIL');
process.exit(falhou ? 1 : 0);
