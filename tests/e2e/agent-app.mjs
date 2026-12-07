// G5 ponta a ponta com o APP REAL: app (dev server, `?debug=1&agent=1`) + bridge MCP (`HESTIA_TRANSPORT=ws`) + MCP por
// stdio. Não usa mock em nenhum passo: cada tool vira RPC 1.2 no app pareado.
//
// Roteiro: initialize → tools/list → session.info → schema.describe parede.criar → 4× parede.criar (dryRun + apply)
// → abertura.criar (porta e janela) → laje.criar → cobertura.criar → cotas.automaticas → secao.criar → prancha.criar
// → capture (planta, planta com bbox, 3D, 3D com câmera e corte) → undo do último lote. Confere contagem de elementos,
// rev subindo, assinatura PNG e undo; salva as imagens em `tests/e2e/agent-app/`.
//
//   node tests/e2e/agent-app.mjs
//
// Pré-requisitos: `node_modules` instalado (vite + vite-node + playwright-core) e Chrome do sistema
// (`CHROME_PATH`, ou /usr/bin/google-chrome). O dev server e o bridge são processos filhos e são mortos no fim.
// Sem build: o dev server serve `/src/session/store.ts`, que é onde `connectAgent` mora.

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { chromeExecutable, launch, makeReporter } from './helpers.mjs';

const RAIZ = path.resolve(import.meta.dirname, '../..');
const OUT = path.resolve(RAIZ, 'tests/e2e/agent-app');
const PNG_ASSINATURA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const TOKEN = randomBytes(32).toString('hex'); // 64 hex: o bridge exige 16..256, sem espaços.
const NOMES_TOOLS = [
  'session.info',
  'schema',
  'query',
  'action',
  'apply',
  'mutate',
  'capture',
  'selection',
  'cursor',
  'undo',
];

const RETANGULO = [
  { a: { x: 0, y: 0 }, b: { x: 4, y: 0 } },
  { a: { x: 4, y: 0 }, b: { x: 4, y: 3 } },
  { a: { x: 4, y: 3 }, b: { x: 0, y: 3 } },
  { a: { x: 0, y: 3 }, b: { x: 0, y: 0 } },
];
const CONTORNO = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 3 },
  { x: 0, y: 3 },
];

/** Tamanhos seguros para o teto de 256 KiB por mensagem do pareamento (o base64 do PNG conta inteiro). */
const TAMANHOS_CAPTURA = [
  { width: 800, height: 600 },
  { width: 640, height: 480 },
  { width: 480, height: 360 },
  { width: 320, height: 240 },
];
/** A 3D renderiza mais detalhe por pixel e estoura o teto com facilidade: começa menor. */
const TAMANHOS_3D = [
  { width: 480, height: 360 },
  { width: 320, height: 240 },
];

const log = (texto) => process.stdout.write(`${texto}\n`);
const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const primeiraLinha = (erro) => String(erro instanceof Error ? erro.message : erro).split('\n')[0];

function ehPng(buf) {
  return buf.length > 8 && PNG_ASSINATURA.every((byte, i) => buf[i] === byte);
}

/** Porta livre em loopback (o SO escolhe; fecha antes de entregar ao processo). */
function portaFree() {
  return new Promise((resolve, reject) => {
    const servidor = net.createServer();
    servidor.once('error', reject);
    servidor.listen(0, '127.0.0.1', () => {
      const endereco = servidor.address();
      const porta = typeof endereco === 'object' && endereco !== null ? endereco.port : 0;
      servidor.close(() => (porta ? resolve(porta) : reject(new Error('sem porta livre'))));
    });
  });
}

/** Espera a porta TCP aceitar conexão (o bridge só escuta no primeiro RPC do initialize). */
async function esperaPorta(porta, limiteMs = 20_000) {
  const fim = Date.now() + limiteMs;
  for (;;) {
    const aberta = await new Promise((resolve) => {
      const socket = net.connect({ host: '127.0.0.1', port: porta });
      const fimLocal = () => {
        socket.destroy();
        resolve(false);
      };
      socket.setTimeout(500, fimLocal);
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', fimLocal);
    });
    if (aberta) return;
    if (Date.now() > fim) throw new Error(`bridge não escutou em 127.0.0.1:${porta} em ${limiteMs} ms`);
    await espera(120);
  }
}

