import type { Id, Project } from '@hestia/model';
import type { PreviewItem } from '@hestia/tools';
import { previasDeExtintores } from '../viewport/coberturaExtintores.ts';
import type { CoberturaPreventivo } from './preventivoStore.ts';

/** Quem calcula a pintura de cada cobertura (M94 extintores; M95 hidrantes; M96 chuveiros e detectores). Sem cálculo = nada pintado. */
export const COBERTURAS_PREVENTIVO: Record<CoberturaPreventivo, (p: Project, nivelId: Id) => { previas: PreviewItem[]; passoAumentado: boolean }> = {
  extintores: previasDeExtintores,
  hidrantes: () => ({ previas: [], passoAumentado: false }),
  sprinklers: () => ({ previas: [], passoAumentado: false }),
  alarme: () => ({ previas: [], passoAumentado: false }),
};
