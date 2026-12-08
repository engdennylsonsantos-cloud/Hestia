import { t } from '../model.ts';
import { abrirPlantaDaDisciplina } from '../plantaDaDisciplina.ts';
import type { ActionDef } from './ctx.ts';

/** Plantas por disciplina em 1 clique e o preset de Incêndio (ficha M61). */
export const disciplinasActions = {
  plantaHidro: {
    label: t('Planta de Hidrossanitário', 'Plumbing plan'),
    icon: 'mepAguaFria',
    hint: t('Cria (ou reabre) a planta do pavimento com a hidráulica normal, a arquitetura em meio-tom e a elétrica oculta.', 'Creates (or reopens) the level plan with plumbing normal, architecture halftone and electrical hidden.'),
    run: () => { abrirPlantaDaDisciplina('hidrossanitario'); },
  },
  plantaEletrico: {
    label: t('Planta de Elétrico', 'Electrical plan'),
    icon: 'mepEletrico',
    hint: t('Cria (ou reabre) a planta do pavimento com a elétrica normal, a arquitetura em meio-tom e a hidráulica e o incêndio ocultos.', 'Creates (or reopens) the level plan with electrical normal, architecture halftone and plumbing and fire protection hidden.'),
    run: () => { abrirPlantaDaDisciplina('eletrico'); },
  },
  plantaHvac: {
    label: t('Planta de HVAC', 'HVAC plan'),
    icon: 'mepHvac',
    hint: t('Cria (ou reabre) a planta do pavimento com o ar condicionado normal e a arquitetura em meio-tom.', 'Creates (or reopens) the level plan with HVAC normal and architecture halftone.'),
    run: () => { abrirPlantaDaDisciplina('hvac'); },
  },
  incendioPreparar: {
    label: t('Preparar projeto de incêndio', 'Prepare fire protection plan'),
    icon: 'mepEquipamento',
    hint: t('Cria (ou reabre) a planta "<Pavimento> - Incêndio" só com o sistema de incêndio normal. Repetir não duplica nada.', 'Creates (or reopens) the "<Level> - Fire protection" plan with only the fire protection system normal. Repeating does not duplicate anything.'),
    run: () => { abrirPlantaDaDisciplina('incendio'); },
  },
} satisfies Record<'plantaHidro' | 'plantaEletrico' | 'plantaHvac' | 'incendioPreparar', ActionDef>;
