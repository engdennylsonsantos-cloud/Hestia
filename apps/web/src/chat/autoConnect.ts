/**
 * Auto-conexão do painel quando o launcher abre o app com `?agent=1&token=…&port=…`.
 *
 * Só vale em endereço local (loopback): em site público o token na URL é ignorado. O token é usado uma vez para o
 * pareamento e não é guardado em lugar nenhum — nem no store, nem em `localStorage`. Uma única tentativa por
 * carregamento: falhou, o painel mostra o erro normal e o humano conecta à mão.
 */

import { AGENT_DEFAULT_PORT, AGENT_MAX_TOKEN, AGENT_MIN_TOKEN } from '../session/wsProtocol.ts';

export interface ConexaoDaUrl {
  readonly port: number;
  readonly token: string;
}

const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function lerConexaoDaUrl(search: string, host: string): ConexaoDaUrl | null {
  if (!HOSTS_LOCAIS.has(host)) return null;
  const params = new URLSearchParams(search);
  const token = params.get('token')?.trim() ?? '';
  if (token.length < AGENT_MIN_TOKEN || token.length > AGENT_MAX_TOKEN || /\s/.test(token)) return null;
  const bruto = Number(params.get('port') ?? AGENT_DEFAULT_PORT);
  const port = Number.isInteger(bruto) && bruto >= 1024 && bruto <= 65535 ? bruto : AGENT_DEFAULT_PORT;
  return { port, token };
}

export interface AutoConexaoPortas {
  /** Conecta ao bridge (o token fica só na memória do cliente). */
  readonly conectar: (port: number, token: string) => Promise<void>;
  /** Reflexo nos campos do painel; não persiste nada. */
  readonly preencher: (alvo: ConexaoDaUrl) => void;
  /** Já existe conexão? Então a URL não é usada. */
  readonly jaConectado?: () => boolean;
}

/** Devolve a função de uma tentativa; chamadas seguintes devolvem `null` sem reconectar. */
export function criarAutoConexao(portas: AutoConexaoPortas): (search: string, host: string) => Promise<ConexaoDaUrl | null> {
  let tentada = false;
  return async (search, host) => {
    if (tentada || portas.jaConectado?.()) return null;
    const alvo = lerConexaoDaUrl(search, host);
    if (!alvo) return null;
    tentada = true;
    portas.preencher(alvo);
    await portas.conectar(alvo.port, alvo.token);
    return alvo;
  };
}
