import { Buffer } from 'node:buffer';
import { connect, type Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { McpBridge } from '../../tools/hestia-mcp/src/bridge.ts';
import { WsTransport } from '../../tools/hestia-mcp/src/host.ts';
import { pairingProof } from '../../tools/hestia-mcp/src/pairing.ts';
import { WsServer, WS_MESSAGE_LIMIT } from '../../tools/hestia-mcp/src/wsServer.ts';
import { FrameDecoder, WS_OPCODES, acceptKey, clientKey, encodeFrame, type RawFrame } from '../../tools/hestia-mcp/src/wsFrames.ts';

const TOKEN = 'token-de-teste-com-32-caracteres!!';
const CLIENT_NONCE = '00112233445566778899aabbccddeeff';
const ORIGIN = 'http://127.0.0.1:5173';

interface Handshake {
  readonly status: number;
  readonly headers: ReadonlyMap<string, string>;
  readonly resto: Buffer;
}

/** Cliente WS de teste com `net` + o mesmo framing do servidor (sem dependência `ws`). */
class Cliente {
  readonly decoder = new FrameDecoder(false);
  readonly chave = clientKey();
  readonly frames: RawFrame[] = [];
  status = 0;
  headers: ReadonlyMap<string, string> = new Map();
  private socket!: Socket;
  private bruto = Buffer.alloc(0);
  private handshakeDone = false;
  private espera: (() => void) | null = null;
  private encerrado = false;

  static async abrir(porta: number, opcoes: { origin?: string; host?: string } = {}): Promise<Cliente> {
    const cliente = new Cliente();
    await cliente.conectar(porta, opcoes);
    return cliente;
  }

  private async conectar(porta: number, opcoes: { origin?: string; host?: string }): Promise<void> {
    this.socket = connect({ host: '127.0.0.1', port: porta });
    await new Promise<void>((resolve, reject) => {
      this.socket.once('connect', () => resolve());
      this.socket.once('error', reject);
    });
    this.socket.on('error', () => undefined);
    this.socket.on('close', () => {
      this.encerrado = true;
      this.espera?.();
    });
    const handshake = new Promise<Handshake>((resolve, reject) => {
      this.handshakePendente = { resolve, reject };
    });
    this.socket.on('data', (pedaco: Buffer) => this.receber(pedaco));
    this.socket.write(
      `GET /agent HTTP/1.1\r\n` +
        `Host: ${opcoes.host ?? `127.0.0.1:${porta}`}\r\n` +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Key: ${this.chave}\r\n` +
        'Sec-WebSocket-Version: 13\r\n' +
        `Origin: ${opcoes.origin ?? ORIGIN}\r\n\r\n`,
    );
    const { status, headers, resto } = await handshake;
    this.status = status;
    this.headers = headers;
    if (status === 101 && resto.length > 0) {
      for (const quadro of this.decoder.push(resto)) this.frames.push(quadro);
    }
  }

  private handshakePendente: { resolve: (value: Handshake) => void; reject: (erro: Error) => void } | null = null;

  private receber(pedaco: Buffer): void {
    if (!this.handshakeDone) {
      this.bruto = Buffer.concat([this.bruto, pedaco]);
      const fim = this.bruto.indexOf('\r\n\r\n');
      if (fim < 0) return;
      const linhas = this.bruto.subarray(0, fim).toString('latin1').split('\r\n');
      const status = Number((linhas[0] ?? '').split(' ')[1]);
      const headers = new Map<string, string>();
      for (const linha of linhas.slice(1)) {
        const corte = linha.indexOf(':');
        if (corte > 0) headers.set(linha.slice(0, corte).trim().toLowerCase(), linha.slice(corte + 1).trim());
      }
      const resto = Buffer.from(this.bruto.subarray(fim + 4));
      this.bruto = Buffer.alloc(0);
      this.handshakeDone = true;
      this.handshakePendente?.resolve({ status, headers, resto });
      this.handshakePendente = null;
      return;
    }
    try {
      for (const quadro of this.decoder.push(pedaco)) {
        this.frames.push(quadro);
        this.espera?.();
      }
    } catch {
      this.socket.destroy();
    }
  }

  async proximo(timeoutMs = 3_000): Promise<RawFrame> {
    if (this.frames.length > 0) return this.frames.shift() as RawFrame;
    if (this.encerrado) throw new Error('conexão encerrada');
    return new Promise<RawFrame>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.espera = null;
        reject(new Error('timeout esperando quadro do servidor'));
      }, timeoutMs);
      this.espera = () => {
        clearTimeout(timer);
        this.espera = null;
        const quadro = this.frames.shift();
        if (quadro) resolve(quadro);
        else reject(new Error('conexão encerrada'));
      };
    });
  }

  async proximoJson(timeoutMs = 3_000): Promise<Record<string, unknown>> {
    for (;;) {
      const quadro = await this.proximo(timeoutMs);
      if (quadro.opcode === WS_OPCODES.text) {
        return JSON.parse(quadro.payload.toString('utf8')) as Record<string, unknown>;
      }
      if (quadro.opcode === WS_OPCODES.close) throw new Error(`close ${codigoDeClose(quadro.payload)}`);
    }
  }

  async proximoClose(timeoutMs = 3_000): Promise<number> {
    for (;;) {
      const quadro = await this.proximo(timeoutMs);
      if (quadro.opcode === WS_OPCODES.close) return codigoDeClose(quadro.payload);
    }
  }

  enviar(objeto: unknown, opcode: number = WS_OPCODES.text): void {
    this.socket.write(encodeFrame(JSON.stringify(objeto), { opcode, mask: true }));
  }

  enviarDados(dados: string | Uint8Array, opcode: number = WS_OPCODES.text): void {
    this.socket.write(encodeFrame(dados, { opcode, mask: true }));
  }

  async parear(token = TOKEN): Promise<{ desafio: Record<string, unknown>; concessao: Record<string, unknown> }> {
    const desafio = await this.proximoJson();
    const serverNonce = String(desafio.serverNonce);
    this.enviar({ rpc: '1.2', clientNonce: CLIENT_NONCE, proof: pairingProof(token, serverNonce, CLIENT_NONCE) });
    const concessao = await this.proximoJson();
    return { desafio, concessao };
  }

  fechar(): void {
    this.socket.destroy();
  }
}

function codigoDeClose(payload: Buffer): number {
  return payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
}

const pausa = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const recursos: Array<{ parar: () => Promise<void> }> = [];
const clientes: Cliente[] = [];

async function servidor(porta = 0): Promise<WsServer> {
  const s = new WsServer({ token: TOKEN, port: porta, pairingTimeoutMs: 2_000 });
  await s.start();
  recursos.push({ parar: () => s.stop() });
  return s;
}

afterEach(async () => {
  for (const cliente of clientes.splice(0)) cliente.fechar();
  for (const recurso of recursos.splice(0)) await recurso.parar();
});

describe('servidor WS: handshake e pareamento', () => {
  it('faz 101 com aceite SHA-1, desafia e concede com o token certo', async () => {
    const server = await servidor();
    const cliente = await Cliente.abrir(server.port);
    clientes.push(cliente);
    expect(cliente.status).toBe(101);
    expect(cliente.headers.get('sec-websocket-accept')).toBe(acceptKey(cliente.chave));

    const { desafio, concessao } = await cliente.parear();
    expect(desafio).toMatchObject({ protocol: 'hestia-agent/1.1', rpc: '1.2' });
    expect(desafio.serverNonce).toMatch(/^[0-9a-f]{32}$/);
    expect(concessao).toEqual({ rpc: '1.2', connected: true });
    expect(server.paired).toBe(true);
  });

  it('recusa token errado e prova ausente com close 1008', async () => {
    const server = await servidor();
    const errado = await Cliente.abrir(server.port);
    clientes.push(errado);
    const desafio = await errado.proximoJson();
    errado.enviar({
      rpc: '1.2',
      clientNonce: CLIENT_NONCE,
      proof: pairingProof('outro-token-de-32-caracteres!!!', String(desafio.serverNonce), CLIENT_NONCE),
    });
    expect(await errado.proximoClose()).toBe(1008);
    await pausa(30);

    const ausente = await Cliente.abrir(server.port);
    clientes.push(ausente);
    await ausente.proximoJson();
    ausente.enviar({ rpc: '1.2', clientNonce: CLIENT_NONCE });
    expect(await ausente.proximoClose()).toBe(1008);
  });

  it('recusa Host/Origin fora de loopback antes do desafio', async () => {
    const server = await servidor();
    const origem = await Cliente.abrir(server.port, { origin: 'https://exemplo.com' });
    clientes.push(origem);
    expect(origem.status).toBe(403);
    await pausa(30);
    const host = await Cliente.abrir(server.port, { host: '10.0.0.5:8791' });
    clientes.push(host);
    expect(host.status).toBe(403);
  });

  it('aceita uma conexão por vez antes do pareamento (a segunda recebe 503)', async () => {
    const server = await servidor();
    const primeira = await Cliente.abrir(server.port);
    const segunda = await Cliente.abrir(server.port);
    clientes.push(primeira, segunda);
    expect(primeira.status).toBe(101);
    expect(segunda.status).toBe(503);
  });

  it('permite reconexão imediata após close do cliente e substitui conexão pareada após HMAC válido', async () => {
    const server = await servidor();
    let desconectou = 0;
    server.setDisconnectHandler(() => {
      desconectou += 1;
    });
    const primeira = await Cliente.abrir(server.port);
    clientes.push(primeira);
    await primeira.parear();

    // Nova aba / recarga abre conexão com o mesmo token válido enquanto a anterior ainda está fechando: substitui.
    const recarga = await Cliente.abrir(server.port);
    clientes.push(recarga);
    expect(recarga.status).toBe(101);
    await recarga.parear();
    expect(desconectou).toBe(1);
    expect(server.paired).toBe(true);
    expect(await primeira.proximoClose()).toBe(1001);

    // Tentativa com token inválido enquanto já existe conexão pareada é recusada sem derrubar a ativa.
    const intrusa = await Cliente.abrir(server.port);
    clientes.push(intrusa);
    const desafio = await intrusa.proximoJson();
    intrusa.enviar({
      rpc: '1.2',
      clientNonce: CLIENT_NONCE,
      proof: pairingProof('token-errado-de-32-caracteres!!', String(desafio.serverNonce), CLIENT_NONCE),
    });
    expect(await intrusa.proximoClose()).toBe(1008);
    expect(server.paired).toBe(true);
    expect(desconectou).toBe(1);

    // Close limpo libera o slot imediatamente para a próxima conexão.
    recarga.enviarDados(Buffer.from([0x03, 0xe8]), WS_OPCODES.close);
    expect(await recarga.proximoClose()).toBe(1000);
    const terceira = await Cliente.abrir(server.port);
    clientes.push(terceira);
    expect(terceira.status).toBe(101);
    await terceira.parear();
    expect(server.paired).toBe(true);
  });
});

describe('servidor WS: RPC e framing', () => {
  it('leva um pedido com id e resolve pela resposta do app (session.info)', async () => {
    const server = await servidor();
    const cliente = await Cliente.abrir(server.port);
    clientes.push(cliente);
    await cliente.parear();

    const pedido = server.request('session.info', { sessionId: 'ses_1' });
    const quadro = await cliente.proximoJson();
    expect(quadro).toMatchObject({ rpc: '1.2', method: 'session.info', params: { sessionId: 'ses_1' } });
    cliente.enviar({ rpc: '1.2', id: quadro.id, result: { session: { id: 'ses_1' }, rev: 4 } });
    await expect(pedido).resolves.toEqual({ session: { id: 'ses_1' }, rev: 4 });
  });

  it('responde ping, faz pong e aceita close (liberando o slot)', async () => {
    const server = await servidor();
    const cliente = await Cliente.abrir(server.port);
    clientes.push(cliente);
    await cliente.parear();

    cliente.enviarDados('oi', WS_OPCODES.ping);
    const pong = await cliente.proximo();
    expect(pong.opcode).toBe(WS_OPCODES.pong);
    expect(pong.payload.toString()).toBe('oi');

    cliente.enviarDados(Buffer.from([0x03, 0xe8]), WS_OPCODES.close);
    expect(await cliente.proximoClose()).toBe(1000);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.paired).toBe(false);

    const outra = await Cliente.abrir(server.port);
    clientes.push(outra);
    expect(outra.status).toBe(101);
  });

  it('avisa o bridge quando o app pareado se desconecta (e só então)', async () => {
    const server = await servidor();
    let avisos = 0;
    server.setDisconnectHandler(() => {
      avisos += 1;
    });
    const semPareamento = await Cliente.abrir(server.port);
    clientes.push(semPareamento);
    semPareamento.fechar();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(avisos).toBe(0);

    const cliente = await Cliente.abrir(server.port);
    clientes.push(cliente);
    await cliente.parear();
    cliente.fechar();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(avisos).toBe(1);
  });

  it('recusa mensagem acima do teto com close 1009', async () => {
    const server = await servidor();
    const cliente = await Cliente.abrir(server.port);
    clientes.push(cliente);
    await cliente.parear();
    cliente.enviarDados('x'.repeat(WS_MESSAGE_LIMIT + 1024));
    expect(await cliente.proximoClose()).toBe(1009);
  });

  it('sem app pareado, request falha fechado com mensagem clara', async () => {
    const server = await servidor();
    await expect(server.request('session.info', {})).rejects.toThrow(/não está pareado/);
  });
});

interface FakeApp {
  readonly pedidos: Array<{ method: string; params: Record<string, unknown> }>;
  parar: () => void;
}

function atender(cliente: Cliente, handlers: Record<string, (params: Record<string, unknown>) => unknown>): FakeApp {
  const pedidos: FakeApp['pedidos'] = [];
  let rodando = true;
  void (async () => {
    for (;;) {
      if (!rodando) return;
      let mensagem: Record<string, unknown>;
      try {
        mensagem = await cliente.proximoJson(10_000);
      } catch {
        return;
      }
      const id = mensagem.id;
      const method = mensagem.method;
      if (typeof id !== 'string' || typeof method !== 'string') continue;
      const params = (mensagem.params ?? {}) as Record<string, unknown>;
      pedidos.push({ method, params });
      const handler = handlers[method];
      try {
        if (!handler) throw new Error(`método RPC desconhecido: "${method}"`);
        cliente.enviar({ rpc: '1.2', id, result: await handler(params) });
      } catch (erro) {
        cliente.enviar({
          rpc: '1.2',
          id,
          error: { code: 'not_found', message: erro instanceof Error ? erro.message : String(erro) },
        });
      }
    }
  })();
  return { pedidos, parar: () => { rodando = false; } };
}

describe('WsTransport contra um app fake', () => {
  it('mapeia session.open/info, schema.list, action e apply para o RPC congelado', async () => {
    const transport = new WsTransport({ token: TOKEN, port: 0 });
    recursos.push({ parar: () => transport.dispose() });
    const porta = await transport.start();
    const cliente = await Cliente.abrir(porta);
    clientes.push(cliente);
    await cliente.parear();

    const sessao = { id: 'ses_1', name: 'opencode', color: '#b5523a', agent: 'opencode', cursor: { x: 0, y: 0, visible: true }, selection: [], view: { kind: 'plan' } };
    const fake = atender(cliente, {
      'session.open': () => sessao,
      'session.info': () => ({ session: sessao, rev: 7, actions: 3, capture: { kinds: ['plan'] } }),
      'schema.list': () => [{ id: 'nivel.criar', group: 'model', permission: 'actions.model', title: { pt: 'Nível', en: 'Level' }, mutates: true }],
      'schema.describe': (params) => ({ id: params.id, group: 'model', permission: 'actions.model', title: { pt: 'Nível', en: 'Level' }, mutates: true }),
      action: () => ({ commands: [{ type: 'upsertLevel' }], result: { id: 'lv_2' } }),
      query: () => ({ result: { rev: 7, levels: 3 } }),
      apply: (params) => ({
        ok: true,
        applied: params.commands instanceof Array ? params.commands.length : 0,
        rev: 8,
        diff: { created: 1, changed: 0, deleted: 0 },
      }),
    });

    const aberta = await transport.openSession({ name: 'opencode', agent: 'opencode' });
    expect(aberta.id).toBe('ses_1');
    const info = await transport.info('ses_1');
    expect(info.rev).toBe(7);
    expect(info.actions).toBe(3);
    expect(info.capture.kinds).toEqual(['plan']);
    expect(await transport.listActions()).toHaveLength(1);
    expect((await transport.describeAction('nivel.criar'))?.id).toBe('nivel.criar');
    await expect(transport.query('projeto.resumo')).resolves.toEqual({ rev: 7, levels: 3 });

    const rodada = await transport.runAction('ses_1', 'nivel.criar', { name: 'Cobertura' });
    expect(rodada).toMatchObject({ rev: 7, commands: [{ type: 'upsertLevel' }] });
    expect(fake.pedidos.find((p) => p.method === 'action')?.params).toEqual({
      id: 'nivel.criar',
      params: { name: 'Cobertura' },
      sessionId: 'ses_1',
    });

    const aplicado = await transport.apply('ses_1', 'nivel.criar', [{ type: 'upsertLevel' }], { baseRev: 7 });
    expect(aplicado).toMatchObject({ ok: true, applied: 1, rev: 8 });
    expect(fake.pedidos.find((p) => p.method === 'apply')?.params).toMatchObject({
      rev: 7,
      label: 'nivel.criar',
      sessionId: 'ses_1',
    });

    const bridge = new McpBridge(transport);
    await bridge.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    const catalogo = await bridge.handle({
      jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'schema', arguments: {} },
    });
    const corpo = (catalogo as { result: { structuredContent: { count: number } } }).result.structuredContent;
    expect(corpo.count).toBe(1);
    fake.parar();
  });

  it('propaga o erro do app (ex.: undo_not_mine) sem cair no mock', async () => {
    const transport = new WsTransport({ token: TOKEN, port: 0 });
    recursos.push({ parar: () => transport.dispose() });
    const porta = await transport.start();
    const cliente = await Cliente.abrir(porta);
    clientes.push(cliente);
    await cliente.parear();
    const fake = atender(cliente, {
      undo: () => {
        throw new Error('o topo do desfazer é de outra sessão (undo_not_mine)');
      },
    });
    await expect(transport.undo('ses_1')).rejects.toThrow(/undo_not_mine/);
    expect(fake.pedidos.map((p) => p.method)).toEqual(['undo']);
    fake.parar();
  });
});

describe('framing (helper interno)', () => {
  it('mascara na ida e desmascara na volta', () => {
    const ida = new FrameDecoder(true);
    const qua = ida.push(encodeFrame('olá', { mask: true }));
    expect(qua).toHaveLength(1);
    expect(qua[0]?.payload.toString()).toBe('olá');
    const volta = new FrameDecoder(false);
    const resposta = volta.push(encodeFrame('tchau'));
    expect(resposta[0]?.payload.toString()).toBe('tchau');
    expect(() => ida.push(encodeFrame('sem máscara'))).toThrow(/máscara/);
  });
});
