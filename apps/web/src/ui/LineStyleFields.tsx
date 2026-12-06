import { useMemo, type ReactElement } from 'react';
import { detailLineShowsLength, detailLineStyleId, type DetailLine, lineStylesDefault, lineStylesOf, type Id, type LineStyle, type Project } from '@hestia/model';
import { useT } from '../editor/i18n.ts';
import { useUi } from '../editor/state.ts';
import { Lista } from './kit/index.ts';
import { Group, Row } from './fields.tsx';
import { TypeSelector } from './TypeSelector.tsx';
import { lineTypeOptions } from './typeOptions.ts';

/** Estilos para mostrar numa lista: os do projeto, ou os embutidos já no idioma da interface enquanto o projeto não os editou. */
export function lineStyleChoices(p: Pick<Project, 'lineStyles'>, lang: Parameters<typeof lineStylesDefault>[0]): readonly LineStyle[] {
  return p.lineStyles?.length ? lineStylesOf(p) : lineStylesDefault(lang);
}

/** Lista só com os tipos de linha (barra de opções da ferramenta). */
export function LineStyleSelect({ p, id, value, onChange }: { p: Pick<Project, 'lineStyles'>; id: string; value: Id; onChange: (id: Id) => void }): ReactElement {
  const { lang } = useT();
  const choices = useMemo(() => lineStyleChoices(p, lang), [p, lang]);
  return <Lista id={id} value={choices.some((s) => s.id === value) ? value : (choices[0]?.id ?? '')} onChange={onChange} opcoes={choices.map((s) => ({ valor: s.id, rotulo: s.name }))} />;
}

/**
 * Seletor de tipo da família "Linha de detalhe" (o mesmo da parede, da cota e do texto): miniatura, lista com busca e o
 * botão "Editar tipo", que abre o diálogo da família focado no tipo.
 */
export function LineTypeSelector({ p, triggerId, styleId, onSelect }: { p: Pick<Project, 'lineStyles'>; triggerId: string; styleId: Id; onSelect: (id: Id) => void }): ReactElement {
  const { t, lang } = useT();
  const choices = useMemo(() => lineStyleChoices(p, lang), [p, lang]);
  const family = t('pra_pgrp_detail_line');
  const atual = choices.some((s) => s.id === styleId) ? styleId : (choices[0]?.id ?? styleId);
  return (
    <TypeSelector
      triggerId={triggerId}
      label={t('ls_field_style')}
      categoryLabel={family}
      options={lineTypeOptions(choices, family)}
      selectedId={atual}
      onSelect={onSelect}
      onEdit={() => useUi.setState({ dialog: 'lineStyles', dialogArg: atual })}
    />
  );
}

export interface LineLengthFieldProps {
  p: Pick<Project, 'lineStyles'>;
  id: string;
  styleId: Id;
  /** `undefined` = herdar do tipo. */
  showLength: boolean | undefined;
  onShowLength: (v: boolean | undefined) => void;
}

/** "Mostrar comprimento": herdar do tipo, sim ou não (o ajuste da linha manda sobre o tipo). */
export function LineLengthField({ p, id, styleId, showLength, onShowLength }: LineLengthFieldProps): ReactElement {
  const { t, lang } = useT();
  const choices = useMemo(() => lineStyleChoices(p, lang), [p, lang]);
  const current = choices.find((s) => s.id === styleId);
  const inherited = detailLineShowsLength({ showLength: undefined }, current ?? { showLength: false });
  const value = showLength === undefined ? 'inherit' : showLength ? 'yes' : 'no';
  return (
    <Row label={t('ls_show_length')} htmlFor={id}>
      <Lista
        id={id}
        value={value}
        onChange={(v) => onShowLength(v === 'inherit' ? undefined : v === 'yes')}
        opcoes={[
          { valor: 'inherit', rotulo: t('ls_len_inherit', { value: inherited ? t('ls_len_yes') : t('ls_len_no') }) },
          { valor: 'yes', rotulo: t('ls_len_yes') },
          { valor: 'no', rotulo: t('ls_len_no') },
        ]}
      />
    </Row>
  );
}

/** Painel da linha de detalhe selecionada: seletor de tipo (com "Editar tipo") e o ajuste do rótulo de comprimento. */
export function DetailLineProps({ p, line, onPatch }: { p: Pick<Project, 'lineStyles'>; line: DetailLine; onPatch: (patch: Partial<DetailLine>) => void }): ReactElement {
  const { t } = useT();
  const estilo = detailLineStyleId(line);
  return (
    <>
      <LineTypeSelector p={p} triggerId="prop-linetype" styleId={estilo} onSelect={(id) => onPatch({ styleId: id })} />
      <Group title={t('pra_pgrp_detail_line')}>
        <LineLengthField p={p} id="p-dl-len" styleId={estilo} showLength={line.showLength} onShowLength={(v) => onPatch({ showLength: v })} />
      </Group>
    </>
  );
}
