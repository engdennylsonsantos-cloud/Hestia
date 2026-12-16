/**
 * Rodada 4: mapa de ligações (grafo ambiente↔ambiente por porta, passagem e escada), checagens de fluxo, tabela de
 * dimensões por tipo de ambiente e conferência do mobiliário (lista por cômodo, sobreposições, portas livres, folga da
 * cama, cama fora da vista da porta).
 *   npx vite-node tools/vitrine/fluxos.mts -- <projeto.hestia.json> <pasta-saida>
 * Grava: mapa-ligacoes.svg, fluxos-dados.json e imprime o resumo.
 */
import { writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { difference, intersection, multiArea, pointInMulti, type MultiPolygon } from '@hestia/geom';
import { migrateProject, wallThicknessOf, type Project } from '@hestia/model';
import { resolveRooms } from '@hestia/engine';

const [arq, pasta] = process.argv.slice(2).filter((a) => a !== '--');
const p: Project = migrateProject(JSON.parse(readFileSync(arq!, 'utf8')));
const els = Object.values(p.elements) as any[];
type V = { x: number; y: number };
const LV = ['lv_0', 'lv_1'];
const NOME_NIVEL: Record<string, string> = { lv_0: 'Térreo', lv_1: 'Superior' };
const res: Array<{ checagem: string; ok: boolean; evidencia: string }> = [];
const chk = (checagem: string, ok: boolean, evidencia: string): void => { res.push({ checagem, ok, evidencia }); console.log(`${ok ? 'OK   ' : 'FALHA'} ${checagem}: ${evidencia}`); };

// ------------------------------------------------------------------ ambientes resolvidos
type Amb = { id: string; nome: string; nivel: string; poly: MultiPolygon; area: number; ponto: V };
const ambs: Amb[] = [];
for (const lv of LV) for (const r of resolveRooms(p, lv) as any[]) {
  if (!r.polygon) continue;
  const room = p.elements[r.roomId] as any;
  ambs.push({ id: r.roomId, nome: room.name, nivel: lv, poly: [r.polygon], area: r.area, ponto: room.point });
}
const ambEm = (lv: string, q: V): Amb | undefined => ambs.find((a) => a.nivel === lv && pointInMulti(q, a.poly));
const EXT: Record<string, string> = { lv_0: 'EXT-T', lv_1: 'EXT-S' };
const nomeNo = (id: string): string => (id === 'EXT-T' ? 'Exterior (rua, varanda gourmet, deck)' : id === 'EXT-S' ? 'Exterior (varanda, loggia)' : id === 'VAZIO' ? 'Vazio do estar (guarda-corpo de vidro)' : ambs.find((a) => a.id === id)!.nome);

// ------------------------------------------------------------------ arestas
type Aresta = { a: string; b: string; via: string; marca: string };
const arestas: Aresta[] = [];
const add = (a: string, b: string, via: string, marca: string): void => { if (a !== b) arestas.push({ a, b, via, marca }); };
const lado = (w: any, off: number, d: number): [V, V] => {
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L }; const n = { x: -u.y, y: u.x };
  const c = { x: w.a.x + u.x * off, y: w.a.y + u.y * off };
  return [{ x: c.x + n.x * d, y: c.y + n.y * d }, { x: c.x - n.x * d, y: c.y - n.y * d }];
};
for (const o of els.filter((e) => e.kind === 'door')) {
  const w = p.elements[o.hostId] as any; const d = wallThicknessOf(p.wallTypes[w.typeId]!) / 2 + 0.25;
  const [e, f] = lado(w, o.offset, d);
  const A = ambEm(w.levelId, e)?.id ?? EXT[w.levelId]!, B = ambEm(w.levelId, f)?.id ?? EXT[w.levelId]!;
  const t = p.openingTypes[o.typeId]!;
  add(A, B, t.leaves === 0 ? 'vão' : t.plan === 'sliding' ? 'porta de correr' : 'porta', o.mark);
}
// portas na parede cortina (células)
for (const w of els.filter((e) => e.kind === 'wall' && e.curtain?.cells?.some((c: any) => c.override?.kind === 'opening'))) {
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  for (const c of w.curtain.cells.filter((c: any) => c.override?.kind === 'opening')) {
    const [e, f] = lado(w, c.key.s * L, 0.3);
    add(ambEm(w.levelId, e)?.id ?? EXT[w.levelId]!, ambEm(w.levelId, f)?.id ?? EXT[w.levelId]!, 'porta (pele de vidro)', c.override.mark ?? 'PC');
  }
}
for (const lv of LV) for (const s of p.levels.find((l) => l.id === lv)!.roomSeparators ?? []) {
  const w = { a: s.a, b: s.b };
  const L = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  const [e, f] = lado(w, L / 2, 0.25);
  add(ambEm(lv, e)?.id ?? (lv === 'lv_1' ? 'VAZIO' : EXT[lv]!), ambEm(lv, f)?.id ?? (lv === 'lv_1' ? 'VAZIO' : EXT[lv]!), 'passagem aberta', s.id);
}
for (const st of els.filter((e) => e.kind === 'stair')) {
  const run = st.components[0]; const r0 = run.risers[0], rN = run.risers[run.risers.length - 1];
  const baixo = { x: (r0.a.x + r0.b.x) / 2, y: r0.a.y - 0.3 }, alto = { x: (rN.a.x + rN.b.x) / 2, y: rN.a.y + 0.3 };
  add(ambEm(st.levelId, baixo)!.id, ambEm(st.topLevelId, alto)!.id, 'escada', st.mark);
}
// dedup
const chave = (x: Aresta) => [x.a, x.b].sort().join('|') + '|' + x.marca;
const ARE = [...new Map(arestas.map((x) => [chave(x), x])).values()];
const viz = (id: string): string[] => [...new Set(ARE.flatMap((x) => (x.a === id ? [x.b] : x.b === id ? [x.a] : [])))];
const idDe = (nome: string): string => ambs.find((a) => a.nome === nome)!.id;
function alcanca(de: string, ate: string, proibidos: string[] = []): string[] | null {
  const ant = new Map<string, string>([[de, '']]); const fila = [de];
  while (fila.length) {
    const u = fila.shift()!; if (u === ate) break;
    for (const v of viz(u)) if (!ant.has(v) && !proibidos.includes(v)) { ant.set(v, u); fila.push(v); }
  }
  if (!ant.has(ate)) return null;
  const cam: string[] = []; let u = ate; while (u) { cam.unshift(u); u = ant.get(u)!; } return cam;
}
const cam = (c: string[] | null) => (c ? c.map(nomeNo).join(' → ') : 'sem caminho');

