import type { ReactElement } from 'react';
import { POOL_INTERNAL_DEFAULT_SIDE, isPool, poolInfiniteSides, type Pool, type PoolInternal, type PoolSide, type PoolType } from '@hestia/model';
import { editor, useProject } from '../editor/controller.ts';
import { useT } from '../editor/i18n.ts';
import { patchPools, setPoolInternal, setPoolSpaLink } from '../editor/poolActions.ts';
import { Alternar, CampoNumero, Lista, LinhaCampo, Secao } from './kit/index.ts';
import type { OpcaoSeletor } from './kit/index.ts';

const LADOS: PoolSide[] = ['near', 'far', 'left', 'right'];

/**
 * Posição dos elementos internos (lado, deslocamento, largura, comprimento, profundidade), spa encostado, borda infinita
 * por lado com calha e cota da base. Só o kit de UI; cada edição é um passo de desfazer.
 */
export function PoolPlacement({ pool, type }: { pool: Pool; type: PoolType }): ReactElement {
  const { t } = useT();
  const p = useProject();
  const sideLabel = (s: PoolSide): string => t(s === 'left' ? 'pool029_side_left' : s === 'right' ? 'pool029_side_right' : s === 'near' ? 'pool029_side_near' : 'pool029_side_far');
  const sideOpts: OpcaoSeletor[] = LADOS.map((s) => ({ valor: s, rotulo: sideLabel(s) }));
  const internals = pool.internals ?? type.defaultInternals ?? [];
  const infinite = poolInfiniteSides(pool);
  const patch = (v: Partial<Pool>): void => patchPools(editor.store, [pool.id], v);
  const edit = (i: PoolInternal, v: Partial<PoolInternal>): void => setPoolInternal(editor.store, pool.id, i.id, { ...i, ...v }, 'pool029_undo');
  const hosts: OpcaoSeletor[] = [
    { valor: '', rotulo: t('pool029_spa_none') },
    ...Object.values(p.elements).filter(isPool).filter((x) => x.id !== pool.id && !x.spaLink).map((x) => ({ valor: x.id, rotulo: x.mark || x.id })),
  ];
  const link = pool.spaLink;
  return (
    <>
      <Secao titulo={t('pool029_position')} estadoId="pool.posicao" recolhivel>
        <LinhaCampo rotulo={t('pool029_top_offset')} unidade="m">
          <CampoNumero quantity="length" value={pool.topOffset ?? 0} min={-3} max={10} onCommit={(v) => patch({ topOffset: v })} />
        </LinhaCampo>
        <Alternar checked={pool.cutHost !== false} onChange={(v) => patch({ cutHost: v })}>{t('pool029_host_cut')}</Alternar>
      </Secao>
      {internals.map((i) => (
        <Secao key={i.id} titulo={t(i.kind === 'steps' ? 'pro_pool_internal_steps' : i.kind === 'beach' ? 'pro_pool_internal_beach' : i.kind === 'bench' ? 'pro_pool_internal_bench' : 'pro_pool_internal_slope')} estadoId={`pool.interno.${i.id}`} recolhivel>
          <LinhaCampo rotulo={t('pool029_side')}>
            <Lista value={i.side ?? POOL_INTERNAL_DEFAULT_SIDE[i.kind]} opcoes={sideOpts} onChange={(v) => edit(i, { side: v as PoolSide })} />
          </LinhaCampo>
          {i.kind !== 'slope' ? (
            <>
              <LinhaCampo rotulo={t('pool029_offset')} unidade="m">
                <CampoNumero quantity="length" value={i.offset ?? 0} onCommit={(v) => edit(i, { offset: v })} />
              </LinhaCampo>
              <LinhaCampo rotulo={t('pool029_pos_width')} unidade="m">
                <CampoNumero quantity="length" value={i.width ?? 1.5} min={0.3} onCommit={(v) => edit(i, { width: v })} />
              </LinhaCampo>
            </>
          ) : null}
          <LinhaCampo rotulo={t('pool029_pos_length')} unidade="m">
            <CampoNumero quantity="length" value={i.length ?? 0.3} min={0.1} onCommit={(v) => edit(i, { length: v })} />
          </LinhaCampo>
          <LinhaCampo rotulo={t('pool029_pos_depth')} unidade="m">
            <CampoNumero quantity="length" value={i.depth ?? 0.3} min={0.03} max={type.depth} onCommit={(v) => edit(i, { depth: v })} />
          </LinhaCampo>
          {i.kind === 'steps' ? (
            <LinhaCampo rotulo={t('pool029_steps_count')}>
              <CampoNumero decimals={0} value={i.steps ?? 3} min={1} max={10} onCommit={(v) => edit(i, { steps: Math.round(v) })} />
            </LinhaCampo>
          ) : null}
        </Secao>
      ))}
      <Secao titulo={t('pool029_spa')} estadoId="pool.spa" recolhivel>
        <LinhaCampo rotulo={t('pool029_spa_host')}>
          <Lista value={link?.hostId ?? ''} opcoes={hosts} onChange={(v) => setPoolSpaLink(editor.store, pool.id, v ? { hostId: v, side: link?.side ?? 'far', raise: link?.raise, overflow: link?.overflow, offset: link?.offset } : null)} />
        </LinhaCampo>
        {link ? (
          <>
            <LinhaCampo rotulo={t('pool029_side')}>
              <Lista value={link.side} opcoes={sideOpts} onChange={(v) => setPoolSpaLink(editor.store, pool.id, { ...link, side: v as PoolSide })} />
            </LinhaCampo>
            <LinhaCampo rotulo={t('pool029_offset')} unidade="m">
              <CampoNumero quantity="length" value={link.offset ?? 0} onCommit={(v) => setPoolSpaLink(editor.store, pool.id, { ...link, offset: v })} />
            </LinhaCampo>
            <LinhaCampo rotulo={t('pool029_spa_raise')} unidade="m">
              <CampoNumero quantity="length" value={link.raise ?? 0.3} min={0} max={1.5} onCommit={(v) => setPoolSpaLink(editor.store, pool.id, { ...link, raise: v })} />
            </LinhaCampo>
            <Alternar checked={link.overflow !== false} onChange={(v) => setPoolSpaLink(editor.store, pool.id, { ...link, overflow: v })}>{t('pool029_spa_overflow')}</Alternar>
          </>
        ) : null}
      </Secao>
      <Secao titulo={t('pool029_infinite')} estadoId="pool.infinita" recolhivel>
        {LADOS.map((s) => (
          <Alternar key={s} checked={infinite.includes(s)} onChange={(v) => patch({ infiniteSides: v ? [...infinite, s] : infinite.filter((x) => x !== s) })}>{sideLabel(s)}</Alternar>
        ))}
        {infinite.length > 0 ? (
          <>
            <LinhaCampo rotulo={t('pool029_trough_width')} unidade="m">
              <CampoNumero quantity="length" value={pool.trough?.width ?? 0.3} min={0.1} max={1.5} onCommit={(v) => patch({ trough: { ...pool.trough, width: v } })} />
            </LinhaCampo>
            <LinhaCampo rotulo={t('pool029_trough_drop')} unidade="m">
              <CampoNumero quantity="length" value={pool.trough?.drop ?? 0.3} min={0.05} max={1} onCommit={(v) => patch({ trough: { ...pool.trough, drop: v } })} />
            </LinhaCampo>
          </>
        ) : null}
      </Secao>
    </>
  );
}
