import type { Command, Project } from '@hestia/model';

/*
 * STUB da ficha M10 (troca de peça). A M10 pertence à frente A e ainda não foi entregue nesta base: este arquivo só dá a forma
 * do contrato (`PlanoTrocaPeca`, `reaplicarTipo`) para a M30/M31 compilarem. Recusa sempre, sem mudar nada. Quando a M10 chegar,
 * substituir ESTE arquivo pelo da frente A (mesmos nomes e assinaturas).
 */

export interface PlanoTrocaPeca {
  ok: boolean;
  comandos: readonly Command[];
  alertas: readonly string[];
  recusa?: string;
}

/** Plano da rede inteira trocando cada conexão pela peça que as regras do tipo indicam. STUB: recusa até a M10 entrar. */
export function reaplicarTipo(_p: Project, _tipoId?: string): PlanoTrocaPeca {
  return { ok: false, comandos: [], alertas: [], recusa: 'Troca de peças ainda não disponível (ficha M10 pendente).' };
}
