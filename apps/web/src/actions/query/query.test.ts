import { beforeEach, describe, expect, it } from 'vitest';
import { ActionError, createActionRegistry, type ActionContext, type JsonValue } from '@hestia/action-api';
import { makeLevel, makeRoom, makeStair, makeWall, ProjectStore } from '@hestia/model';
import { createEmptyProject } from '@hestia/model';
import { generateStraightRun } from '@hestia/engine';
import { createQueryActions } from './index.ts';

interface Cenario {
  store: ProjectStore;
  registry: ReturnType<typeof createActionRegistry>;
  ctx: (sessionId?: string) => ActionContext;
}

function cenario(selecao: readonly string[] = []): Cenario {
  const store = new ProjectStore(createEmptyProject('pt'));
  const typeId = store.project.defaults.wallTypeId;
  store.exec({
    type: 'addWall',
    wall: makeWall({ id: 'w1', typeId, levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, mark: 'P1' }),
  });
  store.exec({
    type: 'addWall',
    wall: makeWall({ id: 'w2', typeId, levelId: 'lv_1', a: { x: 10, y: 10 }, b: { x: 12, y: 10 } }),
  });
  const registry = createActionRegistry(
    createQueryActions({
      selection: (sessionId) => (sessionId === 'ui' ? selecao : []),
    }),
  );
  return {
    store,
    registry,
    ctx: (sessionId = 'ui'): ActionContext => ({
      sessionId,
      pluginId: null,
      rev: store.version,
      read: () => structuredClone(store.project) as unknown as { readonly [key: string]: unknown },
      newId: () => 'novo',
    }),
  };
}

async function resultado(c: Cenario, id: string, params: Readonly<Record<string, JsonValue>> = {}): Promise<JsonValue | undefined> {
  return (await c.registry.run(id, params, c.ctx())).result;
}

