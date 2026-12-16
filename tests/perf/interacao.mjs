// Auditoria de desempenho da INTERAÇÃO (não do render 3D): troca de ferramenta, abertura de modais, seleção, movimento do mouse,
// digitação em propriedades, desfazer/refazer e troca de vista, com um sobrado de 2 pavimentos + rede elétrica (ver gerar-projeto-lag.mts).
// Medições (Chrome real via Playwright, eventos reais de mouse/teclado):
//   resposta  = do primeiro evento de entrada até o 2º quadro depois dele (primeiro quadro pintado com o efeito, ±1 quadro);
//   estável   = até o fim da última tarefa longa (>50 ms) ou quadro com intervalo >33 ms dentro de 1,2 s;
//   commits   = renderizações React (commits de raiz), renderMs = soma do tempo de render do React (modo dev: pessimista);
//   tarefas longas (>50 ms) e a maior tarefa; movimento do mouse: ms de CPU por evento (CDP Performance.TaskDuration).
// Uso (servidor já no ar: `npx vite --port 5230` em apps/web, ou `vite preview` de um build):
//   PERF_URL=http://127.0.0.1:5230/ PERF_OUT=saida.json [PERF_FASES=abas,botoes,modais,selecao,mouse,digitar,historico,vistas]
//   [PERF_REPS=5] [PERF_REACT=1 (conta componentes que re-renderizam: mais lento, não serve para tempo)]
//   [PERF_PROJETO=/caminho/projeto.json (padrão: gera por gerar-projeto-lag.mts)]
// Saída: JSON (PERF_OUT) e tabela em Markdown no stdout. Não mexe em arquivos do repositório.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BASE = process.env.PERF_URL ?? 'http://127.0.0.1:5230/';
const OUT = process.env.PERF_OUT ?? 'interacao-medida.json';
const REPS = Number(process.env.PERF_REPS ?? 5);
const FASES = (process.env.PERF_FASES ?? 'abas,botoes,modais,selecao,mouse,digitar,historico,vistas').split(',');
const REACT = process.env.PERF_REACT === '1';
const PERFIL = process.env.PERF_PERFIL === '1';
const PERFIL_REP = Number(process.env.PERF_PERFIL_REP ?? 1); // qual repetição perfilar (0 = a fria)
const SO = process.env.PERF_SO ? new RegExp(process.env.PERF_SO) : null; // mede só as ações cujo nome casa (diagnóstico) // perfil de CPU (CDP Profiler) da 1ª repetição de cada ação: top de funções por tempo próprio
const exe = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/opt/pw-browsers/chromium'].find((p) => p && existsSync(p));
const ARGS = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r1 = (v) => Math.round(v * 10) / 10;
const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) / 2)]; };
const pior = (a) => (a.length ? Math.max(...a) : null);

function projetoTexto() {
  if (process.env.PERF_PROJETO) return readFileSync(process.env.PERF_PROJETO, 'utf8');
  const dir = mkdtempSync(path.join(tmpdir(), 'lag-'));
  const f = path.join(dir, 'projeto.json');
  execFileSync('npx', ['vite-node', 'tests/perf/gerar-projeto-lag.mts', f], { stdio: 'inherit' });
  return readFileSync(f, 'utf8');
}

// ---------- instrumentação na página (antes do app) ----------
const INIT = `(() => {
  const m = window.__m = { on: false, t0: 0, frames: [], lt: [], loaf: [], commits: 0, renderMs: 0, comps: new Map(), deep: ${REACT ? 'true' : 'false'} };
  const nomeDe = (f) => { const t = f.type; return (t && (t.displayName || t.name || (t.type && (t.type.displayName || t.type.name)) || (t.render && t.render.name))) || 'anon'; };
  const walk = (root) => {
    // Cada função/classe que renderizou conta; "origem" = renderizou sem o pai composto ter renderizado (o gatilho: estado/store próprio).
    const st = [[root, true]];
    while (st.length) {
      const [f, paiRenderizou] = st.pop();
      const composto = f.tag === 0 || f.tag === 1 || f.tag === 11 || f.tag === 14 || f.tag === 15;
      let rend = paiRenderizou;
      if (composto) {
        rend = !!(f.flags & 1);
        if (rend) {
          const nome = nomeDe(f);
          let filhos = 0; for (let c = f.child; c; c = c.sibling) filhos += c.actualDuration || 0;
          const o = m.comps.get(nome) || { n: 0, ms: 0, orig: 0 }; o.n++; o.ms += Math.max(0, (f.actualDuration || 0) - filhos); if (!paiRenderizou) o.orig++; m.comps.set(nome, o);
        }
      }
      // Subárvore que o React não tocou (o filho é o mesmo da versão anterior) guarda marcas de render antigas: não entra na conta.
      if (f.alternate && f.child === f.alternate.child) continue;
      for (let c = f.child; c; c = c.sibling) st.push([c, rend]);
    }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), isDisabled: false,
    inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; },
    onCommitFiberRoot(id, root) { if (!m.on) return; m.commits++; m.renderMs += root.current.actualDuration || 0; if (m.deep) walk(root.current); },
    onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, checkDCE() {},
  };
  const tick = (t) => { if (m.on) m.frames.push(t); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const entrada = (e) => { if (m.on && m.t0 === 0) m.t0 = e.timeStamp; };
  for (const k of ['pointerdown', 'keydown', 'mousedown']) window.addEventListener(k, entrada, true);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (m.on) m.lt.push({ s: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: false }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (m.on) m.loaf.push({ s: e.startTime, d: e.duration, sc: e.scripts.map((x) => ({ d: x.duration, i: x.invoker, f: x.sourceFunctionName, u: x.sourceURL })) }); }).observe({ type: 'long-animation-frame', buffered: false }); } catch {}
})();`;