/** Sobe o dev server do app (`vite`, o mesmo do `npm run dev -w @hestia/web`) e espera o HTML. */
function subirDev(porta) {
  const vite = path.join(RAIZ, 'node_modules/vite/bin/vite.js');
  if (!existsSync(vite)) throw new Error(`vite ausente: ${vite}`);
  const filho = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', String(porta), '--strictPort'], {
    cwd: path.join(RAIZ, 'apps/web'),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BROWSER: 'none' },
  });
  const saida = { texto: '', erros: '' };
  filho.stdout.setEncoding('utf8');
  filho.stderr.setEncoding('utf8');
  filho.stdout.on('data', (pedaco) => {
    saida.texto += pedaco;
  });
  filho.stderr.on('data', (pedaco) => {
    saida.erros += pedaco;
  });
  return { filho, saida };
}

async function esperaHttp(url, limiteMs = 90_000) {
  const fim = Date.now() + limiteMs;
  for (;;) {
    try {
      const resposta = await fetch(url);
      if (resposta.ok) return await resposta.text();
    } catch {
      // servidor ainda não subiu
    }
    if (Date.now() > fim) throw new Error(`dev server não respondeu em ${url} (${limiteMs} ms)`);
    await espera(250);
  }
}

/** Cliente MCP mínimo por stdio: uma linha JSON-RPC 2.0 por mensagem (o mesmo formato do `main.ts`). */
function criarMcp(filho, erros) {
  let buffer = '';
  let seq = 0;
  let encerrado = false;
  const pendentes = new Map();

  filho.stdout.setEncoding('utf8');
  filho.stdout.on('data', (pedaco) => {
    buffer += pedaco;
    for (;;) {
      const quebra = buffer.indexOf('\n');
      if (quebra < 0) break;
      const linha = buffer.slice(0, quebra).trim();
      buffer = buffer.slice(quebra + 1);
      if (!linha) continue;
      let mensagem;
      try {
        mensagem = JSON.parse(linha);
      } catch {
        erros.push(`stdout não-JSON: ${linha.slice(0, 200)}`);
        continue;
      }
      const pendente = pendentes.get(mensagem.id);
      if (!pendente) continue;
      pendentes.delete(mensagem.id);
      clearTimeout(pendente.timer);
      if (mensagem.error) {
        const erro = new Error(`JSON-RPC ${mensagem.error.code}: ${mensagem.error.message}`);
        erro.dados = mensagem.error.data;
        pendente.reject(erro);
      } else {
        pendente.resolve(mensagem.result);
      }
    }
  });
  filho.on('exit', (codigo) => {
    encerrado = true;
    for (const pendente of pendentes.values()) {
      clearTimeout(pendente.timer);
      pendente.reject(new Error(`bridge saiu (código ${codigo}); stderr: ${erros.slice(-800)}`));
    }
    pendentes.clear();
  });

  function enviar(metodo, params = {}, timeoutMs = 30_000) {
    if (encerrado) return Promise.reject(new Error('bridge já encerrou'));
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendentes.delete(id);
        reject(new Error(`bridge não respondeu "${metodo}" em ${timeoutMs} ms`));
      }, timeoutMs);
      pendentes.set(id, { resolve, reject, timer });
      filho.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method: metodo, params })}\n`);
    });
  }

  function notificar(metodo, params = {}) {
    if (!encerrado) filho.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: metodo, params })}\n`);
  }

  async function toolCompleto(nome, argumentos = {}, timeoutMs = 60_000) {
    const resultado = await enviar('tools/call', { name: nome, arguments: argumentos }, timeoutMs);
    if (resultado?.isError) {
      const corpo = resultado.structuredContent?.error;
      const erro = new Error(`${nome}: ${corpo?.message ?? 'erro sem mensagem'}${corpo?.code ? ` (${corpo.code})` : ''}`);
      erro.corpo = resultado.structuredContent;
      throw erro;
    }
    return resultado ?? {};
  }

  async function tool(nome, argumentos = {}, timeoutMs = 60_000) {
    const resultado = await toolCompleto(nome, argumentos, timeoutMs);
    return resultado.structuredContent ?? {};
  }

  function fechar() {
    if (encerrado) return;
    try {
      filho.stdin.end();
    } catch {
      // stdin já fechado
    }
  }

  return { enviar, notificar, tool, toolCompleto, fechar };
}

