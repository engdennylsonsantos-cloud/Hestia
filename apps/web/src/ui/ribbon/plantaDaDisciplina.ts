import { acharPlantaIncendio, nomePlantaIncendio, planejarPresetIncendio, planViewForDiscipline, planViewsOf, type FiltroSistemasVista, type Id, type PlanView, type Project, type ProjectStore } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';

/*
 * Planta da disciplina em 1 clique (ficha M61): um botão por disciplina (Hidrossanitário, Elétrico, HVAC, Incêndio) cria, ou reabre se
 * já existe, a planta "<Pavimento> - <Disciplina>" do pavimento ativo com os tons da disciplina (a escolhida normal, as outras em
 * meio-tom, pelos predefinidos de `presetTone`) e o filtro de sistemas da M60 quando faz sentido. Incêndio NÃO é disciplina: é a
 * planta hidrossanitária com o filtro de `preventivoPreset.ts`. Planejamento puro; só `abrirPlantaDaDisciplina` escreve.
 */

export type DisciplinaDoBotao = 'hidrossanitario' | 'eletrico' | 'hvac' | 'incendio';

/** Nome da disciplina no nome da planta (texto de documento, em português como o resto dos nomes de planta). */
export const NOME_NA_PLANTA: Readonly<Record<DisciplinaDoBotao, string>> = {
  hidrossanitario: 'Hidrossanitário',
  eletrico: 'Elétrico',
  hvac: 'HVAC',
  incendio: 'Incêndio',
};

const DOMINIOS_HIDRAULICOS = ['agua_fria', 'agua_quente', 'esgoto', 'ventilacao', 'pluvial', 'gas'] as const;
const DOMINIOS_ELETRICOS = ['eletrica_forca', 'eletrica_dados', 'eletroduto', 'eletrocalha'] as const;

const ocultar = (dominios: readonly string[]): FiltroSistemasVista => Object.fromEntries(dominios.map((d) => [`dominio:${d}`, { oculto: true }]));

/** Filtro de sistemas de cada planta de disciplina (Incêndio fica em `preventivoPreset.ts`). */
export const FILTRO_POR_DISCIPLINA: Readonly<Record<'hidrossanitario' | 'eletrico' | 'hvac', FiltroSistemasVista>> = {
  // Hidrossanitário esconde a rede elétrica; o incêndio (também hidrossanitário) continua.
  hidrossanitario: ocultar(['eletrica_forca', 'eletroduto', 'eletrocalha']),
  // Elétrico esconde os domínios hidráulicos e o de incêndio.
  eletrico: ocultar([...DOMINIOS_HIDRAULICOS, 'incendio']),
  // HVAC esconde tudo o que é hidráulico, de incêndio e elétrico (escolha desta ficha; o dono pode ajustar).
  hvac: ocultar([...DOMINIOS_HIDRAULICOS, 'incendio', ...DOMINIOS_ELETRICOS]),
};

export const nomeDaPlantaDaDisciplina = (nomeDoNivel: string, d: DisciplinaDoBotao): string => (d === 'incendio' ? nomePlantaIncendio(nomeDoNivel) : `${nomeDoNivel} - ${NOME_NA_PLANTA[d]}`);

export interface PlanoDaPlanta {
  plantaId: Id;
  nome: string;
  criada: boolean;
  /** Plantas a criar (vazio quando a planta já existe). */
  novas: PlanView[];
}

/** Planta do nível já criada para o botão (pelo nome e pela disciplina de trabalho dela). */
export function plantaExistente(p: Pick<Project, 'levels' | 'planViews'>, nivelId: Id, d: DisciplinaDoBotao): PlanView | undefined {
  if (d === 'incendio') return acharPlantaIncendio(p, nivelId);
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel) return undefined;
  const nome = nomeDaPlantaDaDisciplina(nivel.name, d);
  return planViewsOf(p).find((v) => v.levelId === nivelId && v.discipline === d && v.name === nome);
}

/** Planejamento puro. Nível inexistente devolve `null`. */
export function planejarPlantaDaDisciplina(p: Pick<Project, 'levels' | 'planViews'>, nivelId: Id, d: DisciplinaDoBotao, novoId?: Id): PlanoDaPlanta | null {
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel) return null;
  if (d === 'incendio') {
    const plano = planejarPresetIncendio(p, nivelId, novoId);
    if (!plano) return null;
    const novas = plano.comandos.flatMap((c) => (c.type === 'addPlanView' ? [c.plan] : []));
    return { plantaId: plano.plantaId, nome: plano.nome, criada: plano.criada, novas };
  }
  const existente = plantaExistente(p, nivelId, d);
  if (existente) return { plantaId: existente.id, nome: existente.name, criada: false, novas: [] };
  const base = planViewForDiscipline(p, nivelId, d, { name: nomeDaPlantaDaDisciplina(nivel.name, d), ...(novoId !== undefined ? { id: novoId } : {}) });
  const plan: PlanView = { ...base, sistemas: structuredClone(FILTRO_POR_DISCIPLINA[d]) as FiltroSistemasVista };
  return { plantaId: plan.id, nome: plan.name, criada: true, novas: [plan] };
}

/** Cria (uma transação) ou reabre a planta da disciplina no pavimento ativo e a ativa. Devolve o que fez, ou `null` sem nível. */
export function abrirPlantaDaDisciplina(d: DisciplinaDoBotao, store: ProjectStore = editor.store): PlanoDaPlanta | null {
  const nivelId = useUi.getState().levelId;
  const plano = planejarPlantaDaDisciplina(store.project, nivelId, d);
  if (!plano) return null;
  if (plano.novas.length > 0) {
    store.transaction('Planta da disciplina', () => {
      for (const plan of plano.novas) store.exec({ type: 'addPlanView', plan }, 'eds_undo_create_plan_view');
    });
  }
  editor.selectLevel(nivelId, 'floor', null, plano.plantaId);
  useUi.setState({ status: { key: plano.criada ? 'm61_planta_criada' : 'm61_planta_aberta', args: { nome: plano.nome } } });
  return plano;
}