const browser = await chromium.launch({ executablePath: exe, args: ARGS });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const erros = [];
page.on('console', (m) => { if (m.type() === 'error' && erros.length < 30) erros.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => { if (erros.length < 30) erros.push(`[pageerror] ${e.message.slice(0, 200)}`); });
page.on('dialog', (d) => d.dismiss().catch(() => {}));
page.on('filechooser', (f) => f.setFiles([]).catch(() => {}));
page.on('popup', (p) => p.close().catch(() => {}));
await page.addInitScript(INIT);
await page.goto(`${BASE}?debug=1`);
await page.waitForFunction(() => window.__hestia, null, { timeout: 180000 });
const texto = projetoTexto();
await page.evaluate(({ texto }) => {
  const h = window.__hestia;
  h.editor.load(h.model.migrateProject(JSON.parse(texto)), 'lag.hestia.json');
  h.useUi.setState({ tela: 'editor' });
}, { texto });
await page.waitForSelector('.canvas-wrap canvas', { timeout: 120000 });
await page.waitForFunction(() => window.__hestia.editor.project.levels.length > 1, null, { timeout: 60000 });
await sleep(2500);
await page.evaluate(() => window.__hestia.editor.zoomExtents());
await sleep(800);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
const metricas = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));

const info = await page.evaluate(() => {
  const p = window.__hestia.editor.project;
  const porKind = {};
  for (const e of Object.values(p.elements)) porKind[e.kind] = (porKind[e.kind] ?? 0) + 1;
  return { elementos: Object.keys(p.elements).length, niveis: p.levels.length, circuitos: Object.keys(p.circuitosEletricos ?? {}).length, porKind };
});
console.error('projeto:', JSON.stringify(info));

// ---------- utilitários ----------
const begin = () => page.evaluate(() => { const m = window.__m; m.on = true; m.t0 = 0; m.frames = []; m.lt = []; m.loaf = []; m.commits = 0; m.renderMs = 0; m.comps = new Map(); });
const end = () => page.evaluate(() => {
  const m = window.__m; m.on = false;
  const t0 = m.t0 || (m.frames[0] ?? 0);
  const fr = m.frames.filter((t) => t >= t0);
  const resposta = fr.length > 1 ? fr[1] - t0 : (fr[0] ?? t0) - t0;
  let fimEstavel = fr.length > 1 ? fr[1] : t0;
  for (let i = 1; i < fr.length; i++) if (fr[i] - fr[i - 1] > 33) fimEstavel = Math.max(fimEstavel, fr[i]);
  const lt = m.lt.filter((x) => x.s + x.d >= t0);
  for (const x of lt) fimEstavel = Math.max(fimEstavel, x.s + x.d);
  const loaf = m.loaf.filter((x) => x.s + x.d >= t0).sort((a, b) => b.d - a.d).slice(0, 2);
  const top = [...m.comps].sort((a, b) => b[1].ms - a[1].ms).slice(0, 8).map(([k, v]) => [k, v.n, Math.round(v.ms * 10) / 10, v.orig]);
  const origens = [...m.comps].filter(([k, v]) => v.orig > 0).sort((a, b) => b[1].orig - a[1].orig).slice(0, 8).map(([k, v]) => [k, v.orig]);
  return { resposta, estavel: fimEstavel - t0, commits: m.commits, renderMs: m.renderMs, longas: lt.filter((x) => x.d > 50).length, maiorTarefa: lt.reduce((a, x) => Math.max(a, x.d), 0), loaf, top, origens, semEntrada: m.t0 === 0 };
});

