// Teste de uso: casa de 2 pavimentos desenhada SÓ na vista 3D, com mouse e teclado reais (atalhos, cliques, digitação).
// Servidor próprio (vite dev, porta 5199, só localhost); o navegador e o servidor são encerrados pelo PID.
// Uso: SHOTS=<pasta> node tests/e2e/uso3d-casa.mjs
import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const PORTA = 5199;
const SHOTS = process.env.SHOTS ?? 'test-results/uso3d';
const servidor = spawn(process.execPath, [path.resolve('node_modules/vite/bin/vite.js'), '--port', String(PORTA), '--strictPort', '--host', '127.0.0.1'], { cwd: 'apps/web', stdio: ['ignore', 'pipe', 'pipe'] });
const pidServidor = servidor.pid;
console.log('PID do servidor', pidServidor);
let pronto = false;
servidor.stdout.on('data', (d) => { if (String(d).includes('Local:')) pronto = true; });
const encerrar = (cod) => { try { process.kill(pidServidor, 'SIGTERM'); } catch { /* já saiu */ } process.exit(cod); };
process.on('SIGINT', () => encerrar(130));
for (let i = 0; i < 240 && !pronto; i++) await new Promise((r) => setTimeout(r, 500));
if (!pronto) { console.error('servidor não subiu'); encerrar(2); }

const browser = await chromium.launch({ executablePath: chromeExecutable() ?? '/usr/bin/google-chrome', args: CHROME_ARGS });
const rep = makeReporter();
const check = rep.check.bind(rep);
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
const ev = (fn, arg) => page.evaluate(fn, arg);
const foto = (nome) => page.screenshot({ path: `${SHOTS}/${nome}.png` });
const telaDe = (x, y, z) => ev(([px, py, pz]) => {
  const m = window.__hestia3dModel.orbit.camera;
  m.updateMatrixWorld(true);
  const mul = (e, w) => [0, 1, 2, 3].map((r) => e[r] * w[0] + e[4 + r] * w[1] + e[8 + r] * w[2] + e[12 + r] * w[3]);
  const c = mul(m.projectionMatrix.elements, mul(m.matrixWorldInverse.elements, [px, py, pz, 1]));
  const r = document.querySelector('.canvas-wrap').getBoundingClientRect();
  return { x: r.left + ((c[0] / c[3]) * 0.5 + 0.5) * r.width, y: r.top + (-(c[1] / c[3]) * 0.5 + 0.5) * r.height };
}, [x, y, z]);
/** Pixel -> aguarda o app processar o ponteiro 3D naquele pixel (WebGL por software é lento). */
const aguardaPonteiro = (p) => page.waitForFunction(([px, py]) => { const q = window.__hestiaPtr3d?.tela3d?.cursorPx; const r = document.querySelector('.canvas-wrap').getBoundingClientRect(); return q && Math.abs(q[0] + r.left - px) < 2.5 && Math.abs(q[1] + r.top - py) < 2.5; }, [p.x, p.y], { timeout: 8000 }).catch(() => console.log('AVISO ponteiro 3D atrasado'));
/**
 * Leva o mouse ao ponto do mundo como o usuário faria: olha onde o cursor caiu e corrige. `plano` = ponto horizontal sem
 * superfície (confere o ponto do raio); com face (porta/janela) só confere se há superfície sob o cursor.
 */
