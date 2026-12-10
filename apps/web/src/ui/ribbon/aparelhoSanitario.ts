import { familiaDaBiblioteca, notaDe, type Component, type Familia, type Project, type ProjectStore } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { iniciarInsercaoBloco, useInsercaoBloco } from '../viewport/inserirBloco.ts';

/*
 * Botão **Aparelho sanitário** (`Sistemas ▸ Hidráulica ▸ Aparelho sanitário`, ficha M44): uma paleta curta de aparelhos e equipamentos
 * hidráulicos. A colocação é a MESMA da Biblioteca (`iniciarInsercaoBloco`: prévia ao vivo, R gira, Esc cancela); este arquivo só escolhe
 * a família e grava nela as alturas de instalação das notas de projeto. Pura onde dá: a paleta, a tabela de alturas e o cálculo.
 */

/** Grupo da paleta: chave de texto do grupo e as famílias da Biblioteca, na ordem em que aparecem. */
export interface GrupoDaPaleta {
  id: 'banho' | 'cozinha' | 'reservatorio' | 'equipamentos';
  rotulo: 'm44_grupo_banho' | 'm44_grupo_cozinha' | 'm44_grupo_reservatorio' | 'm44_grupo_equipamentos';
  familias: readonly string[];
}

export const PALETA_APARELHOS: readonly GrupoDaPaleta[] = [
  { id: 'banho', rotulo: 'm44_grupo_banho', familias: ['fam_vaso_sanitario', 'fam_lavatorio', 'fam_chuveiro_eletrico', 'fam_chuveiro_misturador'] },
  { id: 'cozinha', rotulo: 'm44_grupo_cozinha', familias: ['fam_pia_cozinha', 'fam_tanque_lavar', 'fam_maquina_lavar_roupa', 'fam_torneira_jardim'] },
  { id: 'reservatorio', rotulo: 'm44_grupo_reservatorio', familias: ['fam_caixa_dagua', 'fam_prumada_af', 'fam_prumada_aq', 'fam_prumada_esgoto', 'fam_prumada_vent', 'fam_prumada_pluvial', 'fam_prumada_gas', 'fam_prumada_inc'] },
  { id: 'equipamentos', rotulo: 'm44_grupo_equipamentos', familias: ['fam_bomba_centrifuga', 'fam_hidrometro', 'fam_aquecedor_gas_passagem'] },
];

/** Todos os ids da paleta, na ordem dos grupos. */
export const IDS_DA_PALETA: readonly string[] = PALETA_APARELHOS.flatMap((g) => g.familias);

/**
 * Altura de instalação por família: parâmetro da família -> chave da nota de projeto (mm). Só grava o parâmetro que a família tem.
 * CONFERIR: valor típico de mercado, nota editável em "Notas de projeto" (a nota nova vale só para os aparelhos colocados depois).
 */
export const ALTURAS_POR_FAMILIA: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  fam_pia_cozinha: { hAF: 'altura.aguaPia', hAQ: 'altura.aguaPia', hEsg: 'altura.esgotoPia' },
  fam_lavatorio: { hAF: 'altura.aguaLavatorio', hAQ: 'altura.aguaLavatorio', hEsg: 'altura.esgotoLavatorio' },
  fam_tanque_lavar: { hAF: 'altura.aguaTanque', hAQ: 'altura.aguaTanque', hEsg: 'altura.esgotoTanque' },
  fam_maquina_lavar_roupa: { hAF: 'altura.aguaMaquina', hEsg: 'altura.esgotoMaquina' },
  fam_chuveiro_eletrico: { hInst: 'altura.aguaChuveiro' },
  fam_chuveiro_misturador: { hInst: 'altura.aguaChuveiro' },
  fam_torneira_jardim: { hInst: 'altura.torneiraJardim' },
};

/** Valores de instância (mm) que as notas dão ao aparelho `familia`: só os parâmetros que a família tem e cuja nota é número. */
export function alturasDoAparelho(p: Pick<Project, 'notasProjeto'>, familia: Pick<Familia, 'id' | 'parametros'>): Record<string, number> {
  const tabela = ALTURAS_POR_FAMILIA[familia.id];
  const valores: Record<string, number> = {};
  if (!tabela) return valores;
  for (const [parametro, chave] of Object.entries(tabela)) {
    if (!familia.parametros.some((q) => q.id === parametro)) continue;
    const mm = notaDe(p, chave);
    if (Number.isFinite(mm)) valores[parametro] = mm;
  }
  return valores;
}

/** Último aparelho colocado: o botão da paleta o repete com 1 clique. Só da sessão. */
let ultimo: string | null = null;
export const ultimoAparelho = (): string | null => ultimo;
/** Só para teste: esquece o último aparelho. */
export const esquecerUltimoAparelho = (): void => { ultimo = null; };

/**
 * A disciplina da vista deixa colocar aparelho hidráulico? (sem disciplina, qualquer uma). O primeiro parâmetro fica só para chamadores
 * antigos: a disciplina pessoal de sessão foi revogada (decisão 0063) e é ignorada.
 */
export const DISCIPLINA_HIDRAULICA = 'hidrossanitario';
export function aparelhoLiberadoNaDisciplina(minhaDisciplina: string | null, disciplinaDaVista: string | null | undefined): boolean {
  void minhaDisciplina;
  const atual = disciplinaDaVista ?? null;
  return atual === null || atual === DISCIPLINA_HIDRAULICA;
}

/**
 * Entra na inserção ao vivo do aparelho `familiaId` já com as alturas das notas gravadas no rascunho (valem para ESTA instância; a nota
 * alterada depois não mexe no que já foi colocado). `false` se a família não existe ou a inserção não pôde começar.
 */
export function iniciarInsercaoDeAparelho(familiaId: string, store: ProjectStore = editor.store): boolean {
  const familia = store.project.componentFamilies?.[familiaId] ?? familiaDaBiblioteca(familiaId);
  if (!familia) {
    useUi.setState({ status: { key: 'mov_familia_nao_encontrada', args: { id: familiaId } } });
    return false;
  }
  if (!iniciarInsercaoBloco(familia.id, 'clique', store)) return false;
  const alturas = alturasDoAparelho(store.project, familia);
  const ativo = useInsercaoBloco.getState().ativo;
  if (ativo && Object.keys(alturas).length > 0) {
    const rascunho: Component = { ...ativo.rascunho, values: { ...(ativo.rascunho.values ?? {}), ...alturas } };
    useInsercaoBloco.setState({ ativo: { ...ativo, rascunho } });
  }
  ultimo = familia.id;
  return true;
}
