/** Handshake HTTP do servidor WS: parsing do cabeçalho, validação e resposta de erro. Sem dependências. */

import { Buffer } from 'node:buffer';

export const MAX_HTTP_HEAD = 16 * 1024;

export interface HttpHead {
  readonly method: string;
  readonly target: string;
  readonly headers: ReadonlyMap<string, string>;
}

/** Interpreta o cabeçalho (sem `\r\n\r\n`) em método, alvo e headers minúsculos. */
export function parseHttpHead(texto: string): HttpHead {
  const linhas = texto.split('\r\n');
  const [method = '', target = ''] = (linhas[0] ?? '').split(' ');
  const headers = new Map<string, string>();
  for (const linha of linhas.slice(1)) {
    const corte = linha.indexOf(':');
    if (corte > 0) headers.set(linha.slice(0, corte).trim().toLowerCase(), linha.slice(corte + 1).trim());
  }
  return { method, target, headers };
}

export type HandshakeCheck =
  | { readonly ok: true; readonly key: string }
  | { readonly ok: false; readonly status: number; readonly message: string };

/** Confere método/caminho, `Upgrade`, `Connection`, versão 13 e presença da chave. */
export function checkHandshake(head: HttpHead): HandshakeCheck {
  const caminho = (head.target.split('?')[0] ?? '');
  if (head.method !== 'GET' || (caminho !== '/agent' && caminho !== '/' && caminho !== '')) {
    return { ok: false, status: 400, message: 'use GET /agent' };
  }
  if ((head.headers.get('upgrade') ?? '').toLowerCase() !== 'websocket') {
    return { ok: false, status: 400, message: 'Upgrade: websocket ausente' };
  }
  const conexao = (head.headers.get('connection') ?? '').toLowerCase().split(',').map((v) => v.trim());
  if (!conexao.includes('upgrade')) {
    return { ok: false, status: 400, message: 'Connection: Upgrade ausente' };
  }
  if (head.headers.get('sec-websocket-version') !== '13') {
    return { ok: false, status: 426, message: 'Sec-WebSocket-Version: 13 é obrigatório' };
  }
  const key = head.headers.get('sec-websocket-key');
  if (!key) return { ok: false, status: 400, message: 'Sec-WebSocket-Key ausente' };
  return { ok: true, key };
}

/** Resposta HTTP de erro pronta (conexão fechada em seguida). */
export function httpResponse(status: number, motivo: string): string {
  const corpo = `${motivo}\n`;
  return (
    `HTTP/1.1 ${status} ${statusText(status)}\r\n` +
    'Connection: close\r\n' +
    'Content-Type: text/plain; charset=utf-8\r\n' +
    `Content-Length: ${Buffer.byteLength(corpo)}\r\n\r\n${corpo}`
  );
}

function statusText(status: number): string {
  if (status === 400) return 'Bad Request';
  if (status === 403) return 'Forbidden';
  if (status === 426) return 'Upgrade Required';
  if (status === 431) return 'Request Header Fields Too Large';
  if (status === 503) return 'Service Unavailable';
  return 'Error';
}
