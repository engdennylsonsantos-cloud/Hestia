/**
 * Campo de modelo com catálogo do provedor (`<datalist>`), busca manual e fallback digitado.
 */

import { useEffect, useState, type ReactElement } from 'react';
import { useChatI18n } from './i18n.ts';
import { contarModelos } from './modelos.ts';
import { presetDe, type ProvedorId } from './presets.ts';
import { useChat } from './store.ts';
import { Botao } from '../ui/kit/index.ts';

/** OpenAI/OpenRouter/OpenCode Go não listam sem credencial; Ollama/LM Studio (e Custom) listam localmente. */
const exigeChave = (id: ProvedorId): boolean => id === 'openai' || id === 'openrouter' || id === 'opencode';

export interface CampoModeloProps {
  readonly provedor: ProvedorId;
  readonly baseUrl: string;
  readonly chave: string;
  readonly modelo: string;
  readonly chaveNoBridge?: boolean;
  readonly onModelo: (valor: string) => void;
}

export function CampoModelo({ provedor, baseUrl, chave, modelo, chaveNoBridge = false, onModelo }: CampoModeloProps): ReactElement {
  const s = useChatI18n();
  const modoNativo = useChat((st) => st.modoNativo);
  const modelos = useChat((st) => st.modelos);
  const buscando = useChat((st) => st.buscandoModelos);
  const erroStore = useChat((st) => st.erroModelos);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const erro = erroLocal ?? erroStore;

  useEffect(() => {
    setErroLocal(null);
  }, [provedor, baseUrl, chave]);

  const buscar = (): void => {
    const base = baseUrl.trim();
    if (!base) {
      setErroLocal(s.missingBaseUrl);
      return;
    }
    if (exigeChave(provedor) && !chave.trim() && !chaveNoBridge) {
      setErroLocal(s.missingKeyForModels(presetDe(provedor).label, modoNativo));
      return;
    }
    setErroLocal(null);
    void useChat.getState().buscarModelos({ baseUrl: base, ...(chave.trim() ? { apiKey: chave.trim() } : {}) });
  };

  return (
    <>
      <div className="chat-row-nowrap">
        <input
          aria-label={s.modelInputLabel}
          list="modelos-disponiveis"
          value={modelo}
          onChange={(e) => {
            onModelo(e.target.value);
            setErroLocal(null);
          }}
          placeholder={modelos.length > 0 ? s.modelPlaceholderList : 'gpt-4o-mini'}
          autoComplete="off"
          spellCheck={false}
          className="chat-input chat-grow"
        />
        <datalist id="modelos-disponiveis">
          {modelos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.ownedBy ?? ''}
            </option>
          ))}
        </datalist>
        <Botao
          variante="small"
          disabled={buscando || !baseUrl.trim()}
          onClick={buscar}
          aria-label={s.fetchModels}
        >
          {buscando ? s.fetchingModels : modelos.length > 0 ? s.refreshModels : s.fetchModels}
        </Botao>
      </div>
      {erro ? (
        <div role="alert" className="chat-falha-inline">
          {erro}
          {s.modelFallbackSuffix}
        </div>
      ) : (
        <div className="chat-legenda" aria-live="polite">
          {buscando
            ? s.fetchingCatalog
            : modelos.length > 0
              ? s.catalogCountHint(contarModelos(modelos.length))
              : s.fetchOrTypeHint}
        </div>
      )}
    </>
  );
}
