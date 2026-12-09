import type { Command } from './commands.ts';
import { chaveDePecaDaFamilia } from './categoriasDePeca.ts';
import { disciplinaExiste, disciplinasDoProjeto, type ProjectDiscipline } from './disciplineProfile.ts';
import { DEFAULT_DISCIPLINE, isDisciplineId, planViewsOf } from './planView.ts';
import type { Lang } from './i18n.ts';
import type { FiltroSistemasVista } from './mep029Tipos.ts';
import type { PlanView } from './planView.ts';
import { planViewForDiscipline } from './planViewCommands.ts';
import { acharPlantaIncendio, comandosDoPresetPreventivo, nomePlantaIncendio, planejarPresetIncendio, PRESET_PREVENTIVO, temDisciplinaPreventivo } from './preventivoPreset.ts';
import type { Id, Project } from './types.ts';

/*
 * PLANTA DA DISCIPLINA EM 1 CLIQUE (ficha M61, generalizada na 0.2.9). Vale para QUALQUER disciplina do projeto, embutida ou criada no
 * gerenciador: cria, ou reabre se já existe, a planta "<Pavimento> - <Disciplina>" do pavimento com os tons da disciplina (a escolhida
 * normal, as outras em meio-tom, pelos predefinidos de `presetTone`) e o filtro de sistemas. Nenhuma regra aqui conhece uma disciplina
 * pelo nome: o que muda de uma para outra é DADO (a tabela de filtros padrão abaixo e a configuração do projeto). Planejamento puro.
 */

/** Id de disciplina do botão; `incendio` é o botão do preventivo (a disciplina configurada, ou o caminho antigo em projeto sem ela). */
export type DisciplinaDoBotao = string;

/** Botão do preventivo de incêndio. */
export const BOTAO_INCENDIO = 'incendio';

/** Nome das disciplinas embutidas no nome da planta (texto de documento, em português como o resto dos nomes de planta). */
export const NOME_NA_PLANTA: Readonly<Record<string, string>> = {
  estrutura: 'Estrutura',
  hidrossanitario: 'Hidrossanitário',
  eletrico: 'Elétrico',
  hvac: 'HVAC',
};

const DOMINIOS_HIDRAULICOS = ['agua_fria', 'agua_quente', 'esgoto', 'ventilacao', 'pluvial', 'gas'] as const;
const DOMINIOS_ELETRICOS = ['eletrica_forca', 'eletrica_dados', 'eletroduto', 'eletrocalha'] as const;

const ocultar = (dominios: readonly string[]): FiltroSistemasVista => Object.fromEntries(dominios.map((d) => [`dominio:${d}`, { oculto: true }]));

/** Filtro de sistemas padrão das três disciplinas de MEP embutidas (dado de configuração; o preventivo vem de `PRESET_PREVENTIVO`). */
export const FILTRO_POR_DISCIPLINA: Readonly<Record<'hidrossanitario' | 'eletrico' | 'hvac', FiltroSistemasVista>> = {
  // Hidrossanitário esconde a rede elétrica; o incêndio (também hidrossanitário) continua.
  hidrossanitario: ocultar(['eletrica_forca', 'eletroduto', 'eletrocalha']),
  // Elétrico esconde os domínios hidráulicos e o de incêndio.
  eletrico: ocultar([...DOMINIOS_HIDRAULICOS, 'incendio']),
  // HVAC esconde tudo o que é hidráulico, de incêndio e elétrico (escolha desta ficha; o dono pode ajustar).
  hvac: ocultar([...DOMINIOS_HIDRAULICOS, 'incendio', ...DOMINIOS_ELETRICOS]),
};

/** Filtros padrão por id de disciplina: as três de MEP embutidas e o preventivo. Disciplina fora da tabela usa o filtro derivado. */
export const FILTROS_PADRAO_DA_DISCIPLINA: Readonly<Record<string, Readonly<FiltroSistemasVista>>> = {
  ...FILTRO_POR_DISCIPLINA,
  [PRESET_PREVENTIVO.id]: PRESET_PREVENTIVO.filtro,
};

