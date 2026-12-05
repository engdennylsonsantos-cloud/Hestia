import { arcFromSagitta, arcPointAt, arcTangentAt, boxOf, pointInPolygon, type Polygon, type Vec2 } from '@hestia/geom';
import { levelAbove, levelElevation, wallType } from '../queries.ts';
import { localizacaoDe } from '../localizacao.ts';
import { roomCeilingHeight, roomsOnLevel } from '../room.ts';
import { isComponent, isOpening, isRamp, isStair, isWall, type Component, type Id, type Opening, type Project, type Wall } from '../types.ts';
import { wallThicknessOf } from '../wallType.ts';
import { isFurniture } from '../furniture/geometry.ts';
import type { Furniture } from '../furniture/types.ts';
import type { StairLanding, StairRun } from '../stairTypes.ts';
import type {
  AberturaAnalisavel,
  AdjacenciaAmbientes,
  Ambiente,
  ConexaoAmbientes,
  EscadaResumo,
  LadoAbertura,
  MovelResumo,
  Orientacao,
  PavimentoAnalisavel,
  PlantaAnalisavel,
} from './tipos.ts';
import { centroDoRetangulo, distancia, divisaComum, medirPoligono, pontoInterno, retanguloNoMundo } from './geometria.ts';
import { categoriaDoMovel, ehPermanencia, ehUmido, normalizarTexto, usoDoAmbiente, zonaDoUso } from './uso.ts';

/**
 * Geometria que só o motor sabe calcular (contornos de ambiente a partir das paredes). O modelo não importa o motor:
 * quem chama (o adaptador do motor, ou um teste) entrega o que resolveu.
 */
export interface EntradaGeometria {
  /** Contorno resolvido de cada ambiente (anel externo + furos); ausente/null = ambiente com problema, ignorado. */
  poligonos: Record<Id, Polygon | null | undefined>;
  /** Circuitos fechados por paredes de cada nível, com ou sem ambiente: separam "exterior" de "espaço sem ambiente". */
  regioesFechadas?: Record<Id, Polygon[]>;
  /** Escadas e rampas resolvidas (espelho real e contorno), quando o motor as tem. */
  escadas?: Record<Id, { alturaEspelho?: number; nEspelhos?: number; contorno?: Vec2[][] }>;
  /** Caixa local (m) das peças de cada componente, quando o motor a tem (inclui portas e frentes). */
  caixasComponentes?: Record<Id, { min: [number, number, number]; max: [number, number, number] }>;
}

const PROBE = 0.2;

