import type { Command } from './commands.ts';
import { applyCommand } from './commands.ts';
import type { FiltroSistemasVista } from './mep029Tipos.ts';
import type { PlanView } from './planView.ts';
import { planViewForDiscipline } from './planViewCommands.ts';
import { planViewsOf } from './planView.ts';
import type { Id, Project } from './types.ts';

/*
 * PRESET DE INCÊNDIO (ficha M61). O preventivo NÃO é uma disciplina nova: as famílias de incêndio ficam em `hidrossanitario`
 * (extintor, hidrante, chuveiro, placa, tubo) e `eletrico` (detector, acionador, avisador, central, bloco de emergência). O preset é só
 * uma planta com filtro de sistemas: a planta "<Pavimento> - Incêndio" (disciplina `hidrossanitario`, arquitetura em meio-tom) com os
 * sistemas hidráulicos que não são de incêndio ocultos e a rede elétrica em meio-tom. Nada é gravado em `Project` fora da planta
 * (`Project.preventivo` não existe), então tudo isto se desfaz com o desfazer da planta.
 */

/** Filtro da planta de incêndio: oculta os domínios hidráulicos que não são de incêndio, deixa `incendio` normal e põe a rede elétrica em meio-tom. */
export const FILTRO_PLANTA_INCENDIO: Readonly<FiltroSistemasVista> = {
  'dominio:agua_fria': { oculto: true },
  'dominio:agua_quente': { oculto: true },
  'dominio:esgoto': { oculto: true },
  'dominio:ventilacao': { oculto: true },
  'dominio:pluvial': { oculto: true },
  'dominio:gas': { oculto: true },
  'dominio:incendio': { tom: 'normal' },
  'dominio:eletroduto': { tom: 'halftone' },
  'dominio:eletrica_forca': { tom: 'halftone' },
};

/** Nome da planta de incêndio de um pavimento. */
export const nomePlantaIncendio = (nomeDoNivel: string): string => `${nomeDoNivel} - Incêndio`;

/** Planta de incêndio já existente no nível (pelo nome e pela disciplina), ou `undefined`. */
export function acharPlantaIncendio(p: Pick<Project, 'levels' | 'planViews'>, nivelId: Id): PlanView | undefined {
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel) return undefined;
  const nome = nomePlantaIncendio(nivel.name);
  return planViewsOf(p).find((v) => v.levelId === nivelId && v.discipline === 'hidrossanitario' && v.name === nome);
}

/** O que o preset faz: reabre a planta que existe ou cria uma nova com o filtro. */
export interface PlanoPresetIncendio {
  plantaId: Id;
  criada: boolean;
  nome: string;
  /** Vazio quando a planta já existe (idempotente). */
  comandos: Command[];
}

/** Planejamento puro: não altera o projeto e não lança (nível inexistente devolve `null`). */
export function planejarPresetIncendio(p: Pick<Project, 'levels' | 'planViews'>, nivelId: Id, novoId?: Id): PlanoPresetIncendio | null {
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel) return null;
  const existente = acharPlantaIncendio(p, nivelId);
  if (existente) return { plantaId: existente.id, criada: false, nome: existente.name, comandos: [] };
  const base = planViewForDiscipline(p, nivelId, 'hidrossanitario', { name: nomePlantaIncendio(nivel.name), ...(novoId !== undefined ? { id: novoId } : {}) });
  const plan: PlanView = { ...base, sistemas: structuredClone(FILTRO_PLANTA_INCENDIO) as FiltroSistemasVista };
  return { plantaId: plan.id, criada: true, nome: plan.name, comandos: [{ type: 'addPlanView', plan }] };
}

/**
 * Aplica o preset DIRETO num projeto (um rascunho ou um projeto de teste): cria ou localiza a planta e grava o filtro. Idempotente.
 * No app a aplicação passa por `planejarPresetIncendio` e por uma transação do histórico; esta função é a forma curta para quem já
 * tem o rascunho do projeto em mãos.
 */
export function aplicarPresetIncendio(p: Project, nivelId: Id, novoId?: Id): { plantaId: Id; criada: boolean } | null {
  const plano = planejarPresetIncendio(p, nivelId, novoId);
  if (!plano) return null;
  for (const c of plano.comandos) applyCommand(p, c);
  return { plantaId: plano.plantaId, criada: plano.criada };
}
