import type { CSSProperties, ReactElement } from 'react';
import { useChat } from '../../chat/store.ts';

/*
 * Controles de gravação do assistente:
 *  - cartão "Aplicar / Descartar" (aparece quando "Confirmar antes de aplicar" está ligado e o assistente quer gravar);
 *  - alternância "Confirmar antes de aplicar" (ligada por padrão);
 *  - "Desfazer este pedido": o pedido inteiro é UM passo de Desfazer no projeto.
 */

const botao: CSSProperties = {
  font: 'inherit',
  fontSize: 11,
  padding: '4px 9px',
  border: '1px solid var(--line, #c9c9c9)',
  borderRadius: 4,
  background: 'var(--sheet, #fff)',
  color: 'inherit',
  cursor: 'pointer',
};
const legenda: CSSProperties = { fontSize: 10, opacity: 0.7 };

export function CartaoProposta(): ReactElement | null {
  const proposta = useChat((s) => s.proposta);
  if (!proposta) return null;
  return (
    <div
      role="alertdialog"
      aria-label="Confirmar antes de aplicar"
      style={{ margin: '0 10px 6px', padding: '8px 10px', border: '1px solid #d9b44a', borderRadius: 6, background: '#fff8e1' }}
    >
      <div style={{ fontSize: 12, fontWeight: 600 }}>O assistente quer alterar o projeto</div>
      <div style={{ fontSize: 11, margin: '3px 0 6px', overflowWrap: 'anywhere' }}>
        {proposta.title}
        {proposta.summary ? ` — ${proposta.summary}` : ''}
      </div>
      <div style={{ ...legenda, marginBottom: 6 }}>
        Sua resposta vale para este pedido inteiro; tudo o que ele aplicar é um único passo de Desfazer.
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" style={{ ...botao, fontWeight: 600 }} onClick={() => void useChat.getState().decidir(true)}>
          Aplicar
        </button>
        <button type="button" style={botao} onClick={() => void useChat.getState().decidir(false)}>
          Descartar
        </button>
      </div>
    </div>
  );
}

export function ControlesDeGravacao({ conectado }: { readonly conectado: boolean }): ReactElement {
  const confirmar = useChat((s) => s.confirmarAntes);
  const aplicado = useChat((s) => s.pedidoAplicado);
  const streaming = useChat((s) => s.streaming);
  const desfazendo = useChat((s) => s.desfazendo);
  const aviso = useChat((s) => s.avisoDesfazer);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11 }}>
        <input
          type="checkbox"
          checked={confirmar}
          onChange={(e) => useChat.getState().definirConfirmar(e.target.checked)}
        />
        Confirmar antes de aplicar
      </label>
      {aplicado > 0 && !streaming ? (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            style={botao}
            disabled={!conectado || desfazendo}
            onClick={() => void useChat.getState().desfazerPedido()}
          >
            {desfazendo ? 'Desfazendo…' : 'Desfazer este pedido'}
          </button>
          <span style={legenda}>{aplicado === 1 ? '1 lote aplicado' : `${aplicado} lotes aplicados`}</span>
        </div>
      ) : null}
      {aviso ? (
        <div role="status" style={legenda}>
          {aviso}
        </div>
      ) : null}
    </div>
  );
}
