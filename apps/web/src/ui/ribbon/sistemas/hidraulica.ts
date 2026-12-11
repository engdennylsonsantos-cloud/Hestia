import { act, panel, stack, t, tool, type RibbonPanel } from '../model.ts';

/**
 * Painel Hidráulica e tubulação da aba Sistemas (ficha M01: extraído de `tabsSoon.ts`, mesmo conteúdo).
 * O grupo de uso diário (traçar e ligar) fica na ferramenta grande e na pilha ao lado; quantitativos e navegador
 * seguem visíveis como botões grandes, sem menu "Mais".
 */
export function painelHidraulica(): RibbonPanel {
  return panel('sis-hidraulica', t('Hidráulica e tubulação', 'Plumbing & Piping'),
    tool('tubo', 'large', { label: t('Tubo', 'Pipe'), icon: 'mepTubo' }),
    stack(
      tool('ligar', 'small', { label: t('Ligar', 'Connect'), icon: 'mepLigar' }),
      act('ligarTodasPortas', 'small'),
      tool('pecaLinha', 'small', { label: t('Peça em linha', 'Inline fitting'), icon: 'mepPecaLinha' }),
    ),
    // Auditoria P2-2: a ação central da hidráulica ganha botão grande com rótulo (antes era um ícone pequeno sem legenda).
    act('aparelhoSanitario', 'large'),
    act('familiasHidro', 'large'),
    stack(
      act('verificarRede', 'small', t('Verificar rede', 'Check network')),
      act('pecasDoTipo', 'small'),
      act('notasProjeto', 'small'),
    ),
    act('catalogoMep', 'large'),
    act('quantitativosHidraulicos', 'large'),
    act('navegadorSistemas', 'large'),
    act('etiquetasMep', 'large'),
    act('plantaHidro', 'large'));
}
