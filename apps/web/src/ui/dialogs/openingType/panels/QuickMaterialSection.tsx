import type { ReactElement } from 'react';
import {
  openingCompositionOf,
  openingProfilesOf,
  resolveProfile,
  type Id,
  type Material,
  type OpeningGlassKind,
  type OpeningOptionSupport,
  type OpeningType,
} from '@hestia/model';
import { useProject } from '../../../../editor/controller.ts';
import { useT } from '../../../../editor/i18n.ts';
import { LinhaCampo, Lista, Secao, Segmentado, vars } from '../../../kit/index.ts';
import { setGlassKind } from '../openingTypeControls.ts';

interface QuickProfileItem {
  readonly materialId: Id;
  readonly profilePresetId: Id;
}

const PERFIS_RAPIDOS: readonly QuickProfileItem[] = [
  { materialId: 'mat_aluminio_preto', profilePresetId: 'prf_alu_l25' },
  { materialId: 'mat_aluminio_branco', profilePresetId: 'prf_alu_l25' },
  { materialId: 'mat_aluminio_bronze', profilePresetId: 'prf_alu_l25' },
  { materialId: 'mat_aluminio_anodizado', profilePresetId: 'prf_alu_l25' },
  { materialId: 'mat_pvc_branco', profilePresetId: 'prf_pvc_60' },
  { materialId: 'mat_pvc_amadeirado', profilePresetId: 'prf_pvc_60' },
  { materialId: 'mat_carvalho_claro', profilePresetId: 'prf_mad_batente_5x9' },
  { materialId: 'mat_nogueira', profilePresetId: 'prf_mad_batente_5x9' },
  { materialId: 'mat_freijo', profilePresetId: 'prf_mad_batente_5x9' },
  { materialId: 'mat_madeira', profilePresetId: 'prf_mad_batente_5x9' },
];

const VIDROS_RAPIDOS: readonly OpeningGlassKind[] = ['clear', 'smoke', 'green', 'reflective'];

const FERRAGENS_RAPIDAS: readonly Id[] = [
  'mat_inox',
  'mat_aluminio_preto',
  'mat_aluminio_bronze',
  'mat_aluminio_branco',
  'mat_aco',
];

const SAME_KEY = '__same__';
const MATCH_KEY = '__match__';

interface QuickMaterialSectionProps {
  d: OpeningType;
  materials: Record<Id, Material>;
  support: OpeningOptionSupport;
  onChange: (next: OpeningType) => void;
}

/**
 * Seletor rápido de acabamento na aba Visão Geral da esquadria: perfil/cor (alumínio/PVC/madeira),
 * folha, vidro (incolor, fumê, verde, refletivo) e ferragens acompanhando ou sobrescrevendo o perfil.
 */
