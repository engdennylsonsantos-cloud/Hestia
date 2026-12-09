import { useState, type ReactElement } from 'react';
import type { Id } from '@hestia/model';
import { ligarTodasAsPortas, type ResultadoLigarTodas } from '@hestia/tools';
import { editor } from '../editor/controller.ts';
import { useT } from '../editor/i18n.ts';
import { useUi } from '../editor/state.ts';
import { envDeStore } from './componentPropPeca.ts';
import { Botao } from './kit/index.ts';
import { LigarResumo } from './LigarResumo.tsx';

/** Botão no painel de propriedades MEP para ligar em lote todas as portas abertas da seleção (M13). */
export function BotaoLigarTodas({ ids }: { ids: readonly Id[] }): ReactElement | null {
  const { t } = useT();
  const levelId = useUi((s) => s.levelId);
  const [resumo, setResumo] = useState<ResultadoLigarTodas | null>(null);
  if (ids.length === 0) return null;

  const executar = (): void => {
    const r = ligarTodasAsPortas(envDeStore(editor.store), { ids, nivelId: levelId });
    useUi.setState({ status: { key: 'm13_resumo_status', args: { ok: r.ligadas, pend: r.pendentes } } });
    setResumo(r);
  };

  return (
    <>
      <div className="prow">
        <Botao id="btn-ligar-todas-portas" variante="small" onClick={executar}>
          {t('m13_ligar_todas')}
        </Botao>
      </div>
      {resumo ? (
        <LigarResumo
          resultado={resumo}
          onSelecionar={(id) => {
            useUi.setState({ selection: [id], selectedLevel: null });
          }}
          onFechar={() => setResumo(null)}
        />
      ) : null}
    </>
  );
}
