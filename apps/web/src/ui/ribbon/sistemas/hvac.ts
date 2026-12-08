import { act, panel, soon, t, type RibbonPanel } from '../model.ts';

/** Painel HVAC da aba Sistemas (ficha M01: extraído de `tabsSoon.ts`, mesmo conteúdo). */
export function painelHvac(): RibbonPanel {
  return panel('sis-hvac', t('HVAC', 'HVAC'),
    act('familiasHvac', 'large'),
    act('plantaHvac', 'large'),
    soon(t('Tubo flexível', 'Flex Duct'), 'mepTuboFlexivel'));
}
