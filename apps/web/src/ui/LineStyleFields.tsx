import { useMemo, type ReactElement } from 'react';
import { detailLineShowsLength, lineStylesDefault, lineStylesOf, type Id, type LineStyle, type Project } from '@hestia/model';
import { useT } from '../editor/i18n.ts';
import { Lista } from './kit/index.ts';
import { Row } from './fields.tsx';

/** Estilos para mostrar numa lista: os do projeto, ou os embutidos já no idioma da interface enquanto o projeto não os editou. */
export function lineStyleChoices(p: Pick<Project, 'lineStyles'>, lang: Parameters<typeof lineStylesDefault>[0]): readonly LineStyle[] {
  return p.lineStyles?.length ? lineStylesOf(p) : lineStylesDefault(lang);
}

/** Lista só com os estilos de linha (barra de opções da ferramenta). */
export function LineStyleSelect({ p, id, value, onChange }: { p: Pick<Project, 'lineStyles'>; id: string; value: Id; onChange: (id: Id) => void }): ReactElement {
  const { lang } = useT();
  const choices = useMemo(() => lineStyleChoices(p, lang), [p, lang]);
  return <Lista id={id} value={choices.some((s) => s.id === value) ? value : (choices[0]?.id ?? '')} onChange={onChange} opcoes={choices.map((s) => ({ valor: s.id, rotulo: s.name }))} />;
}

export interface LineStyleFieldsProps {
  p: Pick<Project, 'lineStyles'>;
  idPrefix: string;
  styleId: Id;
  /** `undefined` = herdar do estilo. */
  showLength: boolean | undefined;
  onStyle: (id: Id) => void;
  onShowLength: (v: boolean | undefined) => void;
}

/** Lista "Estilo de linha" e "Mostrar comprimento" (herdar/sim/não), iguais no painel de propriedades e na paleta da ferramenta. */
export function LineStyleFields({ p, idPrefix, styleId, showLength, onStyle, onShowLength }: LineStyleFieldsProps): ReactElement {
  const { t, lang } = useT();
  const choices = useMemo(() => lineStyleChoices(p, lang), [p, lang]);
  const current = choices.find((s) => s.id === styleId);
  const inherited = detailLineShowsLength({ showLength: undefined }, current ?? { showLength: false });
  const value = showLength === undefined ? 'inherit' : showLength ? 'yes' : 'no';
  return (
    <>
      <Row label={t('ls_field_style')} htmlFor={`${idPrefix}-style`}>
        <Lista
          id={`${idPrefix}-style`}
          value={current ? styleId : (choices[0]?.id ?? '')}
          onChange={onStyle}
          opcoes={choices.map((s) => ({ valor: s.id, rotulo: s.name }))}
        />
      </Row>
      <Row label={t('ls_show_length')} htmlFor={`${idPrefix}-len`}>
        <Lista
          id={`${idPrefix}-len`}
          value={value}
          onChange={(v) => onShowLength(v === 'inherit' ? undefined : v === 'yes')}
          opcoes={[
            { valor: 'inherit', rotulo: t('ls_len_inherit', { value: inherited ? t('ls_len_yes') : t('ls_len_no') }) },
            { valor: 'yes', rotulo: t('ls_len_yes') },
            { valor: 'no', rotulo: t('ls_len_no') },
          ]}
        />
      </Row>
    </>
  );
}

