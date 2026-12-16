/**
 * Auto-conexão do painel quando o launcher abre o app com `?agent=1&token=…&port=…`.
 *
 * Só vale em endereço local (loopback): em site público o token na URL é ignorado. O token é usado uma vez para o
 * pareamento e não é guardado em lugar nenhum — nem no store, nem em `localStorage`. Uma única tentativa por
 * carregamento: falhou, o painel mostra o erro normal e o humano conecta à mão.
 */

import { AGENT_DEFAULT_PORT, AGENT_MAX_TOKEN, AGENT_MIN_TOKEN } from '../session/wsProtocol.ts';

export interface ParametrosConexaoDaUrl {
  readonly port?: number;
  readonly token?: string;
}

export interface ConexaoDaUrl {
  readonly port: number;
  readonly token: string;
}

const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Extrai `?port=` e `?token=` da URL apenas em endereço local (loopback).
 * A porta válida é lida mesmo quando o token não vem na URL.
 */
export function lerParametrosConexaoDaUrl(search: string, host: string): ParametrosConexaoDaUrl {
  if (!HOSTS_LOCAIS.has(host)) return {};
  const params = new URLSearchParams(search);
  const bruto = params.get('port');
  const numero = bruto !== null && bruto.trim() !== '' ? Number(bruto) : NaN;
  const port = Number.isInteger(numero) && numero >= 1024 && numero <= 65535 ? numero : undefined;
  const rawToken = params.get('token')?.trim() ?? '';
  const token =
    rawToken.length >= AGENT_MIN_TOKEN && rawToken.length <= AGENT_MAX_TOKEN && !/\s/.test(rawToken)
      ? rawToken
      : undefined;
  return {
    ...(port !== undefined ? { port } : {}),
    ...(token !== undefined ? { token } : {}),
  };
}

export function lerConexaoDaUrl(search: string, host: string): ConexaoDaUrl | null {
  const { port, token } = lerParametrosConexaoDaUrl(search, host);
  if (!token) return null;
  return { port: port ?? AGENT_DEFAULT_PORT, token };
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
