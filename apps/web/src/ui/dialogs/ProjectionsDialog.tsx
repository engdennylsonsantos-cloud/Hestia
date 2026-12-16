import { useState, type ReactElement } from 'react';
import {
  LINE_STYLE_PROJECAO,
  defaultPlanProjection,
  newId,
  planOf,
  planProjectionsOf,
  projectionSourceFromKey,
  projectionSourceKey,
  projectionSourcesOf,
  rotuloDaDisciplina,
  type Id,
  type PlanProjection,
  type ProjectionContent,
} from '@hestia/model';
import { editor, useProject } from '../../editor/controller.ts';
import { savePlanProjections } from '../../editor/projectionActions.ts';
import { useT } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { dialogTargetWithoutTab, planViewIdOfDialogTarget } from '../../editor/viewIdentity.ts';
import { lineStyleChoices } from '../LineStyleFields.tsx';
import { Aviso, Botao, Dica, Janela, Lista, Rodape } from '../kit/index.ts';

/** Lista com as opções de `O que trazer`, na ordem da especificação. */
const CONTEUDOS: readonly ProjectionContent[] = ['all', 'outline'];

/**
 * Diálogo "Projeções" da planta de piso (issue #64, etapa 1): cada linha escolhe a planta de origem (agrupada por
 * disciplina e planta), o que trazer (tudo ou só o contorno externo) e o estilo de linha do projeto. Sem linhas, a planta
 * não projeta nada; a primeira linha é sugerida (planta do nível acima, contorno externo). Grava um passo de desfazer por
 * alteração.
 */
export function ProjectionsDialog({ target }: { target: string }): ReactElement | null {
  const { t, lang } = useT();
  const p = useProject();
  const [erro, setErro] = useState<string | null>(null);
  const planId = planViewIdOfDialogTarget(target);
  const base = dialogTargetWithoutTab(target);
  const levelId: Id | undefined = planId ? p.planViews?.find((x) => x.id === planId)?.levelId : base;
  const level = levelId === undefined ? undefined : p.levels.find((l) => l.id === levelId);
  if (!level || levelId === undefined) return null;
  const plan = planOf(p, levelId, planId);
  const list = planProjectionsOf(p, levelId, planId);
  const sources = projectionSourcesOf(p);
  const opcoesOrigem = sources.map((s) => ({
    valor: projectionSourceKey(s),
    rotulo: s.isDefaultPlan ? s.planName : `${s.levelName} · ${s.planName}`,
    grupo: rotuloDaDisciplina(p, lang, s.discipline),
  }));
  const estilos = lineStyleChoices(p, lang).map((s) => ({ valor: s.id, rotulo: s.name }));
  const close = (): void => useUi.setState({ dialog: null, dialogArg: null });
  const salvar = (next: PlanProjection[]): void => {
    const r = savePlanProjections(editor.store, levelId, planId, next);
    setErro(r.error);
  };
  const trocar = (id: Id, patch: Partial<PlanProjection>): void => {
    salvar(list.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  };
  const remover = (id: Id): void => salvar(list.filter((x) => x.id !== id));
  const adicionar = (): void => {
    const usadas = new Set(list.map((x) => projectionSourceKey(x.source)));
    const sugerida = list.length === 0 ? defaultPlanProjection(p, levelId, planId)?.source : undefined;
    const livre = sources.find((s) => !usadas.has(projectionSourceKey(s)));
    const source = sugerida ?? (livre && { levelId: livre.levelId, ...(livre.planId === undefined ? {} : { planId: livre.planId }) });
    if (!source) return;
    salvar([...list, {
      id: newId('proj'),
      source,
      content: 'outline',
      styleId: LINE_STYLE_PROJECAO,
    }]);
  };
  return (
    <Janela
      id="projecoes"
      titulo={t('proj_title')}
      sub={`${t('proj_sub')} · ${plan.name}`}
      onFechar={close}
      tamanho="G"
      rodape={<Rodape onFechar={close} />}
    >
      {sources.length === 0 ? <Dica>{t('proj_empty')}</Dica> : (
        <table className="layers" aria-label={t('proj_sub')}>
          <thead>
            <tr>
              <th>{t('proj_col_source')}</th>
              <th>{t('proj_col_content')}</th>
              <th>{t('proj_col_style')}</th>
              <th><span className="sr-only">{t('proj_remove')}</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((proj) => {
              const src = projectionSourceKey(proj.source);
              const origemValida = opcoesOrigem.some((o) => o.valor === src);
              return (
                <tr key={proj.id} data-projection={proj.id}>
                  <td>
                    <Lista
                      ariaLabel={`${t('proj_col_source')} — ${t('proj_title')}`}
                      value={origemValida ? src : ''}
                      opcoes={origemValida ? opcoesOrigem : [{ valor: '', rotulo: '—' }, ...opcoesOrigem]}
                      onChange={(v) => {
                        const source = projectionSourceFromKey(v);
                        if (source) trocar(proj.id, { source });
                      }}
                    />
                  </td>
                  <td>
                    <Lista
                      ariaLabel={`${t('proj_col_content')} — ${t('proj_col_source')}`}
                      value={proj.content}
                      onChange={(v) => trocar(proj.id, { content: v as ProjectionContent })}
                      opcoes={CONTEUDOS.map((c) => ({
                        valor: c,
                        rotulo: c === 'all' ? t('proj_content_all') : t('proj_content_outline'),
                      }))}
                    />
                  </td>
                  <td>
                    <Lista
                      ariaLabel={`${t('proj_col_style')} — ${t('proj_col_source')}`}
                      value={estilos.some((e) => e.valor === proj.styleId) ? proj.styleId : (estilos[0]?.valor ?? '')}
                      onChange={(v) => trocar(proj.id, { styleId: v })}
                      opcoes={estilos}
                    />
                  </td>
                  <td>
                    <Botao variante="icon" icone="close" aria-label={t('proj_remove')} title={t('proj_remove')} onClick={() => remover(proj.id)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="dlg-row dlg-mt">
        <Botao variante="small" onClick={adicionar}>{`+ ${t('proj_add')}`}</Botao>
      </div>
      {erro && <Aviso nivel="erro">{erro}</Aviso>}
      <Dica>{t('proj_hint')}</Dica>
    </Janela>
  );
}
