import { useMemo, type ReactElement } from 'react';
import {
  briseQuantities,
  briseResolvido,
  newId,
  tipoBriseOf,
  type Brise,
  type Id,
  type ModulosBrise,
  type ProjectStore,
  type TipoBrise,
} from '@hestia/model';
import { editor, useProject } from '../editor/controller.ts';
import { useT } from '../editor/i18n.ts';
import { useFormat } from './useUnits.ts';
import { TypeSelector } from './TypeSelector.tsx';
import { briseOptions } from './typeOptions.ts';
import { Alternar, Botao, CampoNumero, CampoTexto, LinhaCampo, Lista, Secao, type OpcaoSeletor } from './kit/index.ts';

type PatchBrise = Partial<Omit<Brise, 'id' | 'kind' | 'order'>>;

function patchBrises(store: ProjectStore, ids: Id[], patch: PatchBrise, label: string): void {
  if (ids.length === 0) return;
  store.transaction(label, () => {
    for (const id of ids) store.exec({ type: 'updateBrise', id, patch }, label);
  });
}

function patchTipo(store: ProjectStore, tipo: TipoBrise, patch: Partial<TipoBrise>, label: string): void {
  store.transaction(label, () => store.exec({ type: 'upsertTipoBrise', tipo: { ...tipo, ...patch } }, label));
}

function Materiais({ value, onChange }: { value: Id; onChange: (id: Id) => void }): ReactElement {
  const p = useProject();
  const opts: OpcaoSeletor[] = Object.entries(p.materials).map(([id, m]) => ({ valor: id, rotulo: m.name }));
  return <Lista value={value} opcoes={opts} onChange={onChange} ajustar />;
}

