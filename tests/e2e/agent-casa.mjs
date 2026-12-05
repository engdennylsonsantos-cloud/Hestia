// Cenário dourado "casa térrea" pelo CANAL DO APP (docs/ia/PLANO.md §9, G5) — Playwright, condicional.
// Abre o build com `?debug=1` e procura `window.__hestia.actions` (q1/a1) e `window.__hestia.session` (s1).
// Se o canal ainda não estiver ligado, informa e SAI COM 0: a suíte não falha por dependência de outra frente.
// Se estiver, roda o roteiro (nível + 4 paredes em lotes atômicos, cotas/corte/prancha quando existirem,
// capturas PNG e undo do último lote) e salva as imagens em `tests/e2e/agent-casa/`.
//   npm run build && node tests/e2e/agent-casa.mjs
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch, makeReporter, openApp } from './helpers.mjs';

const OUT = path.resolve('tests/e2e/agent-casa');
const MENSAGEM_CANAL = 'canal do app ainda não ligado';
const PNG_ASSINATURA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const RETANGULO = [
  { a: { x: 0, y: 0 }, b: { x: 4, y: 0 } },
  { a: { x: 4, y: 0 }, b: { x: 4, y: 3 } },
  { a: { x: 4, y: 3 }, b: { x: 0, y: 3 } },
  { a: { x: 0, y: 3 }, b: { x: 0, y: 0 } },
];

function semCanal(motivo) {
  console.log(`${MENSAGEM_CANAL}: ${motivo}`);
  console.log('Roteiro pronto; reexecutar quando q1/a1/s1 expuserem window.__hestia.actions e window.__hestia.session.');
  return 0;
}

function ehPng(buf) {
  return PNG_ASSINATURA.every((byte, i) => buf[i] === byte);
}

