#!/usr/bin/env node
/**
 * Suíte automatizada Playwright (Chrome + sidecar nativo `hestia-renderer`) para os critérios U1–U6
 * da reformulação progressiva da prévia (0.2.8).
 *
 * Uso:
 *   npm run build
 *   node tests/e2e/render-progressivo-ui.mjs [--projeto <arquivo.hestia.json>] [--renderer <bin>]
 *     [--out <pasta>] [--duracao-u1 <seg=60>] [--soak-min <min=0>] [--strict] [--headed]
 *
 * Critérios verificados (e bloqueados em `--strict`):
 *   U1 — Nenhuma longtask > 50 ms na linha principal durante `--duracao-u1` s (padrão 60 s).
 *   U2 — Menus, abas do RenderPanel, <select> e abas da faixa: p95 <= 100 ms, pior <= 200 ms.
 *   U3 — Rolagem do painel Render, Galeria (48 miniaturas reais) e Propriedades: p95 <= 16,7 ms, 0 > 50 ms.
 *   U4 — Digitação numérica no painel (eco até pintura): <= 50 ms.
 *   U5 — Programa principal (planta + menus + propriedades) com a view Render aberta em paralelo: U1–U4.
 *   U6 — Soak `--soak-min 30`: 0 timeouts/erros, pior UI <= 200 ms, pior quadro <= 100 ms, memória <= +10% após min 5.
 */

import { execSync, spawn } from 'node:child_process';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function parseArgs(argv) {
  const opts = {
    projeto: null,
    renderer: null,
    out: null,
    duracaoU1: 60,
    esperaEditorMs: 0,
    soakMin: 0,
    strict: false,
    headed: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--strict') opts.strict = true;
    else if (a === '--headed') opts.headed = true;
    else if (a === '--projeto') opts.projeto = argv[++i] ?? null;
    else if (a === '--renderer') opts.renderer = argv[++i] ?? null;
    else if (a === '--out') opts.out = argv[++i] ?? null;
    else if (a === '--duracao-u1') opts.duracaoU1 = Math.max(5, Number(argv[++i] ?? 60));
    else if (a === '--espera-editor-ms') opts.esperaEditorMs = Math.max(0, Number(argv[++i] ?? 0));
    else if (a === '--soak-min') opts.soakMin = Math.max(0, Number(argv[++i] ?? 0));
  }
  return opts;
}

const OPTS = parseArgs(process.argv.slice(2));
if (OPTS.help) {
  console.log(`Uso: node tests/e2e/render-progressivo-ui.mjs [opcoes]
  --projeto <caminho>       Arquivo .hestia.json (sem ele gera projeto sintetico de 5 pavimentos)
  --renderer <binario>      Executavel hestia-renderer (padrao: HESTIA_RENDERER_BIN ou target release)
  --out <pasta>             Pasta onde gravar relatorio-ui.json (opcional)
  --duracao-u1 <seg>        Duracao do U1 em segundos (padrao: 60)
  --espera-editor-ms <ms>   Espera no editor antes de clicar Renderizar (padrao: 0)
  --soak-min <min>          Duracao do teste de resistencia U6 em minutos (padrao: 0 = desligado)
  --strict                  Sai com codigo 1 se qualquer criterio U1-U6 ultrapassar o limite
  --headed                  Abre janela visivel do navegador`);
  process.exit(0);
}

function acharChrome() {
  if (process.env.CHROME_PATH) return existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : null;
  const local = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe') : null;
  const candidatos = [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    local,
  ];
  return candidatos.find((c) => c && existsSync(c)) ?? null;
}

function acharRenderer() {
  const candidatos = [
    OPTS.renderer,
    process.env.HESTIA_RENDERER_BIN,
    process.env.HESTIA_SIDECAR,
    process.env.CARGO_TARGET_DIR ? path.join(process.env.CARGO_TARGET_DIR, 'release', 'hestia-renderer') : null,
    path.join(ROOT, 'crates', 'render', 'target', 'release', 'hestia-renderer'),
    path.join(ROOT, 'crates', 'render', 'target', 'debug', 'hestia-renderer'),
  ].filter(Boolean);
  return candidatos.find((p) => existsSync(p)) ?? null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function criarServidorDist(distDir, texturasDir, rendersDir) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      let rel = decodeURIComponent(reqUrl.pathname);
      if (rel === '/__mock_tex' && req.method === 'POST') {
        const nome = path.basename(reqUrl.searchParams.get('nome') ?? 'tex.bin');
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          const buf = Buffer.concat(chunks);
          writeFileSync(path.join(texturasDir, nome), buf);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ caminho: nome, blake3: createHash('sha256').update(buf).digest('hex') }));
        });
        return;
      }
      if (rel === '/__mock_render') {
        const nome = path.basename(reqUrl.searchParams.get('nome') ?? '');
        const f = path.join(rendersDir, nome);
        if (!nome || !existsSync(f)) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.end(readFileSync(f));
        return;
      }
      if (rel === '/' || rel === '') rel = '/index.html';
      const alvo = path.resolve(distDir, `.${rel}`);
      if (!alvo.startsWith(distDir) || !existsSync(alvo)) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      const ext = path.extname(alvo).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
      res.end(readFileSync(alvo));
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, url: `http://127.0.0.1:${addr.port}`, origin: `http://127.0.0.1:${addr.port}` });
    });
  });
}

