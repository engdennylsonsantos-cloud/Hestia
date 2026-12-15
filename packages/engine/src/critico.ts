import type { Polygon, Vec2 } from '@hestia/geom';
import {
  analisarPlanta,
  type Lang,
  isComponent,
  PERFIL_PADRAO,
  plantaAnalisavel,
  type EntradaGeometria,
  type PerfilCritico,
  type PlantaAnalisavel,
  type Project,
  type ResultadoAnalise,
  TODAS_AS_REGRAS,
} from '@hestia/model';
import { caixaLocalDoComponente } from './componentes/encaixeProjeto.ts';
import { resolveAllRooms, roomRegions } from './rooms.ts';
import { resolveStairs } from './stairs.ts';

/** Geometria resolvida que o crítico (em @hestia/model) precisa e que só o motor calcula. */
export function geometriaParaCritico(p: Project): EntradaGeometria {
  const poligonos: EntradaGeometria['poligonos'] = {};
  for (const r of resolveAllRooms(p)) poligonos[r.roomId] = r.problem === null && r.duplicateOf === undefined ? r.polygon : null;
  const regioesFechadas: Record<string, Polygon[]> = {};
  for (const l of p.levels) regioesFechadas[l.id] = roomRegions(p, l.id);
  const escadas: NonNullable<EntradaGeometria['escadas']> = {};
  for (const s of resolveStairs(p)) {
    const contorno: Vec2[][] = s.footprint.map((poly) => poly[0] ?? []).filter((r) => r.length >= 3);
    escadas[s.id] = { alturaEspelho: s.riserHeight > 0 ? s.riserHeight : undefined, nEspelhos: s.riserCount > 0 ? s.riserCount : undefined, contorno: contorno.length ? contorno : undefined };
  }
  const caixasComponentes: NonNullable<EntradaGeometria['caixasComponentes']> = {};
  for (const e of Object.values(p.elements)) {
    if (!isComponent(e)) continue;
    const c = caixaLocalDoComponente(p, e);
    if (c) caixasComponentes[e.id] = c;
  }
  return { poligonos, regioesFechadas, escadas, caixasComponentes };
}

export const plantaDoProjeto = (p: Project): PlantaAnalisavel => plantaAnalisavel(p, geometriaParaCritico(p));

/** Resumo da planta e análise em uma chamada, com a geometria resolvida pelo motor. */
export function analisarProjetoResolvido(p: Project, perfil: PerfilCritico = PERFIL_PADRAO, lang?: Lang): ResultadoAnalise & { planta: PlantaAnalisavel } {
  const planta = plantaDoProjeto(p);
  return { ...analisarPlanta(planta, perfil, TODAS_AS_REGRAS, lang), planta };
}