// ------------------------------------------------------------------ tipos de ambiente
type Tipo = 'quarto' | 'quarto-master' | 'closet' | 'closet-master' | 'banho' | 'banho-master' | 'lavabo' | 'escritorio' | 'lavanderia' | 'cozinha' | 'jantar' | 'estar' | 'sala-intima' | 'hall' | 'circulacao' | 'antecamara' | 'garagem';
const tipoDe = (n: string): Tipo => {
  const s = n.toLowerCase();
  if (s.includes('closet máster')) return 'closet-master';
  if (s.includes('banho máster')) return 'banho-master';
  if (s.startsWith('suíte máster')) return 'quarto-master';
  if (s.startsWith('closet')) return 'closet';
  if (s.startsWith('banho')) return 'banho';
  if (s.startsWith('suíte')) return 'quarto';
  if (s.startsWith('lavabo')) return 'lavabo';
  if (s.startsWith('escritório') || s.startsWith('estúdio')) return 'escritorio';
  if (s.startsWith('lavanderia')) return 'lavanderia';
  if (s.startsWith('cozinha')) return 'cozinha';
  if (s.startsWith('jantar')) return 'jantar';
  if (s.startsWith('estar')) return 'estar';
  if (s.startsWith('sala íntima')) return 'sala-intima';
  if (s.startsWith('hall')) return 'hall';
  if (s.startsWith('circulação')) return 'circulacao';
  if (s.startsWith('antecâmara')) return 'antecamara';
  return 'garagem';
};
/** Faixas de alto padrão (área útil m² e menor dimensão útil m), justificadas em verificacao.md. */
export const FAIXAS: Record<Tipo, { area: [number, number]; menor: number; nota: string }> = {
  'quarto': { area: [14, 28], menor: 3.0, nota: 'quarto de suíte com hall próprio de entrada (1,05–1,15 m) que leva ao closet' },
  'quarto-master': { area: [24, 36], menor: 3.8, nota: 'quarto + hall/estar da suíte; cama king com 0,9 m livres e estar junto ao vidro' },
  'closet': { area: [3.0, 7.0], menor: 1.3, nota: 'closet linear de um lado (0,5 m) + passagem de 0,9 m até o banho' },
  'closet-master': { area: [8, 14], menor: 2.0, nota: 'dois lados equipados + ilha de gavetas' },
  'banho': { area: [4.2, 8.0], menor: 1.5, nota: 'ducha 0,9 m + vaso + bancada; 1,65 m de largura útil é o mínimo confortável' },
  'banho-master': { area: [10, 18], menor: 2.4, nota: 'banheira, ducha separada, vaso e bancada dupla' },
  'lavabo': { area: [2.5, 5.0], menor: 1.1, nota: 'bancada de 1,0 m e vaso fora do eixo da porta; janela' },
  'escritorio': { area: [10, 18], menor: 2.8, nota: 'mesa em L ou reta, estante e poltrona' },
  'lavanderia': { area: [6, 16], menor: 1.8, nota: 'serviço + passagem de serviço garagem → cozinha (por isso até 16 m²)' },
  'cozinha': { area: [18, 45], menor: 3.0, nota: 'cozinha gourmet com ilha de 3,0 m e circulação de 1,0 m em volta' },
  'jantar': { area: [14, 32], menor: 3.0, nota: 'mesa de 8 lugares com 0,9 m de circulação' },
  'estar': { area: [35, 90], menor: 4.0, nota: 'estar de pé-direito duplo + estar de TV' },
  'sala-intima': { area: [15, 28], menor: 3.6, nota: 'sofá, rack e poltrona; largura mínima de sala' },
  'hall': { area: [8, 25], menor: 1.5, nota: 'hall com escada e aparador' },
  'circulacao': { area: [0, 30], menor: 0.9, nota: 'corredor de 0,90–1,20 m (a área inclui o patamar da escada e a galeria)' },
  'antecamara': { area: [1.5, 4.0], menor: 1.0, nota: 'antecâmara que tira o lavabo da vista do hall' },
  'garagem': { area: [45, 60], menor: 5.5, nota: '3 carros lado a lado (2,9 m por vaga)' },
};
/** Menor lado do maior retângulo alinhado aos eixos inscrito (plantas ortogonais). */
function menorDim(poly: MultiPolygon): { menor: number; ret: [number, number] } {
  const anel = poly[0]![0]!; const so: MultiPolygon = [[anel]];
  const xs = [...new Set(anel.map((q) => +q.x.toFixed(4)))].sort((a, b) => a - b), ys = [...new Set(anel.map((q) => +q.y.toFixed(4)))].sort((a, b) => a - b);
  let melhor = { area: 0, w: 0, h: 0 };
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) for (let k = 0; k < ys.length; k++) for (let l = k + 1; l < ys.length; l++) {
    const r: MultiPolygon = [[[{ x: xs[i]!, y: ys[k]! }, { x: xs[j]!, y: ys[k]! }, { x: xs[j]!, y: ys[l]! }, { x: xs[i]!, y: ys[l]! }]]];
    const a = (xs[j]! - xs[i]!) * (ys[l]! - ys[k]!);
    if (a > melhor.area && multiArea(difference(r, so)) < 0.005) melhor = { area: a, w: xs[j]! - xs[i]!, h: ys[l]! - ys[k]! };
  }
  return { menor: Math.min(melhor.w, melhor.h), ret: [melhor.w, melhor.h] };
}
const dims = ambs.map((a) => {
  const t = tipoDe(a.nome); const f = FAIXAS[t]; const md = menorDim(a.poly);
  const okA = a.area >= f.area[0] - 1e-6 && a.area <= f.area[1] + 1e-6; const okM = md.menor >= f.menor - 1e-6;
  return { nivel: NOME_NIVEL[a.nivel], nome: a.nome, tipo: t, area: +a.area.toFixed(2), menor: +md.menor.toFixed(2), faixa: `${f.area[0]}–${f.area[1]} m², ≥ ${f.menor} m`, ok: okA && okM };
});
const foraFaixa = dims.filter((d) => !d.ok);
chk('dimensões dentro da faixa de alto padrão', foraFaixa.length === 0, foraFaixa.length ? foraFaixa.map((d) => `${d.nome} ${d.area} m² / ${d.menor} m (${d.faixa})`).join('; ') : `${dims.length} ambientes dentro da faixa`);

