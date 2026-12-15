import { briseQuantities, briseQuantitiesOfProject, tipoBriseOf, type BriseQuantities } from '@hestia/model';
import type { Id, Project } from '@hestia/model';

export { briseQuantities, briseQuantitiesOfProject, type BriseQuantities };

export interface BriseScheduleRow extends BriseQuantities {
  typeName: string;
  levelName: string;
}

export interface BriseScheduleTotals {
  count: number;
  areaPainel: number;
  ripas: number;
  comprimentoRipas: number;
  volumeRipas: number;
  montantes: number;
  volumeMontantes: number;
  areaFixa: number;
  areaMovel: number;
  volumeTotal: number;
  custo: number;
}

export interface BriseSchedule {
  rows: BriseScheduleRow[];
  totals: BriseScheduleTotals;
}

/** Tabela de quantitativos dos brises: uma linha por instância, com totais somados. */
export function buildBriseSchedule(p: Pick<Project, 'elements' | 'tiposBrise' | 'levels'>, lang: 'pt' | 'en' | 'es' | 'de' | 'fr' | 'it' | 'pl' = 'pt'): BriseSchedule {
  const rows = briseQuantitiesOfProject(p, lang).map((q) => ({
    ...q,
    typeName: tipoBriseOf(p, q.typeId, lang).name,
    levelName: p.levels.find((l) => l.id === q.levelId)?.name ?? q.levelId,
  }));
  const totals: BriseScheduleTotals = {
    count: rows.length,
    areaPainel: 0,
    ripas: 0,
    comprimentoRipas: 0,
    volumeRipas: 0,
    montantes: 0,
    volumeMontantes: 0,
    areaFixa: 0,
    areaMovel: 0,
    volumeTotal: 0,
    custo: 0,
  };
  for (const r of rows) {
    totals.areaPainel += r.areaPainel;
    totals.ripas += r.ripas;
    totals.comprimentoRipas += r.comprimentoRipas;
    totals.volumeRipas += r.volumeRipas;
    totals.montantes += r.montantes;
    totals.volumeMontantes += r.volumeMontantes;
    totals.areaFixa += r.areaFixa;
    totals.areaMovel += r.areaMovel;
    totals.volumeTotal += r.volumeTotal;
    totals.custo += r.custo;
  }
  return { rows, totals };
}

export interface BriseResumoProjeto {
  count: number;
  areaPainel: number;
  areaMovel: number;
  volumeRipas: number;
  volumeMontantes: number;
  volumeTotal: number;
  materiais: Record<Id, number>;
}

/** Resumo de quantitativos de todos os brises do projeto (inclui volume por material). */
export function briseProjectSummary(p: Pick<Project, 'elements' | 'tiposBrise' | 'levels'>, lang: 'pt' | 'en' | 'es' | 'de' | 'fr' | 'it' | 'pl' = 'pt'): BriseResumoProjeto {
  const qs = briseQuantitiesOfProject(p, lang);
  const materiais: Record<Id, number> = {};
  let areaPainel = 0, areaMovel = 0, volumeRipas = 0, volumeMontantes = 0, volumeTotal = 0;
  for (const q of qs) {
    areaPainel += q.areaPainel;
    areaMovel += q.areaMovel;
    volumeRipas += q.volumeRipas;
    volumeMontantes += q.volumeMontantes;
    volumeTotal += q.volumeTotal;
    materiais[q.materialRipasId] = (materiais[q.materialRipasId] ?? 0) + q.volumeRipas;
    materiais[q.materialEstruturaId] = (materiais[q.materialEstruturaId] ?? 0) + q.volumeMontantes;
  }
  return { count: qs.length, areaPainel, areaMovel, volumeRipas, volumeMontantes, volumeTotal, materiais };
}

