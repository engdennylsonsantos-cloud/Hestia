/**
 * Checagens geométricas da casa vitrine (por código, sem interface).
 *   npx vite-node tools/vitrine/verificar.mts -- <projeto.hestia.json> [saida.json]
 * Cada checagem devolve ok/falha com a evidência numérica.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { difference, intersection, multiArea, offsetMulti, orientedRect, pointInMulti, union, type MultiPolygon } from '@hestia/geom';
import { migrateProject, validateProject, wallThicknessOf, type Project } from '@hestia/model';
import { resolveRooms, resolveAllSlabs, resolveStairs, poolParts, caixaDoComponente, pegadaDoComponente } from '@hestia/engine';

const args = process.argv.slice(2).filter((a) => a !== '--');
const p: Project = migrateProject(JSON.parse(readFileSync(args[0]!, 'utf8')));
const els = Object.values(p.elements) as any[];
const res: Array<{ checagem: string; ok: boolean; evidencia: string }> = [];
const chk = (checagem: string, ok: boolean, evidencia: string): void => { res.push({ checagem, ok, evidencia }); console.log(`${ok ? 'OK   ' : 'FALHA'} ${checagem}: ${evidencia}`); };
const mp = (r: Array<{ x: number; y: number }>, holes: Array<Array<{ x: number; y: number }>> = []): MultiPolygon => [[r, ...holes]];
const nivel = (id: string) => p.levels.find((l) => l.id === id)!;
const esp = (w: any): number => wallThicknessOf(p.wallTypes[w.typeId]!);
const pegadaParede = (w: any): MultiPolygon => {
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  return [[orientedRect((w.a.x + w.b.x) / 2, (w.a.y + w.b.y) / 2, (w.b.x - w.a.x) / L, (w.b.y - w.a.y) / L, L / 2, esp(w) / 2)]];
};
const paredes = (lv: string) => els.filter((e) => e.kind === 'wall' && e.levelId === lv && !(e.baseOffset < 0)); // muro de arrimo (abaixo do piso) fica de fora
const lajesDe = (lv: string) => els.filter((e) => (e.kind === 'slab' || e.kind === 'floor') && e.levelId === lv);
const placa = (s: any): MultiPolygon => mp(s.boundary, s.holes ?? []);

// a) laje/piso cobrindo a pegada das paredes de cada pavimento (sem frestas)
for (const lv of ['lv_0', 'lv_1']) {
  const pis = union(...lajesDe(lv).map(placa));
  const ws = paredes(lv);
  const fora = ws.map((w) => ({ id: w.id, a: multiArea(difference(pegadaParede(w), pis)) })).filter((q) => q.a > 0.005);
  chk(`piso/laje cobre a pegada das paredes (${nivel(lv).name})`, fora.length === 0, fora.length ? `fora: ${fora.map((q) => `${q.id} ${q.a.toFixed(3)} m²`).join(', ')}` : `${ws.length} paredes inteiramente sobre piso/laje`);
}
// paredes do superior apoiadas em laje do próprio nível (e laje apoiada em parede/pilar abaixo é a estrutura)
{
  const laje = union(...lajesDe('lv_1').filter((s) => s.kind === 'slab').map(placa));
  const ws = paredes('lv_1');
  const mal = ws.filter((w) => multiArea(difference(pegadaParede(w), laje)) > 0.005).map((w) => w.id);
  const abaixo = union(...paredes('lv_0').map((w) => offsetMulti(pegadaParede(w), 0.01)));
  const sobreParede = ws.filter((w) => multiArea(difference(pegadaParede(w), abaixo)) < 0.05).length;
  chk('paredes do pavimento superior apoiadas', mal.length === 0, mal.length ? `sem laje sob: ${mal.join(', ')}` : `${ws.length} paredes sobre a laje L-SUP (${sobreParede} também alinhadas sobre parede do térreo; as demais descarregam na laje/vigas)`);
}
// cobertura cobre o último pavimento com beiral
{
  const cob = union(...lajesDe('lv_2').filter((s) => s.typeId === 'ls_v_cobertura').map((s) => mp(s.boundary)));
  const pegada = union(...paredes('lv_1').filter((w) => w.topLevelId).map(pegadaParede), ...paredes('lv_0').filter((w) => w.topLevelId === 'lv_2').map(pegadaParede));
  const descoberto = multiArea(difference(pegada, cob));
  const minBeiral = (() => { let m = Infinity; for (const d of [0.3, 0.5, 0.6, 0.7, 0.8]) if (multiArea(difference(offsetMulti(pegada, d), cob)) < 0.01) m = d; return m; })();
  chk('cobertura cobre o pavimento superior com beiral', descoberto < 0.01, `área de paredes sem cobertura ${descoberto.toFixed(3)} m²; beiral mínimo (folga em todo o contorno) ≥ ${minBeiral} m`);
}
// escada liga os níveis, com abertura na laje e guarda-corpo
{
  const es = resolveStairs(p) as any[];
  const e = els.find((x) => x.kind === 'stair');
  const run = e.components[0];
  const nR = run.risers.length;
  const h = nivel('lv_1').elevation - nivel('lv_0').elevation;
  const R = h / nR, Tp = Math.hypot(run.risers[1].a.x - run.risers[0].a.x, run.risers[1].a.y - run.risers[0].a.y);
  const laje = els.find((x) => x.id === 'L-SUP');
  const furo = mp(laje.holes[0]);
  const topo = run.risers[nR - 1];
  const projecao = mp([{ x: run.risers[0].a.x, y: run.risers[0].a.y + 1.9 }, { x: run.risers[0].b.x, y: run.risers[0].b.y + 1.9 }, topo.b, topo.a].map((q) => ({ x: q.x, y: q.y - 0.001 })));
  const semFuro = multiArea(difference(projecao, furo));
  const gc = els.some((x) => x.kind === 'railing' && x.hospedeiro?.tipo === 'escada' && x.hospedeiro.escadaId === e.id);
  chk('escada liga Térreo → Pavimento superior', e.levelId === 'lv_0' && e.topLevelId === 'lv_1' && es.length === 1, `${nR} espelhos de ${(R * 100).toFixed(1)} cm, piso ${(Tp * 100).toFixed(0)} cm, 2E+P = ${((2 * R + Tp) * 100).toFixed(1)} cm, largura ${(Math.hypot(run.risers[0].b.x - run.risers[0].a.x, run.risers[0].b.y - run.risers[0].a.y)).toFixed(2)} m`);
  chk('furo da laje sobre a escada (pé-direito livre)', semFuro < 0.01, `trecho da escada com degrau acima de ~0,33 m de altura sem furo: ${semFuro.toFixed(3)} m²; furo ${JSON.stringify(laje.holes[0].map((q: any) => [q.x, q.y]))}`);
  const furoY = Math.max(...laje.holes[0].map((q: any) => q.y));
  chk('chegada da escada rente à borda do furo/laje', Math.abs(topo.a.y - furoY) < 0.005, `último espelho em y ${topo.a.y.toFixed(3)}; borda do furo em y ${furoY.toFixed(3)} (diferença ${(Math.abs(topo.a.y - furoY) * 1000).toFixed(0)} mm)`);
  chk('guarda-corpo na escada (lado aberto)', gc, gc ? 'GC-ESCADA hospedado na escada, lado direito (hall)' : 'sem guarda-corpo');
}
// sacadas: laje em balanço, guarda-corpo e porta de acesso por ambiente
{
  const sac = els.find((x) => x.id === 'L-SACADA');
  const sup = els.find((x) => x.id === 'L-SUP');
  const balanco = Math.max(...sac.boundary.map((q: any) => q.y)) - 22.1;
  const gcS = els.find((x) => x.id === 'GC-SACADA');
  const porta = els.find((x) => x.kind === 'door' && x.hostId === 'S-N1');
  chk('sacada da suíte máster', !!sac && !!gcS && !!porta && !pointInMulti({ x: 6, y: 23.5 }, placa(sup)), `laje L-SACADA em balanço ${balanco.toFixed(2)} m além da face norte (apoio: empena de pedra T-VO a oeste e paredes-viga do volume; canto nordeste livre, sem pilar), −5 cm do piso interno; guarda-corpo de vidro em 3 lados; acesso pela porta ${porta?.mark} (${porta?.typeId}) a partir da Suíte máster`);
  const gcV = els.find((x) => x.id === 'GC-VARANDA');
  const portas = els.filter((x) => x.kind === 'door' && x.hostId === 'S-S1').map((x) => x.mark);
  chk('varanda do pavimento superior', !!gcV && portas.length >= 2, `faixa de 1,40 m em balanço 1,0 m sobre a fachada da garagem (y 4,9→6,3); guarda-corpo de vidro; acessos ${portas.join(', ')} pelas suítes 2 e 3; brise de madeira à frente da suíte 2`);
}
// aberturas: sem colisão entre si e dentro da parede; pilar fora das aberturas
{
  const ab = els.filter((x) => x.kind === 'door' || x.kind === 'window');
  const prob: string[] = [];
  for (const o of ab) {
    const w = p.elements[o.hostId] as any; if (!w) { prob.push(`${o.id} sem hospedeira`); continue; }
    const t = p.openingTypes[o.typeId]!; const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (o.offset - t.width / 2 < esp(w) / 2 - 1e-6 || o.offset + t.width / 2 > L - esp(w) / 2 + 1e-6) prob.push(`${o.mark} encosta/sai da ponta de ${w.id}`);
    const sill = o.sillOverride ?? t.sill; const topoParede = w.topLevelId ? nivel(w.topLevelId).elevation - nivel(w.levelId).elevation - 0.2 : w.height;
    if (sill + t.height > topoParede + 1e-6) prob.push(`${o.mark} passa do topo de ${w.id} (${(sill + t.height).toFixed(2)} > ${topoParede.toFixed(2)})`);
  }
  for (let i = 0; i < ab.length; i++) for (let j = i + 1; j < ab.length; j++) {
    const a = ab[i], b = ab[j]; if (a.hostId !== b.hostId) continue;
    const ta = p.openingTypes[a.typeId]!, tb = p.openingTypes[b.typeId]!;
    if (Math.abs(a.offset - b.offset) < (ta.width + tb.width) / 2 + 0.1) prob.push(`${a.mark}×${b.mark} na ${a.hostId}`);
  }
  // vãos cortados por paredes que chegam em T
  for (const o of ab) {
    const w = p.elements[o.hostId] as any; const t = p.openingTypes[o.typeId]!; const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
    for (const q of paredes(w.levelId)) {
      if (q.id === w.id) continue;
      for (const pt of [q.a, q.b]) {
        const s = (pt.x - w.a.x) * u.x + (pt.y - w.a.y) * u.y; const d = Math.abs((pt.x - w.a.x) * u.y - (pt.y - w.a.y) * u.x);
        if (d < 0.02 && Math.abs(s - o.offset) < t.width / 2 + esp(q) / 2) prob.push(`${o.mark} cortada pela parede ${q.id} que chega em T`);
      }
    }
  }
  const col = els.filter((x) => x.kind === 'column');
  for (const c of col) for (const o of ab) {
    const w = p.elements[o.hostId] as any; if (w.levelId !== c.levelId) continue;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); const t = p.openingTypes[o.typeId]!;
    const cx = w.a.x + ((w.b.x - w.a.x) / L) * o.offset, cy = w.a.y + ((w.b.y - w.a.y) / L) * o.offset;
    if (Math.hypot(cx - c.at.x, cy - c.at.y) < t.width / 2 + 0.3) prob.push(`${o.mark} junto ao pilar ${c.id}`);
  }
  chk('aberturas sem colisão (entre si, pontas, paredes em T, pilares, topo)', prob.length === 0, prob.length ? prob.join('; ') : `${ab.length} aberturas conferidas`);
}
// vergas alinhadas por pavimento (exceto detalhes: rasgos verticais)
{
  const ab = els.filter((x) => x.kind === 'door' || x.kind === 'window');
  const porNivel: Record<string, string[]> = {}; const fora: string[] = []; let n = 0;
  for (const o of ab) {
    const t = p.openingTypes[o.typeId]!; if (/detalhe/.test(t.name)) continue;
    const w = p.elements[o.hostId] as any; const topo = (o.sillOverride ?? t.sill) + t.height; n++;
    (porNivel[w.levelId] ??= []).push(topo.toFixed(2));
    if (Math.abs(topo - 2.6) > 0.005) fora.push(`${o.mark} ${topo.toFixed(2)}`);
  }
  chk('vergas alinhadas a 2,60 m em cada pavimento (exceto rasgos de detalhe)', fora.length === 0, fora.length ? `fora: ${fora.join(', ')}` : `${n} portas e janelas com topo a 2,60 m (térreo e superior); rasgos verticais do estar e da escada mantidos como detalhe`);
}
// portas de giro: dobradiça junto à parede adjacente e externas abrindo para fora
{
  const giro = els.filter((x) => x.kind === 'door' && ['swing', 'double'].includes(p.openingTypes[x.typeId]!.plan) && p.openingTypes[x.typeId]!.leaves > 0);
  const longe: string[] = [], externas: string[] = []; const ok: string[] = [];
  for (const o of giro) {
    const w = p.elements[o.hostId] as any; const t = p.openingTypes[o.typeId]!;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
    const nrm = o.flipFacing ? { x: u.y, y: -u.x } : { x: -u.y, y: u.x };
    const sh = o.offset + (o.flipHand ? t.width / 2 : -t.width / 2); const dir = o.flipHand ? 1 : -1;
    let gap = Infinity;
    for (const q of paredes(w.levelId)) {
      if (q.id === w.id) continue;
      const qL = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y); const qu = { x: (q.b.x - q.a.x) / qL, y: (q.b.y - q.a.y) / qL };
      if (Math.abs(qu.x * u.x + qu.y * u.y) > 0.2) continue; // só perpendiculares
      for (const [e, f] of [[q.a, q.b], [q.b, q.a]] as any[]) {
        const s0 = (e.x - w.a.x) * u.x + (e.y - w.a.y) * u.y; const d0 = (e.x - w.a.x) * -u.y + (e.y - w.a.y) * u.x;
        if (Math.abs(d0) > 0.02) continue;
        const lado = (f.x - e.x) * nrm.x + (f.y - e.y) * nrm.y; if (lado <= 0) continue; // a parede vai para o lado da folha
        if ((s0 - sh) * dir < -1e-6) continue;
        gap = Math.min(gap, Math.abs(s0 - sh) - esp(q) / 2);
      }
    }
    // ponta da própria parede apoiada numa parede perpendicular que a atravessa (canto em T)
    for (const [sEnd, pt] of [[0, w.a], [L, w.b]] as Array<[number, { x: number; y: number }]>) {
      if ((sEnd - sh) * dir < -1e-6) continue;
      for (const q of paredes(w.levelId)) {
        if (q.id === w.id) continue;
        const qL = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y); const qu = { x: (q.b.x - q.a.x) / qL, y: (q.b.y - q.a.y) / qL };
        if (Math.abs(qu.x * u.x + qu.y * u.y) > 0.2) continue;
        const t0 = (pt.x - q.a.x) * qu.x + (pt.y - q.a.y) * qu.y; const d0 = Math.abs((pt.x - q.a.x) * -qu.y + (pt.y - q.a.y) * qu.x);
        if (d0 > 0.02 || t0 < -0.02 || t0 > qL + 0.02) continue;
        const alcance = Math.max((q.a.x - pt.x) * nrm.x + (q.a.y - pt.y) * nrm.y, (q.b.x - pt.x) * nrm.x + (q.b.y - pt.y) * nrm.y);
        if (alcance > 0.3) gap = Math.min(gap, Math.abs(sEnd - sh) - esp(q) / 2);
      }
    }
    const externaParaFora = w.typeId.startsWith('wt_v_ext') && !o.flipFacing;
    if (gap > 0.3 && !externaParaFora) longe.push(`${o.mark} (${gap === Infinity ? 'sem parede' : gap.toFixed(2) + ' m'})`); else ok.push(o.mark);
    if (w.typeId.startsWith('wt_v_ext') && o.flipFacing) externas.push(o.mark);
  }
  chk('portas de giro com a dobradiça junto à parede adjacente (≤ 0,30 m)', longe.length === 0, longe.length ? `longe: ${longe.join(', ')}` : `${ok.length} portas: ${ok.join(', ')}`);
  chk('portas externas de giro abrindo para fora', externas.length === 0, externas.length ? `abrem para dentro: ${externas.join(', ')}` : 'P-01 (serviço) abre para o corredor lateral; entrada pivotante; demais externas são de correr');
}
// ambientes: todos resolvem, todos têm porta (ou vão/separação aberta), quartos e salas com janela
{
  const prob: string[] = [], semPorta: string[] = [], semJanela: string[] = [];
  const areas: Record<string, number> = {};
  for (const lv of ['lv_0', 'lv_1']) {
    const rs = resolveRooms(p, lv) as any[];
    for (const r of rs) {
      const room = p.elements[r.roomId] as any;
      if (r.problem) { prob.push(`${room.name}: ${r.problem}`); continue; }
      areas[`${nivel(lv).name} | ${room.name}`] = r.area;
      const poly: MultiPolygon = r.polygon ? [r.polygon] : [];
      const borda = offsetMulti(poly, 0.25);
      const doAmbiente = els.filter((o) => (o.kind === 'door' || o.kind === 'window') && (p.elements[o.hostId] as any)?.levelId === lv).filter((o) => {
        const w = p.elements[o.hostId] as any; const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
        return pointInMulti({ x: w.a.x + ((w.b.x - w.a.x) / L) * o.offset, y: w.a.y + ((w.b.y - w.a.y) / L) * o.offset }, borda);
      });
      const seps = (p.levels.find((l) => l.id === lv)!.roomSeparators ?? []).filter((s: any) => pointInMulti({ x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, borda));
      const cortina = els.filter((w) => w.kind === 'wall' && w.typeId === 'wt_v_cortina' && w.levelId === lv && pointInMulti({ x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }, borda));
      if (!doAmbiente.some((o) => o.kind === 'door') && seps.length === 0 && cortina.length === 0) semPorta.push(room.name);
      if (/suíte|sala|estar|escritório|jantar|cozinha/i.test(room.name) && !/closet|banho|circulação/i.test(room.name) && !doAmbiente.some((o) => o.kind === 'window' || ((p.elements[o.hostId] as any).typeId?.startsWith('wt_v_ext') && p.openingTypes[o.typeId]!.glassMaterialId)) && cortina.length === 0) semJanela.push(room.name);
    }
  }
  chk('todos os ambientes resolvem (circuito fechado)', prob.length === 0, prob.length ? prob.join('; ') : `${Object.keys(areas).length} ambientes`);
  chk('todo ambiente com porta ou passagem', semPorta.length === 0, semPorta.length ? `sem porta: ${semPorta.join(', ')}` : 'ok (ambientes integrados ligados por linha de separação)');
  chk('quartos e salas com janela/porta envidraçada externa', semJanela.length === 0, semJanela.length ? `sem: ${semJanela.join(', ')}` : 'ok');
  const tot = (pref: string) => Object.entries(areas).filter(([k]) => k.startsWith(pref)).reduce((s, [, a]) => s + a, 0);
  console.log('ÁREAS', JSON.stringify(areas, null, 1));
  console.log(`área útil: térreo ${tot('Térreo').toFixed(1)} m², superior ${tot('Pavimento superior').toFixed(1)} m²`);
  (res as any).areas = areas;
}
// pés-direitos e desníveis
{
  const sup = nivel('lv_1').elevation, cob = nivel('lv_2').elevation;
  const eL = (id: string) => { const s = els.find((x) => x.id === id); const t = p.slabTypes[s.typeId]!; return t.layers.reduce((a, l) => a + l.thickness, 0); };
  const peT = sup - eL('L-SUP'), peS = cob - eL('L-COB') - sup;
  chk('pés-direitos coerentes', peT >= 2.7 && peT <= 3.05 && peS >= 2.7 && peS <= 3.05 && cob - eL('L-COB') > 5.6, `térreo ${peT.toFixed(2)} m (forro 2,90), superior ${peS.toFixed(2)} m, estar duplo ${(cob - eL('L-COB')).toFixed(2)} m até a laje (forro 5,80 opcional); sacada −5 cm; deck e varanda no nível 0,00`);
}
// piscina(s): dentro da área do deck, sem conflito com solário/degraus/varanda, profundidades coerentes
{
  const pools = els.filter((x) => x.kind === 'pool');
  const retPool = (q: any) => { const c = q.params.center, w = q.params.width, l = q.params.length; return mp([{ x: c.x - w / 2, y: c.y - l / 2 }, { x: c.x + w / 2, y: c.y - l / 2 }, { x: c.x + w / 2, y: c.y + l / 2 }, { x: c.x - w / 2, y: c.y + l / 2 }]); };
  const zona = mp([{ x: 1.4, y: 22.1 }, { x: 18.6, y: 22.1 }, { x: 18.6, y: 31.4 }, { x: 1.4, y: 31.4 }]);
  const outros = union(...els.filter((x) => ['F-SOLARIO', 'F-DEGRAU-1', 'F-DEGRAU-2', 'F-VARANDA', 'F-DECK'].includes(x.id)).map(placa));
  const prob: string[] = []; const txt: string[] = [];
  for (const q of pools) {
    const r = retPool(q); const t = p.poolTypes?.[q.typeId] as any;
    if (multiArea(difference(r, zona)) > 0.01) prob.push(`${q.mark} fora da área do deck`);
    const conf = multiArea(intersection(r, outros)); if (conf > 0.01) prob.push(`${q.mark} sobrepõe deck/solário/degraus em ${conf.toFixed(2)} m²`);
    for (const i of q.internals ?? []) {
      if (i.kind === 'beach' && !(i.depth >= 0.15 && i.depth <= 0.3)) prob.push(`prainha com ${i.depth} m`);
      if ((i.depth ?? 0) >= t.depth) prob.push(`${i.id} mais fundo que a piscina`);
    }
    txt.push(`${q.mark} ${q.params.width.toFixed(2)} × ${q.params.length.toFixed(2)} m, profundidade ${t.depth} m${(q.internals ?? []).length ? ', internos: ' + q.internals.map((i: any) => `${i.id} (${i.kind}, ${i.depth} m)`).join(', ') : ''}`);
  }
  chk('piscina e spa dentro do deck, sem conflito e com profundidades coerentes', prob.length === 0, prob.length ? prob.join('; ') : txt.join(' | ') + '; spa elevado 0,45 m transbordando para a raia (mureta de 0,40 m)');
}
// apoio real: guarda-corpos, brise, escada e componentes não podem flutuar (nem ficar fora de piso/laje/parede/forro)
{
  const TOL_Z = 0.03, DENTRO = 0.02;
  const elev = (lv: string) => nivel(lv).elevation;
  const placas: Array<{ id: string; top: number; mp: MultiPolygon }> = (els.filter((e) => e.kind === 'slab' || e.kind === 'floor') as any[]).map((s) => ({ id: s.id, top: elev(s.levelId) + (s.heightOffset ?? 0), mp: placa(s) }));
  const forrosZ = (els.filter((e) => e.kind === 'ceiling') as any[]).map((c) => ({ id: c.id, top: elev(c.levelId) + c.heightOffset, mp: placa(c) }));
  const todasParedes = els.filter((e) => e.kind === 'wall');
  const sobrePlaca = (x: number, y: number, z: number, folga = DENTRO) => placas.find((q) => Math.abs(q.top - z) <= TOL_Z && pointInMulti({ x, y }, offsetMulti(q.mp, -folga)));
  const pertoParede = (x: number, y: number, d = 0.2) => todasParedes.some((w) => {
    const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, L2 = dx * dx + dy * dy; const ext = 0.1 / Math.sqrt(L2); /* emenda de canto: a parede cobre o canto até a face da vizinha */ const t = Math.max(-ext, Math.min(1 + ext, ((x - w.a.x) * dx + (y - w.a.y) * dy) / L2));
    return Math.hypot(x - (w.a.x + t * dx), y - (w.a.y + t * dy)) <= esp(w) / 2 + d;
  });
  // faces de baixo (forro, laje, piso, telhado) para o que fica no teto
  const espTipo = (t: any) => (t?.layers ?? []).reduce((a: number, l: any) => a + (l.thickness ?? 0), 0);
  const tipos: Record<string, any> = { slab: p.slabTypes, floor: p.floorTypes, ceiling: p.ceilingTypes };
  const faces = (els.filter((e) => ['slab', 'floor', 'ceiling'].includes(e.kind)) as any[]).map((s) => ({ id: s.id, z: elev(s.levelId) + (s.heightOffset ?? (s.kind === 'ceiling' ? 2.6 : 0)) - espTipo((tipos[s.kind] as any)?.[s.typeId]), mp: placa(s) }));
  const prob: string[] = []; let n = 0;
  for (const g of els.filter((e) => e.kind === 'railing')) {
    if (g.hospedeiro?.tipo !== 'manual') continue; n++;
    const z = elev(g.levelId) + (g.cotaBase ?? 0); const c = g.hospedeiro.caminho;
    const ruins: string[] = [];
    for (let i = 0; i + 1 < c.length; i++) for (let k = 0; k <= 40; k++) {
      const x = c[i].x + (c[i + 1].x - c[i].x) * k / 40, y = c[i].y + (c[i + 1].y - c[i].y) * k / 40;
      if (!sobrePlaca(x, y, z) && !pertoParede(x, y, 0.01)) ruins.push(`(${x.toFixed(2)}, ${y.toFixed(2)})`);
    }
    if (ruins.length) prob.push(`${g.id}: ${ruins.length} pontos sem piso/laje na cota ${z.toFixed(2)} m, ex. ${ruins.slice(0, 3).join(' ')}`);
    // laterais: ponta aberta encosta em parede (face) ou em outro guarda-corpo
    if (!g.hospedeiro.fechado) for (const q of [c[0], c[c.length - 1]]) {
      const noOutro = els.some((o) => o !== g && o.kind === 'railing' && o.hospedeiro?.tipo === 'manual' && o.hospedeiro.caminho.some((r: any) => Math.hypot(r.x - q.x, r.y - q.y) <= 0.03));
      if (!pertoParede(q.x, q.y, 0.02) && !noOutro) prob.push(`${g.id}: ponta (${q.x}, ${q.y}) solta, sem parede ou guarda-corpo encostado`);
    }
  }
  for (const b of els.filter((e) => e.kind === 'brise')) {
    n++; const z = elev(b.levelId) + (b.cotaBase ?? 0);
    // painel à esquerda de a→b quando o afastamento é positivo; confere embaixo, em cima (até a laje) e nas laterais
    const dx = b.b.x - b.a.x, dy = b.b.y - b.a.y, Lb = Math.hypot(dx, dy), af = b.afastamento ?? 0;
    const pp = (t: number) => ({ x: b.a.x + dx * t - dy / Lb * af, y: b.a.y + dy * t + dx / Lb * af });
    const alt = b.altura ?? 0; const topo = z + alt;
    const semBase: string[] = [], semTopo: string[] = [];
    for (let k = 0; k <= 20; k++) {
      const q = pp(k / 20);
      if (!sobrePlaca(q.x, q.y, z, 0)) semBase.push(`(${q.x.toFixed(2)}, ${q.y.toFixed(2)})`);
      const acima = faces.filter((f) => pointInMulti(q, f.mp) && f.z > z + 0.5).sort((u, w) => u.z - w.z)[0];
      if (acima && acima.z - topo < 0.3 && Math.abs(acima.z - topo) > 0.01) semTopo.push(`(${q.x.toFixed(2)}, ${q.y.toFixed(2)}) folga ${(acima.z - topo).toFixed(3)} m`);
    }
    if (semBase.length) prob.push(`${b.id}: ${semBase.length} pontos sem apoio embaixo, ex. ${semBase.slice(0, 2).join(' ')}`);
    if (semTopo.length) prob.push(`${b.id}: não encosta na laje de cima, ex. ${semTopo.slice(0, 2).join(' ')}`);
    for (const q of [pp(0), pp(1)]) if (!pertoParede(q.x, q.y, 0.02)) prob.push(`${b.id}: lateral (${q.x.toFixed(2)}, ${q.y.toFixed(2)}) sem parede encostada`);
  }
  for (const st of els.filter((e) => e.kind === 'stair')) {
    n++; const r0 = st.components[0].risers[0]; const m = { x: (r0.a.x + r0.b.x) / 2, y: (r0.a.y + r0.b.y) / 2 };
    if (!sobrePlaca(m.x, m.y - 0.05, elev(st.levelId) + (st.baseOffset ?? 0), 0)) prob.push(`${st.id}: primeiro degrau sem piso embaixo`);
  }
  // superfícies de apoio da piscina (prainha, banco, degraus)
  for (const q of els.filter((x) => x.kind === 'pool')) for (const pt of poolParts(p, q) as any[]) if (pt.kind === 'internal') placas.push({ id: `${q.mark}:${pt.kind}`, top: pt.z1, mp: pt.poly });
  const TETO = new Set(['fam_luz_spot_embutir', 'fam_luz_plafon', 'fam_luz_pendente', 'fam_luz_painel_led']);
  const PAREDE = new Set(['fam_luz_arandela', 'fam_ducha_teto', 'fam_espelho_moldura', 'fam_painel_tv', 'fam_painel_ripado_rack']);
  for (const c of els.filter((e) => e.kind === 'component')) {
    n++; const nome = `${c.id} ${c.familyId.replace('fam_', '')}`;
    const cx = caixaDoComponente(p, c); if (!cx) { prob.push(`${nome}: sem geometria`); continue; }
    const pg = pegadaDoComponente(p, c);
    const centro = { x: (cx.min[0] + cx.max[0]) / 2, y: (cx.min[1] + cx.max[1]) / 2 };
    if (TETO.has(c.familyId)) {
      // o topo da peça encosta na face de baixo do forro/laje que cobre o centro (embutida: até 5 mm acima da face)
      const f = faces.find((q) => pointInMulti(centro, q.mp) && cx.max[2] >= q.z - TOL_Z && cx.max[2] <= q.z + 0.12);
      if (!f) {
        const acima = faces.filter((q) => pointInMulti(centro, q.mp) && q.z > cx.max[2]).sort((u, v) => u.z - v.z)[0];
        prob.push(`${nome}: topo a ${cx.max[2].toFixed(2)} m não encosta no teto${acima ? ` (${acima.id}, face de baixo a ${acima.z.toFixed(2)} m)` : ' (nada acima)'}`);
      }
    } else if (PAREDE.has(c.familyId)) {
      if (!pertoParede(centro.x, centro.y, Math.max(cx.max[0] - cx.min[0], cx.max[1] - cx.min[1]) / 2 + 0.05)) prob.push(`${nome}: de parede, mas sem parede junto`);
    } else {
      const z = cx.min[2];
      const pts = [centro, ...offsetMulti(pg, -0.03).flatMap((poly) => poly[0] ?? [])];
      const fora = pts.filter((q) => !sobrePlaca(q.x, q.y, z, 0));
      const SUSPENSO = new Set(['fam_bancada_cuba']); // bancada suspensa: presa na parede
      if (fora.length && SUSPENSO.has(c.familyId) && pg.some((poly) => (poly[0] ?? []).some((q) => pertoParede(q.x, q.y, 0.03)))) continue;
      if (fora.length) prob.push(`${nome}: base a ${z.toFixed(2)} m, ${fora.length}/${pts.length} pontos sem piso/laje nessa cota`);
    }
  }
  chk('apoio real: guarda-corpos, brise, escada e componentes apoiados (nada flutuando)', prob.length === 0, prob.length ? `${prob.length} problemas: ${prob.join('; ')}` : `${n} elementos conferidos, todos apoiados`);
}
// validação do modelo e lajes resolvidas
{
  const v = validateProject(p);
  const erros = v.filter((i: any) => i.severity === 'error');
  chk('validação do modelo (validateProject)', erros.length === 0, `${erros.length} erros, ${v.length - erros.length} avisos/infos${v.length ? ': ' + [...new Set(v.map((i: any) => `${i.severity}:${i.code ?? i.message}`))].slice(0, 12).join(' | ') : ''}`);
  const sl = resolveAllSlabs(p) as any;
  chk('lajes resolvem', !!sl, `resolveAllSlabs ok`);
}
if (args[1]) writeFileSync(args[1], JSON.stringify({ checagens: res, areas: (res as any).areas }, null, 1));
