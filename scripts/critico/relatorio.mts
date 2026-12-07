/**
 * Relatório visual do crítico arquitetônico.
 *
 *   npx vite-node scripts/critico/relatorio.mts -- [projeto ...] [--perfil=residencial-padrao] [--saida=~/hestia-tools/critico]
 *
 * `projeto` é um .json do Hestia, o id de um modelo do app (house-premium, predio10, casa-disciplinas, house2, studio) ou um
 * dos projetos de prova (terreo-ruim, sobrado-ruim, moveis, predio-10). Sem argumentos gera os seis do lote. Para cada um grava, em
 * <saida>/<nome>/, um SVG e um PNG por pavimento e o relatorio.md.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { aleatoriaCritico, analisarProjetoResolvido, escadasCritico, geradoresCritico, moveisCritico, portasCritico, predioCritico, racionalCritico, sobradoRuim, terreoRuim } from '@hestia/engine';
import {
  buildTemplate,
  eixoDaParede,
  extremosDasEscadas,
  FAMILIAS,
  linhasDeEixo,
  patamarExigido,
  profundidadeLivre,
  retanguloPatamar,
  migrateProject,
  PERFIS_CRITICO,
  PERFIL_PADRAO,
  ProjectStore,
  type PavimentoAnalisavel,
  type ProblemaCritico,
  type Project,
  type ResultadoAnalise,
  type PlantaAnalisavel,
  type Severidade,
  rotuloUso,
} from '@hestia/model';
import { comandosAutomaticos, comandosDeRotulos } from './rotulos.mts';

const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (nome: string, padrao: string): string => args.find((a) => a.startsWith(`--${nome}=`))?.split('=').slice(1).join('=') ?? padrao;
const perfilPedido = opt('perfil', '');
const acharPerfil = (id: string): typeof PERFIL_PADRAO => PERFIS_CRITICO.find((p) => p.id === id) ?? PERFIL_PADRAO;
/** O projeto não guarda o padrão construtivo; sem --perfil, o relatório usa o perfil que cada projeto de teste pretende ser. */
const PERFIL_DO_PROJETO: Record<string, string> = { 'house-premium': 'residencial-alto-padrao' };
const perfilDe = (alvo: string): typeof PERFIL_PADRAO => acharPerfil(perfilPedido || PERFIL_DO_PROJETO[alvo] || PERFIL_PADRAO.id);
let perfil = PERFIL_PADRAO;
const saida = opt('saida', path.join(homedir(), 'hestia-tools', 'critico')).replace(/^~/, homedir());
const alvos = args.filter((a) => !a.startsWith('--'));
const PADRAO = ['terreo-ruim', 'sobrado-ruim', 'moveis', 'escadas', 'portas', 'casa-aleatoria', 'casa-racional', 'geradores', 'house-premium', 'casa-disciplinas', 'predio-10'];

const NOMES: Record<string, string> = {
  'terreo-ruim': 'terreo-ruim',
  'sobrado-ruim': 'sobrado-ruim',
  moveis: 'moveis',
  escadas: 'escadas',
  portas: 'portas',
  geradores: 'geradores',
  'casa-aleatoria': 'casa-aleatoria',
  'casa-racional': 'casa-racional',
  'predio-10': 'predio-10',
  'house-premium': 'casa-alto-padrao',
  'casa-disciplinas': 'casa-disciplinas',
  predio10: 'predio-app',
};

