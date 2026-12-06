import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { useChat } from '../../chat/store.ts';
import { PROVEDORES, presetDe, presetParaBaseUrl, type ProvedorId } from '../../chat/presets.ts';
import { CampoModelo } from '../../chat/CampoModelo.tsx';
import { contarModelos } from '../../chat/modelos.ts';

/*
 * Configuração do provedor do chat. Três caminhos, do mais simples ao mais manual:
 *  1. o bridge já tem a chave (ambiente): a lista de modelos aparece direto, sem digitar nada;
 *  2. só a chave: o bridge detecta o provedor entre os conhecidos e lista os modelos que ela libera;
 *  3. "avançado: endereço personalizado": URL base + modelo digitado, como antes.
 * A chave vai ao bridge e não é guardada no app; as respostas do bridge trazem só ids/base/nome do provedor.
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
const campo: CSSProperties = { ...botao, padding: '4px 6px', cursor: 'text', minWidth: 0 };
const legenda: CSSProperties = { fontSize: 10, opacity: 0.7 };
const falha: CSSProperties = { fontSize: 11, color: '#b53a2a' };
const link: CSSProperties = { ...botao, border: 'none', background: 'transparent', textDecoration: 'underline', padding: '4px 2px' };

/** Campos do modo avançado: retomam base/model lembrados ou começam no primeiro preset. */
function provedorInicial(): { id: ProvedorId; baseUrl: string; model: string } {
  const { configBaseUrl, configModel } = useChat.getState();
  if (configBaseUrl) return { id: presetParaBaseUrl(configBaseUrl), baseUrl: configBaseUrl, model: configModel };
  const primeiro = presetDe('openai');
  return { id: primeiro.id, baseUrl: primeiro.baseUrl, model: primeiro.model };
}

