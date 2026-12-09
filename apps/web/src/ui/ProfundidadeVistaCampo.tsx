import type { ReactElement } from 'react';
import { useT } from '../editor/i18n.ts';
import { useUi } from '../editor/state.ts';
import { CampoNumero, LinhaCampo } from './kit/index.ts';

/** Campo de profundidade da vista de corte/elevação (M20), escrito só sobre `./kit`. */
export function ProfundidadeVistaCampo({ compacto = false }: { compacto?: boolean }): ReactElement | null {
  const { t } = useT();
  const emSecao = useUi((s) => s.view === 'section');
  const prof = useUi((s) => s.options.vistaProfundidade ?? 0);
  if (!emSecao) return null;
  const onCommit = (v: number): void => {
    useUi.setState((s) => ({ options: { ...s.options, vistaProfundidade: v } }));
  };
  if (compacto) {
    return (
      <label htmlFor="opt-bar-vista-prof">
        {t('m20_profundidade')}
        <CampoNumero id="opt-bar-vista-prof" quantity="length" value={prof} onCommit={onCommit} />
      </label>
    );
  }
  return (
    <LinhaCampo rotulo={t('m20_profundidade')} id="opt-vista-profundidade" dica={t('m20_profundidade_dica')}>
      <CampoNumero id="opt-vista-profundidade" quantity="length" value={prof} onCommit={onCommit} />
    </LinhaCampo>
  );
}
