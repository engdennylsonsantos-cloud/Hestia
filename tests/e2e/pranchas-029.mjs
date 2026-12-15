// Pranchas personalizáveis (0.2.9) ponta a ponta: editor de carimbo (arrastar, alça, adicionar, logotipo, salvar), os
// modelos de prancha, o layout livre (texto, imagem, guia, travar) e a exportação do PDF. Roda no build de produção:
//   npm run build -w @hestia/web -- --target esnext --minify false && node tests/e2e/pranchas-029.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch, makeReporter } from './helpers.mjs';

// O wasm do app só carrega por http (file:// bloqueia o fetch): sirva apps/web/dist, ex.: DIST_URL=http://127.0.0.1:8765/index.html
const DIST_URL = process.env.DIST_URL ?? 'http://127.0.0.1:8765/index.html';
async function openApp(browser, { width, height }) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  await page.goto(`${DIST_URL}?debug=1`);
  await page.waitForFunction(() => window.__hestia);
  // A tela inicial de projetos vem primeiro: entra direto no editor.
  await page.evaluate(() => window.__hestia.useUi.setState({ tela: 'editor', fileMenu: false }));
  await page.waitForSelector('.canvas-wrap canvas');
  await page.waitForTimeout(500);
  return { page, errors };
}

const OUT = process.env.SHOTS ?? 'test-results/pranchas-029';
mkdirSync(OUT, { recursive: true });
const FIXTURE = path.resolve('packages/engine/src/fixtures/casa-2-quartos.hestia.json');
const rep = makeReporter();
const browser = await launch();
const { page, errors } = await openApp(browser, { width: 1600, height: 1000 });
const wait = (ms = 300) => page.waitForTimeout(ms);
const ui = (patch) => page.evaluate((p) => window.__hestia.useUi.setState(p), patch);
const sheets = () => page.evaluate(() => window.__hestia.editor.project.sheets ?? []);
const shot = async (name, sel = '.sheet-stage') => {
  const b = await page.locator(sel).first().boundingBox();
  await page.screenshot({ path: `${OUT}/${name}.png`, clip: b });
};
const openSheet = async (id) => { await ui({ view: 'sheet', sheetId: id }); await page.waitForSelector('.sheet-stage svg'); await wait(700); };

