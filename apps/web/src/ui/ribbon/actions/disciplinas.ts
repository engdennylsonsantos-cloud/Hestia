import { t } from '../model.ts';
import { editor } from '../../../editor/controller.ts';
import { useI18n } from '../../../editor/i18n.ts';
import { useUi } from '../../../editor/state.ts';
import { abrirPlantaDaDisciplina } from '../plantaDaDisciplina.ts';
import { comandosDoPresetPreventivo } from '@hestia/model';
import type { ActionDef } from './ctx.ts';

/** Plantas por disciplina em 1 clique, o preset de Incêndio (ficha M61) e a disciplina Preventivo como configuração do projeto (0.2.9). */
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
  incendioAdicionarDisciplina: {
    label: t('Adicionar disciplina Preventivo', 'Add Fire Protection discipline'),
    icon: 'mepEquipamento',
    hint: t('Cria a disciplina "Preventivo de incêndio" no projeto e manda para ela as peças de incêndio (extintores, hidrantes, chuveiros, detectores, alarme, emergência e placas). Depois você pode renomear, mudar a cor ou apagar em Configurar disciplinas. A tubulação de incêndio continua na hidráulica.', 'Creates the "Fire protection" discipline in the project and moves the fire protection parts to it (extinguishers, hydrants, sprinklers, detectors, alarm, emergency lighting and signs). You can then rename it, change its color or delete it in Configure disciplines. Fire protection piping stays in plumbing.'),
    disabled: (c) => (comandosDoPresetPreventivo(c.p, useI18n.getState().lang).length === 0 ? t('O projeto já tem a disciplina Preventivo configurada.', 'The project already has the Fire Protection discipline set up.') : false),
    run: () => {
      const lang = useI18n.getState().lang;
      const comandos = comandosDoPresetPreventivo(editor.project, lang);
      if (comandos.length === 0) return;
      editor.store.transaction('Adicionar disciplina Preventivo', () => { for (const c of comandos) editor.store.exec(c, undefined, lang); });
      useUi.setState({ status: { key: 'm61_preventivo_adicionado' } });
    },
  },
} satisfies Record<'plantaHidro' | 'plantaEletrico' | 'plantaHvac' | 'incendioPreparar' | 'incendioAdicionarDisciplina', ActionDef>;