describe('consultas do contrato', () => {
  let c: Cenario;

  beforeEach(() => {
    c = cenario(['w1', 'nao-existe']);
  });

  it('projeto.resumo devolve nome, revisão, níveis e contagens sem mutar', async () => {
    const antes = c.store.version;
    const r = (await resultado(c, 'projeto.resumo')) as {
      name: string;
      rev: number;
      elements: number;
      byKind: Array<{ kind: string; count: number }>;
      levels: Array<{ id: string; elements: number }>;
    };
    expect(r.name).toBe(c.store.project.name);
    expect(r.rev).toBe(antes);
    expect(r.elements).toBe(2);
    expect(r.byKind).toEqual([{ kind: 'wall', count: 2 }]);
    expect(r.levels.map((l) => l.id)).toEqual(['lv_0', 'lv_1']);
    expect(r.levels.find((l) => l.id === 'lv_0')?.elements).toBe(1);
    expect(c.store.version).toBe(antes);
  });

  it('niveis.listar ordena por cota e conta os elementos de cada nível', async () => {
    const r = (await resultado(c, 'niveis.listar')) as {
      levels: Array<{ id: string; elevation: number; elements: number }>;
    };
    expect(r.levels.map((l) => [l.id, l.elevation, l.elements])).toEqual([
      ['lv_0', 0, 1],
      ['lv_1', 3, 1],
    ]);
  });

  it('elementos.listar filtra por nível, kind, caixa e pagina', async () => {
    const todos = (await resultado(c, 'elementos.listar')) as { total: number; items: Array<{ id: string }> };
    expect(todos.total).toBe(2);
    expect(todos.items.map((i) => i.id)).toEqual(['w1', 'w2']);

    const nivel = (await resultado(c, 'elementos.listar', { levelId: 'lv_0' })) as { items: Array<{ id: string }> };
    expect(nivel.items.map((i) => i.id)).toEqual(['w1']);

    const kind = (await resultado(c, 'elementos.listar', { kind: 'door' })) as { total: number };
    expect(kind.total).toBe(0);

    const caixa = (await resultado(c, 'elementos.listar', {
      bbox: { minX: 1, minY: -1, maxX: 3, maxY: 1 },
    })) as { items: Array<{ id: string }> };
    expect(caixa.items.map((i) => i.id)).toEqual(['w1']);

    const longe = (await resultado(c, 'elementos.listar', {
      bbox: { minX: 100, minY: 100, maxX: 200, maxY: 200 },
    })) as { total: number };
    expect(longe.total).toBe(0);

    const pagina = (await resultado(c, 'elementos.listar', { offset: 1, limit: 1 })) as {
      total: number;
      offset: number;
      items: Array<{ id: string }>;
    };
    expect(pagina).toMatchObject({ total: 2, offset: 1 });
    expect(pagina.items.map((i) => i.id)).toEqual(['w2']);
  });

  it('elemento.ler traz o elemento, o nível e o tipo; id ausente é not_found', async () => {
    const r = (await resultado(c, 'elemento.ler', { id: 'w1' })) as {
      element: { id: string; mark: string };
      level: { id: string; name: string };
      type: { id: string; name: string };
    };
    expect(r.element.id).toBe('w1');
    expect(r.element.mark).toBe('P1');
    expect(r.level.id).toBe('lv_0');
    expect(r.type.id).toBe(c.store.project.defaults.wallTypeId);

    await expect(c.registry.run('elemento.ler', { id: 'nao-existe' }, c.ctx())).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('tipos.listar lista categorias e aceita recorte por categoria', async () => {
    const todas = (await resultado(c, 'tipos.listar')) as { categories: Array<{ category: string; items: unknown[] }> };
    expect(todas.categories.map((x) => x.category)).toContain('walls');
    expect(todas.categories.map((x) => x.category)).toContain('materials');
    expect(todas.categories.find((x) => x.category === 'walls')?.items.length).toBeGreaterThan(0);

    const paredes = (await resultado(c, 'tipos.listar', { category: 'walls' })) as {
      categories: Array<{ category: string }>;
    };
    expect(paredes.categories.map((x) => x.category)).toEqual(['walls']);
  });

  it('selecao.ler usa a porta da sessão, ignora ids inexistentes e respeita detalhe=false', async () => {
    const r = (await resultado(c, 'selecao.ler')) as { ids: string[]; elements: Array<{ id: string }> };
    expect(r.ids).toEqual(['w1']);
    expect(r.elements.map((e) => e.id)).toEqual(['w1']);

    const semDetalhe = (await resultado(c, 'selecao.ler', { detalhe: false })) as Record<string, unknown>;
    expect(semDetalhe.ids).toEqual(['w1']);
    expect('elements' in semDetalhe).toBe(false);

    const outraSessao = (await c.registry.run('selecao.ler', {}, c.ctx('agente'))).result as { ids: string[] };
    expect(outraSessao.ids).toEqual([]);
  });

  it('parâmetros inválidos são recusados pelo contrato', async () => {
    await expect(c.registry.run('elementos.listar', { limit: 0 }, c.ctx())).rejects.toBeInstanceOf(ActionError);
    await expect(c.registry.run('elementos.listar', { kind: 'parede' }, c.ctx())).rejects.toMatchObject({
      code: 'invalid_params',
    });
    await expect(c.registry.run('elemento.ler', {}, c.ctx())).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(c.registry.run('tipos.listar', { category: 'x' }, c.ctx())).rejects.toMatchObject({
      code: 'invalid_params',
    });
  });

  it('projeto.criticar analisa multi-pavimento, acusa ausência de escada e não cita norma', async () => {
    const p = createEmptyProject('sobrado');
    p.levels[1] = makeLevel({ id: 'lv_1', name: 'Pavimento 2', elevation: 3 });
    const store = new ProjectStore(p);
    const wt = store.project.defaults.wallTypeId;

    const fechar = (levelId: string, prefix: string, nome: string) => {
      store.exec({ type: 'addWall', wall: makeWall({ id: `${prefix}_1`, typeId: wt, levelId, a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
      store.exec({ type: 'addWall', wall: makeWall({ id: `${prefix}_2`, typeId: wt, levelId, a: { x: 4, y: 0 }, b: { x: 4, y: 4 } }) });
      store.exec({ type: 'addWall', wall: makeWall({ id: `${prefix}_3`, typeId: wt, levelId, a: { x: 4, y: 4 }, b: { x: 0, y: 4 } }) });
      store.exec({ type: 'addWall', wall: makeWall({ id: `${prefix}_4`, typeId: wt, levelId, a: { x: 0, y: 4 }, b: { x: 0, y: 0 } }) });
      store.exec({
        type: 'addRoom',
        room: makeRoom({ id: `rm_${prefix}`, levelId, name: nome, number: prefix, point: { x: 2, y: 2 } }),
      });
    };

    fechar('lv_0', 't', 'Sala');
    fechar('lv_1', 's', 'Quarto');

    const reg = createActionRegistry(createQueryActions());
    const ctx = (): ActionContext => ({
      sessionId: 'ui',
      pluginId: null,
      rev: store.version,
      read: () => structuredClone(store.project) as unknown as { readonly [key: string]: unknown },
      newId: () => 'novo',
    });

    const semEscada = (await reg.run('projeto.criticar', {}, ctx())).result as {
      notaGeral: number;
      grave: number;
      porPavimento: Array<{ nome: string }>;
      achados: Array<{ regraId: string; mensagem: string; sugestao: string }>;
    };
    expect(semEscada.porPavimento.map((pv) => pv.nome)).toEqual(['Térreo', 'Pavimento 2']);
    expect(semEscada.achados.some((a) => a.regraId === 'vert.sem_ligacao')).toBe(true);
    expect(semEscada.grave).toBeGreaterThanOrEqual(1);
    for (const a of semEscada.achados) {
      expect(`${a.mensagem} ${a.sugestao}`).not.toMatch(/\b(norma|nbr|abnt)\b/i);
    }

    // Adiciona escada ligando lv_0 -> lv_1 e verifica remoção de vert.sem_ligacao.
    const lance = generateStraightRun({ start: { x: 1, y: 1 }, dir: { x: 1, y: 0 }, width: 1.0, risers: 17, tread: 0.28 });
    store.exec({
      type: 'addStair',
      stair: makeStair({
        id: 'st_1',
        typeId: 'stt_monolitica',
        levelId: 'lv_0',
        topLevelId: 'lv_1',
        components: [{ id: 'r_1', kind: 'run', ...lance }],
      }),
    });
    const comEscada = (await reg.run('projeto.criticar', {}, ctx())).result as typeof semEscada;
    expect(comEscada.achados.some((a) => a.regraId === 'vert.sem_ligacao')).toBe(false);
  });
});
