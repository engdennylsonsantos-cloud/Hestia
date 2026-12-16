import { panel, plantasDisciplina, t, type RibbonPanel } from '../model.ts';

/**
 * Painel Plantas da aba Sistemas (0.2.9): um só botão, com o menu GERADO das disciplinas do projeto. As embutidas e as criadas no
 * gerenciador de disciplinas ganham a mesma planta em 1 clique (com as demais esmaecidas e o filtro de sistemas); nenhuma está na lista à mão.
 */
export function painelPlantasDisciplina(): RibbonPanel {
  return panel('sis-plantas', t('Plantas', 'Plans'), plantasDisciplina('large'));
}
