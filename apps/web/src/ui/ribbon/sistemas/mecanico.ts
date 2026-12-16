import { panel, soon, t, tool, type RibbonPanel } from '../model.ts';

/** Painel Mecânico da aba Sistemas (ficha M01: extraído de `tabsSoon.ts`, mesmo conteúdo). */
export function painelMecanico(): RibbonPanel {
  return panel('sis-mecanico', t('Mecânico', 'Mechanical'),
    soon(t('Equipamento', 'Equipment'), 'mepEquipamento'),
    tool('component', 'large', { label: t('Componente', 'Component'), icon: 'component' }));
}
