// Converte SVG em PNG com o Chrome instalado (sem baixar navegador).  node tools/vitrine/svg-png.mjs a.svg [b.svg ...]
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu'] });
try {
  for (const f of process.argv.slice(2)) {
    const svg = readFileSync(f, 'utf8');
    const m = /<svg[^>]*\swidth="([\d.]+)"[^>]*\sheight="([\d.]+)"/.exec(svg);
    const page = await browser.newPage({ viewport: { width: Math.ceil(Number(m?.[1] ?? 1200)), height: Math.ceil(Number(m?.[2] ?? 1200)) } });
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">${svg}</body></html>`);
    await page.locator('svg').first().screenshot({ path: f.replace(/\.svg$/, '.png') });
    await page.close();
    console.log(f.replace(/\.svg$/, '.png'));
  }
} finally {
  await browser.close();
}
