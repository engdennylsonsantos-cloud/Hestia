import type { CondutorNoTrecho, FiacaoDoTrecho } from '@hestia/engine';
import type { Project } from '@hestia/model';
import { numeroMep } from '../orcamentoMep.ts';

/*
 * Texto da fiação para o painel de propriedades do trecho e para a conferência: funções puras que recebem a função de tradução
 * (`t`), para o teste cobrir os sete idiomas sem montar a tela.
 */

export type Tradutor = (chave: string, args?: Record<string, string | number>) => string;

const CHAVE_COR: Record<string, string> = { preto: 'fio_cor_preto', azul: 'fio_cor_azul', verde: 'fio_cor_verde', amarelo: 'fio_cor_amarelo', vermelho: 'fio_cor_vermelho' };

/** Nome da cor traduzido; cor personalizada (#rrggbb) aparece como está. */
export const corDoCondutor = (c: Pick<CondutorNoTrecho, 'corNome'>, t: Tradutor): string => (CHAVE_COR[c.corNome] ? t(CHAVE_COR[c.corNome]!) : c.corNome);

/** Uma linha por condutor: papel, seção em milímetros quadrados, cor e circuito. */
export function linhaDoCondutor(p: Pick<Project, 'circuitosEletricos'>, c: CondutorNoTrecho, t: Tradutor): string {
  return t('fio_linha', {
    papel: t(`fio_papel_${c.papel}`),
    secao: numeroMep(c.secaoMm2, c.secaoMm2 % 1 === 0 ? 0 : 1),
    cor: corDoCondutor(c, t),
    circuito: p.circuitosEletricos?.[c.circuitoId]?.nome ?? c.circuitoId,
  });
}

/** Texto da ocupação do trecho: normal, acima do limite ou sem diâmetro. */
export function textoDaOcupacao(f: FiacaoDoTrecho, t: Tradutor): { texto: string; acima: boolean } {
  const o = f.ocupacao;
  if (o.pct === null) return { texto: t('fio_sem_diametro'), acima: false };
  const args = { pct: numeroMep(o.pct, 1), limite: numeroMep(o.limitePct, 0) };
  return o.excede ? { texto: t('fio_ocupacao_acima', args), acima: true } : { texto: t('fio_ocupacao', args), acima: false };
}
