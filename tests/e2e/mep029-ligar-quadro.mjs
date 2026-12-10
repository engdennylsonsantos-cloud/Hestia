// Roteiro M54 em Chrome real: "Ligar todos os circuitos ao quadro" traçando eletrodutos pela laje e contornando porta.
import { mkdirSync } from 'node:fs';
import { abrirAppMep029 } from './mep029-vite.mjs';
import { makeReporter } from './helpers.mjs';

const OUT = process.env.SHOTS ?? 'test-results/mep029-ligar-quadro';
mkdirSync(OUT, { recursive: true });
const rep = makeReporter();

const { page, fechar, erros } = await abrirAppMep029({ width: 1440, height: 860 });

try {
  await rep.step('1. configura quadro, caixas, parede com porta e 2 circuitos', async () => {
    await page.evaluate(() => {
      const { editor, model, useUi } = window.__hestia;
      const lv = useUi.getState().levelId;
      for (const id of ['fam_quadro_distribuicao_eletrico', 'fam_krona_eletrica_tubo_corte', 'fam_krona_eletrica_caixa_4x4', 'fam_tomada_2p_t']) {
        if (!editor.project.componentFamilies?.[id]) {
          editor.store.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca(id)) });
        }
      }
      editor.store.exec({ type: 'upsertLevel', level: model.makeLevel({ id: 'lv_sup_m54', name: 'Superior', elevation: 3.0 }) });
      editor.store.exec({ type: 'setNotaProjeto', chave: 'eletroduto.descontoLaje', valor: 200 }); // cotaM = 2.80 m

      const add = (id, fam, x, y, z, extra = {}) =>
        editor.store.exec({
          type: 'addComponent',
          component: { id, kind: 'component', familyId: fam, typeId: null, levelId: lv, x, y, z, rotation: 0, mirrored: false, mark: id, ...extra },
        });
      add('qd_m54', 'fam_quadro_distribuicao_eletrico', 0, 2, 1.5);
      add('cx1_m54', 'fam_krona_eletrica_caixa_4x4', 6, 2, 0.4);
      add('tom1_m54', 'fam_tomada_2p_t', 6, 2, 0.4, { caixaId: 'cx1_m54' });
      add('cx2_m54', 'fam_krona_eletrica_caixa_4x4', 6, 6, 0.4);
      add('tom2_m54', 'fam_tomada_2p_t', 6, 6, 0.4, { caixaId: 'cx2_m54' });

      editor.store.exec({ type: 'addWall', wall: model.makeWall({ id: 'w_m54', typeId: 'wt_alv14', levelId: lv, a: { x: 3, y: 0 }, b: { x: 3, y: 8 } }) });
      const doorType = Object.values(editor.project.openingTypes).find((t) => t.kind === 'door');
      editor.store.exec({
        type: 'addOpening',
        opening: { id: 'op_m54', kind: 'door', typeId: doorType.id, hostId: 'w_m54', offset: 2.0, flipHand: false, flipFacing: false, sillOverride: null },
      });

      editor.store.exec({ type: 'addCircuitoEletrico', circuito: { id: 'C1', nome: 'C1', tipo: 'tomadas_uso_geral', quadroId: 'qd_m54', tensao: 127, cor: '#1c7ed6', pontos: [{ componenteId: 'tom1_m54', potenciaVA: 600 }] } });
      editor.store.exec({ type: 'addCircuitoEletrico', circuito: { id: 'C2', nome: 'C2', tipo: 'tomadas_uso_geral', quadroId: 'qd_m54', tensao: 127, cor: '#e8590c', pontos: [{ componenteId: 'tom2_m54', potenciaVA: 600 }] } });
      useUi.setState({ dialog: 'circuitos', dialogArg: null });
    });
    await page.waitForTimeout(300);
  });

  await rep.step('2. clica "Ligar todos os circuitos ao quadro" e verifica laje, desvio e Ctrl+Z', async () => {
    const qtdAntes = await page.evaluate(() => Object.keys(window.__hestia.editor.project.elements).length);
    await page.getByRole('button', { name: 'Ligar todos os circuitos ao quadro' }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/ligar-quadro.png` });

    const res = await page.evaluate(() => {
      const { editor, engine } = window.__hestia;
      const p = editor.project;
      const tubos = Object.values(p.elements).filter((e) => e.kind === 'component' && e.familyId === 'fam_krona_eletrica_tubo_corte');
      const caixas = engine.caixasAberturasDoNivel(p, p.levels[0].id);
      const box = caixas[0];
      const naLaje = tubos.filter((c) => {
        const a = Math.abs((c.z ?? 0) - 2.8);
        return a < 0.05 && Math.abs((c.inclinacao?.[0] ?? 0) - Math.PI / 2) < 0.1;
      });
      const atravessa = box && tubos.some((c) => {
        const x0 = c.x;
        const len = (c.values?.L ?? 0) / 1000;
        const x1 = x0 + Math.cos(c.rotation ?? 0) * Math.sin(c.inclinacao?.[0] ?? 0) * len;
        const y0 = c.y;
        const y1 = y0 + Math.sin(c.rotation ?? 0) * Math.sin(c.inclinacao?.[0] ?? 0) * len;
        return Math.abs((c.z ?? 0) - 2.8) < 0.05 && Math.max(x0, x1) > box.minX + 0.01 && Math.min(x0, x1) < box.maxX - 0.01 && Math.max(y0, y1) > box.minY + 0.01 && Math.min(y0, y1) < box.maxY - 0.01;
      });
      const errosRede = engine.diagnosticarRede(p).filter((d) =>
        ['conexao_afastada', 'incompativel', 'ligacao_incompativel', 'conexoes_coladas', 'conexao_invalida', 'ponto_sem_eletroduto'].includes(d.codigo),
      );
      const linhas = [...document.querySelectorAll('[data-ligacao]')].map((el) => el.textContent);
      return { nTubos: tubos.length, naLaje: naLaje.length, atravessa: Boolean(atravessa), errosRede, linhas };
    });

    rep.check('eletrodutos traçados na cota da laje (2,80 m)', res.nTubos >= 4 && res.naLaje >= 2, JSON.stringify(res));
    rep.check('caminho na laje contorna porta', !res.atravessa, JSON.stringify(res));
    rep.check('rede sem erros nem ponto sem eletroduto', res.errosRede.length === 0, JSON.stringify(res));
    rep.check('resumo mostra os 2 circuitos ligados', res.linhas.length === 2, JSON.stringify(res));

    await page.evaluate(() => window.__hestia.editor.store.undo());
    const qtdDepoisUndo = await page.evaluate(() => Object.keys(window.__hestia.editor.project.elements).length);
    rep.check('1 undo desfaz todo o lote', qtdDepoisUndo === qtdAntes, JSON.stringify({ qtdAntes, qtdDepoisUndo }));
  });

  await rep.step('3. sem erros de console/página', async () => {
    rep.check('0 erros no navegador', erros.length === 0, erros.join(' | '));
  });
} finally {
  await fechar();
}

rep.summary();
if (rep.steps.some((s) => s.status !== 'PASS')) process.exit(1);