function carregar(alvo: string): { nome: string; projeto: Project } {
  if (alvo === 'terreo-ruim') return { nome: NOMES[alvo]!, projeto: terreoRuim() };
  if (alvo === 'sobrado-ruim') return { nome: NOMES[alvo]!, projeto: sobradoRuim() };
  if (alvo === 'escadas') return { nome: NOMES[alvo]!, projeto: escadasCritico() };
  if (alvo === 'portas') return { nome: NOMES[alvo]!, projeto: portasCritico() };
  if (alvo === 'geradores') return { nome: NOMES[alvo]!, projeto: geradoresCritico() };
  if (alvo === 'casa-aleatoria') return { nome: NOMES[alvo]!, projeto: aleatoriaCritico() };
  if (alvo === 'casa-racional') return { nome: NOMES[alvo]!, projeto: racionalCritico() };
  if (alvo === 'moveis') return { nome: NOMES[alvo]!, projeto: moveisCritico() };
  if (alvo === 'predio-10') return { nome: NOMES[alvo]!, projeto: predioCritico() };
  let projeto: Project;
  let chave = alvo;
  if (alvo.endsWith('.json')) {
    projeto = migrateProject(JSON.parse(readFileSync(alvo, 'utf8')));
    chave = path.basename(alvo, '.json');
  } else {
    projeto = buildTemplate(alvo as Parameters<typeof buildTemplate>[0]);
  }
  const store = new ProjectStore(projeto);
  for (const c of comandosDeRotulos(alvo)) store.exec(c);
  for (const c of comandosAutomaticos(store.project)) store.exec(c);
  return { nome: NOMES[alvo] ?? chave.replace(/[^\w-]+/g, '-'), projeto: store.project };
}

// ───────────────────────── SVG ─────────────────────────
const COR: Record<Severidade | 'ok', string> = { grave: '#f1a0a0', importante: '#f8c58a', observacao: '#fae9a1', ok: '#d4ecd8' };
const COR_BORDA: Record<Severidade | 'ok', string> = { grave: '#c0392b', importante: '#d9822b', observacao: '#c9a521', ok: '#6aa579' };
const ORDEM: Record<Severidade, number> = { grave: 0, importante: 1, observacao: 2 };

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f = (n: number): string => n.toFixed(1);

function quebrar(texto: string, max: number): string[] {
  const out: string[] = [];
  let atual = '';
  for (const w of texto.split(/\s+/)) {
    if ((atual + ' ' + w).trim().length > max) {
      out.push(atual);
      atual = w;
    } else atual = (atual + ' ' + w).trim();
  }
  if (atual) out.push(atual);
  return out;
}

