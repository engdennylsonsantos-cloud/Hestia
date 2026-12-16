import { useState, type CSSProperties, type ReactElement } from 'react';
import { sessions } from '../../session/host.ts';
import { connectAgent, disconnectAgent, stopAgents, useAgentUi } from '../../session/store.ts';
import { AGENT_DEFAULT_PORT, AGENT_MIN_TOKEN } from '../../session/wsClient.ts';

/*
 * Painel do agente (`?agent=1`): lista as sessões, deixa o humano SEGUIR a vista de uma delas, segurar/soltar a
 * ferramenta interativa da sessão, fechar uma sessão e parar tudo (kill switch). Também conecta o bridge local.
 *
 * Texto em português direto: superfície de depuração atrás de flag, fora do dicionário i18n do produto (PEDIDO ao i1
 * para traduzir quando o painel virar produto). O token nunca vai para `localStorage` — vive só neste estado.
 */

const botao: CSSProperties = {
  font: 'inherit',
  fontSize: 11,
  padding: '3px 8px',
  border: '1px solid var(--line, #c9c9c9)',
  borderRadius: 4,
  background: 'var(--sheet, #fff)',
  color: 'inherit',
  cursor: 'pointer',
};

const campo: CSSProperties = {
  font: 'inherit',
  fontSize: 11,
  padding: '3px 6px',
  border: '1px solid var(--line, #c9c9c9)',
  borderRadius: 4,
  background: 'var(--sheet, #fff)',
  color: 'inherit',
  minWidth: 0,
};

const legenda: CSSProperties = { fontSize: 11, opacity: 0.75 };

const mensagemDe = (erro: unknown): string => (erro instanceof Error ? erro.message : String(erro)).slice(0, 240);

const vistaDe = (view: { kind: string; levelId?: string; sectionId?: string }): string =>
  view.kind === 'plan' ? `planta · ${view.levelId ?? '—'}` : view.kind === 'section' ? `corte · ${view.sectionId ?? '—'}` : '3D';

