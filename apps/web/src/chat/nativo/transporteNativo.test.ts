import { describe, expect, it } from 'vitest';
import type { ChatToolPorts } from '@hestia/action-api';
import type { ChatEvent, ChatInfo } from '../types.ts';
import type { EventoStreamTauri, PortaTauriIa } from './portaTauri.ts';
import { criarTransporteNativo } from './transporteNativo.ts';

function criarPortaFake(infoInicial?: Partial<ChatInfo>): {
  porta: PortaTauriIa;
  emitir: (ev: EventoStreamTauri) => void;
  aoIniciarStream: (cb: (streamId: string, body: Record<string, unknown>) => void) => void;
  chamadasStream: Array<{ streamId: string; body: Record<string, unknown> }>;
  cancelados: string[];
  configAtual: ChatInfo;
} {
  let listener: ((ev: EventoStreamTauri) => void) | null = null;
  const chamadasStream: Array<{ streamId: string; body: Record<string, unknown> }> = [];
  const cancelados: string[] = [];
  let configAtual: ChatInfo = {
    configured: true,
    model: 'kimi-k3',
    host: 'opencode.ai',
    baseUrl: 'https://opencode.ai/zen/go/v1',
    keyOnBridge: true,
    provider: 'OpenCode Go',
    ...infoInicial,
  };

  let onStreamStart: ((streamId: string, body: Record<string, unknown>) => void) | null = null;

  const porta: PortaTauriIa = {
    async info() {
      return configAtual;
    },
    async listarModelos(req) {
      if (req.apiKey === 'sk-or-123') {
        return {
          models: [{ id: 'anthropic/claude-3.5-sonnet' }, { id: 'openai/gpt-4o' }],
          baseUrl: 'https://openrouter.ai/api/v1',
          provider: 'OpenRouter',
        };
      }
      return { models: [{ id: 'kimi-k3' }, { id: 'deepseek-v4.1-flash' }], baseUrl: configAtual.baseUrl, provider: configAtual.provider };
    },
    async salvarConfig(req) {
      configAtual = {
        configured: true,
        model: req.model,
        baseUrl: req.baseUrl,
        host: 'openrouter.ai',
        keyOnBridge: true,
        provider: 'OpenRouter',
      };
      return configAtual;
    },
    async esquecerChave() {
      configAtual = { ...configAtual, keyOnBridge: false };
      return configAtual;
    },
    async iniciarStream(streamId, body) {
      const reg = body as Record<string, unknown>;
      chamadasStream.push({ streamId, body: reg });
      onStreamStart?.(streamId, reg);
    },
    async cancelarStream(streamId) {
      cancelados.push(streamId);
    },
    async ouvirStream(cb) {
      listener = cb;
      return () => {
        if (listener === cb) listener = null;
      };
    },
  };

  return {
    porta,
    emitir: (ev) => listener?.(ev),
    aoIniciarStream: (cb) => {
      onStreamStart = cb;
    },
    chamadasStream,
    cancelados,
    get configAtual() {
      return configAtual;
    },
  };
}

function criarLocaisFake(): {
  ports: Omit<ChatToolPorts, 'contexto'>;
  aplicados: Array<{ id: string; group?: string; dryRun?: boolean }>;
  desfeitos: number;
} {
  const aplicados: Array<{ id: string; group?: string; dryRun?: boolean }> = [];
  let rev = 1;
  let desfeitos = 0;

  const ports: Omit<ChatToolPorts, 'contexto'> = {
    async query() {
      return { levels: [{ id: 'lv_0', name: 'Térreo', elevation: 0 }] };
    },
    async listActions() {
      return [];
    },
    async describeAction() {
      return undefined;
    },
    async runAction() {
      return { rev, commands: [{ type: 'createWall', wall: { id: 'w_1' } }], result: { id: 'w_1' } };
    },
    async apply(id, commands, options) {
      aplicados.push({ id, group: options.group, dryRun: options.dryRun });
      if (!options.dryRun) rev += 1;
      return {
        ok: true,
        applied: options.dryRun ? 0 : commands.length,
        rev,
        rehearsal: { created: 1, changed: 0, deleted: 0, errors: [] },
      };
    },
    async capture(request) {
      return { kind: request.kind, mime: 'image/png', width: 640, height: 480, base64: '' };
    },
    async undo() {
      desfeitos += 1;
      rev = Math.max(1, rev - 1);
      return { ok: true, rev };
    },
  };

  return {
    ports,
    aplicados,
    get desfeitos() {
      return desfeitos;
    },
  };
}