const mediana = (v: number[]): number => {
  if (v.length === 0) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

function orientacaoDe(n: Vec2, norteRad: number): Orientacao {
  const norte = n.x * Math.sin(norteRad) + n.y * Math.cos(norteRad);
  const leste = n.x * Math.cos(norteRad) - n.y * Math.sin(norteRad);
  const graus = ((Math.atan2(leste, norte) * 180) / Math.PI + 360) % 360;
  const nomes: Orientacao[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return nomes[Math.round(graus / 45) % 8]!;
}

/** Ponto e tangente do eixo da parede a `offset` metros do início (arco incluído). */
function pontoDaParede(w: Wall, offset: number): { c: Vec2; u: Vec2 } {
  const arc = arcFromSagitta(w.a, w.b, w.sag);
  if (arc && Math.abs(w.sag) > 1e-9) {
    const t = Math.min(1, Math.max(0, offset / arc.length));
    return { c: arcPointAt(arc, t), u: arcTangentAt(arc, t) };
  }
  const L = distancia(w.a, w.b) || 1;
  const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
  return { c: { x: w.a.x + u.x * offset, y: w.a.y + u.y * offset }, u };
}

const FATOR_VENTILACAO: Record<string, number> = {
  fixed: 0,
  sliding: 0.5,
  hung: 0.5,
  tilt: 0.5,
  casement: 0.5,
  hinged: 0.9,
  pivotwin: 0.9,
  louver: 0.8,
  pocket: 0.5,
};

const PLANOS_DE_GIRO = new Set(['swing', 'double', 'pivot', 'hinged']);

function setorDaFolha(h: Vec2, dirFechada: Vec2, dirAberta: Vec2, r: number): Vec2[] {
  // arco de 90° em torno da dobradiça, da direção fechada à aberta
  const a0 = Math.atan2(dirFechada.y, dirFechada.x);
  let da = Math.atan2(dirAberta.y, dirAberta.x) - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const pts: Vec2[] = [h];
  for (let i = 0; i <= 8; i++) {
    const a = a0 + (da * i) / 8;
    pts.push({ x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r });
  }
  return pts;
}

export function plantaAnalisavel(p: Project, geo: EntradaGeometria): PlantaAnalisavel {
  const avisos: string[] = [];
  const loc = localizacaoDe(p);
  const niveis = [...p.levels].sort((a, b) => a.elevation - b.elevation);
  const pavimentos: PavimentoAnalisavel[] = [];

  for (let idx = 0; idx < niveis.length; idx++) {
    const nivel = niveis[idx]!;
    const ambientes: Ambiente[] = [];
    for (const r of roomsOnLevel(p, nivel.id)) {
      const poly = geo.poligonos[r.id];
      if (!poly || poly.length === 0 || poly[0]!.length < 3) {
        avisos.push(`Ambiente "${r.name || r.id}" sem contorno fechado: ignorado.`);
        continue;
      }
      const med = medirPoligono(poly);
      if (med.area < 0.2) continue;
      const u = usoDoAmbiente(r.name, r.categoryId);
      ambientes.push({
        id: r.id,
        nome: r.name || r.number || r.id,
        numero: r.number,
        pavimentoId: nivel.id,
        uso: u.uso,
        zona: zonaDoUso(u.uso),
        permanencia: ehPermanencia(u.uso),
        umido: ehUmido(u.uso),
        suite: u.uso === 'quarto' && /suite/.test(normalizarTexto(r.name)),
        principal: u.uso === 'quarto' && u.principalPeloNome,
        usoIndefinido: !u.reconhecido,
        poligono: poly,
        centro: pontoInterno(poly),
        area: med.area,
        perimetro: med.perimetro,
        comprimento: med.comprimento,
        largura: med.largura,
        larguraUtil: med.larguraUtil,
        proporcao: med.proporcao,
        peDireito: roomCeilingHeight(p, r),
        aberturaIds: [],
        moveisIds: [],
        areaJanelas: 0,
        areaVentilacao: 0,
        temJanelaExterior: false,
      });
    }
    const regioes = geo.regioesFechadas?.[nivel.id] ?? [];
    const ambienteEm = (pt: Vec2): Ambiente | null => ambientes.find((a) => pointInPolygon(pt, a.poligono)) ?? null;
    const ladoEm = (pt: Vec2): LadoAbertura => {
      const a = ambienteEm(pt);
      if (a) return { tipo: 'ambiente', ambienteId: a.id };
      if (regioes.some((g) => pointInPolygon(pt, g))) return { tipo: 'espaco' };
      return { tipo: 'exterior' };
    };

    // paredes e aberturas
    const paredes = Object.values(p.elements).filter(isWall).filter((w) => w.levelId === nivel.id);
    const porId = new Map(paredes.map((w) => [w.id, w]));
    const aberturas: AberturaAnalisavel[] = [];
    for (const o of Object.values(p.elements).filter(isOpening) as Opening[]) {
      const w = porId.get(o.hostId);
      if (!w) continue;
      const tipo = p.openingTypes[o.typeId];
      if (!tipo) continue;
      const esp = wallThicknessOf(wallType(p, w));
      const { c, u } = pontoDaParede(w, o.offset);
      const n = { x: -u.y, y: u.x };
      const d = esp / 2 + PROBE;
      const esquerda = ladoEm({ x: c.x + n.x * d, y: c.y + n.y * d });
      const direita = ladoEm({ x: c.x - n.x * d, y: c.y - n.y * d });
      const largura = tipo.width;
      const altura = o.heightOverride ?? tipo.height;
      const peitoril = o.sillOverride ?? tipo.sill;
      const ehPorta = o.kind === 'door';
      const vaoLivre = tipo.leaves === 0;
      let paraExterior = false;
      let ambienteInterno: Id | undefined;
      let normalExterior: Vec2 | undefined;
      if (esquerda.tipo === 'ambiente' && direita.tipo === 'exterior') {
        paraExterior = true;
        ambienteInterno = esquerda.ambienteId;
        normalExterior = { x: -n.x, y: -n.y };
      } else if (direita.tipo === 'ambiente' && esquerda.tipo === 'exterior') {
        paraExterior = true;
        ambienteInterno = direita.ambienteId;
        normalExterior = n;
      }
      const giraPara: 'esquerda' | 'direita' | null = ehPorta && !vaoLivre && PLANOS_DE_GIRO.has(tipo.plan) ? (o.flipFacing ? 'direita' : 'esquerda') : null;
      const ladoFolha = giraPara === 'esquerda' ? esquerda : giraPara === 'direita' ? direita : null;
      const dobradica: 'a' | 'b' | null = giraPara && tipo.leaves === 1 ? (o.flipHand ? 'b' : 'a') : null;
      let varredura: Vec2[][] | undefined;
      if (giraPara) {
        const s = giraPara === 'esquerda' ? 1 : -1;
        const hw = largura / 2;
        const faceN = (s * esp) / 2;
        const aberta = { x: n.x * s, y: n.y * s };
        const mk = (hx: number, dirFechada: Vec2, len: number): Vec2[] =>
          setorDaFolha({ x: c.x + u.x * hx + n.x * faceN, y: c.y + u.y * hx + n.y * faceN }, dirFechada, aberta, len);
        if (tipo.leaves === 2) {
          varredura = [mk(-hw, u, hw), mk(hw, { x: -u.x, y: -u.y }, hw)];
        } else {
          const h = o.flipHand ? 1 : -1;
          varredura = [mk(h * hw, { x: -h * u.x, y: -h * u.y }, largura)];
        }
      }
      // Porta cega não ventila; porta envidraçada conta metade; vão livre para o exterior (ex.: para a varanda) ventila inteiro.
      const fator = ehPorta ? (vaoLivre ? 1 : tipo.leafStyle === 'glass' || tipo.leafStyle === 'fullglass' ? 0.5 : 0) : (FATOR_VENTILACAO[tipo.plan] ?? 0.5);
      aberturas.push({
        id: o.id,
        tipo: ehPorta ? 'porta' : 'janela',
        tipoId: o.typeId,
        paredeId: w.id,
        pavimentoId: nivel.id,
        centro: c,
        u,
        n,
        espessuraParede: esp,
        largura,
        altura,
        peitoril,
        larguraLivre: largura,
        areaVao: largura * altura,
        fatorVentilacao: fator,
        folhas: tipo.leaves,
        vaoLivre,
        plano: tipo.plan,
        esquerda,
        direita,
        paraExterior,
        ambienteInterno,
        normalExterior,
        orientacao: normalExterior ? orientacaoDe(normalExterior, loc.norteVerdadeiro) : undefined,
        giraPara,
        ambienteQueRecebeFolha: ladoFolha?.tipo === 'ambiente' ? ladoFolha.ambienteId : undefined,
        dobradica,
        varredura,
      });
    }
    const porAmb = new Map(ambientes.map((a) => [a.id, a]));
    for (const ab of aberturas) {
      for (const l of [ab.esquerda, ab.direita]) if (l.tipo === 'ambiente') porAmb.get(l.ambienteId!)?.aberturaIds.push(ab.id);
      const amb = ab.paraExterior ? porAmb.get(ab.ambienteInterno!) : undefined;
      // Janela conta o vão inteiro; porta envidraçada exterior conta metade (parte opaca e caixilho).
      const iluminante = ab.tipo === 'janela' || ab.fatorVentilacao > 0;
      if (amb && iluminante) {
        amb.areaJanelas += ab.tipo === 'janela' ? ab.areaVao : ab.areaVao * 0.5;
        amb.areaVentilacao += ab.areaVao * ab.fatorVentilacao;
        amb.temJanelaExterior = true;
      }
    }

    // conexões
    const conexoes: ConexaoAmbientes[] = [];
    for (const ab of aberturas) {
      if (ab.tipo !== 'porta') continue;
      const e = ab.esquerda;
      const dr = ab.direita;
      if (e.tipo === 'ambiente' && dr.tipo === 'ambiente' && e.ambienteId !== dr.ambienteId) {
        conexoes.push({ a: e.ambienteId!, b: dr.ambienteId!, via: ab.vaoLivre ? 'vao' : 'porta', aberturaId: ab.id, largura: ab.larguraLivre, pavimentoId: nivel.id });
      } else if (ab.paraExterior && ab.ambienteInterno) {
        conexoes.push({ a: ab.ambienteInterno, b: 'exterior', via: ab.vaoLivre ? 'vao' : 'porta', aberturaId: ab.id, largura: ab.larguraLivre, pavimentoId: nivel.id });
      }
    }
    const adjacencias: AdjacenciaAmbientes[] = [];
    for (let i = 0; i < ambientes.length; i++) {
      for (let j = i + 1; j < ambientes.length; j++) {
        const A = ambientes[i]!;
        const B = ambientes[j]!;
        const ba = boxOf(A.poligono[0]!);
        const bb = boxOf(B.poligono[0]!);
        if (ba.maxX + 0.5 < bb.minX || bb.maxX + 0.5 < ba.minX || ba.maxY + 0.5 < bb.minY || bb.maxY + 0.5 < ba.minY) continue;
        const dc = divisaComum(A.poligono[0]!, B.poligono[0]!, 0.45);
        if (!dc) continue;
        adjacencias.push({ a: A.id, b: B.id, compartilhado: dc.compartilhado, separacao: dc.separacao });
        if (dc.separacao < 0.02) {
          conexoes.push({ a: A.id, b: B.id, via: 'aberta', largura: dc.compartilhado, pavimentoId: nivel.id });
        }
      }
    }

    // móveis
    const moveis: MovelResumo[] = [];
    for (const e of Object.values(p.elements)) {
      if (isComponent(e) && e.levelId === nivel.id) {
        const m = movelDeComponente(p, e as Component, geo, ambienteEm);
        if (m) moveis.push(m);
        else avisos.push(`Componente ${e.id} sem família legível: ignorado.`);
      } else if (isFurniture(e) && (e as Furniture).levelId === nivel.id) {
        const m = movelImportado(p, e as Furniture, ambienteEm);
        if (m) moveis.push(m);
      }
    }
    for (const m of moveis) if (m.ambienteId) porAmb.get(m.ambienteId)?.moveisIds.push(m.id);

    pavimentos.push({
      id: nivel.id,
      nome: nivel.name,
      elevacao: nivel.elevation,
      indice: idx,
      ambientes,
      aberturas,
      conexoes,
      adjacencias,
      escadas: [],
      moveis,
      paredes: paredes.map((w) => ({ id: w.id, a: w.a, b: w.b, sag: w.sag, espessura: wallThicknessOf(wallType(p, w)) })),
      areaAmbientes: ambientes.reduce((s, a) => s + a.area, 0),
      areaCirculacao: ambientes.filter((a) => a.zona === 'circulacao').reduce((s, a) => s + a.area, 0),
    });
  }

  // quarto com banho privativo: o banho só se liga a esse quarto
  for (const pv of pavimentos) {
    for (const b of pv.ambientes) {
      if (b.uso !== 'banho') continue;
      const vizinhos = new Set(pv.conexoes.flatMap((c) => (c.a === b.id ? [c.b] : c.b === b.id ? [c.a] : [])));
      if (vizinhos.size !== 1) continue;
      const q = pv.ambientes.find((a) => a.id === [...vizinhos][0] && a.uso === 'quarto');
      if (q) q.suite = true;
    }
  }

  // escadas e rampas
  const ligacoes: PlantaAnalisavel['ligacoes'] = [];
  const pav = new Map(pavimentos.map((x) => [x.id, x]));
  const ambienteProximo = (pavId: Id | null, pt: Vec2, alcance: number): Ambiente | null => {
    const pv = pavId ? pav.get(pavId) : undefined;
    if (!pv) return null;
    const dentro = pv.ambientes.find((a) => pointInPolygon(pt, a.poligono));
    if (dentro) return dentro;
    let best: { a: Ambiente; d: number } | null = null;
    for (const a of pv.ambientes) {
      const r = a.poligono[0]!;
      let d = Infinity;
      for (let i = 0; i < r.length; i++) d = Math.min(d, distSeg(pt, r[i]!, r[(i + 1) % r.length]!));
      if (d <= alcance && (!best || d < best.d)) best = { a, d };
    }
    return best?.a ?? null;
  };
  for (const el of Object.values(p.elements)) {
    if (!isStair(el) && !isRamp(el)) continue;
    const base = pav.get(el.levelId);
    if (!base) continue;
    const topoNivel = el.topLevelId !== null ? p.levels.find((l) => l.id === el.topLevelId) ?? null : levelAbove(p, el.levelId);
    const zBase = levelElevation(p, el.levelId) + el.baseOffset;
    const alturaTotal = topoNivel ? levelElevation(p, topoNivel.id) + el.topOffset - zBase : el.height;
    const runs = el.components.filter((c): c is StairRun => c.kind === 'run');
    const lands = el.components.filter((c): c is StairLanding => c.kind === 'landing');
    const mids: Vec2[] = [];
    const larguras: number[] = [];
    let nRis = 0;
    for (const r of runs) {
      nRis += r.risers.length;
      for (const q of r.risers) {
        mids.push({ x: (q.a.x + q.b.x) / 2, y: (q.a.y + q.b.y) / 2 });
        larguras.push(distancia(q.a, q.b));
      }
    }
    const nn: number[] = [];
    for (let i = 0; i < mids.length; i++) {
      let m = Infinity;
      for (let j = 0; j < mids.length; j++) if (i !== j) m = Math.min(m, distancia(mids[i]!, mids[j]!));
      if (Number.isFinite(m)) nn.push(m);
    }
    const ext = geo.escadas?.[el.id];
    const nEspelhos = ext?.nEspelhos ?? nRis;
    const espelho = ext?.alturaEspelho ?? (nEspelhos > 0 ? alturaTotal / nEspelhos : 0);
    const piso = mediana(nn);
    const contorno: Vec2[][] =
      ext?.contorno ??
      [
        ...runs.map((r) => {
          const esq = [...r.boundaryLeft.map((s) => s.a), ...(r.boundaryLeft.length ? [r.boundaryLeft[r.boundaryLeft.length - 1]!.b] : [])];
          const dir = [...r.boundaryRight.map((s) => s.a), ...(r.boundaryRight.length ? [r.boundaryRight[r.boundaryRight.length - 1]!.b] : [])];
          return [...esq, ...dir.reverse()];
        }),
        ...lands.map((l) => l.boundary.map((s) => s.a)),
      ];
    const todos = contorno.flat();
    const caixa = todos.length ? boxOf(todos) : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    // início e fim do percurso, pela ordem do croqui do primeiro e do último lance
    const primeiro = runs[0]?.risers;
    const ultimo = runs[runs.length - 1]?.risers;
    const mid = (q: { a: Vec2; b: Vec2 }): Vec2 => ({ x: (q.a.x + q.b.x) / 2, y: (q.a.y + q.b.y) / 2 });
    let ambBase: Ambiente | null = null;
    let ambTopo: Ambiente | null = null;
    if (primeiro && primeiro.length >= 2) {
      const m0 = mid(primeiro[0]!);
      const m1 = mid(primeiro[1]!);
      const L = distancia(m0, m1) || 1;
      const recuo = { x: m0.x + ((m0.x - m1.x) / L) * 0.5, y: m0.y + ((m0.y - m1.y) / L) * 0.5 };
      ambBase = ambienteProximo(el.levelId, recuo, 1.5) ?? ambienteProximo(el.levelId, m0, 1.5);
    }
    if (ultimo && ultimo.length >= 2 && topoNivel) {
      const m0 = mid(ultimo[ultimo.length - 1]!);
      const m1 = mid(ultimo[ultimo.length - 2]!);
      const L = distancia(m0, m1) || 1;
      const avanco = { x: m0.x + ((m0.x - m1.x) / L) * 0.5, y: m0.y + ((m0.y - m1.y) / L) * 0.5 };
      ambTopo = ambienteProximo(topoNivel.id, avanco, 1.5) ?? ambienteProximo(topoNivel.id, m0, 1.5);
    }
    const ehRampa = isRamp(el);
    const resumo: EscadaResumo = {
      id: el.id,
      pavimentoBaseId: el.levelId,
      pavimentoTopoId: topoNivel?.id ?? null,
      ambienteBaseId: ambBase?.id ?? null,
      ambienteTopoId: ambTopo?.id ?? null,
      largura: mediana(larguras),
      nEspelhos,
      alturaTotal,
      espelho,
      piso,
      relacao: 2 * espelho + piso,
      peDireitoLivre: null,
      caixa,
      contorno,
      tipo: ehRampa ? 'rampa' : 'escada',
      inclinacao: ehRampa && piso > 0 ? espelho / piso : undefined,
    };
    base.escadas.push(resumo);
    ligacoes.push({ escadaId: el.id, deId: el.levelId, paraId: topoNivel?.id ?? null, ambienteDe: ambBase?.id ?? null, ambientePara: ambTopo?.id ?? null });
  }

  // entrada principal: melhor porta exterior do pavimento mais baixo com ambientes
  let entradaPrincipal: PlantaAnalisavel['entradaPrincipal'] = null;
  const baixo = pavimentos.find((x) => x.ambientes.length > 0);
  if (baixo) {
    let melhor = -Infinity;
    for (const ab of baixo.aberturas) {
      if (ab.tipo !== 'porta' || !ab.paraExterior || ab.folhas === 0 || ab.plano === 'garage' || ab.largura > 2.2) continue;
      const amb = baixo.ambientes.find((a) => a.id === ab.ambienteInterno);
      if (!amb || amb.uso === 'garagem') continue;
      const peso: Partial<Record<Ambiente['uso'], number>> = { circulacao: 5, sala: 4, varanda: 3, jantar: 2, cozinha: 1, servico: 0.5, despensa: 0.5 };
      let s = (peso[amb.uso] ?? 1) + ab.largura;
      if (/entrada|hall|vestibul|foyer|lobby|principal|entrance/.test(amb.nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''))) s += 3;
      if (s > melhor) {
        melhor = s;
        entradaPrincipal = { aberturaId: ab.id, ambienteId: amb.id, pavimentoId: baixo.id };
      }
    }
  }

  return { pavimentos, ligacoes, norteDefinido: p.localizacao !== undefined, entradaPrincipal, avisos };
}

function distSeg(pt: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / L2));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

