import { act, panel, t, tool, type RibbonPanel } from '../model.ts';

/** Painel Hidráulica e tubulação da aba Sistemas (ficha M01: extraído de `tabsSoon.ts`, mesmo conteúdo). */
export function painelHidraulica(): RibbonPanel {
  return panel('sis-hidraulica', t('Hidráulica e tubulação', 'Plumbing & Piping'),
    tool('tubo', 'large', { label: t('Tubo', 'Pipe'), icon: 'mepTubo' }),
    tool('ligar', 'large', { label: t('Ligar', 'Connect'), icon: 'mepLigar' }),
    tool('pecaLinha', 'large', { label: t('Peça em linha', 'Inline fitting'), icon: 'mepPecaLinha' }),
    act('familiasHidro', 'large'),
    act('verificarRede', 'large', t('Verificar rede', 'Check network')),
    act('catalogoMep', 'large'),
    act('quantitativosHidraulicos', 'large'),
    act('navegadorSistemas', 'large'),
    act('etiquetasMep', 'large'),
    act('notasProjeto', 'large'),
    act('pecasDoTipo', 'large'),
    act('plantaHidro', 'large'),
    act('aparelhoSanitario', 'large'));
}