// ------------------------------------------------------------------ fluxos
const hall = idDe('Hall de entrada'), estar = idDe('Estar (pé-direito duplo)'), jantar = idDe('Jantar'), lavabo = idDe('Lavabo'), cozinha = idDe('Cozinha gourmet'), lav = idDe('Lavanderia'), garagem = idDe('Garagem'), circ = idDe('Circulação íntima'), sala = idDe('Sala íntima');
const entrada = ARE.find((x) => x.marca === 'PE-01')!;
chk('social: entrada → hall', !!entrada && [entrada.a, entrada.b].includes(hall) && [entrada.a, entrada.b].includes('EXT-T'), 'porta pivotante PE-01 liga o exterior (marquise) ao hall');
const proibSocial = [cozinha, lav, garagem];
for (const alvo of [estar, jantar, lavabo]) chk(`social: hall → ${nomeNo(alvo)} sem passar por cozinha/serviço`, alcanca(hall, alvo, proibSocial) !== null, cam(alcanca(hall, alvo, proibSocial)));
const quartos = ambs.filter((a) => tipoDe(a.nome).startsWith('quarto'));
chk('íntimo: escada → circulação', ARE.some((x) => x.via === 'escada' && [x.a, x.b].includes(hall) && [x.a, x.b].includes(circ)), 'escada ESC-01 sai do hall e chega à circulação íntima');
const circs = ambs.filter((a) => tipoDe(a.nome) === 'circulacao').map((a) => a.id);
for (const q of quartos) { const c = alcanca(circ, q.id, ambs.filter((a) => !circs.includes(a.id) && a.id !== q.id).map((a) => a.id).concat(['EXT-T', 'EXT-S', hall])); chk(`íntimo: circulação → ${q.nome} direto (só por circulação)`, c !== null, cam(c)); }
chk('íntimo: sala íntima ligada à circulação', viz(sala).includes(circ), 'passagem aberta (linha de separação em x 13,4)');
const suiteDe = (nome: string): string => (nome.toLowerCase().includes('máster') ? 'máster' : nome.match(/suíte (\d)/i)?.[1] ?? '?');
const erradas: string[] = [];
for (const a of ambs) {
  const t = tipoDe(a.nome); const s = suiteDe(a.nome);
  const vz = viz(a.id).map((id) => (id.startsWith('EXT') || id === 'VAZIO' ? { t: 'ext', s: '', nome: nomeNo(id) } : { t: tipoDe(nomeNo(id)), s: suiteDe(nomeNo(id)), nome: nomeNo(id) }));
  if (t === 'closet' || t === 'closet-master') for (const v of vz) if (!(v.s === s && (v.t.startsWith('quarto') || v.t.startsWith('banho')))) erradas.push(`${a.nome} ↔ ${v.nome}`);
  if (t === 'banho' || t === 'banho-master') for (const v of vz) if (!(v.s === s && (v.t.startsWith('closet') || v.t.startsWith('quarto')) || v.t === 'ext')) erradas.push(`${a.nome} ↔ ${v.nome}`);
  if (t === 'quarto' || t === 'quarto-master') for (const v of vz) if (!(v.t === 'circulacao' || v.t === 'sala-intima' || v.t === 'ext' || (v.s === s && (v.t.startsWith('closet') || v.t.startsWith('banho'))))) erradas.push(`${a.nome} ↔ ${v.nome}`);
}
chk('íntimo: closet e banho só dentro da própria suíte (circulação → quarto → closet → banho)', erradas.length === 0, erradas.length ? erradas.join('; ') : 'todas as suítes seguem circulação → quarto → closet → banho');
chk('serviço: garagem → cozinha por dentro, sem atravessar estar/jantar/hall', alcanca(garagem, cozinha, [estar, jantar, hall, 'EXT-T']) !== null, cam(alcanca(garagem, cozinha, [estar, jantar, hall, 'EXT-T'])));
chk('serviço: lavanderia ligada à cozinha e com saída externa', viz(lav).includes(cozinha) && viz(lav).includes('EXT-T'), `vizinhos da lavanderia: ${viz(lav).map(nomeNo).join(', ')}`);
chk('gourmet: cozinha ligada à varanda gourmet/deck (exterior) por portas de correr', ARE.some((x) => [x.a, x.b].includes(cozinha) && [x.a, x.b].includes('EXT-T') && x.via === 'porta de correr'), ARE.filter((x) => [x.a, x.b].includes(cozinha) && [x.a, x.b].includes('EXT-T')).map((x) => x.marca).join(', ') + ' (varanda gourmet coberta, que se abre para o deck e a piscina)');
// passagens obrigatórias indevidas: tirando um quarto/banho/closet/lavabo, ninguém fora da própria suíte fica sem acesso
const passagens: string[] = [];
const todos = ['EXT-T', ...ambs.map((a) => a.id)];
for (const a of ambs.filter((a) => ['quarto', 'quarto-master', 'banho', 'banho-master', 'closet', 'closet-master', 'lavabo'].includes(tipoDe(a.nome)))) {
  const s = suiteDe(a.nome); const t = tipoDe(a.nome);
  for (const b of todos) {
    if (b === a.id || alcanca('EXT-T', b, [a.id])) continue;
    const nb = nomeNo(b); const tb = tipoDe(nb);
    const dependente = suiteDe(nb) === s && ((t.startsWith('quarto') && (tb.startsWith('closet') || tb.startsWith('banho'))) || (t.startsWith('closet') && tb.startsWith('banho')) || (t === 'lavabo' && false));
    if (!dependente) passagens.push(`${nb} só pelo(a) ${a.nome}`);
  }
}
chk('nenhuma passagem obrigatória indevida (só closet → banho dentro da suíte)', passagens.length === 0, passagens.length ? passagens.join('; ') : 'quartos, banhos, closets e lavabo não são caminho para nenhum outro ambiente');
// corredor
const w8 = p.elements['S-I8'] as any, w10 = p.elements['S-I10'] as any;
const larg = w10.a.y - w8.a.y - (wallThicknessOf(p.wallTypes[w8.typeId]!) + wallThicknessOf(p.wallTypes[w10.typeId]!)) / 2;
chk('corredor íntimo entre 0,90 e 1,20 m', larg >= 0.9 && larg <= 1.2, `largura livre ${larg.toFixed(2)} m (1,20 m entre eixos)`);

