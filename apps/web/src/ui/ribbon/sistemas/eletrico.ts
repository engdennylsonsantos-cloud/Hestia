import { act, panel, split, stack, t, tool, type RibbonPanel } from '../model.ts';

/**
 * Painel Elétrico da aba Sistemas (ficha M01: extraído de `tabsSoon.ts`, mesmo conteúdo).
 * O menu do ponto elétrico guarda só as variantes; tomada, interruptor, quadro, circuitos, ligação e luminária
 * ficam na ferramenta grande e nas pilhas ao lado, no mesmo padrão do painel Construir da aba Arquitetura.
 */
export function painelEletrico(): RibbonPanel {
  return panel('sis-eletrico', t('Elétrico', 'Electrical'),
    tool('eletroduto', 'large', { label: t('Eletroduto', 'Conduit'), icon: 'mepEletroduto' }),
    split(act('pontoTomada', 'large'), [
      act('pontoTomadaDupla', 'small'), act('pontoTomadaEspecifica', 'small'),
      act('pontoInterruptorParalelo', 'small'),
      act('pontoTv', 'small'), act('pontoDados', 'small'), act('pontoTelefone', 'small'), act('pontoSensor', 'small'),
    ], t('Ponto elétrico', 'Electrical point')),
    stack(
      act('pontoQuadro', 'small'),
      act('pontoInterruptor', 'small'),
      act('circuitos', 'small'),
    ),
    stack(
      tool('ligar', 'small', { label: t('Ligar', 'Connect'), icon: 'mepLigar' }),
      act('lightFixture', 'small', t('Luminária', 'Lighting')),
      tool('interruptor', 'small', { label: t('Comando de luz', 'Light switching'), icon: 'mepInterruptor' }),
    ),
    act('familiasEletrico', 'large'),
    act('conferirEletrica', 'large'),
    stack(
      act('quantitativosEletricos', 'small'),
      act('quadroDeCargas', 'small'),
      act('notasProjeto', 'small'),
    ),
    act('tabelasDimensionamento', 'large'),
    act('plantaEletrico', 'large'),
    tool('bandeja', 'large', { label: t('Bandeja', 'Cable Tray'), icon: 'mepBandeja' }));
}
