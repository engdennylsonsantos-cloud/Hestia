import type { ReactElement } from 'react';
import { useT } from '../editor/i18n.ts';
import { useUi } from '../editor/state.ts';
import { Alternar, Dica, Secao } from './kit/index.ts';

/** Painel de opções da ferramenta Grade no ambiente (ficha M96), construído só com `./kit`. */
export function GradeAmbienteProperties(): ReactElement {
  const { t } = useT();
  const ligarRede = useUi((s) => Boolean(s.options.gradeLigarRede));
  return (
    <Secao titulo={t('m96_grade_titulo')}>
      <Alternar
        checked={ligarRede}
        onChange={(checked) => useUi.setState((s) => ({ options: { ...s.options, gradeLigarRede: checked } }))}
      >
        {t('m96_grade_ligar_rede')}
      </Alternar>
      <Dica>{t('m96_grade_dica')}</Dica>
    </Secao>
  );
}

