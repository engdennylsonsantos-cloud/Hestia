import type { ReactElement } from 'react';
import { tiposBriseOf } from '@hestia/model';
import { tipoBriseValido } from '@hestia/tools';
import { useProject } from '../editor/controller.ts';
import { useT } from '../editor/i18n.ts';
import { useUi } from '../editor/state.ts';
import { LinhaCampo, Lista, type OpcaoSeletor } from './kit/index.ts';

/** Barra da ferramenta Brise: escolhe o tipo dos próximos painéis traçados (kit de UI). */
export function BriseOptionsBar(): ReactElement {
  const p = useProject();
  const { t, lang } = useT();
  const options = useUi((s) => s.options);
  const current = tipoBriseValido(p, options.briseTypeId) ?? '';
  const opcoes: OpcaoSeletor[] = Object.values(tiposBriseOf(p, lang)).map((tp) => ({ valor: tp.id, rotulo: tp.name }));
  return (
    <LinhaCampo rotulo={t('brise_type')}>
      <Lista
        id="opt-brisetype"
        ariaLabel={t('brise_type')}
        value={current}
        opcoes={opcoes}
        onChange={(v) => useUi.setState({ options: { ...useUi.getState().options, briseTypeId: v } })}
        ajustar
      />
    </LinhaCampo>
  );
}