export function ChatConfigForm(): ReactElement {
  const info = useChat((s) => s.info);
  const saving = useChat((s) => s.saving);
  const configError = useChat((s) => s.configError);
  const modelos = useChat((s) => s.modelos);
  const buscando = useChat((s) => s.buscandoModelos);
  const erroModelos = useChat((s) => s.erroModelos);
  const baseDaLista = useChat((s) => s.modelosBaseUrl);
  const provedorDaLista = useChat((s) => s.modelosProvedor);
  const [avancado, setAvancado] = useState(false);
  const [chave, setChave] = useState('');
  const [escolhido, setEscolhido] = useState('');
  const [provedor, setProvedor] = useState<ProvedorId>(() => provedorInicial().id);
  const [baseUrl, setBaseUrl] = useState(() => provedorInicial().baseUrl);
  const [modelo, setModelo] = useState(() => provedorInicial().model);
  const listouSalva = useRef(false);

  const chaveSalva = info?.keyOnBridge === true;

  // Caminho 1: o bridge já tem a chave -> lista os modelos dela assim que o formulário abre (sem digitar chave).
  useEffect(() => {
    if (!chaveSalva || avancado || listouSalva.current) return;
    listouSalva.current = true;
    void useChat.getState().buscarModelos({});
  }, [chaveSalva, avancado]);

  // Mantém uma escolha válida: o modelo atual se ele está na lista, senão o primeiro.
  useEffect(() => {
    if (modelos.length === 0) {
      setEscolhido('');
      return;
    }
    setEscolhido((atual) => {
      if (modelos.some((m) => m.id === atual)) return atual;
      const dele = info?.model ?? '';
      return modelos.some((m) => m.id === dele) ? dele : (modelos[0]?.id ?? '');
    });
  }, [modelos, info?.model]);

  const detectar = (): void => {
    if (!chave.trim()) return;
    void useChat.getState().buscarModelos({ apiKey: chave.trim() });
  };

  const salvarSimples = (): void => {
    const base = baseDaLista ?? info?.baseUrl ?? '';
    if (!base || !escolhido) return;
    // Sem `apiKey`: o bridge liga a chave (salva ou detectada) à base escolhida; a chave não passa pelo app de novo.
    void useChat.getState().configurar({ baseUrl: base, model: escolhido }).then((ok) => {
      if (ok) setChave('');
    });
  };

  const salvarAvancado = (): void => {
    const req = { baseUrl, model: modelo, ...(chave.trim() ? { apiKey: chave.trim() } : {}) };
    void useChat.getState().configurar(req).then((ok) => {
      if (ok) setChave('');
    });
  };

  const escolherProvedor = (id: string): void => {
    const preset = presetDe(id);
    setProvedor(preset.id);
    useChat.getState().limparModelos();
    if (!preset.baseUrl) return; // Custom: mantém o que já foi digitado.
    setBaseUrl(preset.baseUrl);
    setModelo(preset.model);
  };

  const rodape = (
    <>
      {configError ? <div role="alert" style={falha}>{configError}</div> : null}
      <div style={legenda}>Só a URL base e o modelo ficam lembrados; a chave não é guardada no app.</div>
    </>
  );
  const moldura: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', borderBottom: '1px solid var(--line, #e4e4e4)' };

  if (!avancado) {
    const pronto = modelos.length > 0 && (chaveSalva || baseDaLista !== null);
    return (
      <form
        aria-label="Configurar o provedor"
        onSubmit={(e) => {
          e.preventDefault();
          if (pronto) salvarSimples();
          else if (!chaveSalva) detectar();
        }}
        style={moldura}
      >
        {chaveSalva ? (
          <div style={legenda}>
            Chave salva no bridge{info?.provider ? ` (${info.provider})` : ''}. Escolha o modelo.
          </div>
        ) : (
          <>
            <div style={legenda}>
              Cole a chave da IA: o bridge descobre o provedor e mostra os modelos que ela libera. A chave fica só no
              bridge — não é o token de conexão local.
            </div>
            <input
              aria-label="Chave da IA"
              type="password"
              autoComplete="off"
              value={chave}
              onChange={(e) => {
                setChave(e.target.value);
                useChat.getState().limparModelos();
              }}
              placeholder="cole a chave aqui"
              style={campo}
            />
            <div>
              <button type="button" style={botao} disabled={buscando || !chave.trim()} onClick={detectar}>
                {buscando ? 'Detectando…' : 'Detectar provedor'}
              </button>
            </div>
          </>
        )}
        {buscando && chaveSalva ? <div style={legenda}>Consultando o catálogo do provedor…</div> : null}
        {erroModelos ? <div role="alert" style={falha}>{erroModelos}</div> : null}
        {pronto ? (
          <>
            <div style={legenda} aria-live="polite">
              {provedorDaLista || info?.provider ? `Provedor: ${provedorDaLista ?? info?.provider}. ` : ''}
              {contarModelos(modelos.length)} liberados pela chave.
            </div>
            <select aria-label="Modelo" value={escolhido} onChange={(e) => setEscolhido(e.target.value)} style={campo}>
              {modelos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="submit" style={botao} disabled={saving || !escolhido}>
                {saving ? 'Salvando…' : 'Usar este modelo'}
              </button>
              <button type="button" style={link} onClick={() => useChat.getState().closeConfig()}>
                configurar depois
              </button>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" style={link} onClick={() => useChat.getState().closeConfig()}>
              configurar depois
            </button>
          </div>
        )}
        <button type="button" style={{ ...link, alignSelf: 'flex-start' }} onClick={() => { useChat.getState().limparModelos(); setAvancado(true); }}>
          avançado: endereço personalizado
        </button>
        {rodape}
      </form>
    );
  }

  return (
    <form
      aria-label="Configurar o provedor (avançado)"
      onSubmit={(e) => {
        e.preventDefault();
        salvarAvancado();
      }}
      style={moldura}
    >
      <div style={legenda}>Provedor OpenAI-compatible do bridge. A chave vai uma vez ao processo local, nunca ao app.</div>
      <select aria-label="Provedor do modelo" value={provedor} onChange={(e) => escolherProvedor(e.target.value)} style={campo}>
        {PROVEDORES.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <input
        aria-label="URL base do provedor"
        value={baseUrl}
        onChange={(e) => {
          setBaseUrl(e.target.value);
          useChat.getState().limparModelos();
        }}
        placeholder="https://api.openai.com/v1"
        style={campo}
      />
      <CampoModelo provedor={provedor} baseUrl={baseUrl} chave={chave} modelo={modelo} chaveNoBridge={chaveSalva} onModelo={setModelo} />
      <input
        aria-label="Chave da IA (provedor)"
        type="password"
        autoComplete="off"
        value={chave}
        onChange={(e) => setChave(e.target.value)}
        placeholder={presetDe(provedor).local ? 'vazio neste provedor local' : chaveSalva ? 'vazio: usa a chave salva no bridge (mesma base)' : 'cole a chave aqui'}
        style={campo}
      />
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="submit" style={botao} disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar'}
        </button>
        <button
          type="button"
          style={link}
          onClick={() => {
            setChave('');
            useChat.getState().limparModelos();
            listouSalva.current = false;
            setAvancado(false);
          }}
        >
          voltar ao modo simples
        </button>
      </div>
      {rodape}
    </form>
  );
}