function numeroParam(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function movelDeComponente(p: Project, c: Component, geo: EntradaGeometria, ambienteEm: (pt: Vec2) => Ambiente | null): MovelResumo | null {
  const fam = p.componentFamilies?.[c.familyId];
  if (!fam) return null;
  const tipo = fam.tipos.find((t) => t.id === (c.typeId ?? fam.tipoPadrao)) ?? fam.tipos[0];
  const valor = (id: string, padrao: number): number => {
    const par = fam.parametros.find((q) => q.id === id);
    const v = c.values?.[id] ?? tipo?.valores?.[id] ?? par?.padrao;
    return numeroParam(v, padrao);
  };
  const L = valor('L', 600) / 1000;
  const P = valor('P', 600) / 1000;
  const A = valor('A', 0) / 1000;
  const caixa = geo.caixasComponentes?.[c.id];
  let min: [number, number];
  let max: [number, number];
  let fonte: MovelResumo['fonteCaixa'];
  if (caixa) {
    min = [caixa.min[0], caixa.min[1]];
    max = [caixa.max[0], caixa.max[1]];
    fonte = 'caixa';
  } else if (fam.origem === 'centro') {
    min = [-L / 2, -P / 2];
    max = [L / 2, P / 2];
    fonte = 'parametros';
  } else {
    min = [0, 0];
    max = [L, P];
    fonte = 'parametros';
  }
  const ret = retanguloNoMundo({ x: c.x, y: c.y, rotation: c.rotation, mirrored: c.mirrored }, min, max);
  const centro = centroDoRetangulo(ret);
  const amb = ambienteEm(centro);
  return {
    id: c.id,
    origem: 'componente',
    nome: fam.nome,
    familiaId: c.familyId,
    categoriaFamilia: fam.categoria,
    categoria: categoriaDoMovel(c.familyId, fam.nome),
    pavimentoId: c.levelId,
    ambienteId: amb?.id ?? null,
    retangulo: ret,
    centro,
    largura: max[0] - min[0],
    profundidade: max[1] - min[1],
    rotacao: c.rotation,
    espelhado: c.mirrored,
    z: c.z,
    altura: caixa ? caixa.max[2] - caixa.min[2] : A > 0 ? A : null,
    frente: { x: Math.sin(c.rotation), y: -Math.cos(c.rotation) },
    naParede: fam.hospedagem === 'parede',
    fonteCaixa: fonte,
  };
}

function movelImportado(p: Project, f: Furniture, ambienteEm: (pt: Vec2) => Ambiente | null): MovelResumo | null {
  const asset = p.furniture?.assets[f.assetId];
  if (!asset) return null;
  const s = f.scale || 1;
  const min: [number, number] = [asset.bbox.min[0] * s, asset.bbox.min[1] * s];
  const max: [number, number] = [asset.bbox.max[0] * s, asset.bbox.max[1] * s];
  const ret = retanguloNoMundo({ x: f.x, y: f.y, rotation: f.rotation, mirrored: f.mirrored }, min, max);
  const centro = centroDoRetangulo(ret);
  return {
    id: f.id,
    origem: 'importado',
    nome: f.name || asset.name,
    familiaId: f.assetId,
    categoriaFamilia: '',
    categoria: categoriaDoMovel(asset.sourceFileName, f.name || asset.name),
    pavimentoId: f.levelId,
    ambienteId: ambienteEm(centro)?.id ?? null,
    retangulo: ret,
    centro,
    largura: max[0] - min[0],
    profundidade: max[1] - min[1],
    rotacao: f.rotation,
    espelhado: f.mirrored,
    z: f.z,
    altura: (asset.bbox.max[2] - asset.bbox.min[2]) * s,
    frente: null,
    naParede: false,
    fonteCaixa: 'asset',
  };
}
