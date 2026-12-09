import { useState, type ReactElement } from 'react';
import type { Id } from '@hestia/model';
import { editor } from '../editor/controller.ts';
import { useT } from '../editor/i18n.ts';
import { useUi } from '../editor/state.ts';
import { Aviso, Botao } from './kit/index.ts';
import { reaplicarTipoPeloPainel } from './componentPropPeca.ts';

/** Botão com confirmação em 1 clique para reaplicar as regras atuais do tipo sobre toda a rede (M11). */
export function ReaplicarTipoBotao({ tipoId, elementoId }: { tipoId?: string; elementoId?: Id }): ReactElement {
  const { t } = useT();
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const confirmar = (): void => {
    const r = reaplicarTipoPeloPainel(editor.store, tipoId ?? elementoId);
    setConfirmando(false);
    if (!r.ok) {
      setErro(r.motivo ?? null);
      return;
    }
    setErro(null);
    useUi.setState({
      status: r.trocadas > 0 ? { key: 'm11_reaplicadas', args: { n: r.trocadas } } : { key: 'm11_reaplicar_nada' },
    });
  };

  if (confirmando) {
    return (
      <div className="prow-stack">
        <Aviso nivel="info">{t('m11_confirmar_reaplicar')}</Aviso>
        <div className="prow">
          <Botao variante="primary" onClick={confirmar}>{t('m11_confirmar')}</Botao>
          <Botao variante="small" onClick={() => setConfirmando(false)}>{t('m11_cancelar')}</Botao>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="prow">
        <Botao variante="small" onClick={() => setConfirmando(true)}>
          {t('m11_reaplicar_tipo')}
        </Botao>
      </div>
      {erro ? <Aviso nivel="aviso">{erro}</Aviso> : null}
    </>
  );
}