const resultados = [];
let t0Salvo = 0;
const salvar = () => writeFileSync(OUT, JSON.stringify({ quando: new Date().toISOString(), url: BASE, projeto: info, reps: REPS, react: REACT, erros, resultados }, null, 1));
/** Mede `fn` (uma interação real) `reps` vezes; `preparo` roda antes de cada repetição (fora da medição); `limpa` depois. */
async function perfilIni() { await cdp.send('Profiler.stop').catch(() => {}); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
async function perfilFim() {
  const { profile } = await cdp.send('Profiler.stop');
  const porId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  profile.samples.forEach((id, i) => {
    const n = porId.get(id); const cf = n.callFrame;
    if (['(idle)', '(program)', '(garbage collector)'].includes(cf.functionName) && cf.functionName !== '(garbage collector)') return;
    const k = `${cf.functionName || '(anon)'} ${cf.url.replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, '')}:${cf.lineNumber + 1}`;
    self.set(k, (self.get(k) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
  });
  return [...self].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => [k, r1(v)]);
}
async function medir(grupo, nome, fn, { reps = REPS, preparo, limpa, espera = 700 } = {}) {
  if (SO && !SO.test(`${grupo} ${nome}`)) return { n: 0 };
  const amostras = [];
  let erro = null;
  let perfil = null;
  for (let i = 0; i < reps; i++) {
    try {
      if (preparo) await preparo(i);
      if (PERFIL && i === Math.min(PERFIL_REP, reps - 1)) await perfilIni();
      await begin();
      await fn(i);
      await sleep(espera);
      amostras.push(await end());
      if (PERFIL && i === Math.min(PERFIL_REP, reps - 1)) perfil = await perfilFim();
      if (limpa) await limpa(i);
    } catch (e) { erro = String(e.message ?? e).split('\n')[0].slice(0, 120); await page.evaluate(() => { window.__m.on = false; }).catch(() => {}); await fecharTudo().catch(() => {}); break; }
  }
  const ok = amostras.filter((a) => !a.semEntrada);
  const r = {
    grupo, nome, n: ok.length, frio: ok[0] ? r1(ok[0].resposta) : null,
    resp: med(ok.map((a) => a.resposta)), respPior: pior(ok.map((a) => a.resposta)),
    est: med(ok.map((a) => a.estavel)), estPior: pior(ok.map((a) => a.estavel)),
    commits: med(ok.map((a) => a.commits)), renderMs: med(ok.map((a) => a.renderMs)),
    longas: pior(ok.map((a) => a.longas)), maior: pior(ok.map((a) => a.maiorTarefa)),
    top: ok.find((a) => a.top.length)?.top ?? [], origens: ok.find((a) => a.origens?.length)?.origens ?? [], loaf: ok.map((a) => a.loaf).sort((a, b) => (b[0]?.d ?? 0) - (a[0]?.d ?? 0))[0] ?? [], erro, perfil,
  };
  for (const k of ['resp', 'respPior', 'est', 'estPior', 'renderMs', 'maior']) if (r[k] != null) r[k] = r1(r[k]);
  resultados.push(r);
  salvar();
  const linha = `${grupo} | ${nome} | n=${r.n} frio ${r.frio} | resp ${r.resp}/${r.respPior} | est ${r.est}/${r.estPior} | commits ${r.commits} | longas ${r.longas} maior ${r.maior}${erro ? ' | ERRO ' + erro : ''}`;
  console.error(linha);
  return r;
}

async function fecharTudo() {
  await page.evaluate(() => { const f = window.__hestia.useFamilia; if (f.getState().aberta) f.getState().ocultar(); });
  for (let i = 0; i < 5; i++) {
    const aberto = await page.evaluate(() => {
      const vis = (el) => !!el && el.offsetParent !== null;
      return {
        dialogo: [...document.querySelectorAll('[role="dialog"]')].some(vis) || window.__hestia.useUi.getState().dialog !== null || window.__hestia.useUi.getState().fileMenu,
        pal: vis(document.querySelector('.pal-janela')), circ: vis(document.querySelector('.circ-janela')),
        fundo: [...document.querySelectorAll('.fam-dback, .modal-backdrop, .dlg-backdrop, [class*="backdrop"]')].some(vis),
      };
    });
    if (!aberto.dialogo && !aberto.pal && !aberto.circ && !aberto.fundo) break;
    if (aberto.fundo) await page.mouse.click(3, 3).catch(() => {});
    if (aberto.pal) await page.locator('.pal-fechar').first().click({ timeout: 1500 }).catch(() => {});
    if (aberto.circ) await page.locator('.circ-janela').getByRole('button', { name: /Fechar/ }).first().click({ timeout: 1500 }).catch(() => {});
    await page.keyboard.press('Escape');
    await sleep(120);
  }
  await page.evaluate(() => { const u = window.__hestia.useUi; if (u.getState().dialog !== null || u.getState().fileMenu) u.setState({ dialog: null, dialogArg: null, fileMenu: false }); });
}
/** Último recurso: recarrega a página e o projeto (um botão deixou algo aberto que a limpeza não conhece). */
async function recarregar() {
  console.error('  (recarregando a página para recuperar)');
  await page.reload();
  await page.waitForFunction(() => window.__hestia, null, { timeout: 180000 });
  await page.evaluate(({ texto }) => { const h = window.__hestia; h.editor.load(h.model.migrateProject(JSON.parse(texto)), 'lag.hestia.json'); h.useUi.setState({ tela: 'editor' }); }, { texto });
  await page.waitForSelector('.canvas-wrap canvas', { timeout: 120000 });
  await sleep(2500);
  await page.evaluate(() => window.__hestia.editor.zoomExtents());
  await sleep(500);
}
async function sadio() {
  const ok = await page.locator('.ribbon-tabs .rtab:visible').first().click({ timeout: 2500, trial: true }).then(() => true).catch(() => false);
  if (!ok) await recarregar();
}
async function repor({ view = 'plan', selection = [] } = {}) {
  await fecharTudo();
  await sadio();
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.evaluate(({ view, selection }) => {
    document.activeElement?.blur?.(); // o foco num campo (busca de comandos) engole Delete, Ctrl+A etc.
    const u = window.__hestia.useUi;
    u.setState({ tool: 'select', selection, view, levelId: 'lv_0', ribbon: 'arquitetura' });
  }, { view, selection });
  await sleep(250);
}
const aba = (nome) => page.locator('.ribbon-tabs .rtab:visible', { hasText: new RegExp(`^${nome}$`) }).first();
const mundoParaPagina = async (x, y) => page.evaluate(({ x, y }) => {
  const r = document.querySelector('.canvas-wrap').getBoundingClientRect();
  const vp = window.__hestia.editor.viewport();
  return { x: r.x + vp.width / 2 + (x - vp.cx) * vp.zoom, y: r.y + vp.height / 2 - (y - vp.cy) * vp.zoom };
}, { x, y });
/** Acha o k-ésimo botão visível e habilitado da faixa pelo rótulo (aria-label ou texto) e o marca; o clique é real (Playwright). */
async function clicarFaixa(nome, k = 0, opcoes = {}) {
  const ok = await page.evaluate(({ nome, k }) => {
    document.querySelectorAll('[data-perf-alvo]').forEach((e) => e.removeAttribute('data-perf-alvo'));
    const rot = (e) => (e.getAttribute('aria-label') || e.title || e.textContent || '').trim().replace(/\s+/g, ' ');
    const base = [...document.querySelectorAll('.ribbon button')].filter((e) => e.offsetParent && !e.closest('.fit-measure') && !e.disabled && !e.classList.contains('fit-more'));
    let els = base.filter((e) => rot(e).slice(0, 40) === nome);
    if (!els.length) els = base.filter((e) => rot(e).startsWith(nome + ' (') || (e.textContent || '').trim().replace(/ ▾$/, '') === nome);
    if (!els[k]) return false;
    els[k].setAttribute('data-perf-alvo', '1');
    return true;
  }, { nome, k });
  if (!ok) throw new Error(`botão da faixa não encontrado: ${nome}`);
  await page.locator('[data-perf-alvo="1"]').first().click({ timeout: 4000, ...opcoes });
}

// ---------- fases ----------
const t0Geral = Date.now();

if (FASES.includes('abas')) try {
  const abas = (await page.$$eval('.ribbon-tabs .rtab', (els) => els.filter((e) => e.offsetParent && !e.classList.contains('file') && !e.classList.contains('contextual')).map((e) => e.textContent.trim())));
  const unicas = [...new Set(abas)];
  for (const nome of unicas) {
    await repor();
    const alt = nome === 'Vista' ? 'Gerenciar' : 'Vista';
    await medir('abas', `aba ${nome}`, () => aba(nome).click(), { preparo: () => aba(alt).click().then(() => sleep(300)), espera: 500 });
  }
  await repor();
  await medir('abas', 'Arquivo (menu)', () => page.locator('.ribbon-tabs .rtab.file').click(), { limpa: fecharTudo, espera: 500 });
  await medir('abas', 'minimizar/expandir faixa', () => page.locator('.rtab-min').click(), { limpa: () => page.locator('.rtab-min').click(), espera: 400 });
} catch (e) { console.error('FASE abas interrompida:', String(e.message).split('\n')[0].slice(0, 160)); await recarregar().catch(() => {}); }

if (FASES.includes('botoes')) try {
  // Cada botão da faixa, de cada aba: clique real e volta. A classificação do que abriu (ferramenta, janela) vem do estado depois.
  const PULAR = /^(Mais|Salvar|Exportar|Importar|Imprimir|Publicar|Renderizar|Galeria de renderização|Limpar não usados|Excluir|Sincronizar|Desvincular|Compartilhar link|Entrar na sessão|Gerenciador de macros|Vincular|Nuvem de pontos|Imagem|Tubos e conexões|Importar|Carregar|Colar|Recortar|Interface do usuário|Fechar ocultas|Janelas|Alternar janelas|Lado a lado|Publicar pranchas|Transferir padrões|Mais painéis)/;
  const abas = [...new Set(await page.$$eval('.ribbon-tabs .rtab', (els) => els.filter((e) => e.offsetParent && !e.classList.contains('file') && !e.classList.contains('contextual')).map((e) => e.textContent.trim())))];
  for (const nomeAba of abas) {
    await repor();
    await aba(nomeAba).click(); await sleep(300);
    const rotulos = await page.$$eval('.ribbon button', (els) => els.filter((e) => e.offsetParent && !e.closest('.fit-measure') && !e.disabled && !e.classList.contains('fit-more')).map((e) => (e.getAttribute('aria-label') || e.title || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)));
    const vistos = new Map();
    for (const rot of rotulos) {
      if (!rot || PULAR.test(rot)) continue;
      try {
      const k = vistos.get(rot) ?? 0; vistos.set(rot, k + 1);
      await repor();
      await aba(nomeAba).click(); await sleep(200);
      const idx = await page.evaluate(({ rot, k }) => {
        const els = [...document.querySelectorAll('.ribbon button')].filter((e) => e.offsetParent && !e.closest('.fit-measure') && !e.disabled && !e.classList.contains('fit-more'));
        const nomes = els.map((e) => (e.getAttribute('aria-label') || e.title || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40));
        let c = -1; for (let i = 0; i < nomes.length; i++) if (nomes[i] === rot && ++c === k) return i;
        return -1;
      }, { rot, k });
      if (idx < 0) continue;
      let efeito = '';
      await medir('botoes', `${nomeAba} > ${rot}${k ? ` (${k + 1})` : ''}`, async () => {
        await clicarFaixa(rot, k, { timeout: 4000 });
      }, {
        reps: Math.min(REPS, 3), espera: 450,
        preparo: async () => { await repor(); await aba(nomeAba).click(); await sleep(150); },
        limpa: async () => { efeito = await page.evaluate(() => { const s = window.__hestia.useUi.getState(); return `${s.tool}|${s.dialog ?? ''}|${[...document.querySelectorAll('[role=dialog],.pal-janela,.circ-janela')].filter((e) => e.offsetParent).length}`; }); await fecharTudo(); },
      });
      resultados.at(-1).efeito = efeito;
      } catch (e) { console.error('  falha no botão', rot, String(e.message).split('\n')[0].slice(0, 100)); await recarregar().catch(() => {}); }
    }
  }
} catch (e) { console.error('FASE botoes interrompida:', String(e.message).split('\n')[0].slice(0, 160)); await recarregar().catch(() => {}); }

if (FASES.includes('modais')) try {
  // Modais e painéis principais por clique real na faixa.
  const abrir = [
    ['Circuitos (elétrica)', 'Analisar', 'Circuitos'], ['Verificar rede', 'Analisar', 'Verificar rede'], ['Quadro de cargas', 'Analisar', 'Quadro de cargas'],
    ['Quantitativos', 'Analisar', 'Quantitativos'], ['Diagrama unifilar', 'Analisar', 'Diagrama unifilar'], ['Conferir elétrica', 'Analisar', 'Conferir elétrica'],
    ['Navegador de sistemas', 'Analisar', 'Navegador de sistemas'], ['Materiais', 'Gerenciar', 'Materiais'], ['Unidades do projeto', 'Gerenciar', 'Unidades do projeto'],
    ['Estilos de objeto', 'Gerenciar', 'Estilos de objeto'], ['Biblioteca de móveis', 'Arquitetura', 'Biblioteca'], ['Criador de componentes', 'Arquitetura', 'Criador de componentes'],
    ['Gerenciar níveis', 'Arquitetura', 'Gerenciar níveis'], ['Visibilidade/Gráficos', 'Vista', 'Visibilidade/Gráficos'], ['Informações do projeto', 'Gerenciar', 'Informações do projeto'],
    ['Orçamento', 'Arquitetura', 'Orçamento'],
  ];
  for (const [nome, ab, bt] of abrir) {
    await repor();
    await aba(ab).click({ timeout: 4000 }).catch(() => fecharTudo()); await sleep(250);
    await medir('modais', `abrir ${nome}`, () => clicarFaixa(bt), { limpa: fecharTudo, preparo: () => aba(ab).click().then(() => sleep(150)), espera: 600 });
  }
  // Menu Arquivo > opções e configurações pelo estado (o menu e os diálogos de ajuda não têm botão único na faixa).
  for (const d of ['shortcuts', 'units', 'start']) {
    await repor();
    await medir('modais', `abrir diálogo ${d} (estado)`, () => page.evaluate((d) => window.__hestia.useUi.setState({ dialog: d }), d), { limpa: fecharTudo, espera: 500 });
  }
  // Janela de propriedades e navegador de projeto (acoplados).
  await repor();
  await medir('modais', 'fechar/abrir Propriedades', () => page.getByRole('button', { name: /Mostrar\/ocultar propriedades/ }).first().click(), { limpa: () => page.getByRole('button', { name: /Mostrar\/ocultar propriedades/ }).first().click(), espera: 500 });
  await medir('modais', 'fechar/abrir Navegador', () => page.getByRole('button', { name: /Mostrar\/ocultar navegador/ }).first().click(), { limpa: () => page.getByRole('button', { name: /Mostrar\/ocultar navegador/ }).first().click(), espera: 500 });
} catch (e) { console.error('FASE modais interrompida:', String(e.message).split('\n')[0].slice(0, 160)); await recarregar().catch(() => {}); }

async function selecionarPorId(id) { await page.evaluate((id) => window.__hestia.useUi.setState({ selection: [id] }), id); }

if (FASES.includes('selecao')) try {
  await repor();
  const alvos = await page.evaluate(() => {
    const p = window.__hestia.editor.project;
    const pick = (f) => Object.values(p.elements).find((e) => e.levelId === 'lv_0' && f(e));
    const w = pick((e) => e.kind === 'wall' && e.id === 's_w_s');
    const tom = pick((e) => e.kind === 'component' && e.familyId === 'fam_tomada_2p_t');
    const mov = pick((e) => e.kind === 'component' && e.familyId === 'fam_sofa');
    const qd = pick((e) => e.kind === 'component' && e.familyId === 'fam_quadro_distribuicao_eletrico');
    const tubo = pick((e) => e.kind === 'component' && e.familyId === 'fam_eletroduto_rigido');
    return { w: w && { id: w.id, x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }, tom: tom && { id: tom.id, x: tom.x, y: tom.y }, mov: mov && { id: mov.id, x: mov.x, y: mov.y }, qd: qd && { id: qd.id, x: qd.x, y: qd.y }, tubo: tubo && { id: tubo.id, x: tubo.x, y: tubo.y } };
  });
  const clicarMundo = async (x, y) => { const p = await mundoParaPagina(x, y); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); };
  for (const [nome, a] of [['parede', alvos.w], ['tomada', alvos.tom], ['móvel (sofá)', alvos.mov], ['quadro elétrico', alvos.qd], ['eletroduto', alvos.tubo]]) {
    if (!a) continue;
    await medir('selecao', `selecionar ${nome} (planta, clique)`, () => clicarMundo(a.x, a.y), { preparo: async () => { await page.evaluate(() => window.__hestia.useUi.setState({ selection: [] })); await sleep(200); }, espera: 600 });
  }
  await medir('selecao', 'limpar seleção (clique no vazio)', () => clicarMundo(-1.5, -1.5), { preparo: () => selecionarPorId(alvos.tom.id).then(() => sleep(300)), espera: 500 });
  await medir('selecao', 'seleção por janela (caixa 6x6 m)', async () => {
    const a = await mundoParaPagina(-0.5, -0.5); const b = await mundoParaPagina(7.5, 9.5);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
  }, { preparo: async () => { await page.evaluate(() => window.__hestia.useUi.setState({ selection: [] })); await sleep(200); }, espera: 800 });
  await medir('selecao', 'Ctrl+A (selecionar tudo do nível)', () => page.keyboard.press('Control+a'), { preparo: async () => { await page.evaluate(() => window.__hestia.useUi.setState({ selection: [] })); await sleep(200); }, espera: 800 });
  // 3D
  await repor({ view: '3d' });
  await sleep(4000);
  const centro = await page.evaluate(() => { const r = document.querySelector('.canvas-wrap canvas')?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (centro) {
    await medir('selecao', 'selecionar elemento (3D, clique no centro)', async () => { await page.mouse.move(centro.x, centro.y); await page.mouse.down(); await page.mouse.up(); }, { preparo: async () => { await page.evaluate(() => window.__hestia.useUi.setState({ selection: [] })); await sleep(300); }, espera: 800 });
  }
  await repor();
} catch (e) { console.error('FASE selecao interrompida:', String(e.message).split('\n')[0].slice(0, 160)); await recarregar().catch(() => {}); }

async function passeio(nome, grupo, { quadros = 90, preparo } = {}) {
  // Mouse real sobre a planta: percorre o sobrado em zigue-zague com 1 evento por ~16 ms. Mede CPU por evento (CDP) e quadros.
  if (preparo) await preparo();
  const a = await mundoParaPagina(0.3, 0.3); const b = await mundoParaPagina(7.7, 9.7);
  await page.mouse.move(a.x, a.y); await sleep(300);
  if (PERFIL) await perfilIni();
  await begin();
  const m0 = await metricas();
  const tIni = Date.now();
  for (let i = 1; i <= quadros; i++) {
    const f = i / quadros;
    const x = a.x + (b.x - a.x) * f + Math.sin(i / 4) * 40;
    const y = a.y + (b.y - a.y) * ((i % 30) / 30);
    await page.mouse.move(x, y);
    const alvo = tIni + i * 16; const w = alvo - Date.now(); if (w > 0) await sleep(w);
  }
  const m1 = await metricas();
  await sleep(300);
  const r = await end();
  const perfil = PERFIL ? await perfilFim() : null;
  const tarefa = (m1.TaskDuration - m0.TaskDuration) * 1000;
  const script = (m1.ScriptDuration - m0.ScriptDuration) * 1000;
  const layout = (m1.LayoutDuration - m0.LayoutDuration + (m1.RecalcStyleDuration - m0.RecalcStyleDuration)) * 1000;
  const res = { grupo, nome, n: 1, frio: null, resp: r1(tarefa / quadros), respPior: null, est: r1(script / quadros), estPior: r1(layout / quadros), origens: r.origens, commits: r.commits, commitsPorEvento: r1(r.commits / quadros), renderMs: r1(r.renderMs), longas: r.longas, maior: r1(r.maiorTarefa), top: r.top, loaf: r.loaf, perfil, mouse: { cpuPorEventoMs: r1(tarefa / quadros), scriptPorEventoMs: r1(script / quadros), layoutPorEventoMs: r1(layout / quadros), eventos: quadros } };
  resultados.push(res);
  salvar();
  console.error(`${grupo} | ${nome} | CPU/evento ${res.mouse.cpuPorEventoMs} ms (script ${res.mouse.scriptPorEventoMs}, estilo+layout ${res.mouse.layoutPorEventoMs}) | commits ${r.commits} (${res.commitsPorEvento}/evento) | longas ${r.longas} maior ${res.maior}`);
}

if (FASES.includes('mouse')) try {
  await repor();
  await passeio('mouse sobre a planta (Selecionar)', 'mouse');
  const ferr = [['Parede', 'Arquitetura', 'Parede'], ['Eletroduto', 'Sistemas', 'Eletroduto'], ['Tubo', 'Sistemas', 'Tubo'], ['Tomada', 'Sistemas', 'Tomada'], ['Quadro', 'Sistemas', 'Quadro'], ['Caixa', 'Sistemas', 'Caixa'], ['Luminária', 'Sistemas', 'Luminária'], ['Componente', 'Arquitetura', 'Componente'], ['Porta', 'Arquitetura', 'Porta'], ['Cota alinhada', 'Anotar', 'Alinhada'], ['Piso', 'Arquitetura', 'Piso']];
  for (const [nome, ab, bt] of ferr) {
    await repor();
    await passeio(`mouse com ferramenta ${nome}`, 'mouse', { preparo: async () => { await aba(ab).click(); await sleep(200); await clicarFaixa(bt); await sleep(500); } });
    await page.keyboard.press('Escape');
  }
  // Eletroduto com o primeiro ponto já dado (prévia do traçado segue o mouse).
  await repor();
  await passeio('mouse com Eletroduto após o 1º clique (prévia)', 'mouse', {
    preparo: async () => { await aba('Sistemas').click(); await sleep(200); await clicarFaixa('Eletroduto'); await sleep(400); const p = await mundoParaPagina(1.5, 8.0); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); await sleep(300); },
  });
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await repor();
  await passeio('mouse com Parede após o 1º clique (prévia)', 'mouse', {
    preparo: async () => { await aba('Arquitetura').click(); await sleep(200); await clicarFaixa('Parede'); await sleep(400); const p = await mundoParaPagina(1.0, 1.0); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); await sleep(300); },
  });
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // Atalhos de ferramenta (duas letras do perfil padrão) e retorno.
  await repor();
  for (const [nome, seq] of [['Parede (WA)', 'wa'], ['Porta (DR)', 'dr'], ['Janela (WN)', 'wn'], ['Mover (MV)', 'mv'], ['Cota (DI)', 'di']]) {
    await medir('atalhos', `atalho ${nome}`, async () => { await page.locator('.canvas-wrap').hover({ position: { x: 300, y: 300 } }); await page.keyboard.press(seq[0]); await page.keyboard.press(seq[1]); }, { limpa: async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(150); }, espera: 500 });
  }
} catch (e) { console.error('FASE mouse interrompida:', String(e.message).split('\n')[0].slice(0, 160)); await recarregar().catch(() => {}); }

