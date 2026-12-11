/*
 * Janela de uma grade virtual (ficha h-busca): só os cartões que cabem na área visível (mais uma folga de linhas) são
 * montados. A primeira abertura da Biblioteca deixou de resolver a miniatura das centenas de famílias de uma vez; a
 * rolagem troca a janela sem refazer a lista inteira. Nada aqui toca no DOM: as medidas vêm do contêiner.
 */

/** Altura fixa de cada cartão, em px (SVG de 64 + nome de uma linha + margem). */
export const ALTURA_CARTAO = 96;
/** Espaço entre cartões (o mesmo `gap` do CSS). */
export const ESPACO_CARTAO = 6;
/** Largura mínima de um cartão (o mesmo `minmax(118px, 1fr)` do CSS). */
export const LARGURA_MINIMA_CARTAO = 118;
/** Linhas extras renderizadas antes e depois da área visível, para a rolagem não piscar. */
export const FOLGA_LINHAS = 2;

/** Colunas que cabem numa largura, com a largura mínima e o espaço entre cartões. */
export function colunasDaGrade(largura: number, larguraMinima = LARGURA_MINIMA_CARTAO, espaco = ESPACO_CARTAO): number {
  if (!Number.isFinite(largura) || largura <= 0) return 1;
  return Math.max(1, Math.floor((largura + espaco) / (larguraMinima + espaco)));
}

/** Largura de cada coluna, descontados os espaços entre elas. */
export function larguraDaColuna(largura: number, colunas: number, espaco = ESPACO_CARTAO): number {
  if (colunas <= 0) return 0;
  return Math.max(0, (largura - espaco * (colunas - 1)) / colunas);
}

export interface MedidasGrade {
  /** Largura do contêiner visível (px). */
  largura: number;
  /** Altura do contêiner visível (px). */
  altura: number;
  /** Rolagem vertical atual (px). */
  rolagem: number;
  /** Colunas calculadas por `colunasDaGrade`. */
  colunas: number;
  /** Altura de cada cartão (px). */
  alturaLinha: number;
  /** Espaço entre cartões (px). */
  espaco: number;
  /** Linhas extras antes e depois da área visível (padrão `FOLGA_LINHAS`). */
  folga?: number;
}

export interface JanelaGrade {
  /** Índice do primeiro item a montar. */
  inicio: number;
  /** Índice (exclusivo) do último item a montar. */
  fim: number;
  /** Deslocamento vertical da primeira linha montada (px). */
  topo: number;
  /** Altura total da grade (espaçador da rolagem), em px. */
  alturaTotal: number;
  /** Colunas efetivas (pelo menos 1). */
  colunas: number;
  /** Largura de cada cartão, em px. */
  larguraColuna: number;
}

const vazio = (colunas: number, larguraColuna: number): JanelaGrade => ({ inicio: 0, fim: 0, topo: 0, alturaTotal: 0, colunas, larguraColuna });

/**
 * Janela de itens a montar para a rolagem atual. A primeira e a última linha visíveis entram com `folga` linhas de
 * sobra; os índices são limitados ao total. Uma grade sem itens devolve a janela vazia.
 */
export function calcularJanelaGrade(total: number, medidas: MedidasGrade): JanelaGrade {
  const colunas = Math.max(1, Math.floor(medidas.colunas));
  const larguraColuna = larguraDaColuna(medidas.largura, colunas, medidas.espaco);
  const itens = Math.max(0, Math.floor(total));
  const linhas = Math.ceil(itens / colunas);
  if (itens === 0 || linhas === 0) return vazio(colunas, larguraColuna);

  const passo = Math.max(1, medidas.alturaLinha + medidas.espaco);
  const alturaTotal = linhas * medidas.alturaLinha + (linhas - 1) * medidas.espaco;
  const folga = Math.max(0, Math.floor(medidas.folga ?? FOLGA_LINHAS));
  const rolagem = Math.max(0, Number.isFinite(medidas.rolagem) ? medidas.rolagem : 0);
  const altura = Math.max(0, Number.isFinite(medidas.altura) ? medidas.altura : 0);

  const primeira = Math.max(0, Math.min(linhas - 1, Math.floor(rolagem / passo) - folga));
  const ultima = Math.min(linhas, Math.ceil((rolagem + altura) / passo) + folga + 1);
  return {
    inicio: primeira * colunas,
    fim: Math.min(itens, ultima * colunas),
    topo: primeira * passo,
    alturaTotal,
    colunas,
    larguraColuna,
  };
}

/** Posição absoluta de um item da grade (o índice é o da lista inteira, não o da janela). */
export function posicaoDoItem(indice: number, janela: JanelaGrade, alturaLinha: number, espaco: number): { topo: number; esquerda: number; largura: number; altura: number } {
  const linha = Math.floor(indice / janela.colunas);
  const coluna = indice % janela.colunas;
  return {
    topo: linha * (alturaLinha + espaco),
    esquerda: coluna * (janela.larguraColuna + espaco),
    largura: janela.larguraColuna,
    altura: alturaLinha,
  };
}
