import { panel, t, type RibbonPanel } from '../model.ts';

/**
 * Painel Incêndio da aba Sistemas (ficha M01): nasce vazio e NÃO entra na aba; a ficha M61 o coloca na faixa e as
 * fichas M94 a M98 preenchem os botões.
 */
export function painelIncendio(): RibbonPanel {
  return panel('sis-incendio', t('Incêndio', 'Fire Protection'));
}