async function esperar(condicao: () => boolean, limiteMs = 1000): Promise<void> {
  const inicio = Date.now();
  while (!condicao()) {
    if (Date.now() - inicio > limiteMs) throw new Error('timeout esperando condição no teste');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('transporteNativo', () => {
  it('expoe info, models, configure e esquecerChave via porta Tauri', async () => {
    const fake = criarPortaFake();
    const locais = criarLocaisFake();
    const t = criarTransporteNativo({ porta: fake.porta, portasLocais: locais.ports });

    const info = await t.info();
    expect(info.configured).toBe(true);
    expect(info.confirmBeforeApply).toBe(true);
    expect(t.nativo).toBe(true);

    const cat = await t.models({ apiKey: 'sk-or-123' });
    expect(cat.provider).toBe('OpenRouter');
    expect(cat.models.map((m) => m.id)).toEqual(['anthropic/claude-3.5-sonnet', 'openai/gpt-4o']);

    const salvo = await t.configure({ baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o' });
    expect(salvo.model).toBe('openai/gpt-4o');

    const semChave = await t.esquecerChave?.();
    expect(semChave?.keyOnBridge).toBe(false);
  });

  it('executa tool calling com Confirmar antes de aplicar (Aplicar + Desfazer) e fallback HTTP 400', async () => {
    const fake = criarPortaFake();
    const locais = criarLocaisFake();
    const t = criarTransporteNativo({ porta: fake.porta, portasLocais: locais.ports });
    const eventos: ChatEvent[] = [];
    t.onEvent((e) => eventos.push(e));

    let chamada = 0;
    fake.aoIniciarStream((sid, body) => {
      chamada += 1;
      queueMicrotask(() => {
        if (chamada === 1) {
          expect(body.parallel_tool_calls).toBe(true);
          fake.emitir({ kind: 'http_error', streamId: sid, status: 400, message: 'parallel_tool_calls unsupported' });
          return;
        }
        if (chamada === 2) {
          expect(body.parallel_tool_calls).toBeUndefined();
          fake.emitir({
            kind: 'line',
            streamId: sid,
            line: `data: ${JSON.stringify({
              choices: [
                {
                  delta: {
                    content: 'Vou criar a parede.',
                    tool_calls: [{ index: 0, id: 'call_1', function: { name: 'hestia_action', arguments: '{"id":"parede.criar","params":{},"apply":true}' } }],
                  },
                },
              ],
            })}`,
          });
          fake.emitir({ kind: 'line', streamId: sid, line: 'data: [DONE]' });
          fake.emitir({ kind: 'done', streamId: sid });
          return;
        }
        fake.emitir({ kind: 'line', streamId: sid, line: `data: ${JSON.stringify({ choices: [{ delta: { content: 'Parede criada.' } }] })}` });
        fake.emitir({ kind: 'line', streamId: sid, line: 'data: [DONE]' });
        fake.emitir({ kind: 'done', streamId: sid });
      });
    });

    await t.send({
      threadId: 'th_1',
      projectId: 'p_1',
      messages: [{ id: 'm1', role: 'user', text: 'crie uma parede', at: 1 }],
    });

    await esperar(() => eventos.some((e) => e.type === 'proposal'));
    const proposta = eventos.find((e): e is Extract<ChatEvent, { type: 'proposal' }> => e.type === 'proposal');
    expect(proposta?.title).toBe('parede.criar');
    await t.decide(proposta!.proposalId, true);

    await esperar(() => eventos.some((e) => e.type === 'done'));
    expect(locais.aplicados).toHaveLength(2); // dryRun + apply real
    expect(locais.aplicados[0]?.dryRun).toBe(true);
    expect(locais.aplicados[1]?.dryRun).toBeUndefined();
    expect(locais.aplicados[1]?.group).toBeTruthy();

    const deltas = eventos.filter((e): e is Extract<ChatEvent, { type: 'delta' }> => e.type === 'delta').map((e) => e.text).join('');
    expect(deltas).toBe('Vou criar a parede.\n\nParede criada.');

    const undoRes = await t.undo();
    expect(undoRes).toEqual({ ok: true, rev: 1 });
    expect(locais.desfeitos).toBe(1);
  });

  it('cancela stream e propostas pendentes ao chamar cancel', async () => {
    const fake = criarPortaFake();
    const locais = criarLocaisFake();
    const t = criarTransporteNativo({ porta: fake.porta, portasLocais: locais.ports });
    const eventos: ChatEvent[] = [];
    t.onEvent((e) => eventos.push(e));

    let ativoSid = '';
    fake.aoIniciarStream((sid) => {
      ativoSid = sid;
      queueMicrotask(() => {
        fake.emitir({ kind: 'line', streamId: sid, line: `data: ${JSON.stringify({ choices: [{ delta: { content: 'Olá' } }] })}` });
      });
    });

    await t.send({
      threadId: 'th_cancel',
      projectId: 'p_1',
      messages: [{ id: 'm1', role: 'user', text: 'oi', at: 1 }],
    });

    await esperar(() => eventos.some((e) => e.type === 'delta'));
    await t.cancel('th_cancel');
    expect(fake.cancelados).toContain(ativoSid);
  });

  it('aciona o crítico como fiscal após aplicar e limita autocorreção a 2 rodadas', async () => {
    const fake = criarPortaFake();
    const locais = criarLocaisFake();
    let criticas = 0;
    const portsComCritico: Omit<ChatToolPorts, 'contexto'> = {
      ...locais.ports,
      criticar: async () => {
        criticas += 1;
        // Mantém 1 achado grave sempre para confirmar o teto exato de 2 rodadas do fiscal.
        return {
          notaGeral: 6.0,
          grave: 1,
          importante: 0,
          observacao: 0,
          porPavimento: [{ pavimentoId: 'lv_0', nome: 'Térreo', nota: 6.0, grave: 1, importante: 0, observacao: 0 }],
          achados: [
            {
              regraId: 'porta.canto',
              familia: 'portas',
              nivel: 'grave',
              pavimentoId: 'lv_0',
              pavimentoNome: 'Térreo',
              titulo: 'Porta encostada no canto',
              mensagem: 'A porta precisa de batente livre.',
              sugestao: 'Afastar 15 cm.',
              elementoIds: ['o_1'],
            },
          ],
        };
      },
    };

    const t = criarTransporteNativo({ porta: fake.porta, portasLocais: portsComCritico });
    await t.policy(false); // aplica direto sem cartão de confirmação
    const eventos: ChatEvent[] = [];
    t.onEvent((e) => eventos.push(e));

    let chamadas = 0;
    fake.aoIniciarStream((sid, body) => {
      chamadas += 1;
      const msgs = (body.messages ?? []) as Array<{ role: string; content?: string }>;
      queueMicrotask(() => {
        if (chamadas === 1 || chamadas === 3 || chamadas === 5) {
          if (chamadas > 1) {
            const ultima = msgs[msgs.length - 1]?.content ?? '';
            expect(ultima).toContain('Revisão arquitetônica automática');
            expect(ultima).not.toMatch(/\b(norma|nbr|abnt)\b/i);
          }
          fake.emitir({
            kind: 'line',
            streamId: sid,
            line: `data: ${JSON.stringify({
              choices: [
                {
                  delta: {
                    tool_calls: [{ index: 0, id: `c_${chamadas}`, function: { name: 'hestia_action', arguments: '{"id":"parede.criar","params":{},"apply":true}' } }],
                  },
                },
              ],
            })}`,
          });
        } else {
          fake.emitir({
            kind: 'line',
            streamId: sid,
            line: `data: ${JSON.stringify({ choices: [{ delta: { content: `Resposta ${chamadas}.` } }] })}`,
          });
        }
        fake.emitir({ kind: 'line', streamId: sid, line: 'data: [DONE]' });
        fake.emitir({ kind: 'done', streamId: sid });
      });
    });

    await t.send({
      threadId: 'th_fiscal',
      projectId: 'p_1',
      messages: [{ id: 'm1', role: 'user', text: 'faça uma sala', at: 1 }],
    });

    await esperar(() => eventos.some((e) => e.type === 'done'));
    // Chamada 1 (aplica) -> 2 (responde) -> fiscal 1 -> 3 (corrige) -> 4 (responde) -> fiscal 2 -> 5 (corrige) -> 6 (responde) -> avaliação final sem nova rodada.
    expect(criticas).toBe(3);
    expect(chamadas).toBe(6);
    const critEventos = eventos.filter((e): e is Extract<ChatEvent, { type: 'critic' }> => e.type === 'critic');
    expect(critEventos.map((e) => e.report.rodada)).toEqual([0, 1, 2]);
  });
});
