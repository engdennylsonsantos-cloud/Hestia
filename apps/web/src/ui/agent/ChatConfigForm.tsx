import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { CampoModelo } from '../../chat/CampoModelo.tsx';
import { useChatI18n, type ChatStrings } from '../../chat/i18n.ts';
import { contarModelos } from '../../chat/modelos.ts';
import { PROVEDORES, presetDe, presetParaBaseUrl, type ProvedorId } from '../../chat/presets.ts';
import { separarModelosRecomendados, type PerfilModelo } from '../../chat/recomendados.ts';
import { useChat } from '../../chat/store.ts';
import { Botao, ListaSuspensa } from '../kit/index.ts';

function provedorInicial(): { id: ProvedorId; baseUrl: string; model: string } {
  const { configBaseUrl, configModel } = useChat.getState();
  if (configBaseUrl) return { id: presetParaBaseUrl(configBaseUrl), baseUrl: configBaseUrl, model: configModel };
  const primeiro = presetDe('openai');
  return { id: primeiro.id, baseUrl: primeiro.baseUrl, model: primeiro.model };
}

function seloDe(perfil: PerfilModelo, s: ChatStrings): string {
  if (perfil === 'principal') return s.badgePrincipal;
  if (perfil === 'equilibrado') return s.badgeEquilibrado;
  return s.badgeRapido;
}

