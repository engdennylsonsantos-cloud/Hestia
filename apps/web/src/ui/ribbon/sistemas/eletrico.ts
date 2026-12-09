import { act, panel, split, t, tool, type RibbonPanel } from '../model.ts';

/** Painel Elétrico da aba Sistemas (ficha M01: extraído de `tabsSoon.ts`, mesmo conteúdo). */
export function painelEletrico(): RibbonPanel {
  return panel('sis-eletrico', t('Elétrico', 'Electrical'),
    tool('eletroduto', 'large', { label: t('Eletroduto', 'Conduit'), icon: 'mepEletroduto' }),
    split(act('pontoTomada', 'large'), [
      act('pontoTomada', 'small'), act('pontoTomadaDupla', 'small'), act('pontoTomadaEspecifica', 'small'),
      act('pontoInterruptor', 'small'), act('pontoInterruptorParalelo', 'small'),
      act('pontoTv', 'small'), act('pontoDados', 'small'), act('pontoTelefone', 'small'), act('pontoSensor', 'small'), act('pontoQuadro', 'small'),
    ], t('Ponto elétrico', 'Electrical point')),
    tool('ligar', 'large', { label: t('Ligar', 'Connect'), icon: 'mepLigar' }),
    act('familiasEletrico', 'large'),
    act('circuitos', 'large'),
    act('conferirEletrica', 'large'),
    act('quantitativosEletricos', 'large'),
    act('quadroDeCargas', 'large'),
    act('tabelasDimensionamento', 'large'),
    act('notasProjeto', 'large'),
    act('lightFixture', 'large', t('Luminária', 'Lighting')),
    tool('interruptor', 'large', { label: t('Comando de luz', 'Light switching'), icon: 'mepInterruptor' }),
    act('plantaEletrico', 'large'),
    tool('bandeja', 'large', { label: t('Bandeja', 'Cable Tray'), icon: 'mepBandeja' }));
}
