import { MINIATURA_LG } from '../miniaturas.ts';
import type { Familia } from '@hestia/model';
import { ehFamiliaMep, silhuetaMep } from '../miniaturaMep.ts';
import { miniaturaDaFamilia } from './familiaMiniatura.ts';
import { prepararIndiceBusca } from './familiaNovo.ts';

/*
 * Pré-aquecimento da Biblioteca (ficha h-busca): em tempo ocioso, monta o índice de busca e desenha as miniaturas em
 * lotes pequenos, para a primeira abertura não pagar a resolução de centenas de famílias de uma vez. A pintura é a mesma
 * das funções com cache (`miniaturaDaFamilia`/`silhuetaMep`): quando o cartão aparecer, o resultado já está guardado.
 */

/** Miniaturas desenhadas por lote ocioso. Um por vez: uma família pesada (~180 ms) não pode segurar um lote inteiro. */
export const LOTE_PREAQUECIMENTO = 1;

/** Desenha a miniatura de uma família, com o mesmo caminho do cartão (MEP por silhueta, o resto pelas peças). */
export function desenharMiniatura(familia: Familia): void {
  if (ehFamiliaMep(familia)) silhuetaMep(familia, MINIATURA_LG.largura, MINIATURA_LG.altura);
  else miniaturaDaFamilia(familia, MINIATURA_LG.largura, MINIATURA_LG.altura);
}

/**
 * Prepara o índice e desenha as miniaturas em lotes, agendando o próximo lote com `agendar` (ocioso no app, fila nos
 * testes). Cada família entra uma vez; o índice fica pronto de imediato (só normaliza nome/descrição, é barato).
 * Devolve `cancelar`: o lote já agendado ainda roda, mas não desenha nem agenda outro (a Biblioteca aberta pausa o
 * aquecimento para não disputar a thread com a digitação).
 */
export function aquecerBibliotecaEmLotes(
  familias: readonly Familia[],
  agendar: (tarefa: () => void) => void,
  desenhar: (familia: Familia) => void = desenharMiniatura,
  lote = LOTE_PREAQUECIMENTO,
): () => void {
  prepararIndiceBusca(familias);
  const passo = Math.max(1, Math.floor(lote));
  let i = 0;
  let cancelado = false;
  const desenharLote = (): void => {
    if (cancelado) return;
    const fim = Math.min(familias.length, i + passo);
    for (; i < fim; i++) desenhar(familias[i]!);
    if (i < familias.length) agendar(desenharLote);
  };
  if (familias.length > 0) agendar(desenharLote);
  return () => {
    cancelado = true;
  };
}
