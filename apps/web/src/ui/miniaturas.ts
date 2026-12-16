/**
 * Tamanhos únicos das miniaturas do programa. O CSS declara as mesmas medidas em `:root`
 * (`--thumb-sm-*` e `--thumb-lg-*`); estes números geram os SVG na proporção exata do espaço em que aparecem.
 *
 * A pequena fica no botão do seletor de tipo; a grande, nas listas, na paleta de móveis e na galeria de famílias.
 * O cartão do tipo usa uma imagem maior, só para leitura.
 */
export const MINIATURA_SM = { largura: 64, altura: 44 } as const;
export const MINIATURA_LG = { largura: 96, altura: 64 } as const;
export const MINIATURA_CARTAO = { largura: 340, altura: 210 } as const;