// Gera um PNG RGB minimo valido sem dependencias externas para popular a galeria na medicao de rolagem U3.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tBuf, data])), 0);
  return Buffer.concat([len, tBuf, data, crcBuf]);
}

function gerarPngSintetico(width, height, cor) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const i = row + 1 + x * 3;
      raw[i] = (cor[0] + x) & 0xff;
      raw[i + 1] = (cor[1] + y) & 0xff;
      raw[i + 2] = cor[2] & 0xff;
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function rssDoProcessoMb(pid) {
  if (!pid) return null;
  try {
    const st = readFileSync(`/proc/${pid}/status`, 'utf8');
    const m = st.match(/^VmRSS:\s+(\d+)\s+kB/m);
    return m ? Number((Number(m[1]) / 1024).toFixed(2)) : null;
  } catch {
    return null;
  }
}

const r2 = (n) => Number(Number(n).toFixed(2));
function stats(arr) {
  if (!arr.length) return { n: 0, min: null, p50: null, p95: null, p99: null, max: null, gt50: 0, gt100: 0 };
  const s = [...arr].sort((a, b) => a - b);
  const at = (q) => s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
  return {
    n: s.length,
    min: r2(s[0]),
    p50: r2(at(0.5)),
    p95: r2(at(0.95)),
    p99: r2(at(0.99)),
    max: r2(s.at(-1)),
    gt50: s.filter((v) => v > 50).length,
    gt100: s.filter((v) => v > 100).length,
  };
}

const chrome = acharChrome();
if (!chrome) {
  console.error('ERRO: navegador Chrome/Chromium nao encontrado. Defina CHROME_PATH.');
  process.exit(2);
}
const distDir = path.join(ROOT, 'apps', 'web', 'dist');
if (!existsSync(path.join(distDir, 'index.html'))) {
  console.error('ERRO: apps/web/dist/index.html ausente. Rode `npm run build` antes.');
  process.exit(2);
}
const rendererBin = acharRenderer();
if (!rendererBin) {
  console.error('ERRO: binario hestia-renderer nao encontrado. Defina --renderer ou HESTIA_RENDERER_BIN.');
  process.exit(2);
}

const workDir = mkdtempSync(path.join(os.tmpdir(), 'hestia-render-ui-'));
const texturasDir = path.join(workDir, 'texturas');
const rendersDir = path.join(workDir, 'renders');
mkdirSync(texturasDir, { recursive: true });
mkdirSync(rendersDir, { recursive: true });

// Popula 48 miniaturas na galeria para exercitar a rolagem com lazy decode em U3.
const galeriaItens = [];
const nowMs = Date.now();
for (let i = 0; i < 48; i += 1) {
  const nome = `captura-${String(i + 1).padStart(3, '0')}.png`;
  const png = gerarPngSintetico(160, 90, [(i * 29) & 0xff, (i * 53) & 0xff, (i * 89) & 0xff]);
  writeFileSync(path.join(rendersDir, nome), png);
  galeriaItens.push({
    nome,
    tamanhoBytes: png.length,
    modificadoEpochMs: nowMs - i * 60_000,
    largura: 160,
    altura: 90,
    temMiniatura: true,
    metadados: { vista: i % 2 === 0 ? 'Sala Principal' : 'Fachada', amostras: 64 },
  });
}

let projetoTexto = null;
let projetoNome = 'sintetico-5pav.hestia.json';
if (OPTS.projeto) {
  if (!existsSync(OPTS.projeto)) {
    console.error(`ERRO: projeto nao encontrado: ${OPTS.projeto}`);
    process.exit(2);
  }
  projetoTexto = readFileSync(OPTS.projeto, 'utf8');
  projetoNome = path.basename(OPTS.projeto);
} else {
  const sint = path.join(workDir, 'sintetico.hestia.json');
  execSync(`npx vite-node scripts/perf-baselines/projeto-sintetico.mts 5`, {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, PROJETO_SAIDA: sint },
  });
  projetoTexto = readFileSync(sint, 'utf8');
}

