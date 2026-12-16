import { FAMILIA_GERADOR_MESA, FAMILIA_GERADOR_MESA_PEDESTAL } from './familia/biblioteca/geradoresMesa.ts';
import type { Component, Project } from './types.ts';

/*
 * Mesas separadas em famílias próprias (0.2.9): pedestal (`fam_gerador_mesa_pedestal`) e borboleta de abas
 * (`fam_gerador_mesa_abas`) saíram de `fam_gerador_mesa`. Projeto que já leva a cópia da família da mesa em
 * `componentFamilies` continua abrindo igual (a cópia tem todos os corpos antigos). Componente que só citava a família da
 * biblioteca é redirecionado aqui para a família nova, com os mesmos tipos e valores, sem bump de esquema.
 */

export const FAMILIA_MESA = 'fam_gerador_mesa';
export const FAMILIA_MESA_PEDESTAL = 'fam_gerador_mesa_pedestal';
export const FAMILIA_MESA_ABAS = 'fam_gerador_mesa_abas';

const TIPOS_PEDESTAL = new Set(['pedestal_pedra', 'pedestal_oval_duplo', 'lateral_redonda', 'mesa_central', 'pedestal_sabre']);

type Valores = Record<string, number | string | boolean>;

/** Destino de um componente da mesa antiga, ou `null` se ele continua na família da mesa comum. */
export function destinoDaMesaAntiga(typeId: string | null, values: Valores | undefined): { familyId: string; typeId: string | null; values?: Valores } | null {
  const v: Valores = { ...(values ?? {}) };
  if (v.extensivel === 'abas' || typeId === 'extensivel_abas') {
    const ext = typeof v.ext === 'number' ? v.ext : 500;
    const novo: Valores = {};
    for (const k of ['L', 'A', 'P', 'aberta', 'acab', 'acabPes', 'acabMetal', 'veio'] as const) if (v[k] !== undefined) novo[k] = v[k]!;
    novo.aba = Math.min(500, Math.max(100, Math.round(ext / 2 / 10) * 10));
    if (novo.P === undefined) novo.P = 600;
    return { familyId: FAMILIA_MESA_ABAS, typeId: 'borboleta_aberta', values: novo };
  }
  const base = v.base;
  const central = v.posicao === 'central' && (base === undefined || base === 'saia');
  const baseTipo = typeId !== null && TIPOS_PEDESTAL.has(typeId);
  if (base === 'pedestal' || base === 'pedestalDuplo' || central || (baseTipo && (base === undefined || base === 'pedestal' || base === 'pedestalDuplo' || base === 'saia'))) {
    if (central) { v.base = 'pedestal'; delete v.posicao; }
    // Tipo que só existia na mesa comum: seus valores passam para a instância e o tipo vira o jantar do pedestal.
    let tipo = typeId;
    let valores: Valores = v;
    if (tipo === null || !TIPOS_PEDESTAL.has(tipo)) {
      const antigo = tipo === null ? undefined : FAMILIA_GERADOR_MESA.tipos.find((t) => t.id === tipo);
      valores = { ...(antigo?.valores ?? {}), ...v };
      tipo = 'mesa_jantar';
    }
    const validos = new Set(FAMILIA_GERADOR_MESA_PEDESTAL.parametros.map((q) => q.id));
    const final = Object.fromEntries(Object.entries(valores).filter(([k]) => validos.has(k)));
    return { familyId: FAMILIA_MESA_PEDESTAL, typeId: tipo, ...(Object.keys(final).length > 0 ? { values: final } : {}) };
  }
  return null;
}

/** Redireciona os componentes da mesa antiga sem cópia própria da família no projeto. */
export function migrarMesasSeparadas(p: Project): Project {
  if (p.componentFamilies?.[FAMILIA_MESA] !== undefined) return p;
  let mudou = false;
  const elements: Project['elements'] = { ...p.elements };
  for (const [id, e] of Object.entries(p.elements)) {
    if (e.kind !== 'component' || e.familyId !== FAMILIA_MESA) continue;
    const c = e as Component;
    const d = destinoDaMesaAntiga(c.typeId, c.values);
    if (d === null) continue;
    const { values: _antigos, ...resto } = c;
    elements[id] = { ...resto, familyId: d.familyId, typeId: d.typeId, ...(d.values === undefined ? {} : { values: d.values }) } as Component;
    mudou = true;
  }
  return mudou ? { ...p, elements } : p;
}