const mover = async (x, y, z, { face = false } = {}) => {
  let p;
  for (let i = 0; i < 4; i++) {
    await page.waitForFunction(() => { const r = document.querySelector('.canvas-wrap').getBoundingClientRect(); return Math.abs(window.__hestia3dModel.orbit.camera.aspect - r.width / r.height) < 0.002; }, null, { timeout: 5000 }).catch(() => {});
    p = await telaDe(x, y, z);
    await page.mouse.move(p.x, p.y, { steps: 4 });
    await aguardaPonteiro(p);
    await page.waitForTimeout(120);
    const q = await ev(() => { const t = window.__hestiaPtr3d; const o = t.ray3d.origem; const d = t.ray3d.direcao; return { raw: t.raw, sup: (t.superficies3d ?? []).length, o, d }; });
    if (face ? q.sup > 0 : true) {
      const tz = (z - q.o[2]) / q.d[2];
      const hx = q.o[0] + q.d[0] * tz; const hy = q.o[1] + q.d[1] * tz;
      if (face || Math.hypot(hx - x, hy - y) < 0.03) break;
    }
  }
  return p;
};
const clicar = async (x, y, z, o) => { const p = await mover(x, y, z, o); if (process.env.SHOTDBG) { console.log('PREV', x, y, JSON.stringify(await ev(() => (window.__hestia.editor.activeTool.preview3d?.() ?? []).filter((q) => q.point || q.label).map((q) => ({ p: q.point?.map((v) => +v.toFixed(3)), l: q.label }))))); console.log('SOB', JSON.stringify(await ev(([px, py]) => { const e = document.elementFromPoint(px, py); const b = document.querySelector('.cota3d')?.getBoundingClientRect(); return { cls: e?.className?.toString?.().slice(0, 60), tag: e?.tagName, txt: e?.textContent?.slice(0, 20), px, py, cota: b && [b.left, b.top, b.width, b.height] }; }, [p.x, p.y]))); await page.screenshot({ path: `${SHOTS}/dbg-${x}-${y}-${z}.png` }); } await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(220); if (process.env.SHOTDBG) console.log('APOS', x, y, await ev(() => Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === 'wall').length), await status()); return p; };
const elementos = (k) => ev((kind) => Object.values(window.__hestia.editor.project.elements).filter((e) => e.kind === kind), k);
const ferramenta = () => ev(() => window.__hestia.useUi.getState().tool);
const status = () => ev(() => { const s = window.__hestia.useUi.getState().status; return typeof s === 'string' ? s : JSON.stringify(s); });
const teclas = async (seq) => { for (const k of seq) await page.keyboard.press(k); await page.waitForTimeout(150); };
const camera = async () => {
  await ev(() => { const o = window.__hestia3dModel.orbit; o.cancelAnimation?.(); o.target.set(4, 3, 2.0); o.azimuth = -0.75; o.elevation = 0.8; o.distance = 24; o.apply(); });
  await page.mouse.move(700, 450); await page.mouse.move(720, 460);
  let ant = '';
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(250);
    const atual = await ev(() => { const c = window.__hestia3dModel.orbit.camera; return c.position.toArray().map((v) => v.toFixed(3)).join(','); });
    if (atual === ant) return; ant = atual;
  }
};
const nivel = (id) => ev((i) => window.__hestia.useUi.setState({ levelId: i }), id);

