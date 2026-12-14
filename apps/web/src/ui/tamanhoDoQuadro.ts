export interface TamanhoPx {
  w: number;
  h: number;
}

/** Variação (px, em cada eixo) abaixo da qual o tamanho da área de desenho não vale um novo buffer da GPU. */
export const TOLERANCIA_DE_QUADRO_PX = 2;

/**
 * Tamanho do quadro da GPU depois de uma medição do elemento. A barra de opções muda de altura em 1 px conforme a ferramenta
 * (32 → 33 px), o que refazia o buffer da GPU (`setSize` realoca memória e custava ~200 ms) a cada troca de ferramenta. Variação
 * de até 2 px nos dois eixos mantém o tamanho atual (mesma referência: o React não re-renderiza); acima disso, ou sem tamanho
 * anterior, vale o novo. A comparação é sempre com o último tamanho APLICADO, então várias variações pequenas não se acumulam.
 */
export function tamanhoDoQuadro(atual: TamanhoPx, novo: TamanhoPx, tolerancia = TOLERANCIA_DE_QUADRO_PX): TamanhoPx {
  if (atual.w <= 0 || atual.h <= 0) return novo;
  if (Math.abs(novo.w - atual.w) <= tolerancia && Math.abs(novo.h - atual.h) <= tolerancia) return atual;
  return novo;
}
