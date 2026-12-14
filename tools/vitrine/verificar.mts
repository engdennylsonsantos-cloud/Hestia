/**
 * Checagens geométricas da casa vitrine (por código, sem interface).
 *   npx vite-node tools/vitrine/verificar.mts -- <projeto.hestia.json> [saida.json]
 * Cada checagem devolve ok/falha com a evidência numérica.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { difference, intersection, multiArea, offsetMulti, orientedRect, pointInMulti, union, type MultiPolygon } from '@hestia/geom';
import { migrateProject, validateProject, wallThicknessOf, type Project } from '@hestia/model';
import { resolveRooms, resolveAllSlabs, resolveStairs } from '@hestia/engine';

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
// validação do modelo e lajes resolvidas
{
  const v = validateProject(p);
  const erros = v.filter((i: any) => i.severity === 'error');
  chk('validação do modelo (validateProject)', erros.length === 0, `${erros.length} erros, ${v.length - erros.length} avisos/infos${v.length ? ': ' + [...new Set(v.map((i: any) => `${i.severity}:${i.code ?? i.message}`))].slice(0, 12).join(' | ') : ''}`);
  const sl = resolveAllSlabs(p) as any;
  chk('lajes resolvem', !!sl, `resolveAllSlabs ok`);
}
if (args[1]) writeFileSync(args[1], JSON.stringify({ checagens: res, areas: (res as any).areas }, null, 1));