export function QuickMaterialSection({ d, materials, support, onChange }: QuickMaterialSectionProps): ReactElement | null {
  const { t } = useT();
  const p = useProject();
  if (d.leaves === 0) return null;

  const perfis = openingProfilesOf(p);
  const compAtual = d.composition ?? openingCompositionOf(d);
  const matAtual = resolveProfile(compAtual.frame.profile, perfis).material;

  const escolherPerfil = (item: QuickProfileItem): void => {
    const novoMat = perfis[item.profilePresetId]?.spec.material;
    const trocaFolha = !d.leafMaterialId || d.leafMaterialId === d.frameMaterialId;
    const comp =
      novoMat && novoMat !== matAtual
        ? { ...compAtual, frame: { ...compAtual.frame, profile: { presetId: item.profilePresetId } } }
        : d.composition;
    onChange({
      ...d,
      frameMaterialId: item.materialId,
      ...(trocaFolha && d.leafMaterialId ? { leafMaterialId: item.materialId } : {}),
      ...(comp ? { composition: comp } : {}),
    });
  };

  const opcoesPerfil = Object.values(materials).map((m) => ({ valor: m.id, rotulo: m.name }));
  const opcoesFolha = [{ valor: SAME_KEY, rotulo: t('dlo_q_leaf_same') }, ...opcoesPerfil];
  const opcoesFerragem = [
    { valor: MATCH_KEY, rotulo: t('dlo_q_hardware_match') },
    ...FERRAGENS_RAPIDAS.filter((id) => materials[id]).map((id) => ({ valor: id, rotulo: materials[id]!.name })),
  ];

  const vidrosLabel: Record<OpeningGlassKind, string> = {
    clear: t('dlo_o_glass_clear'),
    ribbed: t('dlo_o_glass_ribbed'),
    smoke: t('dlo_o_glass_smoke'),
    green: t('dlo_o_glass_green'),
    bronze: t('dlo_o_glass_bronze'),
    frosted: t('dlo_o_glass_frosted'),
    wired: t('dlo_o_glass_wired'),
    laminated: t('dlo_o_glass_laminated'),
    tempered: t('dlo_o_glass_tempered'),
    reflective: t('dlo_o_glass_reflective'),
  };

  return (
    <Secao titulo={t('dlo_q_title')}>
      <LinhaCampo rotulo={t('dlo_q_profile')} id="op-q-prof">
        <Lista
          id="op-q-prof"
          value={d.frameMaterialId}
          onChange={(v) => {
            const preset = PERFIS_RAPIDOS.find((x) => x.materialId === v);
            if (preset) escolherPerfil(preset);
            else onChange({ ...d, frameMaterialId: v });
          }}
          opcoes={opcoesPerfil}
        />
      </LinhaCampo>
      <div className="op-swatches" role="group" aria-label={t('dlo_q_profile')}>
        {PERFIS_RAPIDOS.map((item) => {
          const mat = materials[item.materialId];
          if (!mat) return null;
          const ativo = d.frameMaterialId === item.materialId;
          return (
            <button
              key={item.materialId}
              type="button"
              className={`op-swatch-btn${ativo ? ' on' : ''}`}
              aria-pressed={ativo}
              onClick={() => escolherPerfil(item)}
            >
              <span className="op-swatch-dot" aria-hidden="true" style={vars({ '--swatch': mat.color })} />
              <span>{mat.name}</span>
            </button>
          );
        })}
      </div>

      {support.leafThickness ? (
        <LinhaCampo rotulo={t('dlo_q_leaf')} id="op-q-leaf">
          <Lista
            id="op-q-leaf"
            value={d.leafMaterialId ?? SAME_KEY}
            onChange={(v) => {
              const next: OpeningType = { ...d };
              if (v === SAME_KEY) delete next.leafMaterialId;
              else next.leafMaterialId = v;
              onChange(next);
            }}
            opcoes={opcoesFolha}
          />
        </LinhaCampo>
      ) : null}

      <LinhaCampo rotulo={t('dlo_q_glass')} id="op-q-glass">
        <Segmentado<OpeningGlassKind | ''>
          ariaLabel={t('dlo_q_glass')}
          value={VIDROS_RAPIDOS.includes(d.glassKind ?? 'clear') ? (d.glassKind ?? 'clear') : ''}
          onChange={(v) => { if (v) onChange(setGlassKind(d, v)); }}
          opcoes={VIDROS_RAPIDOS.map((kind) => ({ valor: kind, rotulo: vidrosLabel[kind] }))}
        />
      </LinhaCampo>

      {d.kind === 'door' || support.hinges || support.handle ? (
        <LinhaCampo rotulo={t('dlo_q_hardware')} id="op-q-hw">
          <Lista
            id="op-q-hw"
            value={d.hardwareMaterialId ?? MATCH_KEY}
            onChange={(v) => {
              const next: OpeningType = { ...d };
              if (v === MATCH_KEY) delete next.hardwareMaterialId;
              else next.hardwareMaterialId = v;
              onChange(next);
            }}
            opcoes={opcoesFerragem}
          />
        </LinhaCampo>
      ) : null}
    </Secao>
  );
}
