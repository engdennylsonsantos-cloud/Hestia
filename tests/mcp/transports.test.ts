import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AgentHostGate, WsTransport, pairingProof } from '../../tools/hestia-mcp/src/host.ts';
import { TOOL_NAMES } from '../../tools/hestia-mcp/src/tools.ts';

describe('transporte WS (stub do servidor)', () => {
  const TOKEN = 'token-de-teste-com-32-caracteres!!';

  it('recusa bind fora de loopback, porta inválida e token curto', () => {
    expect(() => new AgentHostGate({ host: '0.0.0.0', token: TOKEN })).toThrow(/loopback/);
    expect(() => new AgentHostGate({ port: 80, token: TOKEN })).toThrow(/porta/);
    expect(() => new AgentHostGate({ token: 'curto' })).toThrow(/token 1\.1/);
    expect(new AgentHostGate({ token: TOKEN }).bind).toBe('127.0.0.1');
  });

  it('valida Host/Origin antes do desafio e exige a prova HMAC para liberar RPC 1.2', () => {
    const gate = new AgentHostGate({ token: TOKEN });
    expect(() => gate.acceptPeer({ host: '10.0.0.5:7420', origin: 'http://127.0.0.1' })).toThrow(/Host/);
    expect(() => gate.acceptPeer({ host: '127.0.0.1:7420', origin: 'https://exemplo.com' })).toThrow(/Origin/);
    expect(() => gate.acceptPeer({ host: '127.0.0.1:7420', origin: '' })).toThrow(/Origin/);

    const desafio = gate.acceptPeer({ host: '127.0.0.1:7420', origin: 'http://127.0.0.1:5173' });
    expect(desafio).toMatchObject({ protocol: 'hestia-agent/1.1', rpc: '1.2' });
    const clientNonce = '00112233445566778899aabbccddeeff';
    expect(() => gate.prove(clientNonce, 'prova-errada')).toThrow(/HMAC/);

    const desafio2 = gate.acceptPeer({ host: 'localhost:7420', origin: 'tauri://localhost' });
    const prova = pairingProof(TOKEN, desafio2.serverNonce, clientNonce);
    expect(gate.prove(clientNonce, prova)).toEqual({ rpc: '1.2', connected: true });
    expect(gate.paired).toBe(true);
    expect(() => gate.acceptPeer({ host: '127.0.0.1:7420', origin: 'http://127.0.0.1' })).toThrow(/uma por vez/);
  });

  it('o transporte WS aponta para o servidor real e valida bind/token', () => {
    const ws = new WsTransport({ token: TOKEN });
    expect(ws.url).toBe('ws://127.0.0.1:8791/agent');
    expect(ws.paired).toBe(false);
    expect(() => new WsTransport({ token: TOKEN, host: '192.168.0.2' })).toThrow(/loopback/);
    expect(() => new WsTransport({ token: 'curto' })).toThrow(/token 1\.1/);
  });
});

describe('caminho stdio', () => {
  it(
    'responde initialize e tools/list, uma linha JSON por mensagem',
    async () => {
      const raiz = fileURLToPath(new URL('../..', import.meta.url));
      const filho = spawn(process.execPath, ['node_modules/vite-node/vite-node.mjs', 'tools/hestia-mcp/src/main.ts'], {
        cwd: raiz,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, HESTIA_MCP_TRANSPORT: 'mock' },
      });
      let stderr = '';
      filho.stderr.setEncoding('utf8');
      filho.stderr.on('data', (pedaco: string) => {
        stderr += pedaco;
      });

      const linhas: string[] = [];
      let timer: ReturnType<typeof setTimeout> | undefined;
      const pronto = new Promise<string[]>((resolve, reject) => {
        let buffer = '';
        filho.stdout.setEncoding('utf8');
        filho.stdout.on('data', (pedaco: string) => {
          buffer += pedaco;
          for (;;) {
            const quebra = buffer.indexOf('\n');
            if (quebra < 0) break;
            const linha = buffer.slice(0, quebra).trim();
            buffer = buffer.slice(quebra + 1);
            if (linha) linhas.push(linha);
          }
          if (linhas.length >= 2) resolve(linhas);
        });
        filho.on('error', reject);
        filho.on('exit', (codigo) => {
          if (linhas.length < 2) reject(new Error(`stdio saiu (${codigo}); stderr: ${stderr}`));
        });
        timer = setTimeout(() => reject(new Error(`stdio sem resposta; stderr: ${stderr}`)), 25_000);
      });

      filho.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`);
      filho.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
      filho.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`);

      try {
        const recebidas = await pronto;
        const init = JSON.parse(recebidas[0] ?? '{}') as { id?: number; result?: { protocolVersion?: string } };
        expect(init.id).toBe(1);
        expect(init.result?.protocolVersion).toBe('2024-11-05');
        const lista = JSON.parse(recebidas[1] ?? '{}') as { result?: { tools?: { name: string }[] } };
        expect(lista.result?.tools?.map((t) => t.name)).toEqual(TOOL_NAMES);
      } finally {
        if (timer) clearTimeout(timer);
        filho.kill('SIGKILL');
      }
    },
    30_000,
  );
});