function svgDoPavimento(planta: PlantaAnalisavel, nomeProjeto: string, pv: PavimentoAnalisavel, problemas: ProblemaCritico[], res: ResultadoAnalise): string {
  const W = 1600;
  const H = 1200;
  const PLANO_W = 1000;
  const pts = [
    ...pv.ambientes.flatMap((a) => a.poligono[0]!),
    ...pv.paredes.flatMap((w) => [w.a, w.b]),
    ...pv.escadas.flatMap((e) => e.contorno.flat()),
  ];
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const margem = 50;
  const s = Math.min((PLANO_W - 2 * margem) / (maxX - minX || 1), (H - 2 * margem - 100) / (maxY - minY || 1));
  const X = (x: number): number => margem + (x - minX) * s;
  const Y = (y: number): number => margem + 60 + (maxY - y) * s;
  const anel = (r: { x: number; y: number }[]): string => 'M' + r.map((p) => `${f(X(p.x))},${f(Y(p.y))}`).join('L') + 'Z';

  const meus = problemas.filter((p) => p.pavimentoId === pv.id);
  const numero = new Map<ProblemaCritico, number>(meus.map((p, i) => [p, i + 1]));
  const piorDe = (id: string): Severidade | 'ok' => {
    let w: Severidade | 'ok' = 'ok';
    // O ambiente principal do problema (o primeiro) recebe a cor; nos de privacidade, os dois lados da porta.
    for (const p of meus) {
      const toca = p.familia === 'privacidade' ? p.ambienteIds.includes(id) : p.ambienteIds[0] === id;
      if (toca && (w === 'ok' || ORDEM[p.nivel] < ORDEM[w])) w = p.nivel;
    }
    return w;
  };
  const el: string[] = [];
  el.push(`<rect width="${W}" height="${H}" fill="#fafaf7"/>`);
  // ambientes
  for (const a of pv.ambientes) {
    const w = piorDe(a.id);
    const d = a.poligono.map(anel).join(' ');
    el.push(`<path d="${d}" fill="${COR[w]}" fill-rule="evenodd" stroke="${COR_BORDA[w]}" stroke-width="1"/>`);
  }
  // móveis
  const movelComProblema = new Set(meus.filter((p) => p.familia === 'mobiliario').flatMap((p) => p.elementoIds));
  for (const m of pv.moveis) {
    if (m.categoria === 'luminaria' || m.categoria === 'ponto_tecnico') continue;
    const ruim = movelComProblema.has(m.id);
    el.push(`<path d="${anel(m.retangulo)}" fill="${ruim ? '#e8b4a8' : '#bbb'}" fill-opacity="0.65" stroke="${ruim ? '#c0392b' : '#777'}" stroke-width="${ruim ? 1.6 : 0.6}"/>`);
    if (m.largura * s > 26 && m.profundidade * s > 14) el.push(`<text x="${f(X(m.centro.x))}" y="${f(Y(m.centro.y) + 3)}" font-size="8.5" text-anchor="middle" fill="#444">${esc(m.categoria.replace('_', ' '))}</text>`);
  }
  // escadas
  // escadas que nascem neste pavimento e as que chegam nele (desenhadas mais claras)
  const chegando = planta.pavimentos.flatMap((q) => q.escadas.filter((e) => e.pavimentoTopoId === pv.id));
  for (const e of chegando) for (const c of e.contorno) el.push(`<path d="${anel(c)}" fill="none" stroke="#999" stroke-width="1" stroke-dasharray="2 3"/>`);
  for (const e of pv.escadas) {
    for (const c of e.contorno) el.push(`<path d="${anel(c)}" fill="#ffffff" fill-opacity="0.5" stroke="#555" stroke-width="1" stroke-dasharray="4 2"/>`);
    const cx = (e.caixa.minX + e.caixa.maxX) / 2;
    const cy = (e.caixa.minY + e.caixa.maxY) / 2;
    el.push(`<text x="${f(X(cx))}" y="${f(Y(cy))}" font-size="10" text-anchor="middle" fill="#444">${e.tipo === 'rampa' ? 'rampa' : 'sobe'} ${(e.espelho * 100).toFixed(1)}/${(e.piso * 100).toFixed(1)}</text>`);
  }
  // patamares de pé e de chegada de cada escada neste pavimento: verde = livre, vermelho = com problema
  const comPatamar = new Set(meus.filter((p) => p.regraId === 'vert.escada_patamar').map((p) => p.elementoIds[0]));
  for (const x of extremosDasEscadas(planta).filter((q) => q.pavimento.id === pv.id)) {
    const exigido = patamarExigido(x.escada, perfil);
    const livre = profundidadeLivre(pv, x.ponta);
    const ruim = comPatamar.has(x.escada.id) && livre < exigido - 0.02;
    const cor = ruim ? '#c0392b' : '#2e8b57';
    const r = retanguloPatamar(x.ponta, x.escada.largura, exigido);
    el.push(`<path d="${anel(r)}" fill="${cor}" fill-opacity="0.18" stroke="${cor}" stroke-width="1.4" stroke-dasharray="5 3"/>`);
    const c = { x: (r[0].x + r[2].x) / 2, y: (r[0].y + r[2].y) / 2 };
    el.push(`<text x="${f(X(c.x))}" y="${f(Y(c.y) + 3)}" font-size="9.5" text-anchor="middle" fill="${cor}" font-weight="700">patamar ${livre.toFixed(2)}/${exigido.toFixed(2)} m</text>`);
  }
  // eixos principais das paredes (linha fina tracejada): onde duas paredes estão quase na mesma linha, o dente aparece como degrau
  const eixos = pv.paredes.flatMap((w) => { const e = eixoDaParede(w); return e && e.comprimento >= 0.3 ? [e] : []; });
  for (const l of linhasDeEixo(eixos, perfil.racionalidade.toleranciaEixo)) {
    // trechos da mesma linha: paredes separadas por mais de 1,5 m não formam um eixo contínuo
    const ord = [...l.paredes].sort((a, b) => a.t0 - b.t0);
    const trechos: Array<{ t0: number; t1: number; comp: number }> = [];
    for (const w of ord) {
      const ult = trechos[trechos.length - 1];
      if (ult && w.t0 <= ult.t1 + 1.5) {
        ult.t1 = Math.max(ult.t1, w.t1);
        ult.comp += w.comprimento;
      } else trechos.push({ t0: w.t0, t1: w.t1, comp: w.comprimento });
    }
    for (const tr of trechos.filter((q) => q.comp >= 3)) {
      const P = (t: number) => ({ x: l.u.x * t + l.n.x * l.d, y: l.u.y * t + l.n.y * l.d });
      const a = P(tr.t0 - 0.4);
      const b = P(tr.t1 + 0.4);
      el.push(`<line x1="${f(X(a.x))}" y1="${f(Y(a.y))}" x2="${f(X(b.x))}" y2="${f(Y(b.y))}" stroke="#3b6fb6" stroke-width="0.7" stroke-dasharray="7 4" opacity="0.65"/>`);
    }
  }
  // paredes
  for (const w of pv.paredes) {
    const t = Math.max(1.5, w.espessura * s);
    if (Math.abs(w.sag) > 1e-6) {
      const r = (Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) ** 2 / 4 + w.sag ** 2) / (2 * Math.abs(w.sag));
      const sweep = w.sag > 0 ? 1 : 0; // y invertido: flecha à esquerda de a→b abaulada para cima na tela = horário
      el.push(`<path d="M${f(X(w.a.x))},${f(Y(w.a.y))} A${f(r * s)},${f(r * s)} 0 0 ${sweep} ${f(X(w.b.x))},${f(Y(w.b.y))}" fill="none" stroke="#3b3b3b" stroke-width="${f(t)}"/>`);
    } else {
      el.push(`<line x1="${f(X(w.a.x))}" y1="${f(Y(w.a.y))}" x2="${f(X(w.b.x))}" y2="${f(Y(w.b.y))}" stroke="#3b3b3b" stroke-width="${f(t)}" stroke-linecap="butt"/>`);
    }
  }
  // problemas de racionalidade: paredes envolvidas em laranja e, nos dentes, um círculo com a medida
  const paredesRac = new Set(meus.filter((q) => q.familia === 'racionalidade').flatMap((q) => q.elementoIds));
  for (const w of pv.paredes.filter((q) => paredesRac.has(q.id))) el.push(`<line x1="${f(X(w.a.x))}" y1="${f(Y(w.a.y))}" x2="${f(X(w.b.x))}" y2="${f(Y(w.b.y))}" stroke="#e8590c" stroke-opacity="0.55" stroke-width="${f(Math.max(3, w.espessura * s * 0.7))}"/>`);
  for (const q of meus.filter((x) => x.regraId === 'rac.dentes')) {
    const [A, B] = q.elementoIds.map((i) => pv.paredes.find((w) => w.id === i)).filter((w): w is NonNullable<typeof w> => !!w);
    if (!A || !B) continue;
    let best: [{ x: number; y: number }, { x: number; y: number }] | null = null;
    for (const a of [A.a, A.b]) for (const b of [B.a, B.b]) if (!best || Math.hypot(a.x - b.x, a.y - b.y) < Math.hypot(best[0].x - best[1].x, best[0].y - best[1].y)) best = [a, b];
    const mx = (best![0].x + best![1].x) / 2;
    const my = (best![0].y + best![1].y) / 2;
    el.push(`<circle cx="${f(X(mx))}" cy="${f(Y(my))}" r="13" fill="none" stroke="#c0392b" stroke-width="1.6"/>`);
    el.push(`<text x="${f(X(mx) + 16)}" y="${f(Y(my) - 12)}" font-size="10.5" fill="#c0392b" font-weight="700">dente ${((q.medido ?? 0) * 100).toFixed(0)} cm</text>`);
  }
  // aberturas
  const comProblema = new Set(meus.flatMap((p) => p.elementoIds));
  for (const ab of pv.aberturas) {
    const a = { x: ab.centro.x - (ab.u.x * ab.largura) / 2, y: ab.centro.y - (ab.u.y * ab.largura) / 2 };
    const b = { x: ab.centro.x + (ab.u.x * ab.largura) / 2, y: ab.centro.y + (ab.u.y * ab.largura) / 2 };
    const t = Math.max(2, ab.espessuraParede * s);
    el.push(`<line x1="${f(X(a.x))}" y1="${f(Y(a.y))}" x2="${f(X(b.x))}" y2="${f(Y(b.y))}" stroke="#fafaf7" stroke-width="${f(t + 1)}"/>`);
    if (ab.tipo === 'janela') {
      el.push(`<line x1="${f(X(a.x))}" y1="${f(Y(a.y))}" x2="${f(X(b.x))}" y2="${f(Y(b.y))}" stroke="#3a8fc4" stroke-width="${f(Math.max(2, t * 0.45))}"/>`);
    } else {
      el.push(`<line x1="${f(X(a.x))}" y1="${f(Y(a.y))}" x2="${f(X(b.x))}" y2="${f(Y(b.y))}" stroke="${comProblema.has(ab.id) ? '#c0392b' : '#8a8a8a'}" stroke-width="${comProblema.has(ab.id) ? 3 : 1}" stroke-dasharray="${ab.vaoLivre ? '3 3' : ''}"/>`);
      for (const sector of ab.varredura ?? []) el.push(`<path d="${anel(sector)}" fill="none" stroke="${comProblema.has(ab.id) ? '#c0392b' : '#777'}" stroke-width="0.8"/>`);
    }
  }
  // rótulos e emblemas
  const usados = new Map<string, number>();
  for (const a of pv.ambientes) {
    const px = X(a.centro.x);
    const py = Y(a.centro.y);
    const tam = Math.max(8, Math.min(13, Math.sqrt(a.area) * s * 0.11));
    el.push(`<text x="${f(px)}" y="${f(py - 2)}" font-size="${f(tam)}" text-anchor="middle" fill="#222" font-weight="600">${esc(a.nome.length > 26 ? a.nome.slice(0, 25) + '…' : a.nome)}</text>`);
    el.push(`<text x="${f(px)}" y="${f(py + tam)}" font-size="${f(tam * 0.9)}" text-anchor="middle" fill="#333">${a.area.toFixed(1)} m²</text>`);
  }
  const posicao = (p: ProblemaCritico): { x: number; y: number; chave: string } | null => {
    const mv = p.familia === 'mobiliario' ? pv.moveis.find((q) => p.elementoIds.includes(q.id)) : undefined;
    // a bolinha vai para o canto do móvel (e não para o centro), senão esconde o rótulo da peça
    if (mv) {
      const cx = Math.max(...mv.retangulo.map((q) => q.x));
      const cy = Math.max(...mv.retangulo.map((q) => q.y));
      return { x: X(cx) + 7, y: Y(cy) - 7, chave: mv.id };
    }
    const pw = p.familia === 'racionalidade' ? pv.paredes.find((q) => p.elementoIds.includes(q.id)) : undefined;
    if (pw) return { x: X((pw.a.x + pw.b.x) / 2) + 8, y: Y((pw.a.y + pw.b.y) / 2) - 8, chave: pw.id };
    const a = pv.ambientes.find((q) => q.id === p.ambienteIds[0]);
    if (a) return { x: X(a.centro.x), y: Y(a.centro.y) + 22, chave: a.id };
    const ab = pv.aberturas.find((q) => p.elementoIds.includes(q.id));
    if (ab) return { x: X(ab.centro.x), y: Y(ab.centro.y), chave: ab.id };
    const es = pv.escadas.find((q) => p.elementoIds.includes(q.id));
    if (es) return { x: X((es.caixa.minX + es.caixa.maxX) / 2), y: Y((es.caixa.minY + es.caixa.maxY) / 2) + 14, chave: es.id };
    return null;
  };
  for (const p of meus) {
    const pos = posicao(p);
    if (!pos) continue;
    const k = usados.get(pos.chave) ?? 0;
    usados.set(pos.chave, k + 1);
    const cx = pos.x + (k % 6) * 17 - 8;
    const cy = pos.y + Math.floor(k / 6) * 17;
    el.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="8" fill="${COR_BORDA[p.nivel]}" stroke="#fff" stroke-width="1"/>`);
    el.push(`<text x="${f(cx)}" y="${f(cy + 3.4)}" font-size="9.5" text-anchor="middle" fill="#fff" font-weight="700">${numero.get(p)}</text>`);
  }
  // cabeçalho
  const nota = res.porPavimento.find((x) => x.pavimentoId === pv.id);
  el.push(`<text x="${margem}" y="32" font-size="22" font-weight="700" fill="#222">${esc(nomeProjeto)} — ${esc(pv.nome)} (cota ${pv.elevacao.toFixed(2)} m)</text>`);
  el.push(`<text x="${margem}" y="54" font-size="13" fill="#555">Perfil: ${esc(perfil.nome)} · nota do pavimento ${nota?.nota.toFixed(1) ?? '—'} · nota geral ${res.notaGeral.toFixed(1)} · ${meus.length} problema(s)</text>`);
  // legenda
  const lx = PLANO_W + 20;
  let ly = 80;
  el.push(`<line x1="${PLANO_W}" y1="20" x2="${PLANO_W}" y2="${H - 20}" stroke="#ccc"/>`);
  const chave: Array<[string, string]> = [['grave', COR.grave], ['importante', COR.importante], ['observação', COR.observacao], ['sem problema', COR.ok]];
  chave.forEach(([t, c], i) => {
    el.push(`<rect x="${lx + i * 140}" y="30" width="14" height="14" fill="${c}" stroke="#888"/><text x="${lx + i * 140 + 20}" y="42" font-size="12" fill="#333">${t}</text>`);
  });
  const maxLinhas = Math.floor((H - ly - 30) / 15);
  let linhas = 0;
  let omitidos = 0;
  for (const p of meus) {
    const txt = `${numero.get(p)}. ${p.mensagem}`;
    const q = quebrar(txt, 72);
    const se = p.sugestaoEstruturada;
    const sug = se ? `→ ${se.acao}${se.elementoId ? ` ${se.elementoId}` : ''} ${Object.entries(se.parametros ?? {}).filter(([, v]) => typeof v === 'number' || typeof v === 'string').map(([k, v]) => `${k}=${v}`).join(' ')}`.trim() : '';
    if (sug) q.push(sug);
    if (linhas + q.length + 1 > maxLinhas) {
      omitidos++;
      continue;
    }
    el.push(`<rect x="${lx}" y="${ly - 10}" width="8" height="${q.length * 15 - 2}" fill="${COR_BORDA[p.nivel]}"/>`);
    q.forEach((l, i) => {
      const ehSug = !!sug && i === q.length - 1;
      el.push(`<text x="${lx + 14}" y="${ly + i * 15}" font-size="${ehSug ? 11 : 12}" fill="${ehSug ? '#3b6fb6' : '#222'}"${i === 0 ? ' font-weight="600"' : ''}>${esc(l)}</text>`);
    });
    ly += q.length * 15 + 5;
    linhas += q.length + 0.4;
  }
  if (omitidos) el.push(`<text x="${lx}" y="${ly + 10}" font-size="12" fill="#a33">… e mais ${omitidos} problema(s): veja relatorio.md</text>`);
  if (meus.length === 0) el.push(`<text x="${lx}" y="${ly}" font-size="14" fill="#2c6">Nenhum problema apontado neste pavimento.</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="DejaVu Sans, Arial, sans-serif">${el.join('\n')}</svg>`;
}

// ───────────────────────── relatório em texto ─────────────────────────
function markdown(nome: string, p: Project, res: ResultadoAnalise, planta: PlantaAnalisavel): string {
  const L: string[] = [];
  L.push(`# Crítico — ${nome}`, '', `Perfil: **${perfil.nome}** · nota geral **${res.notaGeral.toFixed(1)} / 10** · ${res.problemas.length} problema(s)`, '');
  const cont = (n: Severidade): number => res.problemas.filter((x) => x.nivel === n).length;
  L.push(`Graves: ${cont('grave')} · importantes: ${cont('importante')} · observações: ${cont('observacao')}`, '');
  L.push('| Família | Nota |', '|---|---|');
  for (const fam of FAMILIAS) L.push(`| ${fam} | ${res.notasPorFamilia[fam] === null ? '—' : res.notasPorFamilia[fam]!.toFixed(1)} |`);
  L.push('', '| Pavimento | Nota | Graves | Importantes | Observações |', '|---|---|---|---|---|');
  for (const x of res.porPavimento) L.push(`| ${x.nome} | ${x.nota.toFixed(1)} | ${x.grave} | ${x.importante} | ${x.observacao} |`);
  for (const pv of planta.pavimentos.filter((q) => q.ambientes.length > 0)) {
    L.push('', `## ${pv.nome} (cota ${pv.elevacao.toFixed(2)} m)`, '', 'Ambientes: ' + pv.ambientes.map((a) => `${a.nome} (${rotuloUso(a.uso)}) ${a.area.toFixed(1)} m²`).join('; '), '');
    const meus = res.problemas.filter((x) => x.pavimentoId === pv.id);
    meus.forEach((x, i) => L.push(`${i + 1}. **${x.nivel}** \`${x.regraId}\` — ${x.mensagem} _Sugestão: ${x.sugestao}_${x.sugestaoEstruturada ? ` · \`sugestaoEstruturada\`: \`${JSON.stringify(x.sugestaoEstruturada)}\`` : ''}`));
    if (meus.length === 0) L.push('Sem problemas apontados.');
  }
  if (planta.avisos.length) L.push('', '## Avisos da leitura', '', ...planta.avisos.map((a) => `- ${a}`));
  L.push('', `Projeto: ${p.name}`);
  return L.join('\n') + '\n';
}

// ───────────────────────── principal ─────────────────────────
const lista = alvos.length ? alvos : PADRAO;
const resumo: string[] = [];
for (const alvo of lista) {
  const { nome, projeto } = carregar(alvo);
  perfil = perfilDe(alvo);
  const res = analisarProjetoResolvido(projeto, perfil);
  const dir = path.join(saida, nome);
  mkdirSync(dir, { recursive: true });
  const pavs = res.planta.pavimentos.filter((q) => q.ambientes.length > 0);
  for (const pv of pavs) {
    const arquivo = pv.nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').toLowerCase() || pv.id;
    const svg = path.join(dir, `${pv.indice}-${arquivo}.svg`);
    const png = svg.replace(/\.svg$/, '.png');
    writeFileSync(svg, svgDoPavimento(res.planta, projeto.name, pv, res.problemas, res));
    try {
      execFileSync('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--screenshot=${png}`, '--window-size=1600,1200', `file://${svg}`], { stdio: 'ignore', timeout: 60000 });
    } catch {
      console.error('falha ao gerar PNG de', svg);
    }
    console.log(png);
  }
  writeFileSync(path.join(dir, 'relatorio.md'), markdown(nome, projeto, res, res.planta));
  resumo.push(`${nome}: nota ${res.notaGeral.toFixed(1)}, ${res.problemas.length} problemas, ${pavs.length} pavimento(s)`);
}
console.log('\n' + resumo.join('\n'));
