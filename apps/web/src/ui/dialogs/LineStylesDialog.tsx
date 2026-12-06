import { useMemo, useState, type ReactElement } from 'react';
import {
  LINE_STYLE_AUTO_COLOR,
  LINE_STYLE_PATTERNS,
  LINE_STYLE_PICKER_DEFAULT,
  graphicsOf,
  lineStyleUsage,
  lineWeightMm,
  type LineStyle,
  type LineStylePattern,
} from '@hestia/model';
import { editor, useProject } from '../../editor/controller.ts';
import { deleteLineStyle, nextLineStyleId, saveLineStyle } from '../../editor/lineStyleActions.ts';
import { useUi } from '../../editor/state.ts';
import { useT, type Dict } from '../../editor/i18n.ts';
import { Alternar, Aviso, Botao, CampoNumero, CampoTexto, Dica, LinhaCampo, Lista, Rodape, Secao } from '../kit/index.ts';
import { lineStyleChoices } from '../LineStyleFields.tsx';
import { Dialog } from './Dialog.tsx';

const PATTERN_KEY: Record<LineStylePattern, keyof Dict> = {
  solid: 'ls_pat_solid',
  dashed: 'ls_pat_dashed',
  'dash-dot': 'ls_pat_dash_dot',
  dotted: 'ls_pat_dotted',
  hidden: 'ls_pat_hidden',
};

/**
 * Estilos de linha do projeto (Revit: Line Styles): cria, duplica, renomeia e edita peso, cor, padrão e rótulo de
 * comprimento. Cada edição é um passo de desfazer. Excluir um estilo em uso exige escolher outro para as linhas dele.
 */
export function LineStylesDialog(): ReactElement {
  const { t, lang } = useT();
  const p = useProject();
  const estilos = useMemo(() => lineStyleChoices(p, lang), [p, lang]);
  const uso = useMemo(() => lineStyleUsage(p), [p]);
  const [selId, setSelId] = useState<string>(() => useUi.getState().dialogArg || estilos[0]!.id);
  const [reassign, setReassign] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const atual = estilos.find((s) => s.id === selId) ?? estilos[0]!;
  const emUso = uso[atual.id] ?? 0;
  const outros = estilos.filter((s) => s.id !== atual.id);
  const destino = reassign && outros.some((s) => s.id === reassign) ? reassign : (outros[0]?.id ?? '');
  const fechar = (): void => useUi.setState({ dialog: null, dialogArg: null });
  const mm = lineWeightMm(graphicsOf(p).lineWeights, atual.weight, 100);

  const salvar = (patch: Partial<LineStyle>): void => setError(saveLineStyle(editor.store, { ...atual, ...patch }).error);
  const novo = (base: LineStyle, name: string): void => {
    const id = nextLineStyleId(editor.store);
    const r = saveLineStyle(editor.store, { ...base, id, name });
    setError(r.error);
    if (r.ok) setSelId(id);
  };
  const excluir = (): void => {
    const r = deleteLineStyle(editor.store, atual.id, emUso > 0 ? destino : undefined);
    setError(r.error);
    if (r.ok) setSelId(destino || estilos.find((s) => s.id !== atual.id)?.id || '');
  };

  return (
    <Dialog
      title={t('ls_dlg_title')}
      sub={t('ls_dlg_sub')}
      onClose={fechar}
      size="mid"
      footer={
        <Rodape
          esquerda={
            <>
              <Botao onClick={() => novo({ ...atual, showLength: undefined }, t('ls_new_name'))}>{t('ls_new')}</Botao>
              <Botao onClick={() => novo(atual, `${atual.name} (${t('ls_copy_suffix')})`)}>{t('ls_duplicate')}</Botao>
            </>
          }
          onFechar={fechar}
        />
      }
    >
      <Secao titulo={t('ls_style')}>
        <LinhaCampo rotulo={t('ls_style')} id="ls-sel">
          {(id) => (
            <Lista id={id} value={atual.id} onChange={(v) => { setSelId(v); setReassign(null); setError(null); }} opcoes={estilos.map((s) => ({ valor: s.id, rotulo: s.name }))} />
          )}
        </LinhaCampo>
        <LinhaCampo rotulo={t('ls_name')} id="ls-name">
          {(id) => <CampoTexto id={id} value={atual.name} onCommit={(v) => salvar({ name: v })} />}
        </LinhaCampo>
        <LinhaCampo rotulo={t('ls_weight')} id="ls-weight" dica={t('ls_weight_mm', { mm: String(mm) })}>
          {(id) => <CampoNumero id={id} value={atual.weight} decimals={0} min={1} max={16} onCommit={(v) => salvar({ weight: Math.min(16, Math.max(1, Math.round(v))) })} />}
        </LinhaCampo>
        <LinhaCampo rotulo={t('ls_pattern')} id="ls-pattern">
          {(id) => <Lista id={id} value={atual.pattern} onChange={(v) => salvar({ pattern: v as LineStylePattern })} opcoes={LINE_STYLE_PATTERNS.map((k) => ({ valor: k, rotulo: t(PATTERN_KEY[k]) }))} />}
        </LinhaCampo>
        <LinhaCampo rotulo={t('ls_color')} id="ls-color">
          {(id) => (
            <>
              <Alternar id="ls-color-auto" checked={atual.color === LINE_STYLE_AUTO_COLOR} onChange={(v) => salvar({ color: v ? LINE_STYLE_AUTO_COLOR : LINE_STYLE_PICKER_DEFAULT })}>{t('ls_color_auto')}</Alternar>
              {atual.color === LINE_STYLE_AUTO_COLOR ? null : (
                <input id={id} className="input" type="color" aria-label={t('ls_a11y_color')} value={atual.color} onChange={(e) => salvar({ color: e.target.value })} />
              )}
            </>
          )}
        </LinhaCampo>
        <Alternar id="ls-showlen" checked={atual.showLength === true} onChange={(v) => salvar({ showLength: v })}>{t('ls_show_length')}</Alternar>
      </Secao>

      <Secao titulo={t('ls_delete')}>
        <Dica>{t('ls_usage', { n: String(emUso) })}</Dica>
        {emUso > 0 && outros.length > 0 ? (
          <LinhaCampo rotulo={t('ls_reassign')} id="ls-reassign">
            {(id) => <Lista id={id} value={destino} onChange={setReassign} opcoes={outros.map((s) => ({ valor: s.id, rotulo: s.name }))} />}
          </LinhaCampo>
        ) : null}
        <Botao disabled={outros.length === 0} onClick={excluir}>{emUso > 0 ? t('ls_delete_reassign') : t('ls_delete')}</Botao>
      </Secao>
      {error && <Aviso nivel="erro">{error}</Aviso>}
    </Dialog>
  );
}
