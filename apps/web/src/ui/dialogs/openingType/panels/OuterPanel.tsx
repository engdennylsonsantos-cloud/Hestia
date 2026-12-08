import type { ReactElement } from 'react';
import {
  PACOTE_PEDRAS_MATERIAIS,
  openingSillBoard,
  type OpeningStoneDepthMode,
  type OpeningThresholdAutoRule,
} from '@hestia/model';
import { combinerOrSame, opcoesPedra } from './pedraOpcoes.ts';
import { useT } from '../../../../editor/i18n.ts';
import { Alternar, CampoNumero, LinhaCampo, Lista } from '../../../kit/index.ts';
import { alternarAcabamento } from '../../openingTypeForm.ts';
import { THRESHOLD_KINDS, setThresholdKind, setThresholdThickness, thresholdKind, type OpeningThresholdKind } from '../openingTypeControls.ts';
import { usePanelKit, type PanelProps } from './panelKit.tsx';
import { CasingRows, ClosureSideRow } from './sharedRows.tsx';

/** Lado externo: retorno do acabamento, alizar e soleira/peitoril saliente. */
export function OuterPanel(props: PanelProps): ReactElement {
  const { d, onChange, support, materials } = props;
  const { t, lang } = useT();
  const { set } = usePanelKit(d, onChange);
  const sb = openingSillBoard(d);
  const mats = combinerOrSame(materials, lang);
  const depthOptions = [
    { valor: 'wall', rotulo: t('dlo_o_stone_depth_wall') },
    { valor: 'frame', rotulo: t('dlo_o_stone_depth_frame') },
  ];
  return (
    <>
      <ClosureSideRow d={d} onChange={onChange} lado="exterior" />
      <CasingRows {...props} />
      {support.threshold ? (
        <>
          <LinhaCampo rotulo={t('dlo_f_threshold')} id="op-threshold">
            <Lista id="op-threshold" value={thresholdKind(d)} onChange={(v) => onChange(setThresholdKind(d, v as OpeningThresholdKind))} opcoes={THRESHOLD_KINDS.map(([v, labelKey]) => ({ valor: v, rotulo: t(labelKey) }))} />
          </LinhaCampo>
          {d.threshold ? (
            <>
              <LinhaCampo rotulo={t('dlo_f_threshold_height')} id="op-threshold-h">
                <CampoNumero id="op-threshold-h" value={d.threshold.thickness} quantity="smallLength" min={0.005} max={0.08} onCommit={(v) => onChange(setThresholdThickness(d, v))} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_stone_overhang')} id="op-threshold-over">
                <CampoNumero id="op-threshold-over" value={d.threshold.overhang ?? 0} quantity="smallLength" min={0} max={0.15} onCommit={(v) => set({ threshold: { ...d.threshold!, overhang: v } })} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_stone_depth')} id="op-threshold-depth">
                <Lista id="op-threshold-depth" value={d.threshold.depthMode ?? 'frame'} onChange={(v) => set({ threshold: { ...d.threshold!, depthMode: v as OpeningStoneDepthMode } })} opcoes={depthOptions} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_thresh_flush')} id="op-threshold-flush">
                <Alternar id="op-threshold-flush" checked={d.threshold.flush === true} onChange={(v) => set({ threshold: { ...d.threshold!, flush: v } })} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_thresh_rule')} id="op-threshold-rule">
                <Lista
                  id="op-threshold-rule"
                  value={d.threshold.autoRule ?? 'always'}
                  onChange={(v) => set({ threshold: { ...d.threshold!, autoRule: v as OpeningThresholdAutoRule } })}
                  opcoes={[
                    { valor: 'external_or_floor_change', rotulo: t('dlo_o_thresh_rule_auto') },
                    { valor: 'always', rotulo: t('dlo_o_thresh_rule_always') },
                  ]}
                />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_stone_material')} id="op-threshold-mat">
                <Lista id="op-threshold-mat" value={d.threshold.materialId ?? 'mat_granito_sao_gabriel'} onChange={(v) => set({ threshold: { ...d.threshold!, materialId: v } })} opcoes={opcoesPedra(mats, PACOTE_PEDRAS_MATERIAIS, d.threshold.materialId)} />
              </LinhaCampo>
            </>
          ) : null}
        </>
      ) : null}
      {support.sillBoard ? (
        <>
          <LinhaCampo rotulo={t('dlo_f_sill_board')} id="ot-ac-sb">
            <Alternar id="ot-ac-sb" checked={sb !== null} onChange={(v) => onChange(alternarAcabamento(d, 'sillBoard', v))} />
          </LinhaCampo>
          {sb ? (
            <>
              <LinhaCampo rotulo={t('dlo_f_sill_projection')} id="ot-ac-sbp">
                <CampoNumero id="ot-ac-sbp" value={sb.projection} quantity="smallLength" onCommit={(v) => set({ sillBoard: { ...sb, projection: v } })} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_sill_thickness')} id="ot-ac-sbe">
                <CampoNumero id="ot-ac-sbe" value={sb.thickness} quantity="smallLength" onCommit={(v) => set({ sillBoard: { ...sb, thickness: v } })} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_stone_overhang')} id="ot-ac-sbo">
                <CampoNumero id="ot-ac-sbo" value={sb.overhang ?? 0.03} quantity="smallLength" min={0} max={0.15} onCommit={(v) => set({ sillBoard: { ...sb, overhang: v } })} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_stone_depth')} id="ot-ac-sbd">
                <Lista id="ot-ac-sbd" value={sb.depthMode ?? 'wall'} onChange={(v) => set({ sillBoard: { ...sb, depthMode: v as OpeningStoneDepthMode } })} opcoes={depthOptions} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_sill_only_ext')} id="ot-ac-sbext">
                <Alternar id="ot-ac-sbext" checked={sb.onlyExternal === true} onChange={(v) => set({ sillBoard: { ...sb, onlyExternal: v } })} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('dlo_f_stone_material')} id="ot-ac-sbmat">
                <Lista id="ot-ac-sbmat" value={sb.materialId ?? 'mat_granito_sao_gabriel'} onChange={(v) => set({ sillBoard: { ...sb, materialId: v } })} opcoes={opcoesPedra(mats, PACOTE_PEDRAS_MATERIAIS, sb.materialId)} />
              </LinhaCampo>
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}