/** Propriedades do brise/painel de ripas: instância, tipo, materiais, estrutura, módulos e quantitativos. Só kit de UI. */
export function BriseProperties({ brises }: { brises: Brise[] }): ReactElement {
  const { t, lang } = useT();
  const fmt = useFormat();
  const p = useProject();
  const ids = brises.map((b) => b.id);
  const first = brises[0]!;
  const tipoMisto = new Set(brises.map((b) => b.typeId)).size > 1;
  const tipo = tipoBriseOf(p, first.typeId, lang);
  const resolved = briseResolvido(p, first, lang);
  const qty = useMemo(() => (brises.length === 1 ? briseQuantities(p, first, lang) : null), [p, brises.length, first, lang]);
  const typeLabel = t('brise_type_section');
  const directionOptions: OpcaoSeletor[] = [
    { valor: 'vertical', rotulo: t('brise_vertical') },
    { valor: 'horizontal', rotulo: t('brise_horizontal') },
  ];
  const moduleOptions: OpcaoSeletor[] = [
    { valor: 'fixo', rotulo: t('brise_module_fixed') },
    { valor: 'correr', rotulo: t('brise_module_sliding') },
    { valor: 'camarao', rotulo: t('brise_module_folding') },
  ];
  const patch = (value: PatchBrise): void => patchBrises(editor.store, ids, value, t('brise_undo_edit'));
  const patchType = (value: Partial<TipoBrise>): void => patchTipo(editor.store, tipo, value, t('brise_undo_type'));
  const patchEstrutura = (value: Partial<NonNullable<TipoBrise['estrutura']>>): void => {
    // CONFERIR: valor típico de mercado (conferir)
    const base = tipo.estrutura ?? { secaoLargura: 0.05, secaoEspessura: 0.05, espacamentoMaximo: 1.5, materialId: tipo.materialEstruturaId };
    patchType({ estrutura: { ...base, ...value } });
  };
  const patchModulos = (value: Partial<ModulosBrise> | null): void => {
    if (value === null) {
      patchType({ modulos: null });
      return;
    }
    // CONFERIR: valor típico de mercado (conferir)
    const base = tipo.modulos ?? { tipo: 'fixo' as const, larguraModulo: 1.2 };
    patchType({ modulos: { ...base, ...value } });
  };
  const toggleEstrutura = (on: boolean): void => {
    // CONFERIR: valor típico de mercado (conferir)
    patchType({ estrutura: on ? (tipo.estrutura ?? { secaoLargura: 0.05, secaoEspessura: 0.05, espacamentoMaximo: 1.5, materialId: tipo.materialEstruturaId }) : null });
  };
  const toggleModulos = (on: boolean): void => patchModulos(on ? { tipo: 'fixo', larguraModulo: 1.2 } : null);
  const duplicateType = (): void => {
    const novoId = newId('brt');
    editor.store.transaction(t('brise_undo_duplicate'), () => {
      editor.store.exec({ type: 'upsertTipoBrise', tipo: { ...tipo, id: novoId, name: `${tipo.name} (${t('brise_duplicate')})`, code: `${tipo.code}-COP` } }, t('brise_undo_duplicate'));
      editor.store.exec({ type: 'updateBrise', id: first.id, patch: { typeId: novoId } }, t('brise_undo_duplicate'));
    });
  };
  const markMisto = new Set(brises.map((b) => b.mark)).size > 1;
  const commentsMisto = new Set(brises.map((b) => b.comments)).size > 1;
  const niveis: OpcaoSeletor[] = p.levels.map((l) => ({ valor: l.id, rotulo: l.name }));
  const materiais = Object.keys(p.materials).length > 0;
  return (
    <>
      <TypeSelector
        triggerId="prop-brisetype"
        label={typeLabel}
        categoryLabel={`${t('cvn_cat_brise')} (${brises.length})`}
        options={briseOptions(p, lang)}
        selectedId={tipoMisto ? null : first.typeId}
        editDisabled={tipoMisto}
        onSelect={(id) => { if (id !== first.typeId) patch({ typeId: id }); }}
        onEdit={() => document.getElementById('brise-tipo')?.scrollIntoView({ block: 'nearest' })}
      />
      <Secao titulo={t('brise_section')} estadoId="brise.principal">
        <LinhaCampo rotulo={t('brise_target_level')}>
          <Lista value={first.levelId} opcoes={niveis} onChange={(id) => patch({ levelId: id })} ajustar />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_direction')}>
          <Lista value={tipo.direcaoRipas} opcoes={directionOptions} onChange={(v) => patchType({ direcaoRipas: v as TipoBrise['direcaoRipas'] })} ajustar />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_base')} unidade="m">
          <CampoNumero quantity="length" value={first.cotaBase} onCommit={(v) => patch({ cotaBase: v })} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_height')} unidade="m" doTipo={first.altura === null}>
          <CampoNumero quantity="length" value={first.altura} placeholder={String(resolved.type.altura)} min={0.01} onCommit={(v) => patch({ altura: v })} onClear={() => patch({ altura: null })} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_offset')} unidade="m" doTipo={first.afastamento === null}>
          <CampoNumero quantity="length" value={first.afastamento} placeholder={String(resolved.type.afastamento)} min={0} onCommit={(v) => patch({ afastamento: v })} onClear={() => patch({ afastamento: null })} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_mark')}>
          <CampoTexto value={markMisto ? '' : first.mark} mixed={markMisto} onCommit={(v) => patch({ mark: v })} ariaLabel={t('brise_mark')} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_comments')}>
          <CampoTexto value={commentsMisto ? '' : first.comments} mixed={commentsMisto} onCommit={(v) => patch({ comments: v })} ariaLabel={t('brise_comments')} />
        </LinhaCampo>
        <div className="props-acoes">
          <Botao variante="small" onClick={duplicateType}>{t('brise_duplicate')}</Botao>
        </div>
      </Secao>
      <Secao titulo={t('brise_type_section')} estadoId="brise.tipo" recolhivel>
        <LinhaCampo id="brise-tipo" rotulo={t('brise_code')}>
          <CampoTexto value={tipo.code} onCommit={(v) => patchType({ code: v })} ariaLabel={t('brise_code')} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_slat_width')} unidade="m">
          <CampoNumero quantity="length" value={tipo.secaoRipas.largura} min={0.001} onCommit={(v) => patchType({ secaoRipas: { ...tipo.secaoRipas, largura: v } })} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_slat_thickness')} unidade="m">
          <CampoNumero quantity="length" value={tipo.secaoRipas.espessura} min={0.001} onCommit={(v) => patchType({ secaoRipas: { ...tipo.secaoRipas, espessura: v } })} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_spacing')} unidade="m">
          <CampoNumero quantity="length" value={tipo.espacamento} min={0} onCommit={(v) => patchType({ espacamento: v })} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_offset')} unidade="m">
          <CampoNumero quantity="length" value={tipo.afastamento} min={0} onCommit={(v) => patchType({ afastamento: v })} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_height')} unidade="m">
          <CampoNumero quantity="length" value={tipo.altura} min={0.01} onCommit={(v) => patchType({ altura: v })} />
        </LinhaCampo>
        {materiais ? (
          <>
            <LinhaCampo rotulo={t('brise_slats_material')}>
              <Materiais value={tipo.materialRipasId} onChange={(v) => patchType({ materialRipasId: v })} />
            </LinhaCampo>
            <LinhaCampo rotulo={t('brise_structure_material')}>
              <Materiais value={tipo.materialEstruturaId} onChange={(v) => patchType({ materialEstruturaId: v })} />
            </LinhaCampo>
          </>
        ) : null}
        <LinhaCampo rotulo={t('brise_cost')}>
          <CampoNumero value={tipo.cost} min={0} onCommit={(v) => patchType({ cost: v })} />
        </LinhaCampo>
        <LinhaCampo rotulo={t('brise_structure')}>
          <Alternar checked={tipo.estrutura !== null} onChange={toggleEstrutura}>{t('brise_structure_on')}</Alternar>
        </LinhaCampo>
        {tipo.estrutura ? (
          <>
            <LinhaCampo rotulo={t('brise_structure_width')} unidade="m">
              <CampoNumero quantity="length" value={tipo.estrutura.secaoLargura} min={0.001} onCommit={(v) => patchEstrutura({ secaoLargura: v })} />
            </LinhaCampo>
            <LinhaCampo rotulo={t('brise_structure_thickness')} unidade="m">
              <CampoNumero quantity="length" value={tipo.estrutura.secaoEspessura} min={0.001} onCommit={(v) => patchEstrutura({ secaoEspessura: v })} />
            </LinhaCampo>
            <LinhaCampo rotulo={t('brise_structure_spacing')} unidade="m">
              <CampoNumero quantity="length" value={tipo.estrutura.espacamentoMaximo} min={0.01} onCommit={(v) => patchEstrutura({ espacamentoMaximo: v })} />
            </LinhaCampo>
            {materiais ? (
              <LinhaCampo rotulo={t('brise_structure_material')}>
                <Materiais value={tipo.estrutura.materialId} onChange={(v) => patchEstrutura({ materialId: v })} />
              </LinhaCampo>
            ) : null}
          </>
        ) : null}
        <LinhaCampo rotulo={t('brise_modules')}>
          <Alternar checked={tipo.modulos !== null} onChange={toggleModulos}>{t('brise_modules_on')}</Alternar>
        </LinhaCampo>
        {tipo.modulos ? (
          <>
            <LinhaCampo rotulo={t('brise_module_type')}>
              <Lista value={tipo.modulos.tipo} opcoes={moduleOptions} onChange={(v) => patchModulos({ tipo: v as ModulosBrise['tipo'] })} ajustar />
            </LinhaCampo>
            <LinhaCampo rotulo={t('brise_module_width')} unidade="m">
              <CampoNumero quantity="length" value={tipo.modulos.larguraModulo} min={0.01} onCommit={(v) => patchModulos({ larguraModulo: v })} />
            </LinhaCampo>
          </>
        ) : null}
      </Secao>
      {qty ? (
        <Secao titulo={t('brise_quantities')} estadoId="brise.quantidades" recolhivel>
          <LinhaCampo rotulo={t('brise_q_area')}><span>{fmt('area', qty.areaPainel, { decimals: 2 })}</span></LinhaCampo>
          <LinhaCampo rotulo={t('brise_q_slats')}><span>{String(qty.ripas)}</span></LinhaCampo>
          <LinhaCampo rotulo={t('brise_q_slat_length')}><span>{fmt('length', qty.comprimentoRipas, { decimals: 2 })}</span></LinhaCampo>
          <LinhaCampo rotulo={t('brise_q_structure')}><span>{String(qty.montantes)}</span></LinhaCampo>
          <LinhaCampo rotulo={t('brise_q_modules')}><span>{String(qty.modulos)}</span></LinhaCampo>
          <LinhaCampo rotulo={t('brise_q_fixed')}><span>{String(qty.folhasFixas)}</span></LinhaCampo>
          <LinhaCampo rotulo={t('brise_q_moving')}><span>{String(qty.folhasMoveis)}</span></LinhaCampo>
          <LinhaCampo rotulo={t('brise_q_volume')}><span>{fmt('volume', qty.volumeTotal, { decimals: 3 })}</span></LinhaCampo>
        </Secao>
      ) : null}
    </>
  );
}