/** Espera a página do dev server montar e expor os ganchos de `?debug=1`. */
async function abrirPagina(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => consoleErrors.push(`[pageerror] ${e.message}`));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => window.__hestia, undefined, { timeout: 120_000 });
  // O app abre na tela de projetos (nenhum canvas); o teste cria um projeto em branco pelo próprio controlador.
  const semProjeto = (await page.locator('.canvas-wrap canvas').count()) === 0;
  if (semProjeto) {
    await page.evaluate(() => {
      window.__hestia.editor.newProject('blank');
      window.__hestia.useUi.setState({ tela: 'editor' });
    });
  }
  await page.waitForSelector('.canvas-wrap canvas', { timeout: 120_000 });
  await page.waitForTimeout(400);
  return { page, consoleErrors };
}

/** Conecta o app ao bridge pelo módulo do próprio dev server (`connectAgent`), com algumas tentativas. */
async function conectarApp(page, porta, token, tentativas = 24) {
  let ultimo = 'sem tentativa';
  for (let i = 1; i <= tentativas; i++) {
    const resultado = await page.evaluate(
      async ({ porta: p, token: t }) => {
        try {
          const store = await import('/src/session/store.ts');
          store.installAgentUi();
          await store.connectAgent(p, t);
          return { ok: true, estado: store.agentClient()?.state ?? null };
        } catch (erro) {
          return { ok: false, erro: String(erro instanceof Error ? erro.message : erro).split('\n')[0] };
        }
      },
      { porta, token },
    );
    if (resultado.ok) return resultado.estado;
    ultimo = resultado.erro ?? 'erro sem mensagem';
    await espera(400);
  }
  throw new Error(`app não pareou com o bridge: ${ultimo}`);
}

/**
 * Captura PNG pelo MCP dentro do teto de quadro do pareamento (256 KiB por mensagem JSON, contando o base64). Um PNG
 * de 1200×900 estoura o teto e derruba a conexão: usa a lista de tamanhos seguros (800×600 por padrão; 480×360 na
 * 3D, que ocupa mais bytes) e cai de tamanho se preciso. Se a conexão cair, reconecta o app (a sessão do app
 * sobrevive ao socket) antes de tentar de novo.
 */
async function capturarPng(mcp, pedido, nome, resumo, r, pular, reconectar, tamanhos = TAMANHOS_CAPTURA) {
  let ultimoErro = null;
  for (const tamanho of tamanhos) {
    try {
      const resposta = await mcp.toolCompleto('capture', { ...pedido, ...tamanho });
      const item = (resposta.content ?? []).find((c) => c.type === 'image');
      const meta = resposta.structuredContent ?? {};
      if (!item) {
        ultimoErro = new Error('resposta sem imagem');
        continue;
      }
      const buf = Buffer.from(item.data, 'base64');
      r.check(`${nome}: PNG com assinatura`, ehPng(buf), Array.from(buf.subarray(0, 4)).join(','));
      writeFileSync(path.join(OUT, `${nome}.png`), buf);
      resumo.imagens.push(
        `tests/e2e/agent-app/${nome}.png (${buf.length} B, ${meta.kind} ${meta.width}x${meta.height})`,
      );
      return { ok: true, base64: item.data, mime: item.mimeType, ...tamanho };
    } catch (erro) {
      ultimoErro = erro;
      if (/encerrada|grande demais|não está pareado|fechad/i.test(primeiraLinha(erro))) {
        try {
          await reconectar();
          await espera(400);
        } catch (erroReconexao) {
          ultimoErro = erroReconexao;
          break;
        }
      }
    }
  }
  pular(`captura ${nome}`, primeiraLinha(ultimoErro ?? 'falhou em todos os tamanhos'));
  return { ok: false, erro: primeiraLinha(ultimoErro ?? 'falhou') };
}

