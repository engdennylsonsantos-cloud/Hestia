import { ligacoesDeComando } from '@hestia/engine';
import { coresPorComponente, type Id, type Project } from '@hestia/model';
import type { StrokeOp } from './types.ts';

/*
 * Camada fixa dos comandos de iluminação na planta (ficha M56): a linha tracejada do interruptor até cada luminária que ele
 * acende. Antes ela só aparecia na prévia da ferramenta Interruptor; agora faz parte da geometria da planta, então imprime,
 * exporta e aparece também com outras ferramentas ativas. É informação lógica: não cria eletroduto nem circuito.
 *
 * A visibilidade vem de fora, no conjunto `hidden` que a planta já resolve (Hide in View, tom da disciplina e filtro de
 * sistemas): a linha só existe quando as DUAS pontas estão desenhadas normalmente. Assim ela acompanha a planta elétrica
 * (elétrica normal) e some na planta de outra disciplina (elétrica em meio-tom ou oculta), sem regra por nome de disciplina.
 */

/** Espessura (px de tela) da linha de comando. */
export const LARGURA_LINHA_COMANDO_PX = 1;
/** Tracejado [traço, vão] em pixels: lê-se como comando, sem confundir com eletroduto. */
export const TRACEJADO_LINHA_COMANDO: readonly [number, number] = [4, 2];
const ALFA_LINHA_COMANDO = 0.9;

/**
 * Linhas tracejadas dos comandos do pavimento, na cor do circuito da luminária (ou na cor padrão da planta, quando a
 * luminária não tem circuito). Comando com interruptor ou luminária ocultos não gera linha.
 */
export function linhasDeComandoNaPlanta(p: Project, levelId: Id, hidden: ReadonlySet<Id> | undefined, corPadrao: string): StrokeOp[] {
  const ligacoes = ligacoesDeComando(p, levelId);
  if (ligacoes.length === 0) return [];
  // Uma passada pelos circuitos para a cor de cada luminária (não uma consulta por linha), só quando há comando.
  const cores = coresPorComponente(p);
  const linhas: StrokeOp[] = [];
  for (const ligacao of ligacoes) {
    if (hidden?.has(ligacao.interruptorId) || hidden?.has(ligacao.luminariaId)) continue;
    linhas.push({
      pts: [ligacao.de, ligacao.para],
      closed: false,
      widthPx: LARGURA_LINHA_COMANDO_PX,
      color: cores.get(ligacao.luminariaId) ?? corPadrao,
      alpha: ALFA_LINHA_COMANDO,
      dash: [TRACEJADO_LINHA_COMANDO[0], TRACEJADO_LINHA_COMANDO[1]],
      role: 'comando',
    });
  }
  return linhas;
}
