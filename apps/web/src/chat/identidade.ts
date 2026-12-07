/**
 * Identidade do projeto para o chat: a chave sob a qual as sessões ficam guardadas.
 *
 * Ordem: pasta da biblioteca (projeto salvo) > `projectUid` do projeto (estável ao renomear/salvar noutro lugar) >
 * rascunho. Um projeto novo, sem pasta e sem uid, é um RASCUNHO: a chave é única por abertura (`geracao` sobe a cada
 * carga e `pagina` muda a cada carregamento do app), de modo que dois projetos "Projeto sem título" NUNCA dividem
 * conversa (antes a chave era `projeto:<nome>` e todo projeto novo herdava as conversas do anterior).
 */

export interface FonteDoProjeto {
  /** `editor.pastaNaBiblioteca`. */
  readonly pasta: string | null;
  /** `projectUid` já gravado no projeto, se houver. */
  readonly uid?: string | undefined;
  /** `editor.geracaoDoProjeto`. */
  readonly geracao: number;
}

export interface IdentidadeDoProjeto {
  readonly id: string;
  /** Rascunho: sem pasta nem uid; o id só vale até recarregar o app (o primeiro envio grava um uid para fixá-lo). */
  readonly rascunho: boolean;
}

export function identidadeDoProjeto(fonte: FonteDoProjeto, pagina: string): IdentidadeDoProjeto {
  if (fonte.pasta) return { id: fonte.pasta, rascunho: false };
  if (fonte.uid) return { id: fonte.uid, rascunho: false };
  return { id: `rascunho:${pagina}:${fonte.geracao}`, rascunho: true };
}
