// Validação visual da piscina completa (0.2.9): planta, 3D, corte e elevação de uma piscina 10,5 x 3,2 com prainha, escada,
// banco, spa encostado e borda infinita em um lado. `SHOTS` define a pasta; `PREFIXO` (antes/depois) nomeia os arquivos.
import { mkdirSync } from 'node:fs';
import { abrirAppMep029 } from './mep029-vite.mjs';

const OUT = process.env.SHOTS ?? 'test-results/piscina-029';
const PRE = process.env.PREFIXO ?? 'depois';
mkdirSync(OUT, { recursive: true });
const { page, fechar, erros } = await abrirAppMep029({ width: 1280, height: 800 });
try {
  await page.evaluate(() => {
    const { editor } = window.__hestia;
    editor.newProject('blank');
    const p = editor.store.project;
    const lv = p.levels[0].id;
    const base = { kind: 'pool', levelId: lv, mark: '', comments: '', shape: 'rect' };
    editor.store.exec({ type: 'addPool', pool: { ...base, id: 'pisc', typeId: 'pool_alvenaria', params: { center: { x: 6, y: 5 }, width: 3.2, length: 10.5 }, infiniteSides: ['left'], internals: [
      { id: 'steps', kind: 'steps', side: 'near', width: 1.6, length: 0.3, depth: 0.2, steps: 3 },
      { id: 'beach', kind: 'beach', side: 'far', width: 3, length: 1.5, depth: 0.3 },
      { id: 'bench', kind: 'bench', side: 'right', width: 3, length: 0.45, depth: 0.4, offset: 0.5 },
    ] } });
    editor.store.exec({ type: 'addPool', pool: { ...base, id: 'spa', typeId: 'pool_spa', params: { width: 2.2, length: 2.2 }, spaLink: { hostId: 'pisc', side: 'right', offset: 2.5, raise: 0.3 } } });
    // Terreno plano na cota 0 e as plataformas "por elemento" (contorno externo e fundo da caixa de cada piscina): o terreno se ajusta à piscina.
    editor.store.exec({ type: 'addPool', pool: { ...base, id: 'alta', typeId: 'pool_alvenaria', params: { center: { x: 20, y: 5 }, width: 4, length: 6 }, topOffset: 2.5 } });
    editor.store.exec({ type: 'addTerrain', terrain: { id: 'tn', kind: 'terrain', levelId: lv, name: 'Terreno', pontos: [-6, -8, 0, 32, -8, 0, 32, 18, 0, -6, 18, 0], curvas: [], quebras: [], intervaloCurvas: 1, mestraCada: 5, espessuraBase: 3, mostrarExistente: false, linhasRotulo: [], pontosCotados: [] } });
    editor.store.exec({ type: 'addPool', pool: { ...base, id: 'inclinada', typeId: 'pool_alvenaria', params: { center: { x: 46, y: 5 }, width: 4, length: 6 }, topOffset: 1.4 } });
    editor.store.exec({ type: 'addTerrain', terrain: { id: 'tn2', kind: 'terrain', levelId: lv, name: 'Terreno inclinado', pontos: [34, -8, 3, 60, -8, -1, 60, 18, -1, 34, 18, 3], curvas: [], quebras: [], intervaloCurvas: 1, mestraCada: 5, espessuraBase: 3, mostrarExistente: true, linhasRotulo: [], pontosCotados: [] } });
    const reg = (id, cota, contorno, talAterro) => editor.store.exec({ type: 'addTerrainRegion', regiao: { id, kind: 'terrainRegion', levelId: lv, name: id, terrenoId: 'tn', contorno, papel: 'plataforma', cota, inclinacao: 0, direcao: 0, taludeCorte: 0, taludeAterro: talAterro, permeavel: false } });
    reg('r_pisc', -1.6, [{ x: 3.9, y: -0.25 }, { x: 7.3, y: -0.25 }, { x: 7.3, y: 10.25 }, { x: 3.9, y: 10.25 }], 0);
    reg('r_spa', -0.7, [{ x: 7.3, y: 6.2 }, { x: 9.5, y: 6.2 }, { x: 9.5, y: 8.8 }, { x: 7.3, y: 8.8 }], 0);
    const reg2 = (id, cota, contorno, tc, ta) => editor.store.exec({ type: 'addTerrainRegion', regiao: { id, kind: 'terrainRegion', levelId: lv, name: id, terrenoId: 'tn2', contorno, papel: 'plataforma', cota, inclinacao: 0, direcao: 0, taludeCorte: tc, taludeAterro: ta, permeavel: false } });
    // Terraço no nível da borda (1,4) com talude de corte (lado alto) e de aterro (lado baixo); a cova da piscina (fundo da caixa, -0,2) dentro dele.
    reg2('r_terraco', 1.4, [{ x: 41, y: -1 }, { x: 51, y: -1 }, { x: 51, y: 11 }, { x: 41, y: 11 }], 1, 1);
    reg2('r_incl', -0.2, [{ x: 44, y: 2 }, { x: 48, y: 2 }, { x: 48, y: 8 }, { x: 44, y: 8 }], 0, 0);
    reg('r_alta', 0.9, [{ x: 18, y: 2 }, { x: 22, y: 2 }, { x: 22, y: 8 }, { x: 18, y: 8 }], 1);
    const cv = (id, x0, x1, y) => editor.store.exec({ type: 'addView', view: { id, name: id, kind: 'section', a: { x: x0, y }, b: { x: x1, y }, depth: 4 } });
    cv('corte_enterrada', 2, 12, 5);
    editor.store.exec({ type: 'addView', view: { id: 'corte_longitudinal', name: 'corte_longitudinal', kind: 'section', a: { x: 6, y: -2 }, b: { x: 6, y: 12 }, depth: 4 } });
    cv('corte_spa', 2, 12, 7.5);
    cv('corte_elevada', 14, 26, 5);
    cv('corte_inclinado', 36, 56, 5);
    editor.store.exec({ type: 'addView', view: { id: 'elev_p', name: 'Elevação', kind: 'elevation', a: { x: -3, y: -6 }, b: { x: 30, y: -6 }, depth: 30 } });
  });
  await page.waitForTimeout(500);
  const shot = async (n) => { await page.waitForTimeout(1500); await page.screenshot({ path: `${OUT}/${PRE}-${n}.png` }); };
  await page.evaluate(() => { const { editor } = window.__hestia; editor.setView('plan'); editor.setViewport({ ...editor.viewport(), cx: 13, cy: 5, zoom: 25 }); });
  await shot('planta');
  await page.evaluate(() => window.__hestia.editor.setView('3d'));
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__hestia.editor.zoomExtents());
  await page.mouse.move(800, 470);
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -250); await page.waitForTimeout(120); }
  await shot('3d');
  for (const [id, cx, cy, zoom] of [['corte_enterrada', 4.2, -0.8, 100], ['corte_longitudinal', 7, -0.8, 60], ['corte_spa', 5, -0.5, 80], ['corte_elevada', 6, 0.9, 70], ['corte_inclinado', 10, 1.0, 45]]) {
    await page.evaluate((v) => window.__hestia.editor.openSection(v), id);
    await page.waitForTimeout(1500);
    await page.evaluate(([x, y, z]) => { const { editor } = window.__hestia; editor.setViewport({ ...editor.viewport(), cx: x, cy: y, zoom: z }); }, [cx, cy, zoom]);
    await shot(id.replace('_', '-'));
  }
  await page.evaluate(() => window.__hestia.editor.openSection('elev_p'));
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__hestia.editor.zoomExtents());
  await shot('elevacao');
  console.log('erros:', JSON.stringify(erros.slice(0, 5)));
} finally {
  await fechar();
}
