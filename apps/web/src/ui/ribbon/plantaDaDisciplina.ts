import { acharPlantaIncendio, BOTAO_INCENDIO, PRESET_PREVENTIVO, planejarPlantaDaDisciplina, planejarPlantaPreventivo, type DisciplinaDoBotao, type Id, type PlanoDaPlanta, type Project, type ProjectStore } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { useI18n } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';

/*
 * Planta da disciplina em 1 clique (ficha M61, generalizada na 0.2.9): vale para QUALQUER disciplina do projeto, embutida ou criada no
 * gerenciador de disciplinas. O planejamento (nome, filtro de sistemas, tons) é do modelo (`plantaDisciplina.ts`); aqui só se grava:
 * cria, ou reabre se já existe, a planta "<Pavimento> - <Disciplina>" do pavimento ativo e a ativa. O botão do preventivo de incêndio
 * (`incendio`) também cria a disciplina Preventivo (configuração do projeto) quando o projeto ainda não a tem.
 */

export {
  BOTAO_INCENDIO,
  FILTRO_POR_DISCIPLINA,
  NOME_NA_PLANTA,
  disciplinasComPlanta,
  nomeDaPlantaDaDisciplina,
  planejarPlantaDaDisciplina,
  plantaExistente,
  type DisciplinaDoBotao,
  type PlanoDaPlanta,
} from '@hestia/model';

/**
 * Cria (uma transação) ou reabre a planta da disciplina no pavimento ativo e a ativa. Devolve o que fez, ou `null` sem nível (ou com
 * disciplina que o projeto não tem).
 */
export function abrirPlantaDaDisciplina(d: DisciplinaDoBotao, store: ProjectStore = editor.store, nivelId: Id = useUi.getState().levelId): PlanoDaPlanta | null {
  const lang = useI18n.getState().lang;
  const plano = d === BOTAO_INCENDIO ? planejarPlantaPreventivo(store.project, nivelId, lang) : planejarPlantaDaDisciplina(store.project, nivelId, d);
  if (!plano) return null;
  const antes = plano.antes ?? [];
  if (antes.length > 0 || plano.novas.length > 0) {
    store.transaction('Planta da disciplina', () => {
      for (const c of antes) store.exec(c, undefined, lang);
      for (const plan of plano.novas) store.exec({ type: 'addPlanView', plan }, 'eds_undo_create_plan_view', lang);
    });
  }
  editor.selectLevel(nivelId, 'floor', null, plano.plantaId);
  useUi.setState({ status: { key: plano.criada ? 'm61_planta_criada' : 'm61_planta_aberta', args: { nome: plano.nome } } });
  return plano;
}

/**
 * A vista ativa é a planta de incêndio/Preventivo do pavimento? A cobertura de extintores/hidrantes só é pintada nela
 * (auditoria P2-7): nas plantas de Arquitetura, Hidrossanitário e Elétrico a pintura não aparece. A planta padrão do
 * nível também vale quando a disciplina dela é a do Preventivo; qualquer outra planta de disciplina não vale.
 */
export function plantaDeIncendioAtiva(
  p: Pick<Project, 'levels' | 'planViews' | 'disciplines'>,
  s: { view: string; planKind?: string | null; levelId: Id; planViewId?: Id | null },
): boolean {
  if (s.view !== 'plan' || (s.planKind ?? 'floor') !== 'floor') return false;
  const incendio = acharPlantaIncendio(p, s.levelId);
  if (s.planViewId) return incendio?.id === s.planViewId;
  const nivel = p.levels.find((l) => l.id === s.levelId);
  return nivel?.discipline === PRESET_PREVENTIVO.id;
}
