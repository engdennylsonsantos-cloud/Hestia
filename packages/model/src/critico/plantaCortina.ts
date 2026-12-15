import { arcFromSagitta, arcPointAt, arcTangentAt, type Vec2 } from '@hestia/geom';
import { resolverParede } from '../curtainRemap.ts';
import { curtainPanelTypesOf } from '../wallCurtain.ts';
import { isCurtainType, wallThicknessOf } from '../wallType.ts';
import type { Id, OpeningType, Project, Wall } from '../types.ts';
import { distancia } from './geometria.ts';
import type { AberturaAnalisavel, LadoAbertura, Orientacao } from './tipos.ts';

/** Símbolos de porta que giram em planta (eixo de dobradiça e arco). */
export const PLANOS_DE_GIRO = new Set(['swing', 'double', 'pivot', 'hinged']);

/** Fração do vão de janela que abre para ventilar, por símbolo de planta (0 = fixa). */
export const FATOR_VENTILACAO: Record<string, number> = {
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

/** Ponto e tangente do eixo da parede a `offset` metros do início (arco incluído). */
export function pontoDaParede(w: Wall, offset: number): { c: Vec2; u: Vec2 } {
  const arc = arcFromSagitta(w.a, w.b, w.sag);
  if (arc && Math.abs(w.sag) > 1e-9) {
    const t = Math.min(1, Math.max(0, offset / arc.length));
    return { c: arcPointAt(arc, t), u: arcTangentAt(arc, t) };
  }
  const L = distancia(w.a, w.b) || 1;
  const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
  return { c: { x: w.a.x + u.x * offset, y: w.a.y + u.y * offset }, u };
}

/**
 * Fração do vão de uma porta que é vidro: 1 no vão livre, a área do vidro real em `fullglass`/`glass` (descontando o
 * quadro fino ou os montantes da folha) e `glassRatio` quando o tipo declara o visor/parte envidraçada.
 */
function fracaoVidroPorta(tipo: OpeningType): number {
  if (tipo.leaves === 0) return 1;
  const w = Math.max(0, tipo.width);
  const h = Math.max(0, tipo.height);
  if (!(w > 0 && h > 0)) return 0;
  const estilo = tipo.leafStyle ?? 'flush';
  if (estilo === 'fullglass') {
    const g = Math.max(0, w - 0.06) * Math.max(0, h - 0.06);
    return Math.min(1, g / (w * h));
  }
  if (estilo === 'glass') {
    // Perfil da folha de vidro: montantes de 10 cm, travessa inferior de 22 cm e superior de 10 cm (valores do modelo).
    const stile = 0.1;
    const bottom = 0.22;
    const g = Math.max(0, w - 2 * stile) * Math.max(0, h - bottom - stile);
    return Math.min(1, g / (w * h));
  }
  if (typeof tipo.glassRatio === 'number' && tipo.glassRatio > 0) return Math.min(1, Math.max(0, tipo.glassRatio));
  return 0;
}

/** Fatores de luz e ventilação de uma abertura (janela, porta de vidro ou vão livre). */
export function fatoresDeAbertura(tipo: OpeningType, ehPorta: boolean): { ilum: number; vent: number } {
  if (!ehPorta) return { ilum: 1, vent: FATOR_VENTILACAO[tipo.plan] ?? 0.5 };
  if (tipo.leaves === 0) return { ilum: 1, vent: 1 };
  const vidro = fracaoVidroPorta(tipo);
  const estilo = tipo.leafStyle ?? 'flush';
  if (estilo === 'glass' || estilo === 'fullglass') return { ilum: vidro, vent: vidro };
  if (vidro > 0) return { ilum: vidro, vent: 0 };
  return { ilum: 0, vent: 0 };
}

export interface EntradaCortina {
  p: Project;
  w: Wall;
  nivelId: Id;
  ladoEm: (pt: Vec2) => LadoAbertura;
  orientacaoDe: (n: Vec2) => Orientacao;
}

/**
 * Aberturas analisáveis de uma parede cortina: cada região de células entra como janela (iluminação pela parte de
 * vidro, ventilação pela parte operável) ou como porta, quando a célula tem uma esquadria. Painéis sólidos e vazios
 * não contam como janela.
 */
export function aberturasDaCortina(o: EntradaCortina): AberturaAnalisavel[] {
  const { p, w, nivelId, ladoEm, orientacaoDe } = o;
  const tipoParede = p.wallTypes[w.typeId];
  if (!isCurtainType(tipoParede)) return [];
  const spec = tipoParede.curtain;
  const res = resolverParede(p, w);
  if (!res) return [];
  const paineis = curtainPanelTypesOf(p);
  const espC = wallThicknessOf(tipoParede);
  const grupos = new Map<number, { i0: number; i1: number; j0: number; j1: number; area: number }>();
  for (let i = 0; i < res.nu; i++) {
    for (let j = 0; j < res.nv; j++) {
      const rc = res.canon[i * res.nv + j] as number;
      const g = grupos.get(rc) ?? { i0: i, i1: i, j0: j, j1: j, area: 0 };
      g.i0 = Math.min(g.i0, i);
      g.i1 = Math.max(g.i1, i);
      g.j0 = Math.min(g.j0, j);
      g.j1 = Math.max(g.j1, j);
      g.area += ((res.bu[i + 1] as number) - (res.bu[i] as number)) * ((res.bv[j + 1] as number) - (res.bv[j] as number));
      grupos.set(rc, g);
    }
  }
  const out: AberturaAnalisavel[] = [];
  const PROBE = 0.2;
  for (const [rc, g] of grupos) {
    const s0 = res.bu[g.i0] as number;
    const s1 = res.bu[g.i1 + 1] as number;
    const z0 = res.bv[g.j0] as number;
    const z1 = res.bv[g.j1 + 1] as number;
    const largura = s1 - s0;
    const altura = z1 - z0;
    if (!(g.area > 0) || !(largura > 0) || !(altura > 0)) continue;
    const entrada = res.celulas.find((e) => res.canon[e.key.i * res.nv + e.key.j] === rc);
    const ov = entrada?.override;
    let tipoAb: OpeningType | undefined;
    let ehPorta = false;
    let painelId: Id | undefined;
    if (ov?.kind === 'opening') {
      tipoAb = p.openingTypes[ov.openingTypeId];
      if (!tipoAb) continue;
      ehPorta = tipoAb.kind === 'door';
    } else {
      painelId = ov?.kind === 'panel' ? ov.panelTypeId : (w.curtain?.defaultPanelTypeId ?? spec.defaultPanelTypeId);
      if (paineis[painelId]?.kind !== 'glass') continue;
    }
    const { c, u } = pontoDaParede(w, (s0 + s1) / 2);
    const n = { x: -u.y, y: u.x };
    const dC = espC / 2 + PROBE;
    const esq = ladoEm({ x: c.x + n.x * dC, y: c.y + n.y * dC });
    const dir = ladoEm({ x: c.x - n.x * dC, y: c.y - n.y * dC });
    let paraExterior = false;
    let ambienteInterno: Id | undefined;
    let normalExterior: Vec2 | undefined;
    if (esq.tipo === 'ambiente' && dir.tipo === 'exterior') {
      paraExterior = true;
      ambienteInterno = esq.ambienteId;
      normalExterior = { x: -n.x, y: -n.y };
    } else if (dir.tipo === 'ambiente' && esq.tipo === 'exterior') {
      paraExterior = true;
      ambienteInterno = dir.ambienteId;
      normalExterior = n;
    }
    const vaoLivre = tipoAb ? tipoAb.leaves === 0 : false;
    const fatores = tipoAb ? fatoresDeAbertura(tipoAb, ehPorta) : { ilum: 1, vent: 0 };
    const plan = tipoAb?.plan ?? 'fixed';
    const giraPara: 'esquerda' | 'direita' | null =
      tipoAb && ehPorta && !vaoLivre && PLANOS_DE_GIRO.has(plan) ? (ov?.kind === 'opening' && ov.flipFacing ? 'direita' : 'esquerda') : null;
    const ladoFolha = giraPara === 'esquerda' ? esq : giraPara === 'direita' ? dir : null;
    const folhas = tipoAb?.leaves ?? 0;
    out.push({
      id: `${w.id}#c${rc}`,
      tipo: ehPorta ? 'porta' : 'janela',
      tipoId: tipoAb?.id ?? painelId ?? 'cortina',
      paredeId: w.id,
      pavimentoId: nivelId,
      centro: c,
      u,
      n,
      espessuraParede: espC,
      largura,
      altura,
      peitoril: z0,
      larguraLivre: largura,
      areaVao: g.area,
      fatorIluminacao: fatores.ilum,
      fatorVentilacao: fatores.vent,
      folhas,
      vaoLivre,
      plano: plan,
      esquerda: esq,
      direita: dir,
      paraExterior,
      ambienteInterno,
      normalExterior,
      orientacao: normalExterior ? orientacaoDe(normalExterior) : undefined,
      giraPara,
      ambienteQueRecebeFolha: ladoFolha?.tipo === 'ambiente' ? ladoFolha.ambienteId : undefined,
      dobradica: giraPara && folhas === 1 ? (ov?.kind === 'opening' && ov.flipHand ? 'b' : 'a') : null,
      flipHand: ov?.kind === 'opening' ? ov.flipHand : false,
      flipFacing: ov?.kind === 'opening' ? ov.flipFacing : false,
    });
  }
  return out;
}
