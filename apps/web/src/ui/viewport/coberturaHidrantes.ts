import { coberturaDeHidrantes } from '@hestia/engine';
import type { Id, Project } from '@hestia/model';
import type { PreviewItem } from '@hestia/tools';
import { previasDeCobertura } from './coberturaExtintores.ts';

/** Alcance dos hidrantes e mangotinhos pintado na planta (M95): azul onde a mangueira chega a pé, vermelho onde não chega. */
export function previasDeHidrantes(p: Project, nivelId: Id): { previas: PreviewItem[]; passoAumentado: boolean } {
  const c = coberturaDeHidrantes(p, nivelId);
  if (c.grade === null || c.hidrantes === 0) return { previas: [], passoAumentado: false };
  return { previas: previasDeCobertura(c.grade, c.alcancada, { sim: 'reached', nao: 'uncovered' }), passoAumentado: c.grade.passoAumentado };
}
