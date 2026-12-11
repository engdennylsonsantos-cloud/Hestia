import type { ReactElement } from 'react';
import { filledRegionTypesOf, type Id, type Project } from '@hestia/model';
import { useT } from '../editor/i18n.ts';
import { Lista } from './kit/index.ts';

/**
 * Lista dos tipos de região preenchida na barra de opções. A última escolha fica em `ToolOptions.regionTypeId`; sem
 * escolha, mostra o primeiro tipo do projeto (o mesmo que a ferramenta usa ao desenhar).
 */
export function RegionTypeSelect({ p, id, value, onChange }: { p: Project; id: string; value: Id | undefined; onChange: (id: Id) => void }): ReactElement {
  const { t, lang } = useT();
  const tipos = filledRegionTypesOf(p, lang);
  return (
    <Lista
      id={id}
      value={value ?? tipos[0]?.id ?? ''}
      ariaLabel={t('pro_region_type')}
      opcoes={tipos.map((x) => ({ valor: x.id, rotulo: x.name }))}
      onChange={onChange}
    />
  );
}
