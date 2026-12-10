import { listarProximosPassos, type PassoSugerido } from '@hestia/engine';
import { acharPlantaIncendio, type Project } from '@hestia/model';
import { create } from 'zustand';
import { editor } from '../../editor/controller.ts';
import { useUi, type DialogKind } from '../../editor/state.ts';
import { ACTIONS } from '../ribbon/actions/index.ts';
import type { ActionId } from '../ribbon/model.ts';
import { abrirPainelPreventivo, type EscopoPreventivo } from '../preventivo/preventivoStore.ts';
import type { ToolId } from '@hestia/tools';

/*
 * Barra "Próximo passo" (ficha M62): preferência de mostrar o guia, a disciplina de trabalho e a execução de um passo. O cálculo é do
 * motor (`listarProximosPassos`); aqui só se liga a interface. Nada aqui grava no projeto além de "Ignorar" (uma transação).
 */

const CHAVE_PREFERENCIA = 'hestia.guia.oculto';
/** Atraso (ms) do recálculo depois de mudar o projeto. */
export const ATRASO_PROXIMO_PASSO_MS = 500;

/** Diálogos que um passo pode abrir. Outro alvo de painel é tratado como "ainda sem painel". */
const DIALOGOS_DO_GUIA: readonly string[] = ['redeDiagnostico', 'circuitos', 'quadroDeCargas'];
const ESCOPOS: readonly string[] = ['extintores', 'hidrantes', 'sprinklers', 'alarme', 'rotaFuga'];

function lerOculto(): boolean {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(CHAVE_PREFERENCIA) === '1'; } catch { return false; }
}

/** Preferência "Ocultar guia": guardada no navegador, fora do projeto. */
export const useGuia = create<{ oculto: boolean }>(() => ({ oculto: lerOculto() }));

export function definirGuiaOculto(oculto: boolean): void {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(CHAVE_PREFERENCIA, oculto ? '1' : '0'); } catch { /* sem armazenamento: vale só na sessão */ }
  useGuia.setState({ oculto });
}

/**
 * Disciplina de trabalho para as regras: `incendio` quando a planta ativa é a de incêndio; a da planta de disciplina aberta; senão a
 * disciplina da vista (decisão 0063; a planta padrão usa `Level.discipline`, ausente = arquitetura). O campo `minhaDisciplina` fica só para
 * chamadores antigos e é ignorado.
 */
export function disciplinaDeTrabalho(p: Project, s: { planViewId?: string | null; levelId: string; minhaDisciplina?: string | null }): string {
  const planta = s.planViewId ? (p.planViews ?? []).find((v) => v.id === s.planViewId) : undefined;
  if (planta && acharPlantaIncendio(p, s.levelId)?.id === planta.id) return 'incendio';
  return planta?.discipline ?? p.levels.find((l) => l.id === s.levelId)?.discipline ?? 'arquitetura';
}

/** Passos do estado atual do editor. */
export function passosAtuais(): PassoSugerido[] {
  const s = useUi.getState();
  const p = editor.project;
  return listarProximosPassos(p, { disciplina: disciplinaDeTrabalho(p, s), nivelId: s.levelId });
}

/** Executa a ação do passo: abre a ferramenta, roda o botão da faixa ou abre o painel. Alvo desconhecido só avisa. */
export function executarPasso(passo: PassoSugerido): void {
  const { tipo, alvo } = passo.acao;
  if (tipo === 'ferramenta') {
    editor.setTool(alvo as ToolId);
    return;
  }
  if (tipo === 'botao') {
    const acao = ACTIONS[alvo as ActionId] as (typeof ACTIONS)[ActionId] | undefined;
    if (acao) acao.run();
    else useUi.setState({ status: { key: 'm62_sem_acao' } });
    return;
  }
  if (alvo.startsWith('preventivo:') && ESCOPOS.includes(alvo.slice('preventivo:'.length))) {
    abrirPainelPreventivo(alvo.slice('preventivo:'.length) as EscopoPreventivo);
    return;
  }
  if (DIALOGOS_DO_GUIA.includes(alvo)) {
    useUi.setState({ dialog: alvo as DialogKind, dialogArg: null });
    return;
  }
  useUi.setState({ status: { key: 'm62_sem_acao' } });
}

/** "Ignorar": guarda a chave no projeto (`proximoPassoIgnorados`), e a próxima sugestão aparece. Um passo de desfazer. */
export function ignorarPasso(chave: string): void {
  editor.store.exec({ type: 'setProximoPassoIgnorado', chave, ignorar: true });
}

/** Botão Próximo passo da faixa: com o guia oculto, mostra a barra; senão, executa a sugestão atual. */
export function executarProximoPasso(): void {
  if (useGuia.getState().oculto) { definirGuiaOculto(false); return; }
  const passo = passosAtuais()[0];
  if (passo) executarPasso(passo);
  else useUi.setState({ status: { key: 'm62_nada_a_sugerir' } });
}