export function AgentSessions(): ReactElement {
  const lista = useAgentUi((s) => s.sessions);
  const lock = useAgentUi((s) => s.lock);
  const follow = useAgentUi((s) => s.follow);
  const audit = useAgentUi((s) => s.audit);
  const client = useAgentUi((s) => s.client);
  const [porta, setPorta] = useState(String(AGENT_DEFAULT_PORT));
  const [token, setToken] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  // Começa recolhido: o Assistente já conecta/pareia sozinho; este painel é só depuração (sessões MCP, auditoria).
  const [aberto, setAberto] = useState(false);

  const ocupado = client.status === 'connecting' || client.status === 'pairing';
  const conectado = client.status === 'ready';

  const conectar = (): void => {
    setErro(null);
    const numero = Number(porta);
    if (!Number.isInteger(numero) || numero < 1024 || numero > 65535) {
      setErro('Porta inválida (1024..65535).');
      return;
    }
    if (token.trim().length < AGENT_MIN_TOKEN) {
      setErro(`Token 1.1 curto: mínimo ${AGENT_MIN_TOKEN} caracteres.`);
      return;
    }
    void connectAgent(numero, token).catch((e: unknown) => setErro(mensagemDe(e)));
  };

  const comErro = (acao: () => void): void => {
    setErro(null);
    try {
      acao();
    } catch (e) {
      setErro(mensagemDe(e));
    }
  };

  if (!aberto) {
    return (
      <button
        type="button"
        data-testid="agent-sessions-abrir"
        onClick={() => setAberto(true)}
        style={{ ...botao, position: 'absolute', right: 130, bottom: 12, zIndex: 40, boxShadow: '0 2px 8px rgba(0,0,0,.2)' }}
      >
        Agentes ({lista.length})
      </button>
    );
  }

  return (
    <aside
      role="complementary"
      aria-label="Sessões de agente"
      data-testid="agent-sessions"
      style={{
        position: 'absolute',
        right: 12,
        bottom: 12,
        zIndex: 40,
        width: 340,
        maxHeight: '70vh',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 10,
        fontSize: 12,
        background: 'var(--sheet, #fff)',
        border: '1px solid var(--line, #c9c9c9)',
        borderRadius: 6,
        boxShadow: '0 6px 20px rgba(0,0,0,.18)',
        overflow: 'auto',
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <strong style={{ flex: 1 }}>Agentes</strong>
        <span style={legenda}>{client.status}</span>
        <button type="button" onClick={() => setAberto(false)} style={botao} aria-label="Fechar painel de agentes">
          ×
        </button>
      </header>

      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          aria-label="Porta do bridge"
          value={porta}
          onChange={(e) => setPorta(e.target.value)}
          inputMode="numeric"
          style={{ ...campo, width: 62 }}
        />
        <input
          aria-label="Token 1.1"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          type="password"
          autoComplete="off"
          placeholder="token 1.1"
          style={{ ...campo, flex: 1 }}
        />
        {conectado || ocupado ? (
          <button type="button" onClick={() => disconnectAgent()} style={botao} disabled={ocupado}>
            Desconectar
          </button>
        ) : (
          <button type="button" onClick={conectar} style={botao} disabled={ocupado}>
            Conectar
          </button>
        )}
      </div>
      <div style={legenda}>{client.message}</div>
      {erro ? <div style={{ color: '#b53a2a', fontSize: 11 }}>{erro}</div> : null}

      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <strong style={{ flex: 1 }}>Sessões ({lista.length})</strong>
        <button
          type="button"
          onClick={() => {
            const fechadas = stopAgents();
            setErro(fechadas.length ? null : 'Nenhuma sessão de agente aberta.');
          }}
          style={{ ...botao, color: '#b53a2a' }}
        >
          Parar tudo
        </button>
      </div>

      {lista.length === 0 ? <div style={legenda}>Nenhum agente conectado. Sessões aparecem aqui quando o bridge abre.</div> : null}

      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {lista.map((s) => (
          <li key={s.id} style={{ borderTop: '1px solid var(--line, #e4e4e4)', paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 9, background: s.color, flex: '0 0 auto' }} />
              <span style={{ fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</span>
              <span style={legenda}>{s.agent ?? 'humano'}</span>
            </div>
            <div style={legenda}>
              {vistaDe(s.view)} · {s.selection.length} selecionado(s) · cursor {s.cursor.x.toFixed(2)}, {s.cursor.y.toFixed(2)} {/* units-ok: coordenada crua do cursor no painel de depuração do agente */}
              {lock === s.id ? ' · ferramenta' : ''}
              {follow === s.id ? ' · seguindo' : ''}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => comErro(() => (follow === s.id ? sessions.follow(null) : sessions.follow(s.id)))}
                style={botao}
              >
                {follow === s.id ? 'Parar de seguir' : 'Seguir'}
              </button>
              <button
                type="button"
                onClick={() => comErro(() => (lock === s.id ? sessions.releaseTool(s.id) : sessions.acquireTool(s.id)))}
                style={botao}
              >
                {lock === s.id ? 'Soltar ferramenta' : 'Segurar ferramenta'}
              </button>
              <button type="button" onClick={() => comErro(() => sessions.close(s.id))} style={botao}>
                Parar
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div>
        <strong style={{ fontSize: 11 }}>Auditoria (últimas 8)</strong>
        {audit.length === 0 ? <div style={legenda}>Sem entradas.</div> : null}
        <ul style={{ listStyle: 'none', margin: '4px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {audit.slice(-8).reverse().map((e, i) => (
            <li key={`${e.at}-${i}`} style={{ fontFamily: 'monospace', fontSize: 10, opacity: e.ok ? 0.8 : 1, color: e.ok ? 'inherit' : '#b53a2a' }}>
              {new Date(e.at).toLocaleTimeString()} · {e.sessionId} · {e.action}
              {e.detail ? ` · ${e.detail}` : ''}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
