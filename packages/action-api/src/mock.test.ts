import { describe, expect, it } from 'vitest';
import { normalizeCapture } from './capture.ts';
import { abrirSessao, createMockHost, PNG_1X1 } from './mock.ts';
import { ActionError } from './types.ts';

describe('captura', () => {
  it('exige a fonte de cada tipo de vista', () => {
    expect(() => normalizeCapture({ kind: 'plan' })).toThrow(ActionError);
    expect(() => normalizeCapture({ kind: 'section' })).toThrow(ActionError);
    expect(() => normalizeCapture({ kind: 'sheet' })).toThrow(ActionError);
    expect(normalizeCapture({ kind: '3d' })).toMatchObject({ kind: '3d' });
  });

  it('usa o tamanho padrão e confere os limites', () => {
    const n = normalizeCapture({ kind: 'plan', levelId: 'lv_0' });
    expect(n).toMatchObject({ width: 1600, height: 1200, levelId: 'lv_0' });
    expect(() => normalizeCapture({ kind: 'plan', levelId: 'lv_0', width: 10 })).toThrow(ActionError);
    expect(() => normalizeCapture({ kind: 'plan', levelId: 'lv_0', width: 5000 })).toThrow(ActionError);
    expect(() => normalizeCapture({ kind: 'plan', levelId: 'lv_0', height: 100.5 })).toThrow(ActionError);
  });

  it('o mock devolve PNG válido com as dimensões pedidas', async () => {
    const host = createMockHost();
    const r = await host.capture.capture({ kind: '3d', width: 640, height: 480 });
    expect(r).toMatchObject({ kind: '3d', mime: 'image/png', width: 640, height: 480 });
    expect(r.base64).toBe(PNG_1X1);
    expect(Buffer.from(r.base64, 'base64').subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  });
});

describe('mock host', () => {
  it('informa sessão, revisão e catálogo', () => {
    const host = createMockHost();
    const { id } = abrirSessao(host);
    const info = host.info(id);
    expect(info.rev).toBe(1);
    expect(info.levels.map((l) => l.id)).toEqual(['lv_0', 'lv_1']);
    expect(info.actions).toBe(3);
    expect(info.session.agent).toBe('teste');
  });

  it('ensaia sem gravar e aplica em um passo', () => {
    const host = createMockHost();
    const { id, ctx } = abrirSessao(host);
    const antes = host.project();
    const comando = [{ type: 'addWall', wall: { id: 'w1' } }];
    const ensaio = host.apply(id, 'parede', comando, { dryRun: true, baseRev: ctx.rev });
    expect(ensaio).toMatchObject({ ok: true, applied: 0, rehearsal: { created: 1 } });
    expect(host.project().rev).toBe(antes.rev);
    expect(host.project().elements).toEqual({});

    const aplicado = host.apply(id, 'parede', comando, { baseRev: ctx.rev });
    expect(aplicado).toMatchObject({ ok: true, applied: 1, rev: antes.rev + 1 });
    expect(host.project().elements.w1).toEqual({ id: 'w1' });
  });

  it('recusa revisão vencida, lote inválido e comando não suportado', () => {
    const host = createMockHost();
    const { id } = abrirSessao(host);
    expect(host.apply(id, 'x', [], { baseRev: 0 })).toMatchObject({ ok: false, code: 'conflict' });
    expect(host.apply(id, 'x', [{ semTipo: true }])).toMatchObject({ ok: false, code: 'invalid_params' });
    expect(host.apply(id, 'x', [{ type: 'desconhecido' }])).toMatchObject({ ok: false, code: 'invalid_params' });
    expect(host.apply(id, '', [{ type: 'addWall', wall: { id: 'w' } }])).toMatchObject({ ok: false, code: 'invalid_params' });
  });

  it('desfaz só o lote da própria sessão', () => {
    const host = createMockHost();
    const a = abrirSessao(host, { name: 'A' });
    const b = abrirSessao(host, { name: 'B' });
    host.apply(a.id, 'A', [{ type: 'addWall', wall: { id: 'wa' } }]);
    host.apply(b.id, 'B', [{ type: 'addWall', wall: { id: 'wb' } }]);
    expect(host.undo(a.id)).toMatchObject({ ok: false, code: 'undo_not_mine' });
    expect(host.undo(b.id)).toMatchObject({ ok: true });
    expect(host.project().elements.wa).toEqual({ id: 'wa' });
    expect(host.undo(a.id)).toMatchObject({ ok: true });
    expect(host.project().elements.wa).toBeUndefined();
    expect(host.undo(b.id)).toMatchObject({ ok: false, code: 'empty' });
  });

  it('executa ação headless do registro com id do host e parâmetros validados', async () => {
    const host = createMockHost();
    const { id, ctx } = abrirSessao(host);
    await expect(host.registry.run('nivel.criar', { name: 'Cobertura' }, ctx)).rejects.toMatchObject({ code: 'invalid_params' });
    const saida = await host.registry.run('nivel.criar', { name: 'Cobertura', elevation: 6 }, ctx);
    expect(saida.result).toEqual({ id: 'lv_2' });
    const r = host.apply(id, 'nível', saida.commands ?? [], { baseRev: ctx.rev });
    expect(r.ok).toBe(true);
    expect(host.project().levels.map((l) => l.name)).toEqual(['Térreo', 'Pavimento 2', 'Cobertura']);
  });

  it('newId é do host e avança o contador', () => {
    const host = createMockHost();
    const { ctx } = abrirSessao(host);
    expect(ctx.newId('w')).toMatch(/^w_\d+$/);
    expect(ctx.newId('w')).not.toBe(ctx.newId('w'));
  });

  it('resumo do projeto é consulta e não muta', async () => {
    const host = createMockHost();
    const { ctx } = abrirSessao(host);
    const saida = await host.registry.run('projeto.resumo', {}, ctx);
    expect(saida.commands).toBeUndefined();
    expect(saida.result).toMatchObject({ rev: 1, elements: 0 });
  });
});
