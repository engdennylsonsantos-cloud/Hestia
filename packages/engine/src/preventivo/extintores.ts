import { isComponent, type Component, type Id, type Project } from '@hestia/model';
import { resolverComponente } from '../componentes/instancia.ts';
import { distanciasAPartirDe, type Grade, type OpcoesCaminhamento } from './caminhamento.ts';
import { notaPreventivo } from './notas.ts';
import type { AvisoPreventivo } from './tipos.ts';

/*
 * EXTINTORES (ficha M94): o usuário coloca; o programa MOSTRA o que cada um alcança a pé e CONFERE. Nunca sugere onde colocar.
 * Códigos: `area_sem_cobertura` (valor = % do piso sem cobertura; limite = caminhamento em mm; `ambientes` = ids dos ambientes
 * com parcela descoberta), `alca_acima_do_limite`, `base_abaixo_do_minimo` e `extintor_sem_placa` (valores em mm).
 */

export const PREFIXO_EXTINTOR = 'fam_inc_extintor';
export const FAMILIA_PLACA_EXTINTOR = 'fam_inc_placa_extintor';
/** Distância máxima (mm), em planta, entre o extintor e a placa que o sinaliza. */
export const DISTANCIA_PLACA_MM = 1500;
/** Parcela mínima descoberta de um ambiente (fração) para listá-lo no aviso. */
const PARCELA_MINIMA = 0.005;

export const ehExtintor = (c: Component): boolean => c.familyId.startsWith(PREFIXO_EXTINTOR);

/** Extintores do nível. */
export function extintoresDoNivel(p: Project, nivelId: Id): Component[] {
  return Object.values(p.elements).filter((e): e is Component => isComponent(e) && e.levelId === nivelId && ehExtintor(e));
}

const numero = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Alturas (mm) do extintor: `hBase` e `hAlca` do valor resolvido da família; sem `hAlca`, soma `hBase + H`. */
export function alturasDoExtintor(p: Project, c: Component): { hBase: number | undefined; hAlca: number | undefined } {
  const env = resolverComponente(p, c).env;
  const hBase = numero(env.hBase) ?? numero(c.values?.hBase);
  const h = numero(env.H) ?? numero(c.values?.H);
  const hAlca = numero(env.hAlca) ?? (hBase !== undefined && h !== undefined ? hBase + h : undefined);
  return { hBase, hAlca };
}

export interface CoberturaExtintores {
  grade: Grade;
  /** Células de ambiente alcançadas pelo caminhamento (contagem). */
  alcancadas: number;
  /** Células de ambiente no total. */
  total: number;
  /** % do piso (0 a 100) sem cobertura; 0 sem ambientes. */
  percentualSem: number;
  /** Ambientes com parcela descoberta (ids), na ordem da grade. */
  ambientesSem: Id[];
  raioMm: number;
  /** Extintores usados como partida. */
  extintores: number;
}

/** Cobertura de piso dos extintores do nível: distância a pé até o mais próximo contra o raio da nota. Não lança. */
export function coberturaDeExtintores(p: Project, nivelId: Id, opcoes?: OpcoesCaminhamento): CoberturaExtintores {
  const raioMm = notaPreventivo(p, 'incendio.extintor.raioCaminhamento');
  const extintores = extintoresDoNivel(p, nivelId);
  const grade = distanciasAPartirDe(p, nivelId, extintores.map((c) => [c.x, c.y] as [number, number]), opcoes);
  const porSala = grade.ambientes.map(() => ({ total: 0, sem: 0 }));
  let total = 0;
  let sem = 0;
  for (let i = 0; i < grade.dist.length; i++) {
    const k = grade.sala[i]!;
    if (grade.andavel[i] === 0 || k < 0) continue;
    total++;
    porSala[k]!.total++;
    if (!(grade.dist[i]! <= raioMm)) { sem++; porSala[k]!.sem++; }
  }
  const ambientesSem = grade.ambientes.flatMap((a, k) => (porSala[k]!.total > 0 && porSala[k]!.sem / porSala[k]!.total >= PARCELA_MINIMA ? [a.id] : []));
  return { grade, alcancadas: total - sem, total, percentualSem: total === 0 ? 0 : (sem / total) * 100, ambientesSem, raioMm, extintores: extintores.length };
}

/** Confere extintores do nível: cobertura, altura da alça, altura da base e placa. Função pura; nunca lança. */
export function verificarExtintores(p: Project, nivelId: Id): AvisoPreventivo[] {
  const out: AvisoPreventivo[] = [];
  try {
    const cob = coberturaDeExtintores(p, nivelId);
    if (cob.total > 0 && cob.ambientesSem.length > 0) {
      out.push({ codigo: 'area_sem_cobertura', nivelId, valor: Math.round(cob.percentualSem * 10) / 10, limite: cob.raioMm, ambientes: cob.ambientesSem });
    }
    const maxAlca = notaPreventivo(p, 'incendio.extintor.alturaAlca');
    const minBase = notaPreventivo(p, 'incendio.extintor.alturaBase');
    const placas = Object.values(p.elements).filter((e): e is Component => isComponent(e) && e.levelId === nivelId && e.familyId === FAMILIA_PLACA_EXTINTOR);
    for (const c of extintoresDoNivel(p, nivelId)) {
      const { hBase, hAlca } = alturasDoExtintor(p, c);
      if (hAlca !== undefined && hAlca > maxAlca) out.push({ codigo: 'alca_acima_do_limite', nivelId, elementId: c.id, valor: hAlca, limite: maxAlca });
      if (hBase !== undefined && hBase < minBase) out.push({ codigo: 'base_abaixo_do_minimo', nivelId, elementId: c.id, valor: hBase, limite: minBase });
      const perto = placas.some((q) => Math.hypot(q.x - c.x, q.y - c.y) * 1000 < DISTANCIA_PLACA_MM);
      if (!perto) out.push({ codigo: 'extintor_sem_placa', nivelId, elementId: c.id, limite: DISTANCIA_PLACA_MM });
    }
  } catch {
    return out;
  }
  return out;
}
