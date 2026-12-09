import { act, panel, soon, t, tool, type RibbonPanel } from '../model.ts';

/** Painel Elétrico da aba Sistemas (ficha M01: extraído de `tabsSoon.ts`, mesmo conteúdo). */
export function painelEletrico(): RibbonPanel {
  return panel('sis-eletrico', t('Elétrico', 'Electrical'),
    tool('eletroduto', 'large', { label: t('Eletroduto', 'Conduit'), icon: 'mepEletroduto' }),
    tool('ligar', 'large', { label: t('Ligar', 'Connect'), icon: 'mepLigar' }),
    act('familiasEletrico', 'large'),
    act('circuitos', 'large'),
    act('quantitativosEletricos', 'large'),
    act('quadroDeCargas', 'large'),
    act('lightFixture', 'large', t('Luminária', 'Lighting')),
    soon(t('Bandeja', 'Cable Tray'), 'mepBandeja'));
}