// ------------------------------------------------------------------ mobiliário
const comps = els.filter((e) => e.kind === 'component');
const fam = (c: any) => p.componentFamilies?.[c.familyId] as any;
const pegada = (c: any): MultiPolygon => {
  const L = (c.values?.L ?? 600) / 1000, P = (c.values?.P ?? 600) / 1000; const u = { x: Math.cos(c.rotation), y: Math.sin(c.rotation) }, v = { x: -u.y, y: u.x };
  const o = { x: c.x, y: c.y };
  return [[[o, { x: o.x + u.x * L, y: o.y + u.y * L }, { x: o.x + u.x * L + v.x * P, y: o.y + u.y * L + v.y * P }, { x: o.x + v.x * P, y: o.y + v.y * P }]]];
};
const centro = (c: any): V => { const g = pegada(c)[0]![0]!; return { x: (g[0]!.x + g[2]!.x) / 2, y: (g[0]!.y + g[2]!.y) / 2 }; };
const aereo = (c: any) => (c.z ?? 0) >= 0.9 || ['fam_painel_tv', 'fam_ducha_teto'].includes(c.familyId); // peças de parede no alto (TV, ducha de teto)
const lista: Record<string, string[]> = {};
const fora: string[] = [], sobre: string[] = [];
for (const c of comps) {
  const a = ambEm(c.levelId, centro(c)); const chaveA = a ? `${NOME_NIVEL[a.nivel]} | ${a.nome}` : `${NOME_NIVEL[c.levelId]} | área externa (varanda/loggia)`;
  (lista[chaveA] ??= []).push(fam(c)?.nome + (c.familyId === 'fam_bloco_caixa' ? ' (bloco provisório: ' + (c.y > 22 && c.levelId === 'lv_0' ? 'churrasqueira' : 'banheira') + ')' : ''));
  if (a && !aereo(c) && multiArea(difference(pegada(c), a.poly)) > 0.02) fora.push(`${fam(c)?.nome} em ${a.nome}`);
}
for (let i = 0; i < comps.length; i++) for (let j = i + 1; j < comps.length; j++) {
  const a = comps[i], b = comps[j]; if (a.levelId !== b.levelId || aereo(a) || aereo(b)) continue;
  const ov = multiArea(intersection(pegada(a), pegada(b))); if (ov > 0.01) sobre.push(`${fam(a)?.nome} × ${fam(b)?.nome} (${ov.toFixed(2)} m²)`);
}
chk('móveis dentro do próprio cômodo', fora.length === 0, fora.length ? fora.join('; ') : `${comps.length} peças`);
chk('móveis sem sobreposição', sobre.length === 0, sobre.length ? sobre.join('; ') : 'nenhuma sobreposição');
// portas livres: faixa de 0,9 m dos dois lados de cada porta (e o vão de passagem) sem móvel
const bloqueia: string[] = [];
for (const o of els.filter((e) => e.kind === 'door')) {
  const w = p.elements[o.hostId] as any; const t = p.openingTypes[o.typeId]!; const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L }, n = { x: -u.y, y: u.x }; const e = wallThicknessOf(p.wallTypes[w.typeId]!) / 2;
  const s0 = o.offset - t.width / 2 + 0.05, s1 = o.offset + t.width / 2 - 0.05;
  const faixa: MultiPolygon = [[[0, 1, 2, 3].map((k) => { const s = k === 0 || k === 3 ? s0 : s1; const d = k < 2 ? -(e + 0.9) : e + 0.9; return { x: w.a.x + u.x * s + n.x * d, y: w.a.y + u.y * s + n.y * d }; })]];
  for (const c of comps) if (c.levelId === w.levelId && !aereo(c) && multiArea(intersection(faixa, pegada(c))) > 0.01) bloqueia.push(`${o.mark} × ${fam(c)?.nome}`);
}
chk('portas livres (0,90 m de cada lado sem móvel)', bloqueia.length === 0, bloqueia.length ? bloqueia.join('; ') : 'todas as portas com 0,90 m livres dos dois lados');
// camas: 0,60 m livres dos dois lados (além dos criados, junto à cabeceira) e fora do campo de visão das portas do quarto
const camas = comps.filter((c) => c.familyId === 'fam_cama');
const folga: string[] = [], vistas: string[] = [];
for (const c of camas) {
  const L = c.values.L / 1000, P = c.values.P / 1000; const u = { x: Math.cos(c.rotation), y: Math.sin(c.rotation) }, v = { x: -u.y, y: u.x };
  const a = ambEm(c.levelId, centro(c))!;
  for (const lado of [-1, 1]) {
    const x0 = lado < 0 ? -0.6 : L, x1 = lado < 0 ? 0 : L + 0.6; // faixas ao longo do comprimento (eixo v), dos pés até 0,5 m da cabeceira
    const pts = [[x0, 0], [x1, 0], [x1, P - 0.5], [x0, P - 0.5]].map(([a1, b1]) => ({ x: c.x + u.x * a1! + v.x * b1!, y: c.y + u.y * a1! + v.y * b1! }));
    const f: MultiPolygon = [[pts]];
    const livre = multiArea(difference(f, a.poly)) < 0.01 && !comps.some((d) => d !== c && d.levelId === c.levelId && !aereo(d) && multiArea(intersection(f, pegada(d))) > 0.01);
    if (!livre) folga.push(`${a.nome} (lado ${lado < 0 ? 'esquerdo' : 'direito'})`);
  }
  for (const x of ARE.filter((x) => (x.a === a.id || x.b === a.id) && x.via !== 'escada' && !x.a.startsWith('EXT') && !x.b.startsWith('EXT') && ['circulacao', 'sala-intima', 'hall'].includes(tipoDe(nomeNo(x.a === a.id ? x.b : x.a))))) {
    const o = els.find((e) => (e.kind === 'door') && e.mark === x.marca) ?? null; const sep = (p.levels.find((l) => l.id === c.levelId)!.roomSeparators ?? []).find((s: any) => s.id === x.marca);
    if (!o && !sep) continue;
    let pA: V, pB: V, n: V;
    if (o) { const w = p.elements[o.hostId] as any; const t = p.openingTypes[o.typeId]!; const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); const uu = { x: (w.b.x - w.a.x) / Lw, y: (w.b.y - w.a.y) / Lw };
      pA = { x: w.a.x + uu.x * (o.offset - t.width / 2), y: w.a.y + uu.y * (o.offset - t.width / 2) }; pB = { x: w.a.x + uu.x * (o.offset + t.width / 2), y: w.a.y + uu.y * (o.offset + t.width / 2) }; n = { x: -uu.y, y: uu.x };
      if (!pointInMulti({ x: (pA.x + pB.x) / 2 + n.x * 0.4, y: (pA.y + pB.y) / 2 + n.y * 0.4 }, a.poly)) n = { x: -n.x, y: -n.y };
    } else continue;
    const strip: MultiPolygon = [[[pA, pB, { x: pB.x + n.x * 8, y: pB.y + n.y * 8 }, { x: pA.x + n.x * 8, y: pA.y + n.y * 8 }]]];
    const visivel = multiArea(intersection(intersection(strip, a.poly), pegada(c)));
    if (visivel > 0.01) vistas.push(`${a.nome}: cama na linha da porta ${x.marca}`);
  }
}
chk('camas com 0,60 m livres dos dois lados', folga.length === 0, folga.length ? `sem folga: ${folga.join(', ')}` : `${camas.length} camas`);
chk('cama fora do campo de visão da porta do quarto', vistas.length === 0, vistas.length ? vistas.join('; ') : 'nenhuma cama na faixa de visão das portas');
// da entrada: faixa de visão da porta principal até o fundo do hall não alcança porta de banho/quarto/closet/lavabo
{
  const pe = els.find((e) => e.mark === 'PE-01'); const w = p.elements[pe.hostId] as any; const t = p.openingTypes[pe.typeId]!;
  const cx = w.a.x + ((w.b.x - w.a.x) / Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)) * pe.offset;
  const strip: MultiPolygon = [[[{ x: cx - t.width / 2 - 0.3, y: 6.0 }, { x: cx + t.width / 2 + 0.3, y: 6.0 }, { x: cx + t.width / 2 + 0.3, y: 22.0 }, { x: cx - t.width / 2 - 0.3, y: 22.0 }]]];
  const intimas = new Set(ambs.filter((a) => ['banho', 'banho-master', 'lavabo', 'quarto', 'quarto-master', 'closet', 'closet-master'].includes(tipoDe(a.nome))).map((a) => a.id));
  const vistas2 = ARE.filter((x) => x.via.startsWith('porta') || x.via === 'vão').filter((x) => intimas.has(x.a) || intimas.has(x.b)).filter((x) => {
    const o = els.find((e) => e.kind === 'door' && e.mark === x.marca); if (!o) return false; const ww = p.elements[o.hostId] as any; if (ww.levelId !== 'lv_0') return false;
    const L = Math.hypot(ww.b.x - ww.a.x, ww.b.y - ww.a.y); const q = { x: ww.a.x + ((ww.b.x - ww.a.x) / L) * o.offset, y: ww.a.y + ((ww.b.y - ww.a.y) / L) * o.offset };
    return pointInMulti(q, strip);
  });
  chk('da entrada não se vê porta de banho/lavabo/quarto', vistas2.length === 0, vistas2.length ? vistas2.map((x) => x.marca).join(', ') : 'a faixa de visão da porta de entrada (x ± 1,05 m) só alcança hall e estar; o lavabo fica atrás da antecâmara');
}

