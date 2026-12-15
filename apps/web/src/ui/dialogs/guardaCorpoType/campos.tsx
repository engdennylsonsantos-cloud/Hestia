import type { ReactElement } from 'react';
import {
  type ExtensaoGC,
  type ExtremidadeEstiloGC,
  type JustificacaoGC,
  type LayoutSuporteGC,
  type SuportesGC,
} from '@hestia/model';
import { useT } from '../../../editor/i18n.ts';
import { NumField } from '../../fields.tsx';
import { Lista } from '../../kit/index.ts';
import { FamilyCheck, FamilyPair, FamilyRow, FamilySection } from '../familia/index.ts';

/** Campos de uma extremidade do corrimão: apoio (parede, piso, poste), comprimento e a profundidade de degrau extra. */
export function ExtensaoCampos({ titulo, ext, onChange }: { titulo: string; ext: ExtensaoGC; onChange: (e: ExtensaoGC) => void }): ReactElement {
  const { t } = useT();
  return (
    <FamilySection title={titulo} defaultOpen={false}>
      <FamilyRow label={t('gc6c_ext_style')}>
        <Lista value={ext.estilo} onChange={(v) => onChange({ ...ext, estilo: v as ExtremidadeEstiloGC })} opcoes={[
          { valor: 'nenhum', rotulo: t('gc6c_ext_none') },
          { valor: 'parede', rotulo: t('gc6c_ext_wall') },
          { valor: 'piso', rotulo: t('gc6c_ext_floor') },
          { valor: 'poste', rotulo: t('gc6c_ext_post') },
        ]} />
      </FamilyRow>
      <FamilyRow label={t('gc6c_ext_length')}><NumField value={ext.comprimento} quantity="smallLength" min={0} onCommit={(v) => onChange({ ...ext, comprimento: v })} /></FamilyRow>
      <FamilyCheck checked={ext.maisPiso} onChange={(v) => onChange({ ...ext, maisPiso: v })}>{t('gc6c_ext_plus_tread')}</FamilyCheck>
    </FamilySection>
  );
}

/** Campos dos suportes do corrimão: layout, espaçamento ou número, justificação e comprimento do suporte. */
export function SuporteCampos({ suportes, onChange }: { suportes: SuportesGC; onChange: (s: SuportesGC) => void }): ReactElement {
  const { t } = useT();
  const layouts: LayoutSuporteGC[] = ['nenhum', 'distancia-fixa', 'alinhar-postes', 'numero-fixo', 'espacamento-maximo', 'espacamento-minimo'];
  const layoutKey: Record<LayoutSuporteGC, 'gc6c_sl_none' | 'gc6c_sl_fixed_dist' | 'gc6c_sl_align_posts' | 'gc6c_sl_fixed_count' | 'gc6c_sl_max_spacing' | 'gc6c_sl_min_spacing'> = {
    nenhum: 'gc6c_sl_none',
    'distancia-fixa': 'gc6c_sl_fixed_dist',
    'alinhar-postes': 'gc6c_sl_align_posts',
    'numero-fixo': 'gc6c_sl_fixed_count',
    'espacamento-maximo': 'gc6c_sl_max_spacing',
    'espacamento-minimo': 'gc6c_sl_min_spacing',
  };
  const justificacoes: JustificacaoGC[] = ['inicio', 'centro', 'fim', 'distribuir'];
  const justKey: Record<JustificacaoGC, 'gc6c_just_start' | 'gc6c_just_center' | 'gc6c_just_end' | 'gc6c_just_distribute'> = {
    inicio: 'gc6c_just_start',
    centro: 'gc6c_just_center',
    fim: 'gc6c_just_end',
    distribuir: 'gc6c_just_distribute',
  };
  return (
    <FamilySection title={t('gc6c_sup_layout')} defaultOpen={false}>
      <FamilyRow label={t('gc6c_sup_layout')}>
        <Lista value={suportes.layout} onChange={(v) => onChange({ ...suportes, layout: v as LayoutSuporteGC })} opcoes={layouts.map((l) => ({ valor: l, rotulo: t(layoutKey[l]) }))} />
      </FamilyRow>
      <FamilyPair>
        <FamilyRow label={t('gc6c_post_spacing')}><NumField value={suportes.espacamento} quantity="length" min={0} onCommit={(v) => onChange({ ...suportes, espacamento: v })} /></FamilyRow>
        <FamilyRow label={t('gc6c_sup_number')}><NumField value={suportes.numero} min={0} decimals={0} onCommit={(v) => onChange({ ...suportes, numero: Math.round(v) })} /></FamilyRow>
      </FamilyPair>
      <FamilyRow label={t('gc6c_sup_justify')}>
        <Lista value={suportes.justificacao} onChange={(v) => onChange({ ...suportes, justificacao: v as JustificacaoGC })} opcoes={justificacoes.map((j) => ({ valor: j, rotulo: t(justKey[j]) }))} />
      </FamilyRow>
      <FamilyRow label={t('gc6c_sup_length')}><NumField value={suportes.comprimento} quantity="smallLength" min={0} onCommit={(v) => onChange({ ...suportes, comprimento: v })} /></FamilyRow>
    </FamilySection>
  );
}
