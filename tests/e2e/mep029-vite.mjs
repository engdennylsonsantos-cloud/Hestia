import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHROME_ARGS, chromeExecutable } from './helpers.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function portaLivre() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const porta = typeof addr === 'object' && addr ? addr.port : 5321;
      srv.close(() => resolve(porta));
    });
  });
}

async function esperarHttp(url, timeoutMs = 60_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // servidor ainda subindo
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Vite não respondeu em ${url} dentro de ${timeoutMs} ms`);
}

/**
 * Sobe o servidor Vite local em porta livre e abre Chrome headless com `?debug=1`.
 * Sempre chamar `await fechar()` dentro de `finally`.
 */
export async function abrirAppMep029({ query = '?debug=1', width = 1440, height = 860, projetoNovo = true } = {}) {
  const porta = await portaLivre();
  const viteBin = path.resolve(RAIZ, 'node_modules/vite/bin/vite.js');
  const srv = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(porta), '--strictPort'], {
    cwd: path.resolve(RAIZ, 'apps/web'),
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let logs = '';
  srv.stdout.on('data', (d) => { logs += String(d).slice(-400); });
  srv.stderr.on('data', (d) => { logs += String(d).slice(-400); });

  let browser = null;
  const fechar = async () => {
    try { if (browser) await browser.close(); } catch { /* ignore */ }
    try { process.kill(-srv.pid, 'SIGTERM'); } catch {
      try { srv.kill('SIGTERM'); } catch { /* ignore */ }
    }
    await new Promise((r) => setTimeout(r, 300));
    try { process.kill(-srv.pid, 'SIGKILL'); } catch { /* ignore */ }
  };

  try {
    const base = `http://127.0.0.1:${porta}/`;
    await esperarHttp(base);
    const exe = chromeExecutable() ?? '/usr/bin/google-chrome';
    browser = await chromium.launch({ executablePath: exe, args: CHROME_ARGS });
    const ctx = await browser.newContext({ viewport: { width, height } });
    const page = await ctx.newPage();
    const erros = [];
    page.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/status of 404|Failed to load resource|127\.0\.0\.1:8791\/agent/.test(m.text())) {
        erros.push(m.text().slice(0, 200));
      }
    });
    await page.goto(`${base}${query}`, { timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.__hestia), null, { timeout: 120_000 });
    if (projetoNovo) {
      const btnNovo = page.getByRole('button', { name: /Novo projeto/ }).first();
      if (await btnNovo.isVisible().catch(() => false)) await btnNovo.click();
      await page.waitForSelector('.canvas-wrap canvas', { timeout: 120_000 });
      await page.waitForTimeout(800);
    }
    return { browser, ctx, page, erros, url: `${base}${query}`, fechar };
  } catch (e) {
    await fechar();
    const err = e instanceof Error ? e : new Error(String(e));
    err.message = `${err.message}\n[vite logs]: ${logs.slice(-500)}`;
    throw err;
  }
}
