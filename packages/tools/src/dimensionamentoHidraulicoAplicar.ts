import { dimensionamentoHidraulicoDoProjeto, planejarTrocaDeBitola } from '@hestia/engine';
import { ProjectStore } from '@hestia/model';
import type { Comando, PlanoTrocaBitola } from '@hestia/engine';
import type { AmbienteTroca } from './trocaBitolaAplicar.ts';

/*
 * "Aplicar bitola" do dimensionamento hidráulico (frente c-dimens): troca o DN de TODOS os trechos subdimensionados pelo motor
 * de troca de bitola existente (com as reduções e as conexões), numa única transação. Os planos são montados num projeto
 * descartável, um após o outro (a troca de um trecho encurta os tubos vizinhos), e só os comandos resultantes vão para o
 * projeto de verdade — um Ctrl+Z desfaz a aplicação inteira.
 */

export interface ResultadoAplicacaoBitolas {
  /** `true` quando nenhuma troca foi recusada (mesmo que não houvesse nada a trocar). */
  ok: boolean;
  /** Quantos trechos mudaram de DN. */
  alterados: number;
  /** Motivos das recusas (DN fora da linha da família, tubo inexistente), em português. */
  recusas: string[];
  /** Alertas das trocas que passaram (conexões removidas, reduções inseridas). */
  mensagens: string[];
}

/** Roda os comandos de um plano no projeto descartável e os acumula; devolve o motivo da recusa, ou null. */
function ensaiarPlano(rascunho: ProjectStore, plano: PlanoTrocaBitola, comandos: Comando[], mensagens: string[]): string | null {
  if (!plano.ok) return plano.recusa?.motivo ?? 'Troca de bitola recusada.';
  for (const c of plano.comandos) {
    try {
      rascunho.exec(c);
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }
  for (const a of plano.alertas) mensagens.push(a.motivo);
  comandos.push(...plano.comandos);
  return null;
}

/**
 * Aplica a bitola calculada aos trechos subdimensionados. Não muda nada quando não há trecho a trocar ou quando todos os planos
 * são recusados. Os comandos de todas as trocas rodam numa única transação (`Aplicar bitola dos trechos hidráulicos`).
 */
export function aplicarBitolasHidraulicas(env: AmbienteTroca): ResultadoAplicacaoBitolas {
  const resultado = dimensionamentoHidraulicoDoProjeto(env.project());
  const alvos = resultado.linhas.filter((l) => l.subdimensionado && l.dnCalculado !== null && l.dnAtual !== null);
  if (alvos.length === 0) return { ok: true, alterados: 0, recusas: [], mensagens: [] };

  const rascunho = new ProjectStore(env.project());
  const comandos: Comando[] = [];
  const recusas: string[] = [];
  const mensagens: string[] = [];
  let alterados = 0;
  for (const alvo of alvos) {
    const plano = planejarTrocaDeBitola(rascunho.project, alvo.tuboId, alvo.dnCalculado as number);
    const antes = comandos.length;
    const recusa = ensaiarPlano(rascunho, plano, comandos, mensagens);
    if (recusa !== null) {
      recusas.push(recusa);
      continue;
    }
    if (comandos.length > antes) alterados += 1;
  }
  if (comandos.length > 0) {
    env.transaction('Aplicar bitola dos trechos hidráulicos', () => {
      for (const c of comandos) env.exec(c);
    });
  }
  return { ok: recusas.length === 0, alterados, recusas, mensagens };
}
