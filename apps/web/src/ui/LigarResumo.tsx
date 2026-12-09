import type { ReactElement } from 'react';
import type { Id } from '@hestia/model';
import type { ResultadoLigarTodas } from '@hestia/tools';
import { useT } from '../editor/i18n.ts';
import { Aviso, Botao, Dica, Janela, Rodape, Vazio } from './kit/index.ts';

interface PropsResumo {
  resultado: ResultadoLigarTodas;
  onSelecionar: (id: Id) => void;
  onFechar: () => void;
}

/** Janela pura no kit exibindo portas ligadas e pendentes do lote com navegação para a peça (M13). */
export function LigarResumo({ resultado, onSelecionar, onFechar }: PropsResumo): ReactElement {
  const { t } = useT();
  const sub = t('m13_resumo_status', { ok: resultado.ligadas, pend: resultado.pendentes });

  return (
    <Janela
      id="m13-ligar-resumo"
      titulo={t('m13_resumo_titulo')}
      sub={sub}
      tamanho="M"
      onFechar={onFechar}
      rodape={
        <Rodape>
          <Botao variante="primary" onClick={onFechar}>{t('m13_fechar')}</Botao>
        </Rodape>
      }
    >
      {resultado.itens.length === 0 ? (
        <Vazio>{t('m13_nenhuma_porta')}</Vazio>
      ) : (
        <div className="prow-stack">
          {resultado.itens.map((item) => (
            <div key={`${item.componentId}:${item.ligacaoId}`} className="prow-stack">
              <Aviso nivel={item.estado === 'ligada' ? 'info' : 'aviso'}>
                <strong>{item.nomePeca}</strong> ({item.dominio} · {item.ligacaoId}) —{' '}
                {item.estado === 'ligada' ? `${t('m13_ligada')} (${item.destino ?? ''})` : `${t('m13_pendente')}: ${item.motivo ?? ''}`}
              </Aviso>
              {item.sugestao ? <Dica>{item.sugestao}</Dica> : null}
              <div className="prow">
                <Botao variante="small" onClick={() => onSelecionar(item.componentId)}>
                  {t('m13_selecionar')}
                </Botao>
              </div>
            </div>
          ))}
        </div>
      )}
    </Janela>
  );
}
