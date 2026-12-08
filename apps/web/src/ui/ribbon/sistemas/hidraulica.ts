import { act, panel, soon, t, tool, type RibbonPanel } from '../model.ts';

/** Painel Hidráulica e tubulação da aba Sistemas (ficha M01: extraído de `tabsSoon.ts`, mesmo conteúdo). */
export function painelHidraulica(): RibbonPanel {
  return panel('sis-hidraulica', t('Hidráulica e tubulação', 'Plumbing & Piping'),
    tool('tubo', 'large', { label: t('Tubo', 'Pipe'), icon: 'mepTubo' }),
    act('familiasHidro', 'large'),
    act('verificarRede', 'large', t('Verificar rede', 'Check network')),
    act('catalogoMep', 'large'),
    act('quantitativosHidraulicos', 'large'),
    act('navegadorSistemas', 'large'),
    act('etiquetasMep', 'large'),
    act('notasProjeto', 'large'),
    act('pecasDoTipo', 'large'),
    soon(t('Aparelho sanitário', 'Fixture'), 'mepAparelhoSanitario'));
}
