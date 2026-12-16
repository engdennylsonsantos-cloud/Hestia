import type { ReactElement } from 'react';
import { detailRegionArea, filledRegionTypeFor, filledRegionTypeId, filledRegionTypesOf, formatQuantity, type DetailRegion, type DetailRegionPosition, type Project } from '@hestia/model';
import { useUi } from '../editor/state.ts';
import { useT } from '../editor/i18n.ts';
import { Group, Row } from './fields.tsx';
import { Botao, Lista } from './kit/index.ts';
import { useUnits } from './useUnits.ts';

/**
 * Propriedades da região preenchida selecionada: tipo (a hachura, o fundo, o contorno e o rótulo moram nele; "Editar tipo…"
 * abre o diálogo da família), posição em relação ao modelo (na frente ou atrás) e área líquida, só leitura, já sem os furos.
 */
export function RegionProps({ p, region, onPatch }: { p: Project; region: DetailRegion; onPatch: (patch: Partial<Omit<DetailRegion, 'id'>>) => void }): ReactElement {
  const { t, lang } = useT();
  const units = useUnits();
  const tipos = filledRegionTypesOf(p, lang);
  const atual = filledRegionTypeFor(p, region);
  const idAtual = tipos.some((x) => x.id === atual.id) ? atual.id : (tipos[0]?.id ?? filledRegionTypeId(region));
  return (
    <Group title={t('pra_pgrp_detail_region')}>
      <Row label={t('pro_region_type')} htmlFor="p-region-type">
        <Lista
          id="p-region-type"
          value={idAtual}
          onChange={(v) => onPatch({ typeId: v, color: undefined, mask: undefined })}
          opcoes={[
            ...tipos.map((x) => ({ valor: x.id, rotulo: x.name })),
            // Região antiga ainda sem tipo gravado: mostra o equivalente legado até o usuário escolher um.
            ...(tipos.some((x) => x.id === atual.id) ? [] : [{ valor: atual.id, rotulo: atual.name }]),
          ]}
        />
        <Botao variante="small" title={t('pro_region_edit_type_title')} onClick={() => useUi.setState({ dialog: 'filledRegionTypes', dialogArg: atual.id })}>
          {t('pro_region_edit_type')}
        </Botao>
      </Row>
      <Row label={t('pro_region_position')} htmlFor="p-region-position">
        <Lista
          id="p-region-position"
          value={region.position ?? 'front'}
          onChange={(v) => onPatch({ position: v === 'back' ? ('back' as DetailRegionPosition) : undefined })}
          opcoes={[{ valor: 'front', rotulo: t('pro_region_front') }, { valor: 'back', rotulo: t('pro_region_back') }]}
        />
      </Row>
      <Row label={t('pro_region_area')} readOnly>
        <span className="val">{formatQuantity(units, 'area', detailRegionArea(region))}</span>
      </Row>
    </Group>
  );
}