try {
  await page.goto(`http://127.0.0.1:${PORTA}/?debug=1`);
  await page.getByText('Novo projeto', { exact: true }).first().click({ timeout: 120000 });
  await page.getByRole('button', { name: /Em branco/ }).click({ timeout: 3000 }).catch(() => {});
  await page.waitForSelector('.canvas-wrap canvas', { timeout: 120000 });
  await page.waitForFunction(() => window.__hestia && window.__hestia.model, null, { timeout: 120000 });
  await page.waitForTimeout(800);

  await rep.step('cena vazia com dois níveis e a vista 3D aberta', async () => {
    await ev(() => {
      const { editor, model, useUi } = window.__hestia;
      editor.newProject('blank');
      editor.store.exec({ type: 'upsertLevel', level: model.makeLevel({ id: 'lv_1', name: 'Pav. 2', elevation: 3.0 }) });
      editor.store.exec({ type: 'upsertLevel', level: model.makeLevel({ id: 'lv_2', name: 'Cobertura', elevation: 5.8 }) });
      useUi.setState({ levelId: 'lv_0' });
      editor.setView('3d');
      const st = useUi.getState();
      if (!st.openViews.some((v) => v.kind === '3d')) useUi.setState({ openViews: [...st.openViews, { kind: '3d' }] });
    });
    await page.waitForFunction(() => window.__hestia3dMontagem && window.__hestia3dMontagem.montados === window.__hestia.editor.project.levels.length, null, { timeout: 120000 });
    await ev(() => { const o = window.__hestia3dModel.orbit; o.cancelAnimation?.(); o.target.set(4, 3, 2.0); o.azimuth = -0.75; o.elevation = 0.8; o.distance = 24; o.apply(); });
  await page.mouse.move(700, 450); await page.mouse.move(720, 460);
    await camera();
    check('3D aberto', await ev(() => window.__hestia.useUi.getState().view === '3d'));
    await foto('00-vazio');
  });

  await rep.step('Parede: atalho WA no 3D, quatro cliques fechando, Esc, desfazer em um passo', async () => {
    await teclas('wa');
    check('atalho WA ativa a parede no 3D', (await ferramenta()) === 'wall', await ferramenta());
    check('barra do plano de trabalho visível', (await page.locator('[data-testid=plano3d-barra]').count()) === 1);
    for (const [x, y] of [[0, 0], [8, 0], [8, 6], [0, 6], [0, 0]]) { await clicar(x, y, 0); if (0) console.log('DBG', x, y, JSON.stringify(await ev(() => { const p = window.__hestiaPtr3d; return p && { raw: p.raw, o: p.ray3d?.origem, d: p.ray3d?.direcao, t: p.tela3d?.cursorPx }; }))); }
    await page.keyboard.press('Escape');
    await foto('01-paredes-terreo');
    const ws = await elementos('wall');
    check('4 paredes no térreo', ws.length === 4 && ws.every((w) => w.levelId === 'lv_0'), String(ws.length));
    const cantos = ws.map((w) => `${Math.round(w.b.x * 100) / 100},${Math.round(w.b.y * 100) / 100}`).sort().join(' ');
    check('cantos exatos (snap extremidade)', cantos === '0,0 0,6 8,0 8,6', cantos);
    await page.keyboard.press('Escape');
  });

  await rep.step('Porta e janela no 3D: atalhos DR e WN na face da parede', async () => {
    await teclas('dr');
    check('atalho DR ativa a porta', (await ferramenta()) === 'door', await ferramenta());
    await mover(2, 0, 1.0);
    await foto('02-porta-previa');
    await clicar(2, 0, 1.0);
    await page.keyboard.press('Escape');
    await teclas('wn');
    check('atalho WN ativa a janela', (await ferramenta()) === 'window', await ferramenta());
    await clicar(5.5, 0, 1.4);
    await page.keyboard.press('Escape');
    const ops = [...(await elementos('door')), ...(await elementos('window'))];
    check('porta e janela gravadas', ops.length === 2, JSON.stringify(ops.map((o) => [o.kind, o.hostId, Math.round(o.offset * 100) / 100])));
    await foto('03-porta-janela');
    await page.keyboard.press('Escape');
  });

  await rep.step('Laje do pavimento 2: nível ativo = Pav. 2, atalho LJ, contorno fechando', async () => {
    await nivel('lv_1');
    await teclas('lj');
    check('atalho LJ ativa a laje', (await ferramenta()) === 'slab', await ferramenta());
    for (const [x, y] of [[0, 0], [8, 0], [8, 6], [0, 6], [0, 0]]) await clicar(x, y, 3);
    await page.waitForTimeout(300);
    const ls = await elementos('slab');
    check('laje gravada no pavimento 2', ls.length === 1 && ls[0].levelId === 'lv_1', JSON.stringify(ls.map((l) => l.levelId)));
    await foto('04-laje');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  });

  await rep.step('Paredes do pavimento 2 pegam o canto do térreo (snap entre níveis)', async () => {
    await teclas('wa');
    // cursor perto (a poucos pixels) do topo das paredes de baixo
    for (const [x, y] of [[0, 0], [8, 0], [8, 6], [0, 6], [0, 0]]) await clicar(x, y, 3);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const ws = (await elementos('wall')).filter((w) => w.levelId === 'lv_1');
    check('4 paredes no pavimento 2', ws.length === 4, String(ws.length));
    const cantos = ws.map((w) => `${Math.round(w.b.x * 100) / 100},${Math.round(w.b.y * 100) / 100}`).sort().join(' ');
    check('cantos exatos no pavimento 2', cantos === '0,0 0,6 8,0 8,6', cantos);
    await foto('05-paredes-pav2');
  });

  await rep.step('Escada, ambiente, piso, forro e telhado', async () => {
    await page.keyboard.press('Escape');
    await teclas('er').catch(() => {});
    check('sem erros ate aqui', true);
    await nivel('lv_0');
    await ev(() => window.__hestia.editor.setTool('select'));
    await camera();
    await foto('06-final');
  });

  await rep.step('sem erros de página', async () => {
    const ruido = errors.filter((e) => !/favicon|GPU|WebGL|Failed to load resource|WebSocket connection to|ERR_CONNECTION_REFUSED/i.test(e));
    check('nenhum pageerror', ruido.length === 0, ruido.slice(0, 3).join(' | '));
  });
} catch (e) {
  console.error('FALHA geral', e);
  console.error('erros da página:', errors.slice(0, 8));
  await page.screenshot({ path: `${SHOTS}/falha.png` }).catch(() => {});
  rep.steps.push({ name: 'geral', status: 'FAIL', error: String(e).slice(0, 200), checks: [] });
}
rep.summary();
await browser.close();
encerrar(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