if (FASES.includes('digitar')) try {
  await repor();
  const comp = await page.evaluate(() => Object.values(window.__hestia.editor.project.elements).find((e) => e.kind === 'component' && e.familyId === 'fam_tomada_2p_t' && e.levelId === 'lv_0')?.id);
  const wall = 's_w_s';
  for (const [nome, id] of [['tomada', comp], ['parede', wall]]) {
    await repor({ selection: [id] });
    await sleep(500);
    const campo = page.locator('input.input.num:visible').first();
    const existe = await campo.count();
    if (!existe) { console.error('sem campo de texto nas propriedades de', nome); continue; }
    await campo.click();
    await medir('digitar', `digitar em campo de propriedades (${nome}, por tecla)`, async () => { for (const ch of '1234') { await page.keyboard.press(ch); await sleep(40); } }, { reps: 3, limpa: async () => { await page.keyboard.press('Escape'); await sleep(200); }, espera: 500 });
    await page.keyboard.press('Escape');
  }
  // Campo de nome do circuito (painel Circuitos).
  await repor();
  await aba('Analisar').click(); await sleep(250);
  await clicarFaixa('Circuitos'); await sleep(1200);
  const campoC = page.locator('.circ-janela input[type="text"]').first();
  if (await campoC.count()) {
    await campoC.click();
    await medir('digitar', 'digitar no painel Circuitos (nome, por tecla)', async () => { for (const ch of 'abcd') { await page.keyboard.press(ch); await sleep(40); } }, { reps: 3, espera: 500 });
  }
  await fecharTudo();
} catch (e) { console.error('FASE digitar interrompida:', String(e.message).split('\n')[0].slice(0, 160)); await recarregar().catch(() => {}); }

