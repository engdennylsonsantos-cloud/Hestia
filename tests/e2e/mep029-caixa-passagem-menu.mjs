// Roteiro M55 em Chrome real: botão direito num eletroduto -> "Inserir caixa de passagem aqui" (via M15), rede limpa e 1 Ctrl+Z desfaz.
import { mkdirSync } from 'node:fs';
import { abrirAppMep029 } from './mep029-vite.mjs';
import { makeReporter } from './helpers.mjs';

const OUT = process.env.SHOTS ?? 'test-results/mep029-caixa-passagem-menu';
mkdirSync(OUT, { recursive: true });
const rep = makeReporter();

const { page, fechar, erros } = await abrirAppMep029({ width: 1440, height: 860 });

try {
  await rep.step('1. cria eletroduto rígido de 4 m na planta', async () => {
    await page.evaluate(() => {
      const { editor, engine, model, useUi } = window.__hestia;
      const lv = useUi.getState().levelId;
      for (const id of ['fam_krona_eletrica_tubo_corte', 'fam_caixa_passagem']) {
        if (!editor.project.componentFamilies?.[id]) {
          editor.store.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca(id)) });
        }
      }
      const fam = editor.project.componentFamilies.fam_krona_eletrica_tubo_corte;
      editor.store.exec({
        type: 'addComponent',
        component: engine.trechoDeTubo([0, 0, 1.0], [4, 0, 1.0], fam, 20, { id: 'el_m55', levelId: lv }),
      });
      useUi.setState({ minhaDisciplina: 'eletrico' });
      editor.setTool('select');
      editor.setViewport({ ...editor.viewport(), cx: 2, cy: 0, zoom: 250 });
    });
    await page.waitForTimeout(250);
    const nInicial = await page.evaluate(() => Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'component').length);
    rep.check('eletroduto inicial criado', nInicial === 1, String(nInicial));
  });

  await rep.step('2. botão direito no eletroduto -> "Inserir caixa de passagem aqui" insere fam_caixa_passagem e Ctrl+Z desfaz', async () => {
    const pontoDoMundo = (wx, wy) => page.evaluate(({ x, y }) => {
      const r = document.querySelector('.canvas-wrap').getBoundingClientRect();
      const vp = window.__hestia.editor.viewport();
      return {
        x: r.x + vp.width / 2 + (x - vp.cx) * vp.zoom,
        y: r.y + vp.height / 2 - (y - vp.cy) * vp.zoom,
      };
    }, { x: wx, y: wy });
    const pt = await pontoDoMundo(2, 0);
    await page.mouse.move(pt.x, pt.y);
    await page.waitForTimeout(100);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(150);
    const pt2 = await pontoDoMundo(2, 0);
    await page.mouse.move(pt2.x + 3, pt2.y);
    await page.waitForTimeout(120);
    const sel = await page.evaluate(() => ({ sel: window.__hestia.useUi.getState().selection, hover: window.__hestia.useUi.getState().hover }));
    await page.mouse.click(pt2.x + 3, pt2.y, { button: 'right' });
    await page.waitForTimeout(250);

    const itens = await page.locator('[role="menuitem"]').allInnerTexts().catch(() => []);
    const temItem = itens.some((x) => /Inserir caixa de passagem aqui/i.test(x));
    rep.check('menu exibe "Inserir caixa de passagem aqui"', temItem, `estado=${JSON.stringify(sel)} itens=${JSON.stringify(itens)}`);
    const item = page.getByRole('menuitem', { name: /Inserir caixa de passagem aqui/i }).first();
    await item.click({ timeout: 5000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/caixa-inserida.png` });

    const apos = await page.evaluate(() => {
      const { editor, engine } = window.__hestia;
      const comps = Object.values(editor.project.elements).filter((e) => e.kind === 'component');
      const caixas = comps.filter((c) => c.familyId === 'fam_caixa_passagem');
      const tubos = comps.filter((c) => c.familyId === 'fam_krona_eletrica_tubo_corte');
      const criticos = engine.diagnosticarRede(editor.project).filter((d) =>
        ['conexao_afastada', 'incompativel', 'ligacao_incompativel', 'conexoes_coladas', 'conexao_invalida'].includes(d.codigo),
      );
      return { nCaixas: caixas.length, nTubos: tubos.length, ligacoesCaixa: Object.keys(caixas[0]?.ligacoes ?? {}).length, criticos };
    });
    rep.check('caixa inserida entre 2 eletrodutos sem erros críticos', apos.nCaixas === 1 && apos.nTubos === 2 && apos.ligacoesCaixa === 2 && apos.criticos.length === 0, JSON.stringify(apos));

    await page.evaluate(() => window.__hestia.editor.store.undo());
    await page.waitForTimeout(200);
    const aposUndo = await page.evaluate(() => {
      const comps = Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'component');
      return { nCaixas: comps.filter((c) => c.familyId === 'fam_caixa_passagem').length, nTubos: comps.filter((c) => c.familyId === 'fam_krona_eletrica_tubo_corte').length };
    });
    rep.check('1 undo restaura eletroduto único sem caixa', aposUndo.nCaixas === 0 && aposUndo.nTubos === 1, JSON.stringify(aposUndo));
  });

  await rep.step('3. sem erros no navegador', async () => {
    rep.check('0 erros no navegador', erros.length === 0, erros.join(' | ').slice(0, 300));
  });
} finally {
  await fechar();
}

rep.summary();
if (rep.steps.some((s) => s.status !== 'PASS')) process.exit(1);
