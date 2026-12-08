import { act, panel, t, type RibbonPanel } from '../model.ts';

/**
 * Painel Incêndio da aba Sistemas (ficha M01 abriu o arquivo; M61 o coloca na aba; M94 a M98 acrescentam os botões ao FIM da
 * lista, um bloco por ficha). Incêndio NÃO é disciplina: o painel só reúne as famílias de incêndio e a planta preparada.
 */
export function painelIncendio(): RibbonPanel {
  return panel('sis-incendio', t('Incêndio', 'Fire Protection'),
    // M61
    act('incendioPreparar', 'large'),
  );
}