if (FASES.includes('historico')) try {
  await repor();
  const id = await page.evaluate(() => Object.values(window.__hestia.editor.project.elements).find((e) => e.kind === 'component' && e.familyId === 'fam_tomada_2p_t' && e.levelId === 'lv_0')?.id);
  await medir('historico', 'excluir elemento (Delete)', () => page.keyboard.press('Delete'), { reps: 1, preparo: () => repor({ selection: [id] }), espera: 600 });
  await medir('historico', 'desfazer (Ctrl+Z)', () => page.keyboard.press('Control+z'), { reps: 1, espera: 700 });
  await medir('historico', 'refazer (Ctrl+Y)', () => page.keyboard.press('Control+y'), { reps: 1, espera: 700 });
  // Repetição: apaga, desfaz, refaz, desfaz (restaura).
  for (let i = 0; i < 4; i++) {
    await repor({ selection: [id] });
    await page.keyboard.press('Delete'); await sleep(500);
    await medir('historico', 'desfazer (Ctrl+Z) pós-exclusão', () => page.keyboard.press('Control+z'), { reps: 1, espera: 600 });
    await medir('historico', 'refazer (Ctrl+Y) pós-desfazer', () => page.keyboard.press('Control+y'), { reps: 1, espera: 600 });
    await page.keyboard.press('Control+z'); await sleep(500);
  }
  // Botões Desfazer/Refazer da barra de acesso rápido.
  await repor({ selection: [id] });
  await page.keyboard.press('Delete'); await sleep(500);
  await medir('historico', 'botão Desfazer (barra rápida)', () => page.locator('button[aria-label="Desfazer"]:visible').first().click(), { reps: 1, espera: 600 });
  await medir('historico', 'botão Refazer (barra rápida)', () => page.locator('button[aria-label="Refazer"]:visible').first().click(), { reps: 1, espera: 600 });
  await page.locator('button[aria-label="Desfazer"]:visible').first().click(); await sleep(500);
} catch (e) { console.error('FASE historico interrompida:', String(e.message).split('\n')[0].slice(0, 160)); await recarregar().catch(() => {}); }

