import { describe as suite, expect, it } from 'vitest';
import { MAX_FERRAMENTAS, aplicarFerramenta, rotuloFerramenta, type FerramentaChat } from './ferramentas.ts';
import type { ChatEvent } from './types.ts';

const evento = (
  callId: string,
  status: 'running' | 'done' | 'error',
  extra: { name?: string; detail?: string } = {},
): Extract<ChatEvent, { type: 'tool' }> => ({
  type: 'tool',
  threadId: 't',
  callId,
  name: extra.name ?? 'hestia_action',
  status,
  ...(extra.detail ? { detail: extra.detail } : {}),
});

const ferramenta = (parcial: {
  status: FerramentaChat['status'];
  callId?: string;
  name?: string;
  detail?: string;
}): FerramentaChat => ({
  callId: parcial.callId ?? 'c1',
  name: parcial.name ?? 'hestia_action',
  status: parcial.status,
  at: 1_000,
  ...(parcial.detail ? { detail: parcial.detail } : {}),
});

suite('lista de ferramentas', () => {
  it('atualiza pelo callId sem mudar a ordem e trunca o detalhe', () => {
    const inicio = aplicarFerramenta([], evento('c1', 'running', { name: 'hestia_query' }), 1_000);
    const comOutra = aplicarFerramenta(inicio, evento('c2', 'running'), 1_001);
    const atualizada = aplicarFerramenta(comOutra, evento('c1', 'done', { detail: 'x'.repeat(300) }), 1_002);

    expect(atualizada.map((f) => f.callId)).toEqual(['c1', 'c2']);
    expect(atualizada[0]).toMatchObject({ status: 'done', at: 1_002 });
    expect(atualizada[0]?.detail).toHaveLength(200);
  });

  it('mantém no máximo MAX_FERRAMENTAS', () => {
    let atuais: readonly FerramentaChat[] = [];
    for (let i = 0; i < MAX_FERRAMENTAS + 5; i++) atuais = aplicarFerramenta(atuais, evento(`c${i}`, 'running'), i);
    expect(atuais).toHaveLength(MAX_FERRAMENTAS);
    expect(atuais[0]?.callId).toBe('c5');
  });
});

suite('rótulo da ferramenta', () => {
  it('mostra o que está rodando, o concluído e o erro', () => {
    expect(rotuloFerramenta(ferramenta({ name: 'hestia_query', status: 'running' }))).toBe('🛠 consultando o projeto…');
    expect(rotuloFerramenta(ferramenta({ name: 'hestia_action', status: 'running', detail: 'parede.criar' }))).toBe(
      '🛠 aplicando parede.criar…',
    );
    expect(rotuloFerramenta(ferramenta({ status: 'done', detail: 'parede.criar' }))).toBe('✓ parede.criar');
    expect(rotuloFerramenta(ferramenta({ status: 'error', detail: 'parede.criar' }))).toBe('x parede.criar');
    expect(rotuloFerramenta(ferramenta({ name: 'hestia_query', status: 'error', detail: 'tabela ausente' }))).toBe(
      'x hestia_query: tabela ausente',
    );
    expect(rotuloFerramenta(ferramenta({ name: 'outra_coisa', status: 'running' }))).toBe('🛠 executando outra_coisa…');
  });
});
