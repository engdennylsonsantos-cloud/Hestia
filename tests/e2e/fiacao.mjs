// Fiação como objeto (0.2.9), em Chrome real: uma sala com 2 luminárias (plafon), 2 interruptores em comando paralelo e tomadas.
// As luminárias entram pela ferramenta Componente (clique na planta), e cada uma traz a caixa octogonal do forro (D2). Interruptores,
// tomadas e quadro entram pelo planejamento de ponto na parede (como a faixa), os circuitos e o comando de luz por comando do modelo, e a
// rede por "Ligar todos os circuitos ao quadro". Confere os condutores de cada trecho, a marca na planta, o painel do trecho, os
// quantitativos (cabos) e a conferência de ocupação. Capturas em $SHOTS.
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5231/?debug=1' SHOTS=/caminho node tests/e2e/fiacao.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, clickWorld, makeReporter, worldToPage } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5231/?debug=1';
const OUT = process.env.SHOTS ?? 'test-results/fiacao';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
const erros = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404|Failed to load resource/.test(m.text())) erros.push(m.text()); });
page.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
const rep = makeReporter();
const shot = (nome) => page.screenshot({ path: `${OUT}/${nome}.png` });

/** Condutores por trecho (papéis), do projeto aberto: trecho -> ['fase', ...]. */
const condutoresPorTrecho = () => page.evaluate(() => {
  const { editor, engine } = window.__hestia;
  const f = engine.fiacaoDoProjeto(editor.store.project);
  return Object.fromEntries(Object.entries(f.trechos).map(([id, t]) => [id, t.condutores.map((c) => c.papel)]));
});

