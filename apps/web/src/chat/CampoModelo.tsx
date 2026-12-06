/**
 * Campo de modelo com catálogo do provedor (`<datalist>`), busca manual e fallback digitado.
 *
 * O pai guarda provedor/base/chave/modelo; o catálogo vem do store do chat (`chat.models`). Nada é buscado
 * automaticamente: só no clique, para não surpreender com rede ao abrir o painel. O filtro é nativo do `<datalist>`.
 */

import { useEffect, useState, type CSSProperties, type ReactElement } from 'react';
import { useChat } from './store.ts';
import { contarModelos } from './modelos.ts';
import { presetDe, type ProvedorId } from './presets.ts';

const campo: CSSProperties = {
  font: 'inherit',
  fontSize: 11,
  padding: '4px 6px',
  border: '1px solid var(--line, #c9c9c9)',
  borderRadius: 4,
  background: 'var(--sheet, #fff)',
  color: 'inherit',
  minWidth: 0,
};

const botao: CSSProperties = { ...campo, padding: '4px 9px', cursor: 'pointer' };
const legenda: CSSProperties = { fontSize: 10, opacity: 0.7 };
const falha: CSSProperties = { fontSize: 11, color: '#b53a2a' };

/** OpenAI/OpenRouter/OpenCode Go não listam sem credencial; Ollama/LM Studio (e Custom) listam localmente. */
const exigeChave = (id: ProvedorId): boolean => id === 'openai' || id === 'openrouter' || id === 'opencode';

export interface CampoModeloProps {
  readonly provedor: ProvedorId;
  readonly baseUrl: string;
  readonly chave: string;
  readonly modelo: string;
  /** O bridge já tem uma chave salva: ele a usa se a base for a mesma, então o campo pode ficar vazio. */
  readonly chaveNoBridge?: boolean;
  readonly onModelo: (valor: string) => void;
}

export function CampoModelo({ provedor, baseUrl, chave, modelo, chaveNoBridge = false, onModelo }: CampoModeloProps): ReactElement {
  const modelos = useChat((s) => s.modelos);
  const buscando = useChat((s) => s.buscandoModelos);
  const erroStore = useChat((s) => s.erroModelos);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const erro = erroLocal ?? erroStore;

  // Provedor/base/chave novos invalidam o aviso local; o erro do RPC só some na próxima busca (ou ao trocar de base).
  useEffect(() => {
    setErroLocal(null);
  }, [provedor, baseUrl, chave]);

  const buscar = (): void => {
    const base = baseUrl.trim();
    if (!base) {
      setErroLocal('Informe a URL base do provedor antes de buscar os modelos.');
      return;
    }
    if (exigeChave(provedor) && !chave.trim() && !chaveNoBridge) {
      setErroLocal(`Informe a chave do ${presetDe(provedor).label} para buscar os modelos (ela fica só no bridge).`);
      return;
    }
    setErroLocal(null);
    void useChat.getState().buscarModelos({ baseUrl: base, ...(chave.trim() ? { apiKey: chave.trim() } : {}) });
  };

  return (
    <>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          aria-label="Modelo do provedor"
          list="modelos-disponiveis"
          value={modelo}
          onChange={(e) => {
            onModelo(e.target.value);
            setErroLocal(null);
          }}
          placeholder={modelos.length > 0 ? 'escolha na lista ou digite' : 'gpt-4o-mini'}
          autoComplete="off"
          spellCheck={false}
          style={{ ...campo, flex: 1 }}
        />
        <datalist id="modelos-disponiveis">
          {modelos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.ownedBy ?? ''}
            </option>
          ))}
        </datalist>
        <button
          type="button"
          style={botao}
          disabled={buscando || !baseUrl.trim()}
          onClick={buscar}
          aria-label="Buscar modelos do provedor"
        >
          {buscando ? 'Buscando…' : modelos.length > 0 ? 'Atualizar' : 'Buscar modelos'}
        </button>
      </div>
      {erro ? (
        <div role="alert" style={falha}>
          {erro} O campo do modelo continua aceitando o nome digitado.
        </div>
      ) : (
        <div style={legenda} aria-live="polite">
          {buscando
            ? 'Consultando o catálogo do provedor…'
            : modelos.length > 0
              ? `${contarModelos(modelos.length)} na lista; digite para filtrar.`
              : 'Use “Buscar modelos” ou digite o nome do modelo.'}
        </div>
      )}
    </>
  );
}
