/**
 * Framing mínimo do RFC 6455 (lado servidor e lado cliente de teste), sem dependências.
 *
 * O bridge é servidor: exige quadros mascarados do app, aceita texto/continuação e os controles
 * close/ping/pong. Binário não faz parte do protocolo do agent host. O cliente de teste usa o mesmo
 * `encodeFrame` com `mask: true` (o WebSocket do navegador também mascara).
 */

import { Buffer } from 'node:buffer';
import { createHash, randomBytes } from 'node:crypto';

/** GUID do handshake (RFC 6455 §1.3). */
export const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/** Teto de um quadro (e de uma mensagem fragmentada) em bytes: 1 MiB. */
export const WS_MAX_PAYLOAD = 8 * 1024 * 1024;

export const WS_OPCODES = {
  continuation: 0x0,
  text: 0x1,
  binary: 0x2,
  close: 0x8,
  ping: 0x9,
  pong: 0xa,
} as const;

export type WsOpcode = (typeof WS_OPCODES)[keyof typeof WS_OPCODES];

/** Violação de protocolo: o servidor fecha com `closeCode` (1002 por padrão, 1009 para tamanho). */
export class WsFrameError extends Error {
  constructor(
    message: string,
    readonly closeCode: number = 1002,
  ) {
    super(message);
    this.name = 'WsFrameError';
  }
}

/** Códigos de fechamento usados pelo bridge (RFC 6455 §7.4.1). */
export const WS_CLOSE = {
  normal: 1000,
  goingAway: 1001,
  protocol: 1002,
  unsupported: 1003,
  tooLarge: 1009,
  policy: 1008,
} as const;

export interface RawFrame {
  readonly fin: boolean;
  readonly opcode: number;
  readonly payload: Buffer;
}

/** Aceite do handshake: base64(SHA-1(chave + GUID)). */
export function acceptKey(secWebSocketKey: string): string {
  return createHash('sha1').update(`${secWebSocketKey}${WS_GUID}`).digest('base64');
}

/** Chave do cliente (16 bytes aleatórios em base64), usada pelo cliente de teste. */
export function clientKey(): string {
  return randomBytes(16).toString('base64');
}

export interface EncodeOptions {
  readonly opcode?: number;
  readonly fin?: boolean;
  /** Cliente mascara; servidor não. */
  readonly mask?: boolean;
}

/** Serializa um quadro. Payload acima de 1 MiB é recusado (o limite vale nos dois sentidos). */
export function encodeFrame(data: string | Uint8Array, options: EncodeOptions = {}): Buffer {
  const opcode = options.opcode ?? WS_OPCODES.text;
  const fin = options.fin ?? true;
  const payload = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
  if (payload.length > WS_MAX_PAYLOAD) {
    throw new WsFrameError(`payload grande demais: ${payload.length} bytes`, WS_CLOSE.tooLarge);
  }
  const primeiro = (fin ? 0x80 : 0x00) | (opcode & 0x0f);
  const mascara = options.mask === true;
  const bitsMascara = mascara ? 0x80 : 0x00;
  let cabecalho: Buffer;
  if (payload.length < 126) {
    cabecalho = Buffer.from([primeiro, bitsMascara | payload.length]);
  } else if (payload.length <= 0xffff) {
    cabecalho = Buffer.alloc(4);
    cabecalho[0] = primeiro;
    cabecalho[1] = bitsMascara | 126;
    cabecalho.writeUInt16BE(payload.length, 2);
  } else {
    cabecalho = Buffer.alloc(10);
    cabecalho[0] = primeiro;
    cabecalho[1] = bitsMascara | 127;
    cabecalho.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  if (!mascara) return Buffer.concat([cabecalho, payload]);
  const chave = randomBytes(4);
  const mascarado = Buffer.allocUnsafe(payload.length);
  for (let i = 0; i < payload.length; i += 1) {
    mascarado[i] = (payload[i] ?? 0) ^ (chave[i % 4] ?? 0);
  }
  return Buffer.concat([cabecalho, chave, mascarado]);
}

/** Quadro de controle (close/ping/pong): FIN, payload curto opcional. */
export function controlFrame(opcode: WsOpcode, payload: Uint8Array = new Uint8Array()): Buffer {
  if (payload.length > 125) throw new WsFrameError('controle com payload > 125 bytes');
  return encodeFrame(payload, { opcode, mask: false });
}

/** Payload de close: código de 2 bytes em big-endian + motivo UTF-8 curto. */
export function closePayload(code: number, reason = ''): Buffer {
  const motivo = Buffer.from(reason.slice(0, 100), 'utf8');
  const payload = Buffer.allocUnsafe(2 + motivo.length);
  payload.writeUInt16BE(code, 0);
  motivo.copy(payload, 2);
  return payload;
}

/**
 * Decodificador incremental de quadros do CLIENTE (exige máscara). Nunca devolve quadro parcial:
 * guarda o resto e tenta de novo no próximo `push`.
 */
export class FrameDecoder {
  private buffer: Buffer = Buffer.alloc(0);

  /** `requireMask` é true no servidor (quadros do cliente); o cliente de teste lê o servidor sem máscara. */
  constructor(private readonly requireMask = true) {}

  push(chunk: Buffer): RawFrame[] {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
    const quadros: RawFrame[] = [];
    for (;;) {
      const quadro = this.readOne();
      if (!quadro) break;
      quadros.push(quadro);
    }
    return quadros;
  }

  private readOne(): RawFrame | null {
    const b = this.buffer;
    if (b.length < 2) return null;
    const b0 = b[0] ?? 0;
    const b1 = b[1] ?? 0;
    const fin = (b0 & 0x80) !== 0;
    const opcode = b0 & 0x0f;
    if ((b0 & 0x70) !== 0) throw new WsFrameError('bits RSV não suportados');
    const mascarado = (b1 & 0x80) !== 0;
    if (this.requireMask && !mascarado) throw new WsFrameError('quadro do cliente sem máscara');
    if (!this.requireMask && mascarado) throw new WsFrameError('o servidor não deve mascarar quadros');
    let tamanho = b1 & 0x7f;
    let offset = 2;
    if (tamanho === 126) {
      if (b.length < offset + 2) return null;
      tamanho = b.readUInt16BE(offset);
      offset += 2;
    } else if (tamanho === 127) {
      if (b.length < offset + 8) return null;
      const grande = b.readBigUInt64BE(offset);
      if (grande > BigInt(WS_MAX_PAYLOAD)) {
        throw new WsFrameError(`payload grande demais: ${grande.toString()} bytes`, WS_CLOSE.tooLarge);
      }
      tamanho = Number(grande);
      offset += 8;
    }
    if (tamanho > WS_MAX_PAYLOAD) {
      throw new WsFrameError(`payload grande demais: ${tamanho} bytes`, WS_CLOSE.tooLarge);
    }
    const controle = opcode >= 0x8;
    if (controle && (!fin || tamanho > 125)) {
      throw new WsFrameError('quadro de controle inválido (FIN e payload ≤ 125)');
    }
    if (b.length < offset + (mascarado ? 4 : 0) + tamanho) return null;
    const chave = mascarado ? b.subarray(offset, offset + 4) : undefined;
    if (mascarado) offset += 4;
    const payload = Buffer.allocUnsafe(tamanho);
    for (let i = 0; i < tamanho; i += 1) {
      payload[i] = (b[offset + i] ?? 0) ^ (chave ? (chave[i % 4] ?? 0) : 0);
    }
    offset += tamanho;
    this.buffer = b.subarray(offset);
    return { fin, opcode, payload };
  }
}