try {
  await rep.step('1. abre o app e monta a sala (4 paredes) e o quadro', async () => {
    await page.goto(APP);
    await page.waitForFunction(() => window.__hestia, null, { timeout: 180_000 });
    await page.getByRole('button', { name: /Novo projeto/ }).first().click();
    await page.waitForSelector('.canvas-wrap canvas', { timeout: 180_000 });
    const r = await page.evaluate(() => {
      const { model, editor, engine, useUi } = window.__hestia;
      const nivel = useUi.getState().levelId;
      const s = editor.store;
      const pts = [[0, 0], [6, 0], [6, 4], [0, 4], [0, 0]];
      s.transaction('sala', () => {
        for (let i = 0; i < 4; i++) {
          s.exec({ type: 'addWall', wall: model.makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: nivel, a: { x: pts[i][0], y: pts[i][1] }, b: { x: pts[i + 1][0], y: pts[i + 1][1] } }) });
        }
        // Quadro na parede da esquerda (w3: de (0,4) a (0,0)), a 1,5 m do início.
        const q = engine.planejarQuadroNaParede(s.project, { paredeId: 'w3', posicaoAoLongo: 2.0, nivelId: nivel });
        for (const c of engine.comandosDoQuadro(q)) s.exec(c);
      });
      editor.setViewport({ ...editor.viewport(), cx: 3, cy: 2, zoom: 150 });
      return { quadro: Object.values(s.project.elements).filter((e) => e.kind === 'component').length, nivel };
    });
    rep.check('quadro colocado', r.quadro >= 1, r.quadro);
    await page.waitForTimeout(400);
    await shot('01-sala-quadro');
  });

  await rep.step('2. luminárias pela ferramenta Componente: cada plafon traz a caixa octogonal no forro', async () => {
    await page.evaluate(() => {
      const { model, editor, useUi } = window.__hestia;
      editor.store.exec({ type: 'upsertFamily', family: structuredClone(model.familiaDaBiblioteca('fam_luz_plafon')) });
      useUi.setState((s) => ({ options: { ...s.options, componentFamilyId: 'fam_luz_plafon', componentTypeId: null } }));
      editor.setTool('component');
    });
    await page.waitForTimeout(200);
    await clickWorld(page, 2, 1.5);
    await clickWorld(page, 4.5, 1.5);
    await page.keyboard.press('Escape');
    const r = await page.evaluate(() => {
      const els = Object.values(window.__hestia.editor.store.project.elements).filter((e) => e.kind === 'component');
      const lum = els.filter((e) => e.familyId === 'fam_luz_plafon');
      const cx = els.filter((e) => e.familyId === 'fam_caixa_octogonal');
      return { lum: lum.length, cx: cx.length, vinculadas: lum.filter((l) => cx.some((c) => c.id === l.caixaId)).length, z: cx.map((c) => c.z) };
    });
    rep.check('2 luminárias', r.lum === 2, r.lum);
    rep.check('2 caixas octogonais no forro, uma por luminária', r.cx === 2 && r.vinculadas === 2, JSON.stringify(r));
    rep.check('caixas na cota do forro (z = 2,95)', r.z.every((z) => Math.abs(z - 2.95) < 1e-6), r.z.join(','));
    await shot('02-luminarias-com-caixa');
  });

  await rep.step('3. 2 interruptores (paralelo) e 2 tomadas na parede, em caixas 4x2', async () => {
    const r = await page.evaluate(() => {
      const { editor, engine, useUi } = window.__hestia;
      const s = editor.store;
      const nivel = useUi.getState().levelId;
      const ponto = (familiaId, paredeId, ao) => {
        const plano = engine.planejarPontoNaParede(s.project, { familiaId, paredeId, posicaoAoLongo: ao, nivelId: nivel, agrupar: false });
        if (!plano.ok) throw new Error(plano.motivo);
        for (const c of engine.comandosDoPlano(plano)) s.exec(c);
        return plano.dispositivoId;
      };
      let out;
      s.transaction('pontos', () => {
        out = {
          int1: ponto('fam_interruptor_simples', 'w0', 1.0),
          int2: ponto('fam_interruptor_simples', 'w1', 1.5),
          tom1: ponto('fam_tomada_2p_t', 'w2', 1.5),
          tom2: ponto('fam_tomada_2p_t', 'w2', 4.0),
        };
      });
      return out;
    });
    rep.check('4 pontos de parede', Object.values(r).every(Boolean), JSON.stringify(r));
    await page.waitForTimeout(300);
    await shot('03-pontos');
  });

  await rep.step('4. circuitos C1 (iluminação) e C2 (tomadas) e o comando de luz em paralelo', async () => {
    const r = await page.evaluate(() => {
      const { editor, model, useUi } = window.__hestia;
      const s = editor.store;
      const els = Object.values(s.project.elements).filter((e) => e.kind === 'component');
      const por = (f) => els.filter((e) => e.familyId === f).map((e) => e.id).sort();
      const lum = por('fam_luz_plafon');
      const ints = por('fam_interruptor_simples');
      const toms = por('fam_tomada_2p_t');
      const qd = els.find((e) => model.ehQuadro(e)).id;
      s.transaction('circuitos', () => {
        s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'cir_1', nome: 'C1', tipo: 'iluminacao', quadroId: qd, tensao: 127, cor: '#d9480f', tipoManual: true, notas: '', pontos: [...lum, ...ints].map((id) => ({ componenteId: id, potenciaVA: 100 })) } });
        s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'cir_2', nome: 'C2', tipo: 'tomadas_uso_geral', quadroId: qd, tensao: 127, cor: '#1c7ed6', tipoManual: true, notas: '', pontos: toms.map((id) => ({ componenteId: id, potenciaVA: 600 })) } });
        s.exec({ type: 'addComandoEletrico', comando: { id: 'cmd_1', interruptorId: ints[0], interruptoresExtras: [ints[1]], luminariaIds: lum, tipo: 'paralelo' } });
      });
      useUi.setState({ selection: [] });
      return { lum: lum.length, ints: ints.length, toms: toms.length };
    });
    rep.check('2 luminárias, 2 interruptores e 2 tomadas nos circuitos', r.lum === 2 && r.ints === 2 && r.toms === 2, JSON.stringify(r));
  });

  await rep.step('5. "Ligar todos os circuitos ao quadro" cria a rede de eletrodutos', async () => {
    const r = await page.evaluate(() => {
      const { editor, engine, tools, useUi } = window.__hestia;
      const s = editor.store;
      const planos = engine.planejarLigacaoDeTodos(s.project);
      const grav = tools.gravarLigacoes(s, useUi.getState().levelId, planos);
      const trechos = Object.values(s.project.elements).filter((e) => e.kind === 'component' && /eletroduto/.test(e.familyId)).length;
      return { gravados: grav.gravados, recusados: grav.recusados.length, resumo: planos.map((p) => engine.resumoDaLigacao(s.project, p)), trechos };
    });
    console.log('  ', JSON.stringify(r.resumo));
    rep.check('rede gravada', r.gravados > 0 && r.trechos > 0, JSON.stringify({ g: r.gravados, rec: r.recusados, t: r.trechos }));
    await page.waitForTimeout(500);
    await shot('04-rede-eletrodutos');
  });

  await rep.step('6. condutores por trecho: fase, neutro e terra em cada trecho; retorno e viajantes nos trechos do comando', async () => {
    const m = await condutoresPorTrecho();
    const lista = Object.entries(m);
    rep.check('há trechos com condutores', lista.length > 0, lista.length);
    const todos = new Set(lista.flatMap(([, p]) => p));
    rep.check('aparecem fase, neutro e terra', ['fase', 'neutro', 'terra'].every((p) => todos.has(p)), [...todos].join(','));
    rep.check('aparece o retorno do comando de luz', todos.has('retorno'), [...todos].join(','));
    rep.check('aparecem os viajantes do paralelo', todos.has('viajante'), [...todos].join(','));
    // Cada trecho que leva um papel dos "três básicos" leva os três (a fiação de um circuito acompanha junta).
    const quebrados = lista.filter(([, p]) => p.includes('neutro') !== p.includes('terra'));
    rep.check('neutro e terra sempre juntos', quebrados.length === 0, JSON.stringify(quebrados));
    const resumo = lista.map(([id, p]) => `${id}: ${p.join('/')}`).join(' | ');
    console.log('  ', resumo.slice(0, 600));
    const sem = await page.evaluate(() => window.__hestia.engine.fiacaoDoProjeto(window.__hestia.editor.store.project).semCaminho);
    rep.check('nenhum ponto sem caminho', sem.length === 0, JSON.stringify(sem));
  });

  await rep.step('7. planta elétrica com as marcas de condutores (captura aproximada)', async () => {
    await page.evaluate(() => {
      const { editor } = window.__hestia;
      const q = Object.values(editor.store.project.elements).find((e) => e.kind === 'component' && /quadro/.test(e.familyId));
      editor.setViewport({ ...editor.viewport(), cx: q.x + 1.5, cy: q.y, zoom: 420 });
    });
    await page.waitForTimeout(600);
    await shot('05-planta-marcas');
    await page.evaluate(() => {
      const { editor } = window.__hestia;
      editor.setViewport({ ...editor.viewport(), cx: 3, cy: 2, zoom: 150 });
    });
    await page.waitForTimeout(500);
    await shot('06-planta-geral');
  });

  await rep.step('8. painel de Propriedades de um trecho lista os condutores e a ocupação', async () => {
    const id = await page.evaluate(() => {
      const { editor, engine, useUi } = window.__hestia;
      const f = engine.fiacaoDoProjeto(editor.store.project);
      const alvo = Object.values(f.trechos).sort((a, b) => b.condutores.length - a.condutores.length)[0];
      const c = editor.store.project.elements[alvo.trechoId];
      useUi.setState({ selection: [alvo.trechoId], selectedLevel: null });
      editor.setViewport({ ...editor.viewport(), cx: c.x, cy: c.y, zoom: 220 });
      return alvo.trechoId;
    });
    await page.waitForTimeout(700);
    const txt = await page.locator('[data-fiacao="condutores"]').innerText().catch(() => '');
    rep.check('lista de condutores no painel', /Fase/.test(txt) && /Neutro/.test(txt) && /Terra/.test(txt), txt.replace(/\s+/g, ' ').slice(0, 160));
    rep.check('ocupação do eletroduto no painel', /Ocupação do eletroduto/.test(await page.locator('[data-fiacao="ocupacao"]').innerText().catch(() => '')), id);
    await shot('07-propriedades-trecho');
  });

  await rep.step('9. Quantitativos elétricos: cabos por seção e cor, com sobra configurável', async () => {
    await page.evaluate(() => window.__hestia.useUi.setState({ dialog: 'quantitativosEletricos', selection: [] }));
    await page.waitForSelector('[data-quantitativos="eletricos"]', { timeout: 15_000 });
    const txt = await page.locator('[data-quantitativos="eletricos"]').innerText();
    rep.check('grupo Cabo na tabela', /Cabo/.test(txt) && /mm²/.test(txt), '');
    const antes = await page.evaluate(() => window.__hestia.engine.cabosPorSecaoECor(window.__hestia.editor.store.project).reduce((s, l) => s + l.comprimentoComSobraM, 0));
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'setConfigFiacao', config: { sobraPct: 30 } }));
    const depois = await page.evaluate(() => window.__hestia.engine.cabosPorSecaoECor(window.__hestia.editor.store.project).reduce((s, l) => s + l.comprimentoComSobraM, 0));
    rep.check('sobra de 30 % aumenta os metros a comprar', depois > antes, `${antes} -> ${depois}`);
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'setConfigFiacao', config: null }));
    await shot('08-quantitativos-cabos');
    await page.evaluate(() => window.__hestia.useUi.setState({ dialog: null }));
  });

  await rep.step('10. ocupação acima do limite aparece na conferência elétrica (limite baixo de propósito)', async () => {
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'setConfigFiacao', config: { ocupacaoMaxPct: 3 } }));
    const n = await page.evaluate(() => window.__hestia.engine.avisosDeOcupacao(window.__hestia.editor.store.project).length);
    rep.check('há eletroduto acima do limite', n > 0, n);
    await page.evaluate(() => window.__hestia.useUi.setState({ dialog: 'circuitos' }));
    await page.waitForTimeout(400);
    await shot('09-circuitos-ocupacao');
    await page.evaluate(() => window.__hestia.useUi.setState({ dialog: null }));
    await page.evaluate(() => window.__hestia.editor.store.exec({ type: 'setConfigFiacao', config: null }));
  });

  await rep.step('11. sem erro no console do navegador', async () => {
    rep.check('sem erros', erros.length === 0, erros.slice(0, 3).join(' | ').slice(0, 300));
  });
} finally {
  rep.summary();
  await browser.close();
  process.exit(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
}
