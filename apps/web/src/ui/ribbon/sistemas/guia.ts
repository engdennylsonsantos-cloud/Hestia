import { act, panel, t, type RibbonPanel } from '../model.ts';

/** Painel Guia da aba Sistemas (ficha M62): o botão Próximo passo executa a sugestão atual, ou mostra a barra se ela estava oculta. */
export function painelGuia(): RibbonPanel {
  return panel('sis-guia', t('Guia', 'Guide'), act('proximoPasso', 'large'));
}