if (FASES.includes('vistas')) try {
  await repor();
  await medir('vistas', 'planta → 3D (botão Vista 3D)', () => page.locator('button:visible[aria-label="Vista 3D"], button:visible[title="Vista 3D"]').first().click(), { reps: 3, preparo: () => repor(), espera: 3500 });
  await medir('vistas', '3D → planta (aba do Térreo)', () => page.locator('[role="tab"]:visible, .view-tab:visible', { hasText: /Térreo/ }).first().click(), { reps: 3, preparo: async () => { await repor({ view: '3d' }); await sleep(2500); }, espera: 1500 });
  await medir('vistas', 'planta → corte (botão Corte)', () => page.locator('button:visible[aria-label="Corte"], button:visible[title="Corte"]').first().click(), { reps: 1, preparo: () => repor(), limpa: () => page.keyboard.press('Escape'), espera: 800 });
  await repor();
  const niveis = await page.evaluate(() => window.__hestia.editor.project.levels.map((l) => l.id));
  await medir('vistas', 'trocar de pavimento (levelId)', (i) => page.evaluate(([lv]) => window.__hestia.useUi.setState({ levelId: lv }), [niveis[(i + 1) % 2]]), { reps: 6, espera: 600 });
  await repor();
  await medir('vistas', 'zoom extents (Enquadrar tudo)', () => page.getByRole('button', { name: /Enquadrar tudo/ }).first().click(), { reps: 4, espera: 500 });
  await medir('vistas', 'roda do mouse (zoom) 5 passos', async () => { const p = await mundoParaPagina(4, 5); await page.mouse.move(p.x, p.y); for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, i % 2 ? 120 : -120); await sleep(20); } }, { reps: 4, espera: 500 });
} catch (e) { console.error('FASE vistas interrompida:', String(e.message).split('\n')[0].slice(0, 160)); await recarregar().catch(() => {}); }

const saida = { quando: new Date().toISOString(), url: BASE, projeto: info, reps: REPS, react: REACT, duracaoS: Math.round((Date.now() - t0Geral) / 1000), erros, resultados };
writeFileSync(OUT, JSON.stringify(saida, null, 1));
console.log('| grupo | ação | n | resposta mediana / pior (ms) | estável mediana / pior (ms) | commits | tarefas longas | maior tarefa (ms) |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of resultados) {
  if (r.mouse) console.log(`| ${r.grupo} | ${r.nome} | ${r.mouse.eventos} ev | CPU ${r.mouse.cpuPorEventoMs} ms/evento | script ${r.mouse.scriptPorEventoMs} / estilo+layout ${r.mouse.layoutPorEventoMs} | ${r.commits} | ${r.longas} | ${r.maior} |`);
  else console.log(`| ${r.grupo} | ${r.nome}${r.efeito ? ` [${r.efeito}]` : ''} | ${r.n} | ${r.resp} / ${r.respPior} | ${r.est} / ${r.estPior} | ${r.commits} | ${r.longas} | ${r.maior} |${r.erro ? ' ERRO ' + r.erro : ''}`);
}
await browser.close();
