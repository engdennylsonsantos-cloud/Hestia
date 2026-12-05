import { describe, expect, it } from 'vitest';
import { actionIdIssue, createActionRegistry, ownerOfAction, permissionOf } from './registry.ts';
import { ActionError, type ActionContext, type ActionDef } from './types.ts';

const ctx: ActionContext = {
  sessionId: 'ses_1',
  pluginId: null,
  rev: 7,
  read: () => ({}),
  newId: (prefixo) => `${prefixo}_x`,
};

const acao = (mudanca: Partial<ActionDef> & { id: string }): ActionDef => ({
  group: 'model',
  title: { pt: 'Teste', en: 'Test' },
  headless: true,
  mutates: true,
  run: () => ({ result: 'ok' }),
  ...mudanca,
});

const codigo = (fn: () => unknown): string => {
  try {
    fn();
  } catch (erro) {
    if (erro instanceof ActionError) return erro.code;
    throw erro;
  }
  throw new Error('não lançou');
};

describe('ids e permissões', () => {
  it('aceita id do host, contribuído e recusa o resto', () => {
    expect(actionIdIssue('nivel.criar')).toBeNull();
    expect(actionIdIssue('dev.hestia.assistente-ia:cotas')).toBeNull();
    expect(actionIdIssue('Nivel')).toContain('inválido');
    expect(actionIdIssue('nivel')).toContain('inválido');
    expect(actionIdIssue('x:y')).toContain('inválido');
  });

  it('mapeia grupo para permissão e descobre o dono', () => {
    expect(permissionOf('docs')).toBe('actions.docs');
    expect(permissionOf('query')).toBe('model.read');
    expect(ownerOfAction('a.b:c')).toBe('a.b');
    expect(ownerOfAction('nivel.criar')).toBeNull();
  });
});

describe('registro', () => {
  it('registra, lista ordenado e descreve', () => {
    const r = createActionRegistry([
      acao({ id: 'nivel.criar', group: 'project' }),
      acao({ id: 'parede.criar', group: 'model' }),
    ]);
    expect(r.list().map((a) => a.id)).toEqual(['nivel.criar', 'parede.criar']);
    expect(r.describe('nivel.criar')?.permission).toBe('actions.project');
    expect(r.has('parede.criar')).toBe(true);
    expect(r.get('x.y')).toBeUndefined();
  });

  it('recusa duplicata, não-headless, id ruim e consulta que muta', () => {
    const r = createActionRegistry([acao({ id: 'a.b' })]);
    expect(codigo(() => r.register(acao({ id: 'a.b' })))).toBe('duplicate');
    expect(codigo(() => r.register({ ...acao({ id: 'c.d' }), headless: false } as unknown as ActionDef))).toBe('not_headless');
    expect(codigo(() => r.register(acao({ id: 'sem_ponto' })))).toBe('bad_id');
    expect(codigo(() => r.register(acao({ id: 'q.consulta', group: 'query', mutates: true })))).toBe('bad_id');
  });

  it('executa com parâmetros validados', async () => {
    const r = createActionRegistry([
      acao({
        id: 'nivel.criar',
        group: 'project',
        params: { type: 'object', properties: { nome: { type: 'string' } }, required: ['nome'], additionalProperties: false },
        run: (_c, p) => ({ commands: [{ type: 'upsertLevel' }], result: { nome: p.nome ?? null } }),
      }),
    ]);
    const saida = await r.run('nivel.criar', { nome: 'Térreo' }, ctx);
    expect(saida.commands).toHaveLength(1);
    expect(saida.result).toEqual({ nome: 'Térreo' });
  });

  it('recusa parâmetros inválidos com detalhes e ação desconhecida', async () => {
    const r = createActionRegistry([
      acao({
        id: 'nivel.criar',
        params: { type: 'object', properties: { nome: { type: 'string' } }, required: ['nome'], additionalProperties: false },
      }),
    ]);
    await expect(r.run('nivel.criar', {}, ctx)).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(r.run('nao.existe', {}, ctx)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('embrulha exceção da ação como internal e recusa commands que não é lista', async () => {
    const r = createActionRegistry([
      acao({
        id: 'a.falha',
        run: () => {
          throw new Error('boom');
        },
      }),
      acao({ id: 'b.torto', run: () => ({ commands: 'nada' }) as unknown as { result: string } }),
    ]);
    await expect(r.run('a.falha', {}, ctx)).rejects.toMatchObject({ code: 'internal' });
    await expect(r.run('b.torto', {}, ctx)).rejects.toMatchObject({ code: 'internal' });
  });
});