const srv = await criarServidorDist(distDir, texturasDir, rendersDir);
const tokenArquivo = path.join(workDir, 'token');
let tokenCaminho = tokenArquivo;
let sidecar = null;
const errosSidecar = [];
const errosPagina = [];
const diagLines = [];
const envSidecarBase = {
  ...process.env,
  HESTIA_TEXTURE_ROOTS: texturasDir,
  HESTIA_RENDERER_TOKEN_FILE: tokenArquivo,
  HESTIA_PREVIEW: 'ws',
};

function spawnSidecar() {
  return new Promise((resolve, reject) => {
    const args = ['--port', '0', '--parent-pid', String(process.pid), '--log-level', 'info', '--allow-origin', srv.origin];
    const filho = spawn(rendererBin, args, { env: envSidecarBase, stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '';
    const stderr = [];
    let resolved = false;
    filho.stdout?.on('data', (chunk) => {
      buf += chunk.toString();
      for (let idx = buf.indexOf('\n'); idx >= 0; idx = buf.indexOf('\n')) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        try {
          const msg = JSON.parse(line);
          if (msg.t === 'token_created' && typeof msg.path === 'string') tokenCaminho = msg.path;
          if (msg.t === 'refused') errosSidecar.push(`refused: ${line}`);
          if (msg.t === 'ready' && !resolved) {
            resolved = true;
            resolve({ filho, porta: Number(msg.port), pid: Number(msg.pid), pronto: msg, stderr });
          }
          if (msg.t === 'fatal' && !resolved) {
            resolved = true;
            reject(new Error(`sidecar fatal: ${msg.message}`));
          }
        } catch {
          // linha nao-JSON ignorada
        }
      }
    });
    filho.stderr?.on('data', (chunk) => {
      const s = chunk.toString().trim();
      if (s) stderr.push(s.slice(0, 200));
    });
    filho.on('exit', (code) => {
      if (!resolved) {
        resolved = true;
        reject(new Error(`sidecar saiu antes do ready (code=${code}): ${stderr.join(' | ')}`));
      }
    });
    setTimeout(() => {
      if (!resolved) {
        resolved = true;
        reject(new Error('timeout esperando ready do hestia-renderer (15s)'));
      }
    }, 15_000).unref();
  });
}

async function limparTudo() {
  if (sidecar && sidecar.filho.exitCode === null) {
    sidecar.filho.kill('SIGTERM');
  }
  await new Promise((r) => srv.server.close(() => r()));
  rmSync(workDir, { recursive: true, force: true });
}

let browser = null;
try {
  // Garante arquivo inicial apenas caso algo o leia antes do sidecar criar outro
  writeFileSync(tokenArquivo, randomBytes(32).toString('hex'), { mode: 0o600 });

  browser = await chromium.launch({
    executablePath: chrome,
    headless: !OPTS.headed,
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errosPagina.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errosPagina.push(m.text().slice(0, 240));
  });

  await page.exposeFunction('__hestiaMockInvoke', async (cmd, args = {}) => {
    switch (cmd) {
      case 'render_spawn': {
        if (!sidecar || sidecar.filho.exitCode !== null) {
          sidecar = await spawnSidecar();
        }
        return {
          pid: sidecar.pid,
          porta: sidecar.porta,
          protocolo: String(sidecar.pronto.protocol ?? '1.2'),
          contrato: String(sidecar.pronto.contract ?? 'render-scene/1.2'),
          previa: String(sidecar.pronto.preview ?? 'ws'),
        };
      }
      case 'render_auth_proof': {
        const token = readFileSync(tokenCaminho, 'utf8').trim();
        return createHmac('sha256', token).update(`${String(args.rotulo)}|${String(args.noncePlugin)}|${String(args.nonceHost)}`).digest('base64');
      }
      case 'render_status':
        return {
          rodando: Boolean(sidecar && sidecar.filho.exitCode === null),
          porta: sidecar?.porta ?? null,
          saida: sidecar?.filho.exitCode ?? null,
          stderr: sidecar?.stderr.slice(-20) ?? [],
        };
      case 'render_stop':
        if (sidecar && sidecar.filho.exitCode === null) sidecar.filho.kill('SIGTERM');
        sidecar = null;
        return null;
      case 'render_pasta_saida_padrao':
      case 'render_pasta_capturas':
        return rendersDir;
      case 'render_preparar_pasta_saida':
        return { dir: rendersDir, fallback: false };
      case 'render_gravar_textura': {
        const bytes = Uint8Array.from(args.bytes ?? []);
        const dest = path.join(texturasDir, path.basename(String(args.nome ?? 'tex.bin')));
        writeFileSync(dest, bytes);
        return { caminho: path.basename(dest), blake3: createHash('sha256').update(bytes).digest('hex') };
      }
      case 'render_listar_capturas':
        return galeriaItens;
      case 'render_ler_captura':
      case 'render_ler_miniatura': {
        const nome = path.basename(String(args.nome ?? ''));
        const f = path.join(rendersDir, nome);
        return existsSync(f) ? Array.from(readFileSync(f)) : [];
      }
      case 'render_preferencias_ler':
        return { salvarSemPerguntar: true };
      case 'render_ffmpeg_status':
        return { available: false, source: 'missing', path: null };
      case 'render_diag':
        if (typeof args.linha === 'string') {
          diagLines.push(args.linha);
          if (diagLines.length > 60) diagLines.shift();
        }
        return null;
      case 'render_sphere_cache_get':
      case 'render_ler_metadados':
      case 'render_preview_frame':
      case 'render_preferencias_gravar':
      case 'render_gravar_metadados':
      case 'render_sphere_cache_put':
        return null;
      default:
        return null;
    }
  });

  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      invoke: (cmd, args) => {
        if (cmd === 'render_gravar_textura') {
          const nome = encodeURIComponent(String(args?.nome ?? 'tex.bin'));
          const body = new Uint8Array(args?.bytes ?? []);
          return fetch(`/__mock_tex?nome=${nome}`, { method: 'POST', body }).then((r) => r.json());
        }
        if (cmd === 'render_ler_captura' || cmd === 'render_ler_miniatura') {
          const nome = encodeURIComponent(String(args?.nome ?? ''));
          return fetch(`/__mock_render?nome=${nome}`).then((r) => r.arrayBuffer());
        }
        return window.__hestiaMockInvoke(cmd, args);
      },
    };
  });

  await page.goto(`${srv.url}/?debug=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__hestia?.editor?.openFromText), null, { timeout: 60_000 });

  // Carrega o projeto alvo e muda `tela` para 'editor' (como faz HomeScreen.abrirArquivo no desktop).
  await page.evaluate(([txt, nome]) => {
    const res = window.__hestia.editor.openFromText(txt, nome);
    if (!res.ok) throw new Error(res.error ?? 'falha ao abrir projeto');
    window.__hestia.useUi?.setState({ tela: 'editor' });
  }, [projetoTexto, projetoNome]);
  await page.waitForSelector('.canvas-wrap canvas', { timeout: 60_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  console.error(`[ui-bench] editor pronto; esperaEditorMs=${OPTS.esperaEditorMs}`);
  if (OPTS.esperaEditorMs > 0) await page.waitForTimeout(OPTS.esperaEditorMs);

  // Instala observador de LongTasks (> 50 ms) e rAF loop auxiliar na pagina.
  await page.evaluate(() => {
    window.__perfUi = { longtasks: [], recordingLongtasks: false };
    try {
      const obs = new PerformanceObserver((list) => {
        if (!window.__perfUi.recordingLongtasks) return;
        for (const e of list.getEntries()) {
          window.__perfUi.longtasks.push({ dur: e.duration, start: e.startTime, name: e.name });
        }
      });
      obs.observe({ type: 'longtask', buffered: false });
    } catch {
      // Caso o navegador nao suporte longtask
    }
  });

  // Abre a view Render pelo fluxo real (faixa Vista -> Renderizar, ou atalho interno via ribbon).
  const tAbre = Date.now();
  await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('.ribbon-tabs .rtab'));
    const vistaTab = tabs.find((b) => /vista|view|ansicht|vue|widok/i.test(b.textContent ?? ''));
    if (vistaTab) vistaTab.click();
  });
  await page.waitForTimeout(150);
  const abriuPelaFaixa = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.ribbon button'));
    const renderBtn = btns.find((b) => /^renderizar$|^render$/i.test((b.textContent ?? '').trim()));
    if (renderBtn) {
      renderBtn.click();
      return true;
    }
    return false;
  });
  console.error(`[ui-bench] clique Renderizar=${abriuPelaFaixa} diagTail=${JSON.stringify(diagLines.slice(-4))}`);
  if (!abriuPelaFaixa) throw new Error('Botao Renderizar nao encontrado na faixa Vista');

  await page.waitForSelector('.rv-stage', { timeout: 60_000 });
  console.error(`[ui-bench] .rv-stage visivel em ${Date.now() - tAbre}ms`);
  // Aguarda sair de `preparing` (primeiro frame apresentado no stage/worker).
  try {
    await page.waitForFunction(() => {
      const st = document.querySelector('.rp-status');
      const stage = document.querySelector('.rv-stage');
      return st?.getAttribute('data-state') === 'preview' && stage?.getAttribute('data-preparing') !== 'true';
    }, null, { timeout: 60_000 });
  } catch (err) {
    const snap = await page.evaluate(() => ({
      rpState: document.querySelector('.rp-status')?.getAttribute('data-state') ?? null,
      rpMsg: document.querySelector('.rp-status')?.textContent ?? null,
      stgPrep: document.querySelector('.rv-stage')?.getAttribute('data-preparing') ?? null,
      stgCanal: document.querySelector('.rv-stage')?.getAttribute('data-canal') ?? null,
    }));
    throw new Error(`${err instanceof Error ? err.message : String(err)} | estado=${JSON.stringify(snap)} diag=${JSON.stringify(diagLines.slice(-10))} errosPagina=${JSON.stringify(errosPagina.slice(-5))} errosSidecar=${JSON.stringify(errosSidecar.slice(-5))}`);
  }
  const r1BrowserMs = Date.now() - tAbre;

  const boxCanvas = await page.evaluate(() => {
    const r = document.querySelector('.rv-canvas')?.getBoundingClientRect();
    return r && r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
  });
  if (!boxCanvas) throw new Error('Canvas .rv-canvas nao encontrado');
  const cx = boxCanvas.x + boxCanvas.width / 2;
  const cy = boxCanvas.y + boxCanvas.height / 2;

  async function medirCliqueLatencia(locatorOrFn, desc) {
    await page.evaluate(() => {
      window.__clickLat = null;
      window.addEventListener('pointerdown', () => {
        const t0 = performance.now();
        requestAnimationFrame(() => requestAnimationFrame(() => { window.__clickLat = performance.now() - t0; }));
      }, { capture: true, once: true });
    });
    if (typeof locatorOrFn === 'string') await page.click(locatorOrFn);
    else await locatorOrFn();
    await page.waitForFunction(() => window.__clickLat !== null, null, { timeout: 10_000 });
    const ms = await page.evaluate(() => window.__clickLat);
    return { desc, ms: r2(ms) };
  }

  async function medirScroll(selector, desc, passos = 45) {
    const ok = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { found: false, maxScroll: 0 };
      return { found: true, maxScroll: el.scrollHeight - el.clientHeight };
    }, selector);
    if (!ok.found || ok.maxScroll <= 0) return { desc, pulado: true, stats: stats([]) };
    const deltas = await page.evaluate(async ([sel, n]) => {
      const el = document.querySelector(sel);
      const maxS = Math.max(1, el.scrollHeight - el.clientHeight);
      const out = [];
      let prev = performance.now();
      for (let i = 0; i < n; i += 1) {
        const pos = i < n / 2 ? (i / (n / 2)) * maxS : ((n - i) / (n / 2)) * maxS;
        el.scrollTop = pos;
        const now = await new Promise((r) => requestAnimationFrame(r));
        out.push(now - prev);
        prev = now;
      }
      return out.slice(1);
    }, [selector, passos]);
    return { desc, pulado: false, stats: stats(deltas) };
  }

  // ==================== U2: Menus, abas do RenderPanel, <select>, abas da faixa ====================
  const u2Medias = [];
  for (let rep = 0; rep < 3; rep += 1) {
    // 1. Abas do RenderPanel
    for (const tabId of ['sky', 'lighting', 'materials', 'scenes', 'output', 'quality']) {
      u2Medias.push(await medirCliqueLatencia(`#rp-tab-${tabId}`, `rp-tab:${tabId}`));
    }
    // 2. Menu Arquivo abre / fecha
    u2Medias.push(await medirCliqueLatencia('.rtab.file', 'menu-arquivo-abrir'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(50);
    // 3. Abas da faixa superior visiveis (ignora medicao oculta)
    const tabButtons = await page.locator('.ribbon-tabs .rtabs-fit .rtab:visible').count();
    for (let ti = 0; ti < Math.min(tabButtons, 4); ti += 1) {
      u2Medias.push(await medirCliqueLatencia(async () => {
        await page.locator('.ribbon-tabs .rtabs-fit .rtab:visible').nth(ti).click();
      }, `ribbon-tab:${ti}`));
    }
    // Volta na aba RenderPanel quality e testa <select id="rp-motion-mode">
    await page.click('#rp-tab-quality');
    await page.evaluate(() => {
      window.__selLat = null;
      const s = document.getElementById('rp-motion-mode');
      s?.addEventListener('change', () => {
        const t0 = performance.now();
        requestAnimationFrame(() => requestAnimationFrame(() => { window.__selLat = performance.now() - t0; }));
      }, { once: true });
    });
    await page.selectOption('#rp-motion-mode', rep % 2 === 0 ? 'smooth' : 'grainy');
    await page.waitForFunction(() => window.__selLat !== null, null, { timeout: 5_000 });
    u2Medias.push({ desc: 'select:motion-mode', ms: r2(await page.evaluate(() => window.__selLat)) });
  }
  await page.selectOption('#rp-motion-mode', 'grainy');
  const u2Stats = stats(u2Medias.map((m) => m.ms));

  // ==================== U3: Rolagem RenderPanel + Galeria ====================
  const u3Results = [];
  await page.click('#rp-tab-materials');
  await page.waitForTimeout(80);
  let rpScroll = await medirScroll('.rp-tab-content', 'RenderPanel (.rp-tab-content)', 50);
  if (rpScroll.pulado) {
    await page.click('#rp-tab-sky');
    await page.waitForTimeout(80);
    rpScroll = await medirScroll('.rp-tab-content', 'RenderPanel (.rp-tab-content)', 50);
  }
  u3Results.push(rpScroll);

  // Abre Galeria para rolar 48 miniaturas reais
  await page.click('#rp-tab-quality');
  await page.locator('.rv-hud-acoes button').nth(1).click();
  try {
    await page.waitForSelector('.rv-gal-rolagem', { timeout: 10_000 });
  } catch (err) {
    const gSnap = await page.evaluate(() => ({
      hasGalleryRoot: Boolean(document.querySelector('.rv-gallery')),
      hasHud: Boolean(document.querySelector('.rv-hud-acoes')),
      btnLabels: Array.from(document.querySelectorAll('.rv-hud-acoes button')).map((b) => ({
        aria: b.getAttribute('aria-label'),
        disabled: b.disabled,
      })),
    }));
    throw new Error(`${err instanceof Error ? err.message : String(err)} | galSnap=${JSON.stringify(gSnap)} errosPagina=${JSON.stringify(errosPagina.slice(-5))}`);
  }
  await page.waitForTimeout(350);
  u3Results.push(await medirScroll('.rv-gal-rolagem', 'Galeria (.rv-gal-rolagem)', 50));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  // ==================== U4: Digitacao em campo numerico do painel Render ====================
  await page.click('#rp-tab-quality');
  await page.waitForSelector('#rp-moving-render-scale', { timeout: 5_000 });
  const u4Echoes = [];
  await page.click('#rp-moving-render-scale', { clickCount: 3 });
  for (const ch of ['7', '5', '8', '0']) {
    await page.evaluate(() => {
      window.__typeLat = null;
      const inp = document.getElementById('rp-moving-render-scale');
      inp?.addEventListener('keydown', () => {
        const t0 = performance.now();
        requestAnimationFrame(() => { window.__typeLat = performance.now() - t0; });
      }, { once: true });
    });
    await page.keyboard.press(ch);
    await page.waitForFunction(() => window.__typeLat !== null, null, { timeout: 5_000 });
    u4Echoes.push(await page.evaluate(() => window.__typeLat));
  }
  await page.keyboard.press('Escape');
  const u4Stats = stats(u4Echoes);

  // ==================== U1: LongTasks (60s com movimento continuo de camera + parada + UI) ====================
  await page.evaluate(() => {
    window.__perfUi.longtasks = [];
    window.__perfUi.recordingLongtasks = true;
  });
  const u1Fim = Date.now() + OPTS.duracaoU1 * 1000;
  let passoU1 = 0;
  while (Date.now() < u1Fim) {
    // Alterna orbita continua (arraste) com repouso + troca de abas e scroll
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let s = 1; s <= 12; s += 1) {
      await page.mouse.move(cx + s * 10 * (passoU1 % 2 === 0 ? 1 : -1), cy + Math.sin(s) * 20);
      await page.waitForTimeout(35);
    }
    await page.mouse.up();
    await page.waitForTimeout(800);
    await page.click(`#rp-tab-${['sky', 'lighting', 'quality'][passoU1 % 3]}`);
    await page.waitForTimeout(350);
    passoU1 += 1;
  }
  await page.evaluate(() => { window.__perfUi.recordingLongtasks = false; });
  const u1Tasks = await page.evaluate(() => window.__perfUi.longtasks);
  const u1Long = u1Tasks.filter((t) => t.dur > 50);

  // ==================== U5: Editor principal (Planta + Menus + Propriedades) com Render aberto ====================
  // Volta para a aba Planta mantendo a sessao de render aberta em segundo plano (viewTab)
  await page.evaluate(() => {
    const abas = Array.from(document.querySelectorAll('.viewtabs button[role="tab"].vtab'));
    const planta = abas.find((a) => !/render/i.test(a.textContent ?? ''));
    planta?.click();
  });
  await page.waitForSelector('.canvas-wrap canvas', { timeout: 10_000 });
  await page.waitForTimeout(250);

  await page.evaluate(() => {
    window.__perfUi.longtasks = [];
    window.__perfUi.recordingLongtasks = true;
  });
  const u5U2 = [];
  const mainTabCount = await page.locator('.ribbon-tabs .rtabs-fit .rtab:visible').count();
  for (let ti = 0; ti < Math.min(mainTabCount, 4); ti += 1) {
    u5U2.push(await medirCliqueLatencia(async () => {
      await page.locator('.ribbon-tabs .rtabs-fit .rtab:visible').nth(ti).click();
    }, `main-ribbon-tab:${ti}`));
  }
  // Scroll de Propriedades (LabelScroll dentro de aside.side)
  const propsSel = await page.evaluate(() => {
    const aside = document.querySelector('aside.side');
    if (!aside) return null;
    for (const d of aside.querySelectorAll('div')) {
      if (d.scrollHeight > d.clientHeight + 20) {
        d.setAttribute('data-test-props-scroll', '1');
        return '[data-test-props-scroll="1"]';
      }
    }
    return null;
  });
  const u5Scroll = propsSel ? await medirScroll(propsSel, 'Propriedades (aside.side)', 45) : { desc: 'Propriedades', pulado: true, stats: stats([]) };
  if (propsSel) u3Results.push(u5Scroll);

  // Digitacao em campo numerico nas Propriedades da vista (ex.: Escala/Deslocamento ou painel ativo)
  const propInp = await page.evaluate(() => {
    const inp = document.querySelector('aside.side input[type="number"]:not([disabled]):not([readonly]), aside.side input[type="text"]:not([disabled]):not([readonly])');
    if (!inp) return false;
    inp.setAttribute('data-test-prop-input', '1');
    return true;
  });
  const u5TypeEchoes = [];
  if (propInp) {
    await page.click('[data-test-prop-input="1"]', { clickCount: 3 });
    for (const ch of ['1', '0', '0']) {
      await page.evaluate(() => {
        window.__typeLat = null;
        const inp = document.querySelector('[data-test-prop-input="1"]');
        inp?.addEventListener('keydown', () => {
          const t0 = performance.now();
          requestAnimationFrame(() => { window.__typeLat = performance.now() - t0; });
        }, { once: true });
      });
      await page.keyboard.press(ch);
      await page.waitForFunction(() => window.__typeLat !== null, null, { timeout: 5_000 });
      u5TypeEchoes.push(await page.evaluate(() => window.__typeLat));
    }
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => { window.__perfUi.recordingLongtasks = false; });
  const u5Tasks = await page.evaluate(() => window.__perfUi.longtasks.filter((t) => t.dur > 50));

  // ==================== U6: Soak opcional (--soak-min N) ====================
  let u6 = null;
  if (OPTS.soakMin > 0) {
    await page.evaluate(() => {
      const abas = Array.from(document.querySelectorAll('.viewtabs button[role="tab"].vtab'));
      const renderTab = abas.find((a) => /render/i.test(a.textContent ?? ''));
      renderTab?.click();
    });
    await page.waitForSelector('.rv-canvas', { timeout: 10_000 });
    const inicioSoak = Date.now();
    const fimSoak = inicioSoak + OPTS.soakMin * 60_000;
    const amostrasMinuto = [];
    let proxAmostra = inicioSoak + 60_000;
    let worstUiMs = 0;
    let worstRenderGapMs = 0;
    let timeouts = 0;
    let ciclo = 0;
    while (Date.now() < fimSoak) {
      try {
        await page.mouse.move(cx, cy);
        await page.mouse.down();
        for (let s = 1; s <= 10; s += 1) {
          await page.mouse.move(cx + s * 12 * (ciclo % 2 === 0 ? 1 : -1), cy + (s % 4) * 8);
          await page.waitForTimeout(40);
        }
        await page.mouse.up();
        const m = await medirCliqueLatencia(`#rp-tab-${['quality', 'sky', 'lighting', 'output'][ciclo % 4]}`, 'soak-tab');
        if (m.ms > worstUiMs) worstUiMs = m.ms;
        const gap = await page.evaluate(() => {
          return new Promise((res) => {
            const t0 = performance.now();
            requestAnimationFrame(() => requestAnimationFrame(() => res(performance.now() - t0)));
          });
        });
        if (gap > worstRenderGapMs) worstRenderGapMs = gap;
        await page.waitForTimeout(2000);
      } catch (err) {
        timeouts += 1;
        errosPagina.push(`soak ciclo ${ciclo}: ${err instanceof Error ? err.message : String(err)}`);
      }
      if (Date.now() >= proxAmostra) {
        const min = Math.round((Date.now() - inicioSoak) / 60_000);
        const jsHeapMB = await page.evaluate(() => (performance.memory ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(2)) : null));
        amostrasMinuto.push({
          minuto: min,
          jsHeapMB,
          rendererRssMB: rssDoProcessoMb(sidecar?.pid),
          worstUiMs: r2(worstUiMs),
          worstRenderGapMs: r2(worstRenderGapMs),
        });
        proxAmostra += 60_000;
      }
      ciclo += 1;
    }
    const afterMin5 = amostrasMinuto.filter((a) => a.minuto >= 5 && a.rendererRssMB !== null);
    const rssBase = afterMin5[0]?.rendererRssMB ?? null;
    const rssFinal = afterMin5.at(-1)?.rendererRssMB ?? null;
    const crescimentoRssPct = rssBase && rssFinal ? r2(((rssFinal - rssBase) / rssBase) * 100) : null;
    const heapAfter5 = amostrasMinuto.filter((a) => a.minuto >= 5 && a.jsHeapMB !== null);
    const heapBase = heapAfter5[0]?.jsHeapMB ?? null;
    const heapFinal = heapAfter5.at(-1)?.jsHeapMB ?? null;
    const crescimentoHeapPct = heapBase && heapFinal ? r2(((heapFinal - heapBase) / heapBase) * 100) : null;
    u6 = {
      duracaoMin: OPTS.soakMin,
      timeouts,
      worstUiMs: r2(worstUiMs),
      worstRenderGapMs: r2(worstRenderGapMs),
      crescimentoRssPct,
      crescimentoHeapPct,
      amostrasMinuto,
    };
  }

  const allU3 = u3Results.filter((x) => !x.pulado).map((x) => x.stats);
  const u3P95Max = allU3.length ? Math.max(...allU3.map((s) => s.p95 ?? 0)) : 0;
  const u3Gt50 = allU3.reduce((acc, s) => acc + s.gt50, 0);
  const u5U2Stats = stats(u5U2.map((m) => m.ms));
  const u5TypeStats = stats(u5TypeEchoes);

  const checks = {
    u1Ok: u1Long.length === 0,
    u2Ok: (u2Stats.p95 ?? 0) <= 100 && (u2Stats.max ?? 0) <= 200,
    u3Ok: u3P95Max <= 16.7 && u3Gt50 === 0,
    u4Ok: (u4Stats.max ?? 0) <= 50,
    u5Ok: u5Tasks.length === 0 && (u5U2Stats.p95 ?? 0) <= 100 && (u5U2Stats.max ?? 0) <= 200 && (u5TypeStats.max ?? 0) <= 50,
    u6Ok: u6 === null || (u6.timeouts === 0 && u6.worstUiMs <= 200 && (u6.crescimentoRssPct ?? 0) <= 10 && (u6.crescimentoHeapPct ?? 0) <= 10),
  };

  const relatorio = {
    projeto: projetoNome,
    r1BrowserMs,
    U1: { duracaoSeg: OPTS.duracaoU1, longtasksGt50Count: u1Long.length, maxMs: u1Long.length ? r2(Math.max(...u1Long.map((t) => t.dur))) : 0, ok: checks.u1Ok },
    U2: { ...u2Stats, detalhesLentas: u2Medias.filter((m) => m.ms > 50), ok: checks.u2Ok },
    U3: { scrollContainers: u3Results, maxP95Ms: r2(u3P95Max), gt50Total: u3Gt50, ok: checks.u3Ok },
    U4: { ...u4Stats, ok: checks.u4Ok },
    U5: { longtasksGt50Count: u5Tasks.length, longtasks: u5Tasks, ribbonU2: u5U2Stats, propScroll: u5Scroll, propType: u5TypeStats, ok: checks.u5Ok },
    U6: u6 ? { ...u6, ok: checks.u6Ok } : null,
    errosSidecar,
    errosPagina,
    aprovado: Object.values(checks).every(Boolean) && errosSidecar.length === 0,
  };

  if (OPTS.out) {
    mkdirSync(OPTS.out, { recursive: true });
    writeFileSync(path.join(OPTS.out, 'relatorio-ui.json'), JSON.stringify(relatorio, null, 2));
  }
  console.log(JSON.stringify(relatorio, null, 2));

  if (OPTS.strict && !relatorio.aprovado) {
    process.exitCode = 1;
  }
} finally {
  if (browser) await browser.close().catch(() => { });
  await limparTudo();
}
