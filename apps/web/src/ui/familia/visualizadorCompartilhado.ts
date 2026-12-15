import { VisualizadorFamilia } from '@hestia/render';
import { texturas3d } from '../../editor/texturas3d.ts';
import { criarRecursoCompartilhado, type RecursoCompartilhado } from '../dialogs/materials/recursoCompartilhado.ts';

/*
 * Visualizador 3D do Criador de componentes compartilhado por referência, com retenção (mesmo padrão do renderer da janela
 * de Materiais): abrir e fechar o criador reaproveita o canvas, o contexto WebGL e os shaders já compilados em vez de
 * recriar o `VisualizadorFamilia` inteiro a cada abertura. O canvas é retirado do documento ao soltar a última referência
 * e devolvido na próxima abertura; só é destruído depois do tempo de retenção sem uso.
 */

export interface VisualizadorObtido {
  canvas: HTMLCanvasElement;
  visualizador: VisualizadorFamilia;
}

export const RETENCAO_VISUALIZADOR_MS = 120_000;

/** Serviço com fábrica/descartador injetáveis para testar a contagem de criações sem WebGL. */
export function criarServicoVisualizadorCompartilhado(
  criar: () => VisualizadorObtido,
  descartar: (valor: VisualizadorObtido) => void,
  retencaoMs = RETENCAO_VISUALIZADOR_MS,
): RecursoCompartilhado<VisualizadorObtido> {
  return criarRecursoCompartilhado(criar, descartar, retencaoMs);
}

function criarVisualizador(): VisualizadorObtido {
  const canvas = document.createElement('canvas');
  canvas.className = 'fam3d-canvas';
  canvas.setAttribute('aria-label', 'Família, vista 3D');
  const visualizador = new VisualizadorFamilia(canvas, { materiais: {}, materiaisVisuais: {}, texturas: texturas3d, fitas: {} });
  return { canvas, visualizador };
}

function descartarVisualizador({ canvas, visualizador }: VisualizadorObtido): void {
  visualizador.destruir();
  canvas.remove();
}

const servico = criarServicoVisualizadorCompartilhado(criarVisualizador, descartarVisualizador);

/** Obtém (ou cria/reaquece) o visualizador do Criador de componentes; cada chamada conta uma referência. */
export function obterVisualizadorFamilia(): VisualizadorObtido {
  return servico.obter();
}

/** Solta uma referência; a última agenda o descarte para depois da retenção. */
export function liberarVisualizadorFamilia(): void {
  servico.liberar();
}