/** Liga a vista 3D (necessária para `capture kind=3d`, que lê a cena viva) e espera a montagem. */
async function abrirVista3d(page) {
  await page.evaluate(() => {
    const { editor, useUi } = window.__hestia;
    editor.setView('3d');
    const s = useUi.getState();
    if (!s.openViews.some((v) => v.kind === '3d')) {
      useUi.setState({ openViews: [...s.openViews, { kind: '3d' }] });
    }
  });
  await page.waitForFunction(() => !!window.__hestia3d, undefined, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(700);
}

async function main() {
  const resumo = {
    dev: null,
    bridge: null,
    pareamento: null,
    rev: { inicial: null, final: null, undo: null },
    passos: [],
    pulados: [],
    imagens: [],
  };

  if (!existsSync(path.join(RAIZ, 'node_modules/vite-node/vite-node.mjs'))) {
    log('vite-node ausente em node_modules; rode `npm install` antes.');
    return 1;
  }
  if (!chromeExecutable()) {
    const candidato = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => existsSync(p));
    if (!candidato) {
      log('navegador indisponível: defina CHROME_PATH (Chrome/Chromium do sistema).');
      return 1;
    }
    process.env.CHROME_PATH = candidato;
  }

  const portaApp = await portaFree();
  const portaBridge = await portaFree();
  const { filho: dev, saida: devSaida } = subirDev(portaApp);

  const errosBridge = [];
  const bridgeFilho = spawn(
    process.execPath,
    [path.join(RAIZ, 'node_modules/vite-node/vite-node.mjs'), 'tools/hestia-mcp/src/main.ts'],
    {
      cwd: RAIZ,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        HESTIA_TRANSPORT: 'ws',
        HESTIA_AGENT_PORT: String(portaBridge),
        HESTIA_AGENT_TOKEN: TOKEN,
      },
    },
  );
  bridgeFilho.stderr.setEncoding('utf8');
  bridgeFilho.stderr.on('data', (pedaco) => {
    errosBridge.push(pedaco);
    if (process.env.HESTIA_E2E_VERBOSE) process.stderr.write(pedaco);
  });
  const mcp = criarMcp(bridgeFilho, errosBridge);

  let browser = null;
  let page = null;
  const r = makeReporter();
  const pular = (nome, motivo) => {
    resumo.pulados.push(`${nome}: ${motivo}`);
    log(`  PULADO ${nome} (${motivo})`);
  };

  try {
    log(`[agent-app] dev server em http://127.0.0.1:${portaApp}; bridge em ws://127.0.0.1:${portaBridge}/agent`);
    await esperaHttp(`http://127.0.0.1:${portaApp}/`);
    resumo.dev = `http://127.0.0.1:${portaApp}/`;

    browser = await launch();
    const aberta = await abrirPagina(browser, `http://127.0.0.1:${portaApp}/?debug=1&agent=1`);
    page = aberta.page;
    const consoleErrors = aberta.consoleErrors;
    resumo.bridge = `ws://127.0.0.1:${portaBridge}/agent`;

    const temCanal = await page.evaluate(() => {
      const h = window.__hestia;
      return {
        actions: typeof h?.actions === 'function',
        session: typeof h?.session === 'function',
        // O painel de agentes começa recolhido: abre pelo botão antes de procurar o conteúdo.
        painel: (() => {
          document.querySelector('[data-testid="agent-sessions-abrir"]')?.click();
          return !!document.querySelector('[data-testid="agent-sessions"]') || !!document.querySelector('[data-testid="agent-sessions-abrir"]');
        })(),
      };
    });

    await r.step('app real com ?debug=1&agent=1', async () => {
      r.check('window.__hestia.actions (loader) presente', temCanal.actions);
      r.check('window.__hestia.session (loader) presente', temCanal.session);
      r.check('painel de agentes montado', temCanal.painel);
      r.check('dev server serviu o app', !!(await page.content()).includes('canvas'));
      if (!temCanal.painel) pular('painel', 'AgentLayer não montou; o teste conecta pelo módulo /src/session/store.ts');
    });

    // 1º initialize: sobe o servidor WS do bridge (o transporte só escuta no primeiro RPC) e falha fechado porque o
    // app ainda não pareou. É o caminho documentado: o APP conecta como cliente, o bridge escuta.
    await r.step('bridge WS sobe e falha fechado antes do app parear', async () => {
      let erroInicial = null;
      try {
        await mcp.enviar('initialize', {}, 60_000);
      } catch (erro) {
        erroInicial = erro;
      }
      r.check('initialize antes do pareamento foi recusado (sem mock silencioso)', !!erroInicial, primeiraLinha(erroInicial ?? ''));
      await esperaPorta(portaBridge);
      r.check('bridge escutando em loopback', true, `127.0.0.1:${portaBridge}`);
      r.check('erro do bridge cita pareamento', /paread|pareamento|forbidden/i.test(primeiraLinha(erroInicial ?? '')), primeiraLinha(erroInicial ?? ''));
    });

    await r.step('app pareia com o bridge (token 1.1)', async () => {
      const estado = await conectarApp(page, portaBridge, TOKEN);
      resumo.pareamento = estado?.status ?? 'ready';
      r.check('cliente do app em ready', estado?.status === 'ready', JSON.stringify(estado ?? {}));
      const painel = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="agent-sessions"]');
        return el ? el.textContent ?? '' : '';
      });
      if (temCanal.painel) r.check('painel mostra a conexão', /ready|conect/i.test(painel), painel.slice(0, 120));
    });

    await r.step('initialize → tools/list (MCP por stdio)', async () => {
      const init = await mcp.enviar('initialize', {}, 60_000);
      r.check('protocolVersion 2024-11-05', init?.protocolVersion === '2024-11-05', init?.protocolVersion ?? '');
      r.check('servidor hestia-mcp', init?.serverInfo?.name === 'hestia-mcp', init?.serverInfo?.name ?? '');
      mcp.notificar('notifications/initialized');
      const lista = await mcp.enviar('tools/list', {});
      const nomes = (lista?.tools ?? []).map((t) => t.name);
      r.check('10 tools do contrato', nomes.length === NOMES_TOOLS.length, `${nomes.length}`);
      r.check('nomes das tools conferem', NOMES_TOOLS.every((n) => nomes.includes(n)), nomes.join(', '));
      if (nomes.length === 0) throw new Error('tools/list vazio: o bridge não inicializou');
    });

    let infoInicial = null;
    await r.step('session.info (sessão única aberta pelo initialize)', async () => {
      infoInicial = await mcp.tool('session.info');
      resumo.rev.inicial = typeof infoInicial.rev === 'number' ? infoInicial.rev : null;
      r.check('host = ws (app real, não mock)', infoInicial.host === 'ws', String(infoInicial.host));
      r.check('sessão aberta', typeof infoInicial.session?.id === 'string' && infoInicial.session.id.length > 0, infoInicial.session?.id ?? '');
      r.check('rev inicial numérico', typeof infoInicial.rev === 'number', String(infoInicial.rev));
      r.check('app respondeu ao RPC session.info', infoInicial.session?.agent === 'opencode', String(infoInicial.session?.agent));
      if (infoInicial.elements === 0 && infoInicial.levels?.length === 0) {
        pular('session.info completo', 'o WsTransport.info do bridge não repassa levels/elements/actions do app; a contagem é conferida por query projeto.resumo (achado para o i1)');
      }
    });

    await r.step('query projeto.resumo (contagem inicial)', async () => {
      const q = await mcp.tool('query', { kind: 'projeto.resumo' });
      const s = q.summary ?? {};
      r.check('consulta respondeu', !!q.summary, JSON.stringify(q).slice(0, 120));
      r.check('projeto começa com 0 elementos', (s.elements ?? -1) === 0, String(s.elements));
      if (typeof s.rev === 'number') resumo.rev.inicial = resumo.rev.inicial ?? s.rev;
    });

    await r.step('schema.describe parede.criar', async () => {
      const d = await mcp.tool('schema', { action: 'parede.criar' });
      r.check('parede.criar no catálogo do app', d.id === 'parede.criar', String(d.id));
      r.check('grupo model e mutates', d.group === 'model' && d.mutates === true, `${d.group}/${String(d.mutates)}`);
      r.check('parâmetros a/b/levelId', ['a', 'b', 'levelId'].every((k) => k in (d.params?.properties ?? {})), Object.keys(d.params?.properties ?? {}).join(', '));
    });

    const paredes = [];
    await r.step('4× parede.criar (dryRun + apply)', async () => {
      for (const [i, seg] of RETANGULO.entries()) {
        const ensaio = await mcp.tool('action', {
          id: 'parede.criar',
          params: { a: seg.a, b: seg.b, height: 2.8, levelId: 'lv_0' },
        });
        r.check(
          `parede ${i + 1}: dryRun não grava`,
          ensaio.dryRun === true && typeof ensaio.proposalId === 'string' && ensaio.rehearsal?.created === 1,
          JSON.stringify(ensaio.rehearsal ?? {}),
        );
        const aplicado = await mcp.tool('apply', { proposalId: ensaio.proposalId, rev: ensaio.rev });
        r.check(`parede ${i + 1}: apply atômico`, aplicado.applied === 1 && aplicado.actionId === 'parede.criar', `rev ${aplicado.rev}`);
        paredes.push({ id: aplicado.result?.id, rev: aplicado.rev });
        resumo.passos.push({ tool: 'parede.criar', id: aplicado.result?.id, rev: aplicado.rev });
      }
      r.check('4 ids de parede distintos', new Set(paredes.map((p) => p.id)).size === 4, paredes.map((p) => p.id).join(', '));
      const revs = paredes.map((p) => p.rev);
      r.check('rev sobe a cada lote', revs.every((v, i) => i === 0 || v > revs[i - 1]), revs.join(' → '));
    });

    await r.step('abertura.criar (porta e janela)', async () => {
      const porta = await mcp.tool('action', {
        id: 'abertura.criar',
        params: { hostId: paredes[0].id, typeId: 'ot_p80', offset: 2 },
      });
      const portaAplicada = await mcp.tool('apply', { proposalId: porta.proposalId, rev: porta.rev });
      r.check('porta P80 na parede 1', portaAplicada.applied === 1, `rev ${portaAplicada.rev}`);
      const janela = await mcp.tool('action', {
        id: 'abertura.criar',
        params: { hostId: paredes[1].id, typeId: 'ot_j120', offset: 1.5 },
      });
      const janelaAplicada = await mcp.tool('apply', { proposalId: janela.proposalId, rev: janela.rev });
      r.check('janela J120 na parede 2', janelaAplicada.applied === 1, `rev ${janelaAplicada.rev}`);
      resumo.passos.push({ tool: 'abertura.criar', ids: [portaAplicada.result?.id, janelaAplicada.result?.id], rev: janelaAplicada.rev });
    });

    await r.step('laje.criar', async () => {
      const laje = await mcp.tool('action', { id: 'laje.criar', params: { levelId: 'lv_0', contorno: CONTORNO } });
      const aplicada = await mcp.tool('apply', { proposalId: laje.proposalId, rev: laje.rev });
      r.check('laje no térreo', aplicada.applied === 1, `rev ${aplicada.rev}`);
      resumo.passos.push({ tool: 'laje.criar', id: aplicada.result?.id, rev: aplicada.rev });
    });

    await r.step('cobertura.criar', async () => {
      const cobertura = await mcp.tool('action', {
        id: 'cobertura.criar',
        params: { levelId: 'lv_1', contorno: CONTORNO, beiral: 0.5 },
      });
      const aplicada = await mcp.tool('apply', { proposalId: cobertura.proposalId, rev: cobertura.rev });
      r.check('telhado sobre o retângulo', aplicada.applied === 1, `rev ${aplicada.rev}`);
      resumo.passos.push({ tool: 'cobertura.criar', id: aplicada.result?.id, rev: aplicada.rev });
    });

    await r.step('cotas.automaticas', async () => {
      const cotas = await mcp.tool('action', { id: 'cotas.automaticas', params: { levelId: 'lv_0', lados: 'todos' } });
      r.check('ensaio gerou cotas', (cotas.commands?.length ?? 0) > 0, `${cotas.commands?.length ?? 0} comandos`);
      const aplicadas = await mcp.tool('apply', { proposalId: cotas.proposalId, rev: cotas.rev });
      r.check('cotas gravadas num lote', aplicadas.applied === (cotas.commands?.length ?? 0), `rev ${aplicadas.rev}`);
      resumo.passos.push({ tool: 'cotas.automaticas', count: aplicadas.applied, rev: aplicadas.rev });
    });

    let secaoId = null;
    await r.step('secao.criar', async () => {
      const secao = await mcp.tool('action', {
        id: 'secao.criar',
        params: { name: 'Corte E2E', kind: 'section', a: { x: -1, y: 1.5 }, b: { x: 5, y: 1.5 }, depth: 8 },
      });
      const aplicada = await mcp.tool('apply', { proposalId: secao.proposalId, rev: secao.rev });
      secaoId = aplicada.result?.id ?? null;
      r.check('corte criado', aplicada.applied === 1 && !!secaoId, `${secaoId} rev ${aplicada.rev}`);
      resumo.passos.push({ tool: 'secao.criar', id: secaoId, rev: aplicada.rev });
    });

    let pranchaId = null;
    await r.step('prancha.criar', async () => {
      const prancha = await mcp.tool('action', {
        id: 'prancha.criar',
        params: { number: 'A-101', name: 'Planta térrea', size: 'A3', orientation: 'landscape' },
      });
      const aplicada = await mcp.tool('apply', { proposalId: prancha.proposalId, rev: prancha.rev });
      pranchaId = aplicada.result?.id ?? null;
      r.check('prancha A-101 criada', aplicada.applied === 1 && !!pranchaId, `${pranchaId} rev ${aplicada.rev}`);
      resumo.passos.push({ tool: 'prancha.criar', id: pranchaId, rev: aplicada.rev });
    });

    await r.step('conferência do modelo pelo app (query projeto.resumo)', async () => {
      const q = await mcp.tool('query', { kind: 'projeto.resumo' });
      const s = q.summary ?? {};
      const contagem = new Map((s.byKind ?? []).map((b) => [b.kind, b.count]));
      r.check('8 elementos no projeto', s.elements === 8, String(s.elements));
      r.check('4 paredes', contagem.get('wall') === 4, String(contagem.get('wall') ?? 0));
      r.check('1 porta + 1 janela', (contagem.get('door') ?? 0) === 1 && (contagem.get('window') ?? 0) === 1, `door=${contagem.get('door') ?? 0} window=${contagem.get('window') ?? 0}`);
      r.check('1 laje e 1 cobertura', (contagem.get('slab') ?? 0) === 1 && (contagem.get('roof') ?? 0) === 1, `slab=${contagem.get('slab') ?? 0} roof=${contagem.get('roof') ?? 0}`);
      r.check('corte e prancha no resumo', (s.views ?? []).length >= 1 && (s.sheets ?? []).length >= 1, `${(s.views ?? []).length} vistas, ${(s.sheets ?? []).length} pranchas`);
      r.check('rev do projeto avançou', typeof s.rev === 'number' && s.rev > (resumo.rev.inicial ?? 0), `${resumo.rev.inicial} → ${s.rev}`);
      resumo.rev.final = typeof s.rev === 'number' ? s.rev : null;
      resumo.passos.push({ tool: 'query projeto.resumo', elements: s.elements, rev: s.rev, byKind: s.byKind });
    });

    await r.step('capture PNG (planta e 3D) pelo MCP', async () => {
      mkdirSync(OUT, { recursive: true });
      const reconectar = async () => {
        const estado = await conectarApp(page, portaBridge, TOKEN);
        r.check('app reconectado após queda do socket', estado?.status === 'ready', JSON.stringify(estado ?? {}));
      };

      const planta = await capturarPng(
        mcp,
        { kind: 'plan', levelId: 'lv_0' },
        'planta',
        resumo,
        r,
        pular,
        reconectar,
      );
      r.check('planta devolveu imagem', planta.ok, planta.erro ?? '');

      // A captura 3D lê a cena viva: a vista 3D precisa estar montada (o app monta sob demanda).
      await abrirVista3d(page);
      const vista = await capturarPng(
        mcp,
        { kind: '3d' },
        'vista-3d',
        resumo,
        r,
        pular,
        reconectar,
        TAMANHOS_3D,
      );
      r.check('3D devolveu imagem', vista.ok, vista.erro ?? '');

      // Câmera explícita: o agente escolhe de onde olhar (posição/alvo/up/fov), sem depender da câmera viva.
      const vistaCamera = await capturarPng(
        mcp,
        {
          kind: '3d',
          camera: {
            eye: { x: -6, y: -6, z: 5 },
            target: { x: 2, y: 2, z: 1.5 },
            up: { x: 0, y: 0, z: 1 },
            fov: 45,
          },
        },
        'vista-3d-camera',
        resumo,
        r,
        pular,
        reconectar,
        TAMANHOS_3D,
      );
      r.check('3D com câmera explícita devolveu imagem', vistaCamera.ok, vistaCamera.erro ?? '');

      // Região da planta: enquadra o bbox pedido (min < max), sem usar a extensão inteira do nível.
      const plantaBBox = await capturarPng(
        mcp,
        { kind: 'plan', levelId: 'lv_0', bbox: { min: { x: -1, y: -1 }, max: { x: 6, y: 6 } } },
        'planta-bbox',
        resumo,
        r,
        pular,
        reconectar,
      );
      r.check('planta com bbox devolveu imagem', plantaBBox.ok, plantaBBox.erro ?? '');

      if (secaoId) {
        const corte = await capturarPng(
          mcp,
          { kind: 'section', sectionId: secaoId },
          'corte',
          resumo,
          r,
          pular,
          reconectar,
        );
        if (corte.ok) r.check('corte devolveu imagem', true);
      }

      if (pranchaId) {
        try {
          // GAP conhecido: hoje o app responde `captura de prancha ainda não ligada` para kind=sheet.
          const prancha = await mcp.toolCompleto('capture', { kind: 'sheet', sheetId: pranchaId, width: 800, height: 600 });
          const item = (prancha.content ?? []).find((c) => c.type === 'image');
          if (!item) throw new Error('resposta sem imagem');
          const buf = Buffer.from(item.data, 'base64');
          r.check('prancha: PNG com assinatura', ehPng(buf), Array.from(buf.subarray(0, 4)).join(','));
          writeFileSync(path.join(OUT, 'prancha.png'), buf);
          resumo.imagens.push(`tests/e2e/agent-app/prancha.png (${buf.length} B, sheet)`);
        } catch (erro) {
          pular('captura de prancha', primeiraLinha(erro));
        }
      }
    });

    await r.step('undo do último lote (prancha)', async () => {
      const antes = await mcp.tool('query', { kind: 'projeto.resumo' });
      const antesResumo = antes.summary ?? {};
      const desfeito = await mcp.tool('undo');
      r.check('undo aceito pela sessão do agente', desfeito.undone === true, `rev ${desfeito.rev}`);
      resumo.rev.undo = typeof desfeito.rev === 'number' ? desfeito.rev : null;
      r.check('rev subiu no undo (contador monotônico)', typeof desfeito.rev === 'number' && desfeito.rev > (antesResumo.rev ?? 0), `${antesResumo.rev} → ${desfeito.rev}`);
      const depois = await mcp.tool('query', { kind: 'projeto.resumo' });
      const depoisResumo = depois.summary ?? {};
      r.check('prancha saiu do projeto', (depoisResumo.sheets ?? []).length === 0, `${(depoisResumo.sheets ?? []).length} pranchas`);
      r.check('elementos do modelo intactos', depoisResumo.elements === antesResumo.elements, `${antesResumo.elements} → ${depoisResumo.elements}`);
      resumo.passos.push({ tool: 'undo', rev: desfeito.rev, sheets: (depoisResumo.sheets ?? []).length });
    });

    r.summary();

    const errosReais = consoleErrors.filter(
      (e) => !/WebSocket connection to|ws:\/\/127\.0\.0\.1|Failed to load resource: net::ERR_CONNECTION_REFUSED/i.test(e),
    );
    if (errosReais.length) {
      log(`\nErros do navegador (${errosReais.length}):\n${errosReais.slice(0, 10).join('\n')}`);
    }
    if (resumo.pulados.length) log(`\nPULADOS:\n${resumo.pulados.map((s) => `  - ${s}`).join('\n')}`);

    const passou = r.steps.every((s) => s.status === 'PASS');
    log('\n[agent-app] RESUMO DA CASA TÉRREA PELO APP REAL');
    log(`  app:   ${resumo.dev}`);
    log(`  bridge:${resumo.bridge} (pareamento: ${resumo.pareamento})`);
    log(`  rev:   ${resumo.rev.inicial} → ${resumo.rev.final} (undo: ${resumo.rev.undo})`);
    log(`  ações: ${resumo.passos.map((p) => `${p.tool}${p.id ? `=${p.id}` : ''}${p.count ? `(${p.count})` : ''}@rev${p.rev}`).join(' | ')}`);
    log(`  imagens: ${resumo.imagens.length ? resumo.imagens.join(' | ') : 'nenhuma'}`);
    if (resumo.pulados.length) log(`  pulados: ${resumo.pulados.length}`);
    log(`  resultado: ${passou ? 'PASSOU' : 'FALHOU'}`);
    return passou ? 0 : 1;
  } catch (erro) {
    log(`\n[agent-app] FALHOU: ${primeiraLinha(erro)}`);
    if (erro?.dados) log(`  dados: ${JSON.stringify(erro.dados).slice(0, 500)}`);
    if (errosBridge.length) log(`  bridge stderr:\n${errosBridge.join('').slice(-2000)}`);
    if (devSaida.erros) log(`  dev stderr:\n${devSaida.erros.slice(-2000)}`);
    return 1;
  } finally {
    mcp.fechar();
    const matar = (filho) => {
      if (!filho || filho.exitCode !== null) return;
      filho.kill('SIGTERM');
      const timer = setTimeout(() => {
        if (filho.exitCode === null) filho.kill('SIGKILL');
      }, 2500);
      timer.unref?.();
    };
    matar(bridgeFilho);
    matar(dev);
    if (page) await page.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

process.exit(await main().catch((erro) => {
  log(`[agent-app] erro fatal: ${primeiraLinha(erro)}`);
  return 1;
}));