type FonteDoFiltro = Pick<Project, 'componentFamilies'> & Partial<Pick<Project, 'disciplines' | 'categoryDiscipline'>>;

/** Disciplina efetiva de uma família do projeto: o remapeamento por categoria de peça, senão a da família quando declarada, senão a padrão. */
function disciplinaDaFamilia(p: FonteDoFiltro, familyId: string, declarada: unknown): string {
  const chave = chaveDePecaDaFamilia(familyId);
  const remap: unknown = chave === undefined ? undefined : (p.categoryDiscipline as Record<string, unknown> | undefined)?.[chave];
  if (isDisciplineId(remap) && disciplinaExiste(p, remap)) return remap;
  return isDisciplineId(declarada) && disciplinaExiste(p, declarada) ? declarada : DEFAULT_DISCIPLINE;
}

/**
 * Filtro de sistemas DERIVADO da configuração, para a disciplina que não tem filtro padrão: percorre as famílias do projeto, descobre
 * a disciplina efetiva de cada uma e esconde os domínios que só outras disciplinas usam. Domínio compartilhado com a disciplina fica
 * normal. Disciplina sem nenhum domínio (ainda sem peças de rede) devolve filtro vazio: nada é escondido, e o usuário ajusta no painel.
 */
export function filtroDerivadoDaDisciplina(p: FonteDoFiltro, d: string): FiltroSistemasVista {
  const donos = new Map<string, Set<string>>();
  for (const [id, familia] of Object.entries(p.componentFamilies ?? {})) {
    const disciplina = disciplinaDaFamilia(p, id, familia.disciplina);
    for (const l of familia.ligacoes ?? []) {
      const conjunto = donos.get(l.dominio) ?? new Set<string>();
      conjunto.add(disciplina);
      donos.set(l.dominio, conjunto);
    }
  }
  const meus = [...donos.values()].some((c) => c.has(d));
  if (!meus) return {};
  const out: FiltroSistemasVista = {};
  for (const [dominio, conjunto] of donos) if (!conjunto.has(d)) out[`dominio:${dominio}`] = { oculto: true };
  return out;
}

/** Filtro de sistemas da planta da disciplina: o padrão da tabela, ou o derivado da configuração do projeto. Sempre uma cópia. */
export function filtroDaPlantaDaDisciplina(p: FonteDoFiltro, d: string): FiltroSistemasVista {
  const padrao = FILTROS_PADRAO_DA_DISCIPLINA[d];
  return structuredClone(padrao ?? filtroDerivadoDaDisciplina(p, d)) as FiltroSistemasVista;
}

/** Disciplinas que ganham o botão de planta em 1 clique: todas as do projeto, menos a Arquitetura (a planta padrão do nível). */
export function disciplinasComPlanta(p: Pick<Project, 'disciplines'>): ProjectDiscipline[] {
  return disciplinasDoProjeto(p).filter((d) => d.id !== DEFAULT_DISCIPLINE);
}

/** Nome da disciplina no nome da planta: o texto de documento das embutidas, ou o nome que o usuário deu à disciplina. */
export function nomeDaDisciplinaNaPlanta(p: Pick<Project, 'disciplines'> | undefined, d: DisciplinaDoBotao): string {
  const embutida = NOME_NA_PLANTA[d];
  if (embutida !== undefined) return embutida;
  return disciplinasDoProjeto(p ?? {}).find((x) => x.id === d)?.name ?? d;
}

/** Nome da planta da disciplina; sem o projeto (`p`), só as embutidas têm nome próprio. */
export const nomeDaPlantaDaDisciplina = (nomeDoNivel: string, d: DisciplinaDoBotao, p?: Pick<Project, 'disciplines'>): string =>
  (d === BOTAO_INCENDIO && !(p !== undefined && temDisciplinaPreventivo(p)) ? nomePlantaIncendio(nomeDoNivel) : `${nomeDoNivel} - ${nomeDaDisciplinaNaPlanta(p, d === BOTAO_INCENDIO ? PRESET_PREVENTIVO.id : d)}`);