try {
  await rep.step('0 — abrir a casa e criar a logomarca de teste', async () => {
    await page.setInputFiles('#file-open', FIXTURE);
    await page.waitForFunction(() => window.__hestia.editor.fileName === 'casa-2-quartos.hestia.json');
    await wait();
    const url = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 300; c.height = 160;
      const g = c.getContext('2d');
      g.fillStyle = '#1d4e89'; g.fillRect(0, 0, 300, 160);
      g.fillStyle = '#f2b134'; g.beginPath(); g.moveTo(30, 130); g.lineTo(90, 30); g.lineTo(150, 130); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.fillText('ATELIÊ', 150, 95);
      return c.toDataURL('image/png');
    });
    writeFileSync(`${OUT}/logo-teste.png`, Buffer.from(url.split(',')[1], 'base64'));
    rep.check('logomarca gerada', url.startsWith('data:image/png'));
    await page.evaluate(() => {
      const { editor, useUi } = window.__hestia;
      const p = editor.project;
      const lv = p.levels[0].id;
      const mk = (id, number, name, size, orientation, margin, stamp, extra = {}) => ({
        id, number, name, size, orientation, margin, stamp, discipline: 'Arquitetura',
        titleBlock: { project: p.name, client: 'Maria Silva', author: 'Ateliê Exemplo', date: '14/12/2026', revision: 'R01', address: 'Rua das Flores, 120', responsible: 'Arq. João Souza', status: 'Para aprovação' },
        viewports: [{ id: `${id}-v`, view: { kind: 'plan', levelId: lv }, at: { x: margin + 10, y: margin + 70 }, size: { w: 150, h: 110 }, scale: 100 }],
        ...extra,
      });
      editor.store.exec({ type: 'addSheet', sheet: mk('sh_classic', 'A-101', 'Planta baixa', 'A3', 'landscape', 10, undefined) }, 'a');
      editor.store.exec({ type: 'addSheet', sheet: mk('sh_strip', 'A-102', 'Planta baixa', 'A3', 'landscape', 10, { templateId: 'builtin:strip' }) }, 'b');
      editor.store.exec({ type: 'addSheet', sheet: mk('sh_side', 'A-103', 'Planta baixa', 'A3', 'landscape', 10, { templateId: 'builtin:side' }) }, 'c');
      editor.store.exec({ type: 'addSheet', sheet: mk('sh_compact', 'A-104', 'Planta baixa', 'A4', 'portrait', 8, { templateId: 'builtin:compact' }, { viewports: [{ id: 'sh_compact-v', view: { kind: 'plan', levelId: lv }, at: { x: 18, y: 80 }, size: { w: 174, h: 150 }, scale: 100 }] }) }, 'd');
      useUi.setState({ view: 'sheet', sheetId: 'sh_classic' });
    });
    await page.waitForSelector('.sheet-stage svg');
    await wait(600);
  });

  await rep.step('1 — editor de carimbo: abrir um modelo embutido e ver a prévia', async () => {
    await ui({ dialog: 'stampEditor', dialogArg: 'builtin:strip' });
    await page.waitForSelector('.pr29-canvas');
    await wait(500);
    rep.check('a prévia tem os elementos do modelo', (await page.locator('.pr29-hit').count()) > 10);
    await shot('01-editor-carimbo-aberto', '.kit-janela');
  });

  await rep.step('2 — selecionar, arrastar, alça, adicionar, logotipo', async () => {
    const hit = (id) => page.locator(`.pr29-hit[data-el="${id}"]`);
    await hit('logo').click();
    rep.check('selecionou o logotipo e mostrou 8 alças', (await page.locator('.pr29-handle').count()) === 8);
    const b = await hit('logo').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 24, b.y + b.height / 2 + 6, { steps: 6 });
    await page.mouse.up();
    await wait(200);
    const b2 = await hit('logo').boundingBox();
    rep.check('arrastar moveu o elemento', Math.abs(b2.x - b.x) > 10, `${b.x} → ${b2.x}`);
    // Alça sudeste: aumenta.
    const hse = await page.locator('.pr29-handle[data-handle="se"]').boundingBox();
    await page.mouse.move(hse.x + hse.width / 2, hse.y + hse.height / 2);
    await page.mouse.down();
    await page.mouse.move(hse.x + 30, hse.y + 14, { steps: 6 });
    await page.mouse.up();
    await wait(200);
    const b3 = await hit('logo').boundingBox();
    rep.check('a alça aumentou o elemento', b3.width > b2.width + 8, `${b2.width} → ${b3.width}`);
    // Desfazer / refazer local.
    await page.locator('.pr29-toolbar').getByRole('button', { name: 'Desfazer', exact: true }).click();
    await wait(150);
    const b4 = await hit('logo').boundingBox();
    rep.check('desfazer volta o tamanho', Math.abs(b4.width - b2.width) < 1.5);
    await page.locator('.pr29-toolbar').getByRole('button', { name: 'Refazer', exact: true }).click();
    // Volta ao desenho original (alça e arrasto desfeitos) para o modelo salvo ficar limpo.
    await page.locator('.pr29-toolbar').getByRole('button', { name: 'Desfazer', exact: true }).click();
    await page.locator('.pr29-toolbar').getByRole('button', { name: 'Desfazer', exact: true }).click();
    await wait(150);
    // Logotipo com imagem.
    await page.setInputFiles('input[aria-label="Escolher imagem…"]', `${OUT}/logo-teste.png`);
    await wait(500);
    // Campo novo (Endereço) e texto.
    const before = await page.locator('.pr29-hit').count();
    await page.getByRole('button', { name: 'Campo', exact: true }).click();
    await wait(200);
    rep.check('adicionar campo cria elemento', (await page.locator('.pr29-hit').count()) === before + 1);
    await shot('02-editor-carimbo-editado', '.kit-janela');
    await page.locator('.pr29-toolbar').getByRole('button', { name: 'Excluir', exact: true }).click();
    await wait(150);
    rep.check('excluir remove o elemento selecionado', (await page.locator('.pr29-hit').count()) === before);
  });

  await rep.step('3 — salvar como modelo do projeto e exportar', async () => {
    await page.getByRole('button', { name: 'Salvar modelo', exact: true }).click();
    await wait(400);
    const n = await page.evaluate(() => (window.__hestia.editor.project.stampTemplates ?? []).length);
    rep.check('modelo salvo no projeto', n === 1);
    // Desfazer do projeto remove o modelo (um passo).
    await ui({ dialog: null, dialogArg: null });
    await wait(200);
  });

  await rep.step('4 — modelos de prancha: janela e prancha nova', async () => {
    await ui({ dialog: 'sheetTemplates', dialogArg: null });
    await page.waitForSelector('.pr29-tpl-list');
    await wait(400);
    await shot('03-modelos-de-prancha', '.kit-janela');
    const antes = (await sheets()).length;
    await page.getByRole('button', { name: 'Nova prancha deste modelo' }).click();
    await wait(600);
    rep.check('criou prancha do modelo', (await sheets()).length === antes + 1);
  });

  for (const [id, nome] of [['sh_classic', '04-modelo-classico'], ['sh_strip', '05-modelo-faixa-inferior'], ['sh_side', '06-modelo-lateral-direita'], ['sh_compact', '07-modelo-compacto']]) {
    await rep.step(`5 — prancha ${nome}`, async () => {
      await openSheet(id);
      await shot(nome);
    });
  }

  await rep.step('5b — prancha com o carimbo personalizado salvo (logotipo próprio)', async () => {
    await page.evaluate(() => {
      const { editor } = window.__hestia;
      const tpl = editor.project.stampTemplates[0];
      const lv = editor.project.levels[0].id;
      editor.store.exec({ type: 'addSheet', sheet: { id: 'sh_custom', number: 'A-105', name: 'Carimbo próprio', size: 'A3', orientation: 'landscape', margin: 10, discipline: 'Arquitetura', stamp: { templateId: tpl.id, anchor: 'bottom-left' }, titleBlock: { project: editor.project.name, client: 'Maria Silva', author: 'Ateliê Exemplo', date: '14/12/2026', revision: 'R01', address: 'Rua das Flores, 120', responsible: 'Arq. João Souza', status: 'Para aprovação' }, viewports: [{ id: 'cv', view: { kind: 'plan', levelId: lv }, at: { x: 20, y: 80 }, size: { w: 190, h: 120 }, scale: 100 }] } }, 'custom');
    });
    await openSheet('sh_custom');
    await shot('11-modelo-personalizado');
  });

  await rep.step('6 — trocar o modelo de uma prancha mantendo as vistas', async () => {
    await ui({ dialog: 'sheetTemplates', dialogArg: 'sh_classic' });
    await page.waitForSelector('.pr29-tpl-list');
    await page.locator('.pr29-tpl-card', { hasText: 'A2 · faixa inferior' }).click();
    await page.getByRole('button', { name: 'Aplicar à prancha' }).click();
    await wait(500);
    const s = (await sheets()).find((x) => x.id === 'sh_classic');
    rep.check('prancha ficou A2 com a faixa e manteve a vista', s.size === 'A2' && s.stamp?.templateId === 'builtin:strip' && s.viewports.length === 1, JSON.stringify([s.size, s.stamp, s.viewports.length]));
    await ui({ dialog: null, dialogArg: null });
    await openSheet('sh_classic');
    await shot('08-trocar-modelo-a2-faixa');
  });

  await rep.step('7 — layout livre: texto, imagem, guia, travar', async () => {
    await page.evaluate(() => {
      const { editor } = window.__hestia;
      const lv = editor.project.levels[0].id;
      editor.store.exec({
        type: 'addSheet',
        sheet: {
          id: 'sh_livre', number: 'A-110', name: 'Layout livre', size: 'A3', orientation: 'landscape', margin: 10, discipline: 'Arquitetura',
          stamp: { templateId: 'builtin:classic' },
          titleBlock: { project: editor.project.name, client: 'Maria Silva', author: 'Ateliê Exemplo', date: '14/12/2026', revision: 'R01' },
          viewports: [
            { id: 'l1', view: { kind: 'plan', levelId: lv }, at: { x: 20, y: 60 }, size: { w: 190, h: 140 }, scale: 100, locked: true },
            { id: 'l2', view: { kind: 'areaTable' }, at: { x: 225, y: 100 }, size: { w: 160, h: 100 }, scale: 1 },
          ],
        },
      }, 'livre');
    });
    await openSheet('sh_livre');
    await ui({ dialog: 'sheetLayout', dialogArg: 'sh_livre' });
    await page.waitForSelector('.pr29-free-row, .kit-vazio');
    await page.getByRole('button', { name: 'Adicionar texto' }).click();
    await wait(300);
    await page.locator('.pr29-textarea').first().fill('NOTAS GERAIS\n1. Medidas em metros.\n2. Conferir em obra.');
    await page.locator('.pr29-textarea').first().blur();
    await wait(300);
    await page.setInputFiles('input[aria-label="Adicionar imagem…"]', `${OUT}/logo-teste.png`);
    await wait(700);
    await page.getByRole('button', { name: 'Guia vertical' }).click();
    await wait(300);
    await shot('09-layout-livre-janela', '.kit-janela');
    const s = (await sheets()).find((x) => x.id === 'sh_livre');
    rep.check('texto e imagem livres criados', s.viewports.some((v) => v.view.kind === 'freeText') && s.viewports.some((v) => v.view.kind === 'freeImage'));
    rep.check('texto livre guardou o conteúdo editado', s.viewports.find((v) => v.view.kind === 'freeText').view.text.includes('Conferir em obra'));
    rep.check('guia gravada', (s.guides ?? []).length === 1);
    await ui({ dialog: null, dialogArg: null });
    await wait(300);
    // Mover o texto livre arrastando na prancha (o encaixe usa a guia).
    const t = s.viewports.find((v) => v.view.kind === 'freeText');
    const pt = await page.evaluate(([x, y]) => {
      const svg = document.querySelector('.sheet-stage svg');
      const p = svg.createSVGPoint(); p.x = x; p.y = 297 - y;
      const q = p.matrixTransform(svg.getScreenCTM());
      return { x: q.x, y: q.y };
    }, [t.at.x + t.size.w / 2, t.at.y + t.size.h / 2]);
    await page.mouse.move(pt.x, pt.y);
    await page.mouse.down();
    await page.mouse.move(pt.x + 40, pt.y - 60, { steps: 8 });
    await page.mouse.up();
    await wait(300);
    const s2 = (await sheets()).find((x) => x.id === 'sh_livre');
    const t2 = s2.viewports.find((v) => v.id === t.id);
    rep.check('arrastar moveu o texto livre', Math.abs(t2.at.x - t.at.x) > 3 || Math.abs(t2.at.y - t.at.y) > 3, JSON.stringify([t.at, t2.at]));
    // A vista travada não se move.
    const l1 = s2.viewports.find((v) => v.id === 'l1');
    rep.check('vista travada continua no lugar', l1.at.x === 20 && l1.at.y === 60);
    await page.keyboard.press('Control+z');
    await wait(300);
    const s3 = (await sheets()).find((x) => x.id === 'sh_livre');
    rep.check('desfazer devolve o texto', Math.abs(s3.viewports.find((v) => v.id === t.id).at.x - t.at.x) < 1e-6);
    await page.keyboard.press('Control+y');
    await wait(300);
    await     await shot('10-prancha-layout-livre');
  });

  await rep.step('8 — exportar o PDF (3 modelos + layout livre)', async () => {
    await ui({ fileMenu: true });
    await page.locator('.fm-item', { hasText: 'Exportar' }).first().click();
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      page.locator('.fm-card', { hasText: 'PDF' }).first().click(),
    ]);
    const pdfPath = path.join(OUT, 'pranchas-029.pdf');
    await dl.saveAs(pdfPath);
    const txt = readFileSync(pdfPath).toString('latin1');
    rep.check('PDF com as imagens (logotipos)', (txt.match(/\/Subtype \/Image/g) ?? []).length >= 2, String((txt.match(/\/Subtype \/Image/g) ?? []).length));
    rep.check('PDF com várias páginas', (txt.match(/\/Type \/Page /g) ?? []).length >= 5);
    rep.check('PDF leva texto do carimbo personalizado', txt.includes('Rua das Flores, 120') || txt.includes('NOTAS GERAIS'));
  });
  rep.check('sem erros no console', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
rep.summary();