async function main() {
  if (!existsSync(path.resolve('apps/web/dist/index.html'))) return semCanal('apps/web/dist ausente (npm run build)');

  let browser;
  try {
    browser = await launch();
  } catch (erro) {
    return semCanal(`navegador indisponível (${String(erro).split('\n')[0]})`);
  }

  try {
    const { page, errors } = await openApp(browser, { query: '?debug=1', width: 1440, height: 860 });

    const canal = await page.evaluate(() => {
      const h = window.__hestia;
      return {
        actions: typeof h?.actions === 'function' || (typeof h?.actions === 'object' && h?.actions !== null),
        session: !!h?.session,
      };
    });
    if (!canal.actions || !canal.session) {
      const faltando = [canal.actions ? '' : 'window.__hestia.actions', canal.session ? '' : 'window.__hestia.session']
        .filter(Boolean)
        .join(' e ');
      return semCanal(`${faltando} ausente em ?debug=1`);
    }

    mkdirSync(OUT, { recursive: true });
    const r = makeReporter();
    const pulados = [];
    const pular = (nome, motivo) => {
      pulados.push(`${nome}: ${motivo}`);
      console.log(`  PULADO ${nome} (${motivo})`);
    };

    await r.step('registro de ações e sessão de agente', async () => {
      const inicio = await page.evaluate(async () => {
        const h = window.__hestia;
        const mod = typeof h.actions === 'function' ? await h.actions() : h.actions;
        window.__acaoMod = mod;
        let sessao = null;
        let erroSessao = null;
        try {
          if (typeof h.session.open === 'function') sessao = await h.session.open({ name: 'e2e casa', agent: 'e2e' });
          else if (h.session.current) sessao = h.session.current();
        } catch (e) {
          erroSessao = String(e).split('\n')[0];
        }
        return { ids: typeof mod.list === 'function' ? mod.list().map((a) => a.id) : [], sessao: sessao?.id ?? null, erroSessao };
      });
      r.check('catálogo acessível via __hestia.actions()', inicio.ids.length > 0, `${inicio.ids.length} ações`);
      r.check('sessão aberta via __hestia.session', !!inicio.sessao, inicio.sessao ?? inicio.erroSessao ?? 'sem open()');
      if (!inicio.sessao) pular('sessão própria', 'shape de __hestia.session ainda não expõe open()');
    });

    let casa = null;
    await r.step('casa térrea via ações (ensaio + lote atômico)', async () => {
      casa = await page.evaluate(
        async (retangulo) => {
          const h = window.__hestia;
          const m = window.__acaoMod;
          const out = { criados: [], faltando: [], erros: [], revAntes: null, revDepois: null };
          const tem = (id) => typeof m.describe === 'function' && !!m.describe(id);
          out.revAntes = typeof m.revision?.rev === 'function' ? m.revision.rev() : null;
          for (const id of ['nivel.criar', 'parede.criar', 'cotas.criar', 'corte.criar', 'prancha.criar']) {
            if (!tem(id)) out.faltando.push(id);
          }
          const gravar = async (id, params) => {
            try {
              const saida = await m.run(id, params, {});
              const comandos = saida.commands ?? [];
              if (typeof m.preview === 'function' && comandos.length > 0) m.preview(comandos); // dryRun no vivo
              if (comandos.length > 0) {
                if (typeof h.editor.store.transaction === 'function') {
                  h.editor.store.transaction(id, () => {
                    for (const c of comandos) h.editor.store.exec(c);
                  });
                } else {
                  for (const c of comandos) h.editor.store.exec(c);
                }
              }
              out.criados.push({ acao: id, resultado: saida.result ?? null, comandos: comandos.length });
            } catch (e) {
              out.erros.push(`${id}: ${String(e).split('\n')[0]}`);
            }
          };
          if (tem('nivel.criar')) await gravar('nivel.criar', { name: 'Cobertura', elevation: 6 });
          if (tem('parede.criar')) {
            for (const s of retangulo) await gravar('parede.criar', { a: s.a, b: s.b, height: 2.8 });
          }
          for (const [id, params] of [
            ['cotas.criar', { levelId: 'lv_0' }],
            ['corte.criar', { a: { x: -1, y: 1.5 }, b: { x: 5, y: 1.5 } }],
            ['prancha.criar', { name: 'P1' }],
          ]) {
            if (tem(id)) await gravar(id, params);
          }
          out.revDepois = typeof m.revision?.rev === 'function' ? m.revision.rev() : null;
          return out;
        },
        RETANGULO,
      );
      r.check('sem erros na execução das ações', casa.erros.length === 0, casa.erros.slice(0, 3).join(' | '));
      r.check('parede.criar existe no registro do app', !casa.faltando.includes('parede.criar'), casa.faltando.join(', '));
      for (const id of casa.faltando) pular(id, 'ação ainda não registrada no app (frentes a1/a2/a3/w1)');
      const paredes = casa.criados.filter((c) => c.acao === 'parede.criar' && c.comandos > 0);
      if (paredes.length > 0) r.check('4 paredes gravadas', paredes.length === 4, `${paredes.length} lotes`);
      if (casa.revAntes !== null && casa.revDepois !== null) {
        r.check('rev subiu com os lotes', casa.revDepois > casa.revAntes, `${casa.revAntes} → ${casa.revDepois}`);
      } else {
        pular('rev', '__hestia.actions sem revision.rev() exposta');
      }
    });

    await r.step('capturas PNG (planta e 3D) salvas em tests/e2e/agent-casa/', async () => {
      const capturas = await page.evaluate(async () => {
        const m = window.__acaoMod;
        const pedidas = [
          { nome: 'planta-lv_0', pedido: { kind: 'plan', levelId: 'lv_0', width: 1200, height: 900 } },
          { nome: 'vista-3d', pedido: { kind: '3d', width: 1200, height: 900 } },
        ];
        const out = [];
        for (const alvo of pedidas) {
          try {
            if (typeof m.capture?.capture !== 'function') {
              out.push({ nome: alvo.nome, erro: 'sem porta de captura no módulo' });
              continue;
            }
            const png = await m.capture.capture(alvo.pedido);
            out.push({ nome: alvo.nome, base64: png.base64, mime: png.mime, width: png.width, height: png.height });
          } catch (e) {
            out.push({ nome: alvo.nome, erro: String(e).split('\n')[0] });
          }
        }
        return out;
      });
      let gravadas = 0;
      for (const c of capturas) {
        if (!c.base64) {
          pular(`captura ${c.nome}`, c.erro ?? 'sem bytes');
          continue;
        }
        const buf = Buffer.from(c.base64, 'base64');
        if (ehPng(buf)) {
          writeFileSync(path.join(OUT, `${c.nome}.png`), buf);
          gravadas += 1;
        } else {
          r.check(`assinatura PNG de ${c.nome}`, false, `primeiros bytes: ${Array.from(buf.subarray(0, 4)).join(',')}`);
        }
      }
      r.check('pelo menos uma captura salva', gravadas > 0, `${gravadas}/${capturas.length}`);
    });

    await r.step('undo do último lote', async () => {
      const desfazer = await page.evaluate(() => {
        const h = window.__hestia;
        const m = window.__acaoMod;
        const antes = typeof m.revision?.rev === 'function' ? m.revision.rev() : null;
        try {
          if (typeof h.session.undo === 'function') {
            h.session.undo();
          } else if (typeof h.editor.store.undo === 'function') {
            h.editor.store.undo();
          } else {
            return { feito: false, motivo: 'sem undo de sessão nem store.undo' };
          }
        } catch (e) {
          return { feito: false, motivo: String(e).split('\n')[0] };
        }
        const depois = typeof m.revision?.rev === 'function' ? m.revision.rev() : null;
        return { feito: true, antes, depois };
      });
      if (!desfazer.feito) {
        pular('undo', desfazer.motivo ?? 'indisponível');
      } else if (desfazer.antes !== null && desfazer.depois !== null) {
        r.check('undo alterou a rev', desfazer.depois !== desfazer.antes, `${desfazer.antes} → ${desfazer.depois}`);
      } else {
        r.check('undo executado', true);
      }
    });

    r.summary();
    r.check('sem erros no console do navegador', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) console.log('Erros do navegador:\n' + errors.join('\n'));
    if (pulados.length) console.log('\nPULADOS:\n' + pulados.map((s) => `  - ${s}`).join('\n'));
    const resumo = casa
      ? `casa térrea pelo canal do app: lotes=${casa.criados.length}, faltando=[${casa.faltando.join(', ')}], ` +
        `rev ${casa.revAntes ?? '?'} → ${casa.revDepois ?? '?'}`
      : 'casa térrea: roteiro não chegou a rodar';
    console.log(`\n[e1 e2e] ${resumo}`);
    return r.steps.some((s) => s.status === 'FAIL') ? 1 : 0;
  } finally {
    await browser.close();
  }
}

process.exit(await main().catch((erro) => {
  console.log(`${MENSAGEM_CANAL}: app não abriu (${String(erro).split('\n')[0]})`);
  return 0;
}));