export function ChatConfigForm(): ReactElement {
  const s = useChatI18n();
  const modoNativo = useChat((st) => st.modoNativo);
  const info = useChat((st) => st.info);
  const saving = useChat((st) => st.saving);
  const configError = useChat((st) => st.configError);
  const modelos = useChat((st) => st.modelos);
  const buscando = useChat((st) => st.buscandoModelos);
  const erroModelos = useChat((st) => st.erroModelos);
  const baseDaLista = useChat((st) => st.modelosBaseUrl);
  const provedorDaLista = useChat((st) => st.modelosProvedor);
  const [avancado, setAvancado] = useState(false);
  const [chave, setChave] = useState('');
  const [escolhido, setEscolhido] = useState('');
  const [mostrarMais, setMostrarMais] = useState(false);
  const [filtroOutros, setFiltroOutros] = useState('');
  const [provedor, setProvedor] = useState<ProvedorId>(() => provedorInicial().id);
  const [baseUrl, setBaseUrl] = useState(() => provedorInicial().baseUrl);
  const [modelo, setModelo] = useState(() => provedorInicial().model);
  const listouSalva = useRef(false);

  const chaveSalva = info?.keyOnBridge === true;
  const { recomendados, outros } = useMemo(
    () => separarModelosRecomendados(modelos, baseDaLista ?? info?.baseUrl, provedorDaLista ?? info?.provider),
    [modelos, baseDaLista, info?.baseUrl, provedorDaLista, info?.provider],
  );
  const outrosFiltrados = useMemo(() => {
    const q = filtroOutros.trim().toLowerCase();
    if (!q) return outros;
    return outros.filter((m) => m.id.toLowerCase().includes(q));
  }, [outros, filtroOutros]);

  useEffect(() => {
    if (!chaveSalva || avancado || listouSalva.current) return;
    listouSalva.current = true;
    void useChat.getState().buscarModelos({});
  }, [chaveSalva, avancado]);

  useEffect(() => {
    if (modelos.length === 0) {
      setEscolhido('');
      setMostrarMais(false);
      setFiltroOutros('');
      return;
    }
    const dele = info?.model ?? '';
    setEscolhido((atual) => {
      if (modelos.some((m) => m.id === atual)) return atual;
      if (dele && modelos.some((m) => m.id === dele)) return dele;
      return recomendados[0]?.model.id ?? modelos[0]?.id ?? '';
    });
    if (dele && outros.some((m) => m.id === dele)) setMostrarMais(true);
  }, [modelos, recomendados, outros, info?.model]);

  const detectar = (): void => {
    if (!chave.trim()) return;
    void useChat.getState().buscarModelos({ apiKey: chave.trim() });
  };

  const salvarSimples = (): void => {
    const base = baseDaLista ?? info?.baseUrl ?? '';
    if (!base || !escolhido) return;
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
    if (!preset.baseUrl) return;
    setBaseUrl(preset.baseUrl);
    setModelo(preset.model);
  };

  const rodape = (
    <>
      {configError ? (
        <div role="alert" className="chat-falha-inline">
          {configError}
        </div>
      ) : null}
      <div className="chat-legenda">{modoNativo ? s.configFootnoteKeyring : s.configFootnoteBridge}</div>
    </>
  );

  if (!avancado) {
    const pronto = modelos.length > 0 && (chaveSalva || baseDaLista !== null);
    const valorOutros = outrosFiltrados.some((m) => m.id === escolhido) ? escolhido : (outrosFiltrados[0]?.id ?? '');
    return (
      <form
        aria-label={s.configFormAria}
        onSubmit={(e) => {
          e.preventDefault();
          if (pronto) salvarSimples();
          else if (!chaveSalva) detectar();
        }}
        className="chat-secao"
      >
        {chaveSalva ? (
          <div className="chat-row">
            <span className="chat-legenda chat-grow">
              {modoNativo ? s.keySavedKeyring(info?.provider) : s.keySavedBridge(info?.provider)}
            </span>
            {modoNativo ? (
              <Botao
                variante="small"
                disabled={saving}
                onClick={() => {
                  listouSalva.current = false;
                  void useChat.getState().esquecerChave();
                }}
              >
                {saving ? s.forgettingKey : s.forgetKey}
              </Botao>
            ) : null}
          </div>
        ) : (
          <>
            <div className="chat-legenda">{modoNativo ? s.simpleIntroKeyring : s.simpleIntroBridge}</div>
            <input
              aria-label={s.apiKeyLabel}
              type="password"
              autoComplete="off"
              value={chave}
              onChange={(e) => {
                setChave(e.target.value);
                useChat.getState().limparModelos();
              }}
              placeholder={s.apiKeyPlaceholder}
              className="chat-input"
            />
            <div>
              <Botao variante="small" disabled={buscando || !chave.trim()} onClick={detectar}>
                {buscando ? s.detecting : s.detectProvider}
              </Botao>
            </div>
          </>
        )}
        {buscando && chaveSalva ? <div className="chat-legenda">{s.listingModels}</div> : null}
        {erroModelos ? (
          <div role="alert" className="chat-falha-inline">
            {erroModelos}
          </div>
        ) : null}
        {pronto ? (
          <>
            <div className="chat-legenda" aria-live="polite">
              {s.modelsReleased(provedorDaLista ?? info?.provider, contarModelos(modelos.length))}
            </div>
            <div className="chat-legenda">{s.recommendedModels}</div>
            <div className="chat-rec-list" role="group" aria-label={s.recommendedModels}>
              {recomendados.map((item) => {
                const ativo = escolhido === item.model.id;
                return (
                  <button
                    key={item.model.id}
                    type="button"
                    className={`chat-rec-item${ativo ? ' on' : ''}`}
                    aria-pressed={ativo}
                    onClick={() => setEscolhido(item.model.id)}
                  >
                    <span className="chat-rec-id">{item.model.id}</span>
                    <span className="chat-rec-badge">{seloDe(item.perfil, s)}</span>
                  </button>
                );
              })}
            </div>
            {outros.length > 0 ? (
              <>
                <button
                  type="button"
                  className="chat-link chat-link-esq"
                  aria-expanded={mostrarMais}
                  onClick={() => setMostrarMais((v) => !v)}
                >
                  {mostrarMais ? s.hideMoreModels : s.moreModels(outros.length)}
                </button>
                {mostrarMais ? (
                  <div className="chat-col">
                    <input
                      aria-label={s.filterModelsPlaceholder}
                      value={filtroOutros}
                      onChange={(e) => setFiltroOutros(e.target.value)}
                      placeholder={s.filterModelsPlaceholder}
                      className="chat-input"
                    />
                    {outrosFiltrados.length > 0 ? (
                      <ListaSuspensa
                        ariaLabel={s.modelSelectLabel}
                        value={valorOutros}
                        opcoes={outrosFiltrados.map((m) => ({ valor: m.id, rotulo: m.id }))}
                        onChange={(id) => setEscolhido(id)}
                        className="chat-lista-ctl"
                      />
                    ) : (
                      <div className="chat-legenda">{s.noModelsMatch}</div>
                    )}
                  </div>
                ) : null}
              </>
            ) : null}
            <div className="chat-row">
              <Botao type="submit" variante="primary" disabled={saving || !escolhido}>
                {saving ? s.saving : s.useThisModel}
              </Botao>
              <button type="button" className="chat-link" onClick={() => useChat.getState().closeConfig()}>
                {s.configureLater}
              </button>
            </div>
          </>
        ) : (
          <div className="chat-row">
            <button type="button" className="chat-link" onClick={() => useChat.getState().closeConfig()}>
              {s.configureLater}
            </button>
          </div>
        )}
        <button
          type="button"
          className="chat-link chat-link-esq"
          onClick={() => {
            useChat.getState().limparModelos();
            setAvancado(true);
          }}
        >
          {s.advancedLink}
        </button>
        {rodape}
      </form>
    );
  }

  return (
    <form
      aria-label={s.configAdvancedAria}
      onSubmit={(e) => {
        e.preventDefault();
        salvarAvancado();
      }}
      className="chat-secao"
    >
      <div className="chat-legenda">{modoNativo ? s.advancedIntroKeyring : s.advancedIntroBridge}</div>
      <ListaSuspensa
        ariaLabel={s.providerLabel}
        value={provedor}
        opcoes={PROVEDORES.map((p) => ({ valor: p.id, rotulo: p.label }))}
        onChange={escolherProvedor}
        className="chat-lista-ctl"
      />
      <input
        aria-label={s.baseUrlLabel}
        value={baseUrl}
        onChange={(e) => {
          setBaseUrl(e.target.value);
          useChat.getState().limparModelos();
        }}
        placeholder="https://api.openai.com/v1"
        className="chat-input"
      />
      <CampoModelo
        provedor={provedor}
        baseUrl={baseUrl}
        chave={chave}
        modelo={modelo}
        chaveNoBridge={chaveSalva}
        onModelo={setModelo}
      />
      <input
        aria-label={s.providerKeyLabel}
        type="password"
        autoComplete="off"
        value={chave}
        onChange={(e) => setChave(e.target.value)}
        placeholder={
          presetDe(provedor).local
            ? s.placeholderLocal
            : chaveSalva
              ? modoNativo
                ? s.placeholderReuseKeyring
                : s.placeholderReuseBridge
              : s.apiKeyPlaceholder
        }
        className="chat-input"
      />
      <div className="chat-row">
        <Botao type="submit" variante="primary" disabled={saving}>
          {saving ? s.saving : s.save}
        </Botao>
        <button
          type="button"
          className="chat-link"
          onClick={() => {
            setChave('');
            useChat.getState().limparModelos();
            listouSalva.current = false;
            setAvancado(false);
          }}
        >
          {s.backToSimple}
        </button>
      </div>
      {rodape}
    </form>
  );
}