export interface PlanoDaPlanta {
  plantaId: Id;
  nome: string;
  criada: boolean;
  /** Plantas a criar (vazio quando a planta já existe). */
  novas: PlanView[];
  /** Comandos que precisam entrar ANTES das plantas, na mesma transação (ex.: criar a disciplina Preventivo). */
  antes?: Command[];
}

type FontePlanta = Pick<Project, 'levels' | 'planViews'> & Partial<Pick<Project, 'disciplines' | 'categoryDiscipline' | 'componentFamilies'>>;

/** Planta do nível já criada para o botão (pelo nome e pela disciplina de trabalho dela). */
export function plantaExistente(p: FontePlanta, nivelId: Id, d: DisciplinaDoBotao): PlanView | undefined {
  if (d === BOTAO_INCENDIO) return acharPlantaIncendio(p, nivelId);
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel) return undefined;
  const nome = nomeDaPlantaDaDisciplina(nivel.name, d, p);
  return planViewsOf(p).find((v) => v.levelId === nivelId && v.discipline === d && v.name === nome);
}

function planejarGenerica(p: FontePlanta, nivelId: Id, d: string, novoId?: Id): PlanoDaPlanta | null {
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel || !disciplinaExiste(p, d)) return null;
  const existente = plantaExistente(p, nivelId, d);
  if (existente) return { plantaId: existente.id, nome: existente.name, criada: false, novas: [] };
  const base = planViewForDiscipline(p, nivelId, d, { name: nomeDaPlantaDaDisciplina(nivel.name, d, p), ...(novoId !== undefined ? { id: novoId } : {}) });
  const plan: PlanView = { ...base, sistemas: filtroDaPlantaDaDisciplina({ ...p, componentFamilies: p.componentFamilies ?? {} }, d) };
  return { plantaId: plan.id, nome: plan.name, criada: true, novas: [plan] };
}

/**
 * Planejamento puro. Nível ou disciplina inexistente devolve `null`. O botão `incendio` reabre a planta de incêndio que já existe; sem
 * ela, cria a planta da disciplina Preventivo quando o projeto a tem, e (projeto sem a disciplina) a planta do caminho antigo.
 */
export function planejarPlantaDaDisciplina(p: FontePlanta, nivelId: Id, d: DisciplinaDoBotao, novoId?: Id): PlanoDaPlanta | null {
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel) return null;
  if (d === BOTAO_INCENDIO) {
    if (!acharPlantaIncendio(p, nivelId) && temDisciplinaPreventivo(p)) return planejarGenerica(p, nivelId, PRESET_PREVENTIVO.id, novoId);
    const plano = planejarPresetIncendio(p, nivelId, novoId);
    if (!plano) return null;
    const novas = plano.comandos.flatMap((c) => (c.type === 'addPlanView' ? [c.plan] : []));
    return { plantaId: plano.plantaId, nome: plano.nome, criada: plano.criada, novas };
  }
  return planejarGenerica(p, nivelId, d, novoId);
}

/**
 * Planejamento do botão do preventivo no APP: igual a `planejarPlantaDaDisciplina`, mas um projeto sem a disciplina Preventivo (e sem a
 * planta antiga) ganha a configuração (`comandosDoPresetPreventivo`) antes da planta, tudo na mesma transação. `lang` dá o nome da disciplina.
 */
export function planejarPlantaPreventivo(p: FontePlanta, nivelId: Id, lang: Lang = 'pt', novoId?: Id): PlanoDaPlanta | null {
  if (acharPlantaIncendio(p, nivelId) || temDisciplinaPreventivo(p)) return planejarPlantaDaDisciplina(p, nivelId, BOTAO_INCENDIO, novoId);
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel) return null;
  const antes = comandosDoPresetPreventivo(p, lang);
  const disciplines = [...(p.disciplines ?? []), { id: PRESET_PREVENTIVO.id, name: PRESET_PREVENTIVO.nomes[lang] }];
  const depois: FontePlanta = { ...p, disciplines };
  const plano = planejarGenerica(depois, nivelId, PRESET_PREVENTIVO.id, novoId);
  return plano ? { ...plano, antes } : null;
}