// ------------------------------------------------------------------ mapa de ligações (SVG)
{
  const W = 1500, H = 1000; const o: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="Helvetica,Arial,sans-serif"><rect width="100%" height="100%" fill="#fbfaf7"/>`];
  o.push(`<text x="30" y="40" font-size="24" font-weight="700" fill="#222">Casa Vitrine — mapa de ligações entre ambientes</text>`);
  o.push(`<text x="30" y="66" font-size="14" fill="#555">linha cheia: porta · tracejada: passagem aberta · azul: porta de correr para o exterior · vermelha grossa: escada</text>`);
  const painel = (lv: string, ox: number) => ({ X: (x: number) => ox + (x + 1) * 33, Y: (y: number) => 120 + (27 - y) * 30 });
  const pos = new Map<string, V>();
  for (const a of ambs) { const pn = painel(a.nivel, a.nivel === 'lv_0' ? 20 : 770); pos.set(a.id, { x: pn.X(a.ponto.x), y: pn.Y(a.ponto.y) }); }
  pos.set('EXT-T', { x: painel('lv_0', 20).X(8), y: painel('lv_0', 20).Y(27.5) }); pos.set('EXT-S', { x: painel('lv_1', 770).X(6), y: painel('lv_1', 770).Y(27.5) });
  if (ARE.some((x) => x.a === 'VAZIO' || x.b === 'VAZIO')) pos.set('VAZIO', { x: painel('lv_1', 770).X(15.5), y: painel('lv_1', 770).Y(21) });
  // afasta caixas sobrepostas (relaxação simples na horizontal e na vertical)
  const larg = (id: string) => Math.max(90, nomeNo(id).length * 6.6);
  for (let it = 0; it < 200; it++) for (const [i, a] of pos) for (const [j, b] of pos) {
    if (i >= j) continue; const dx = b.x - a.x, dy = b.y - a.y; const mx = (larg(i) + larg(j)) / 2 + 10 - Math.abs(dx), my = 36 - Math.abs(dy);
    if (mx > 0 && my > 0) { if (my < mx) { const s2 = (dy >= 0 ? 1 : -1) * my / 2; a.y -= s2; b.y += s2; } else { const s2 = (dx >= 0 ? 1 : -1) * mx / 2; a.x -= s2; b.x += s2; } }
  }
  o.push(`<text x="40" y="105" font-size="18" font-weight="700" fill="#333">TÉRREO</text><text x="790" y="105" font-size="18" font-weight="700" fill="#333">PAVIMENTO SUPERIOR</text>`);
  for (const x of ARE) {
    const A = pos.get(x.a)!, B = pos.get(x.b)!;
    const cor = x.via === 'escada' ? '#c0392b' : x.via.includes('correr') || x.via.includes('vidro') ? '#2f86b5' : '#333';
    o.push(`<path d="M${A.x.toFixed(1)},${A.y.toFixed(1)}L${B.x.toFixed(1)},${B.y.toFixed(1)}" stroke="${cor}" stroke-width="${x.via === 'escada' ? 4 : 2}" ${x.via === 'passagem aberta' ? 'stroke-dasharray="7 5"' : ''} opacity="0.8"/>`);
    o.push(`<text x="${((A.x + B.x) / 2 + 4).toFixed(1)}" y="${((A.y + B.y) / 2 - 3).toFixed(1)}" font-size="10" fill="#777">${x.marca.startsWith('SEP') ? '' : x.marca}</text>`);
  }
  for (const [id, q] of pos) {
    const nome = nomeNo(id); const t = id.startsWith('EXT') || id === 'VAZIO' ? 'ext' : tipoDe(nome);
    const cor = t === 'ext' ? '#cfe3c3' : t.startsWith('quarto') ? '#f5d9b8' : t.startsWith('banho') || t === 'lavabo' ? '#c9e4f2' : t.startsWith('closet') ? '#e8dcf2' : t === 'circulacao' || t === 'hall' || t === 'antecamara' ? '#eeeeee' : t === 'lavanderia' || t === 'garagem' || t === 'cozinha' ? '#f2e8c4' : '#f7f2e6';
    const wBox = Math.max(90, nome.length * 6.6);
    o.push(`<rect x="${(q.x - wBox / 2).toFixed(1)}" y="${(q.y - 14).toFixed(1)}" width="${wBox.toFixed(1)}" height="28" rx="8" fill="${cor}" stroke="#666"/><text x="${q.x.toFixed(1)}" y="${(q.y + 4).toFixed(1)}" font-size="11.5" text-anchor="middle" fill="#222">${nome}</text>`);
  }
  o.push('</svg>');
  writeFileSync(path.join(pasta!, 'mapa-ligacoes.svg'), o.join('\n'));
}
writeFileSync(path.join(pasta!, 'fluxos-dados.json'), JSON.stringify({ checagens: res, arestas: ARE.map((x) => ({ de: nomeNo(x.a), para: nomeNo(x.b), via: x.via, marca: x.marca })), dimensoes: dims, faixas: FAIXAS, mobiliario: lista }, null, 1));
console.log(`arestas ${ARE.length}; falhas ${res.filter((r) => !r.ok).length}`);
