import { useState, type ReactElement } from 'react';
import { MAX_CRITICO_ROUNDS } from '@hestia/action-api';
import { useChatI18n, type ChatStrings } from '../../chat/i18n.ts';
import { useChat } from '../../chat/store.ts';
import type { ChatCriticReport, ChatCriticSeverity } from '../../chat/types.ts';
import { Botao } from '../kit/index.ts';

function rotuloNivel(nivel: ChatCriticSeverity, s: ChatStrings): string {
  if (nivel === 'grave') return s.criticGrave;
  if (nivel === 'importante') return s.criticImportant;
  return s.criticNote;
}

export function ChatCriticoCard({
  relatorio,
  aoFechar,
}: {
  readonly relatorio: ChatCriticReport;
  readonly aoFechar: () => void;
}): ReactElement {
  const s = useChatI18n();
  const [aberto, setAberto] = useState(relatorio.grave > 0 || relatorio.importante > 0);
  const total = relatorio.achados.length;
  const multiPav = relatorio.porPavimento.length > 1;
  const notaTxt = Number.isInteger(relatorio.notaGeral) ? String(relatorio.notaGeral) : relatorio.notaGeral.toFixed(1); // units-ok: nota do crítico (0–10), número puro

  return (
    <section aria-label={s.criticAria} className="chat-critico" data-testid="chat-critico">
      <div className="chat-critico-topo">
        <strong className="chat-critico-tit">{s.criticTitle}</strong>
        <span className="chat-critico-nota">{s.criticScore(notaTxt)}</span>
        {typeof relatorio.rodada === 'number' && relatorio.rodada > 0 ? (
          <span className="chat-rec-badge">{s.criticRound(relatorio.rodada, MAX_CRITICO_ROUNDS)}</span>
        ) : null}
        <Botao variante="small" onClick={aoFechar} aria-label={s.criticDismissAria}>
          ×
        </Botao>
      </div>

      <div className="chat-critico-contadores">
        {relatorio.grave > 0 ? (
          <span className="chat-critico-pill chat-critico-grave">
            {s.criticGrave}: {relatorio.grave}
          </span>
        ) : null}
        {relatorio.importante > 0 ? (
          <span className="chat-critico-pill chat-critico-imp">
            {s.criticImportant}: {relatorio.importante}
          </span>
        ) : null}
        {relatorio.observacao > 0 ? (
          <span className="chat-critico-pill chat-critico-obs">
            {s.criticNote}: {relatorio.observacao}
          </span>
        ) : null}
        {total === 0 ? <span className="chat-legenda">{s.criticNoIssues}</span> : null}
        {total > 0 ? (
          <div className="chat-push-right">
            <Botao variante="small" onClick={() => setAberto((v) => !v)}>
              {aberto ? s.criticHideFindings : s.criticShowFindings(total)}
            </Botao>
          </div>
        ) : null}
      </div>

      {multiPav ? (
        <div className="chat-critico-pavs">
          <span className="chat-legenda">{s.criticFloorsLabel}: </span>
          {relatorio.porPavimento.map((pv) => (
            <span key={pv.pavimentoId} className="chat-rec-badge">
              {pv.nome}: {pv.nota}/10
            </span>
          ))}
        </div>
      ) : null}

      {aberto && total > 0 ? (
        <ul className="chat-critico-lista">
          {relatorio.achados.map((a, idx) => (
            <li key={`${a.regraId}-${a.pavimentoId}-${idx}`} className="chat-critico-item">
              <div className="chat-critico-item-cab">
                <span className={`chat-critico-pill chat-critico-${a.nivel === 'grave' ? 'grave' : a.nivel === 'importante' ? 'imp' : 'obs'}`}>
                  {rotuloNivel(a.nivel, s)}
                </span>
                {multiPav && a.pavimentoNome ? <span className="chat-rec-badge">{a.pavimentoNome}</span> : null}
                <strong className="chat-critico-item-tit">{a.titulo}</strong>
              </div>
              <div className="chat-critico-msg">{a.mensagem}</div>
              {a.sugestao ? (
                <div className="chat-legenda">
                  {s.criticSuggestionPrefix} {a.sugestao}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Painel simples dos achados arquitetônicos do projeto atual ligado ao `useChat`. */
export function ChatCritico(): ReactElement | null {
  const critico = useChat((st) => st.critico);
  if (!critico) return null;
  return <ChatCriticoCard relatorio={critico} aoFechar={() => useChat.getState().limparCritico()} />;
}
