import { beforeEach, describe, expect, it } from 'vitest';
import {
  ActionError,
  createActionRegistry,
  type ActionContext,
  type ActionResult,
  type ProjectSnapshot,
} from '@hestia/action-api';
import {
  DEFAULT_AREA_GRAPHICS,
  DEFAULT_TAG_FIELDS,
  ProjectStore,
  createEmptyProject,
  makeRoom,
  makeWall,
  type AreaPlan,
  type Command,
} from '@hestia/model';
import { docsActions } from './index.ts';

interface Cenario {
  store: ProjectStore;
  registry: ReturnType<typeof createActionRegistry>;
  ctx: () => ActionContext;
}

function cenario(): Cenario {
  const store = new ProjectStore(createEmptyProject('Casa teste'));
  const typeId = store.project.defaults.wallTypeId;
  const cantos = [
    [{ x: 0, y: 0 }, { x: 6, y: 0 }],
    [{ x: 6, y: 0 }, { x: 6, y: 4 }],
    [{ x: 6, y: 4 }, { x: 0, y: 4 }],
    [{ x: 0, y: 4 }, { x: 0, y: 0 }],
  ] as const;
  cantos.forEach(([a, b], i) => {
    store.exec({ type: 'addWall', wall: makeWall({ id: `w${i + 1}`, typeId, levelId: 'lv_0', a, b }) });
  });
  store.exec({ type: 'addRoom', room: makeRoom({ id: 'rm1', levelId: 'lv_0', name: 'Sala', number: '1', point: { x: 3, y: 2 } }) });
  let contador = 0;
  return {
    store,
    registry: createActionRegistry(docsActions),
    ctx: (): ActionContext => ({
      sessionId: 'teste',
      pluginId: null,
      rev: store.version,
      read: () => structuredClone(store.project) as unknown as ProjectSnapshot,
      newId: (prefix) => `${prefix}_${++contador}`,
    }),
  };
}

function planoDeArea(levelId = 'lv_0', id = 'ap1'): AreaPlan {
  return {
    id,
    name: 'Área',
    levelId,
    scale: 50,
    graphics: {
      ...DEFAULT_AREA_GRAPHICS,
      tagDefault: { ...DEFAULT_AREA_GRAPHICS.tagDefault, fields: [...DEFAULT_TAG_FIELDS] },
    },
    tags: [],
  };
}

async function erroDe(promessa: Promise<unknown>): Promise<ActionError> {
  try {
    await promessa;
  } catch (e) {
    if (e instanceof ActionError) return e;
    throw e;
  }
  throw new Error('esperava ActionError');
}

function aplicar(c: Cenario, resultado: ActionResult): void {
  for (const comando of resultado.commands ?? []) c.store.exec(comando as Command);
}

function resultados<T>(resultado: ActionResult): T {
  return resultado.result as unknown as T;
}

describe('ações de documentação (frente a2)', () => {
  let c: Cenario;

  beforeEach(() => {
    c = cenario();
  });

  it('cotas.automaticas devolve addDimension do nível, com referências do gerador real', async () => {
    const r = await c.registry.run('cotas.automaticas', { levelId: 'lv_0', lados: 'sul' }, c.ctx());
    const comandos = (r.commands ?? []) as Array<{ type: string; levelId: string; dimension: { id: string; a: unknown; b: unknown } }>;
    expect(comandos.length).toBeGreaterThan(0);
    expect(comandos.every((x) => x.type === 'addDimension' && x.levelId === 'lv_0')).toBe(true);
    expect(comandos[0]?.dimension).toMatchObject({ a: { x: expect.any(Number) }, b: { x: expect.any(Number) } });
    // Release 0.2.8: os ids `auto-…` do gerador são mantidos (é por eles que gerar de novo substitui a geração anterior).
    expect(comandos[0]?.dimension.id).toMatch(/^auto-lv_0-sul-/);
    expect(resultados<{ count: number; levelId: string }>(r)).toMatchObject({ count: comandos.length, levelId: 'lv_0' });

    const erro = await erroDe(c.registry.run('cotas.automaticas', { levelId: 'lv_999' }, c.ctx()));
    expect(erro.code).toBe('not_found');
  });

  it('cotas.automaticas de novo substitui as automáticas dos lados regenerados (como o diálogo da 0.2.8)', async () => {
    const primeira = await c.registry.run('cotas.automaticas', { levelId: 'lv_0', lados: 'sul' }, c.ctx());
    aplicar(c, primeira);
    const antes = c.store.project.levels[0]!.dimensions?.length ?? 0;
    expect(antes).toBeGreaterThan(0);
    const segunda = await c.registry.run('cotas.automaticas', { levelId: 'lv_0', lados: 'sul', offsetMm: 15 }, c.ctx());
    const tipos = ((segunda.commands ?? []) as Array<{ type: string }>).map((x) => x.type);
    expect(tipos.filter((t) => t === 'removeDimension')).toHaveLength(antes);
    expect(tipos.indexOf('addDimension')).toBeGreaterThanOrEqual(antes); // remove antes de adicionar
    aplicar(c, segunda);
    expect(c.store.project.levels[0]!.dimensions).toHaveLength(antes);
  });

  it('cotas.automaticas exige clique no modo maisProximo e planta do mesmo nível', async () => {
    const semClique = await erroDe(
      c.registry.run('cotas.automaticas', { levelId: 'lv_0', lados: 'maisProximo' }, c.ctx()),
    );
    expect(semClique.code).toBe('invalid_params');

    c.store.exec({ type: 'addAreaPlan', plan: planoDeArea('lv_1') });
    const outroNivel = await erroDe(
      c.registry.run('cotas.automaticas', { levelId: 'lv_0', planId: 'ap1' }, c.ctx()),
    );
    expect(outroNivel.code).toBe('invalid_params');
  });

  it('secao.criar monta addView com pontos, profundidade e nome padrão', async () => {
    const r = await c.registry.run(
      'secao.criar',
      { levelId: 'lv_0', a: { x: -1, y: 2 }, b: { x: 7, y: 2 }, depth: 6 },
      c.ctx(),
    );
    expect(r.commands).toEqual([
      {
        type: 'addView',
        view: {
          id: 'v_1',
          name: 'Corte 1',
          kind: 'section',
          a: { x: -1, y: 2 },
          b: { x: 7, y: 2 },
          depth: 6,
        },
      },
    ]);
    expect(resultados<{ id: string; name: string }>(r)).toMatchObject({ id: 'v_1', name: 'Corte 1' });

    aplicar(c, r);
    const repetido = await erroDe(
      c.registry.run('secao.criar', { name: 'Corte 1', a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }, c.ctx()),
    );
    expect(repetido.code).toBe('invalid_params');

    const mesmoPonto = await erroDe(
      c.registry.run('secao.criar', { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } }, c.ctx()),
    );
    expect(mesmoPonto.code).toBe('invalid_params');
  });

  it('prancha.criar valida papel, orientação e número; prancha.listar lê o que existe', async () => {
    const r = await c.registry.run(
      'prancha.criar',
      {
        number: 'A-500',
        name: 'Planta baixa',
        size: 'A2',
        orientation: 'portrait',
        titleBlock: { author: 'Ana' },
      },
      c.ctx(),
    );
    const sheet = (r.commands ?? [])[0] as { type: string; sheet: { id: string; size: string; orientation: string; titleBlock: { project: string; author: string } } };
    expect(sheet.type).toBe('addSheet');
    expect(sheet.sheet).toMatchObject({
      id: 'sht_1',
      size: 'A2',
      orientation: 'portrait',
      titleBlock: { project: 'Casa teste', author: 'Ana' },
    });
    aplicar(c, r);

    const lista = resultados<{ sheets: Array<{ id: string; number: string }> }>(
      await c.registry.run('prancha.listar', {}, c.ctx()),
    );
    expect(lista.sheets).toEqual([expect.objectContaining({ id: 'sht_1', number: 'A-500' })]);

    const repetida = await erroDe(
      c.registry.run('prancha.criar', { number: 'A-500' }, c.ctx()),
    );
    expect(repetida.code).toBe('invalid_params');

    const papelInvalido = await erroDe(
      c.registry.run('prancha.criar', { size: 'A9' }, c.ctx()),
    );
    expect(papelInvalido.code).toBe('invalid_params');
  });

  it('viewport.adicionar usa a vista existente e a primeira posição livre', async () => {
    const criada = await c.registry.run('prancha.criar', {}, c.ctx());
    aplicar(c, criada);
    const r = await c.registry.run(
      'viewport.adicionar',
      { sheetId: 'sht_1', kind: 'plan', levelId: 'lv_0', scale: 50 },
      c.ctx(),
    );
    const vp = (r.commands ?? [])[0] as {
      type: string;
      sheetId: string;
      viewport: { id: string; view: { kind: string; levelId: string }; at: { x: number; y: number }; size: { w: number; h: number }; scale: number };
    };
    expect(vp).toMatchObject({
      type: 'addViewport',
      sheetId: 'sht_1',
      viewport: { id: expect.stringMatching(/^vpt_/), view: { kind: 'plan', levelId: 'lv_0' }, scale: 50 },
    });
    expect(vp.viewport.at.x).toBeGreaterThanOrEqual(10);
    expect(vp.viewport.at.y).toBeGreaterThanOrEqual(10);
    expect(vp.viewport.size).toEqual({ w: 180, h: 130 });

    const semNivel = await erroDe(
      c.registry.run('viewport.adicionar', { sheetId: 'sht_1', kind: 'plan', levelId: 'lv_999' }, c.ctx()),
    );
    expect(semNivel.code).toBe('not_found');
  });

  it('texto.criar usa os padrões da ferramenta de texto e recusa texto vazio', async () => {
    const r = await c.registry.run(
      'texto.criar',
      { levelId: 'lv_0', at: { x: 1, y: 1 }, text: 'Sala', leader: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
      c.ctx(),
    );
    const comando = (r.commands ?? [])[0] as {
      type: string;
      levelId: string;
      text: { id: string; height: number; rotation: number; leader: unknown[] };
    };
    expect(comando).toMatchObject({ type: 'addText', levelId: 'lv_0', text: { id: 'txt_1', height: 2.5, rotation: 0 } });
    expect(comando.text.leader).toHaveLength(2);

    const vazio = await erroDe(
      c.registry.run('texto.criar', { levelId: 'lv_0', at: { x: 0, y: 0 }, text: '   ' }, c.ctx()),
    );
    expect(vazio.code).toBe('invalid_params');
  });

  it('etiqueta.ambiente cria addRoomTag com os campos da planta e posição do ambiente', async () => {
    c.store.exec({ type: 'addAreaPlan', plan: planoDeArea() });
    const r = await c.registry.run('etiqueta.ambiente', { planId: 'ap1', roomId: 'rm1' }, c.ctx());
    const comando = (r.commands ?? [])[0] as {
      type: string;
      planId: string;
      tag: { id: string; fields: string[]; leader: string; at: { x: number; y: number }; visible: boolean };
    };
    expect(comando).toMatchObject({
      type: 'addRoomTag',
      planId: 'ap1',
      tag: { id: 'tag_1', leader: 'none', visible: true, fields: DEFAULT_TAG_FIELDS },
    });
    expect(comando.tag.at.x).toBeCloseTo(3, 0);
    expect(comando.tag.at.y).toBeCloseTo(2, 0);
    aplicar(c, r);

    const repetida = await erroDe(
      c.registry.run('etiqueta.ambiente', { planId: 'ap1', roomId: 'rm1' }, c.ctx()),
    );
    expect(repetida.code).toBe('invalid_params');
  });

  it('plantaarea.criar copia as anotações do nível com ids novos', async () => {
    c.store.exec({
      type: 'addDimension',
      levelId: 'lv_0',
      dimension: { id: 'd0', a: { x: 0, y: 0 }, b: { x: 3, y: 0 }, offset: 0.5 },
    });
    c.store.exec({
      type: 'addText',
      levelId: 'lv_0',
      text: { id: 't0', at: { x: 1, y: 1 }, text: 'Sala', height: 2.5, rotation: 0 },
    });
    const r = await c.registry.run('plantaarea.criar', { levelId: 'lv_0', name: 'Área útil', scale: 100 }, c.ctx());
    const comando = (r.commands ?? [])[0] as {
      type: string;
      plan: {
        id: string;
        name: string;
        scale: number;
        tags: unknown[];
        annotations: { dimensions: Array<{ id: string }>; texts: Array<{ id: string }> };
      };
    };
    expect(comando).toMatchObject({ type: 'addAreaPlan', plan: { id: 'ap_1', name: 'Área útil', scale: 100, tags: [] } });
    expect(comando.plan.annotations.dimensions[0]?.id).not.toBe('d0');
    expect(comando.plan.annotations.texts[0]?.id).not.toBe('t0');
    aplicar(c, r);
    expect(c.store.project.areaPlans).toHaveLength(1);
  });

  it('consulta.tabela.* devolve linhas e totais sem mutar', async () => {
    const antes = c.store.version;
    const paredes = resultados<{ rows: unknown[]; totals: { count: number } }>(
      await c.registry.run('consulta.tabela.paredes', {}, c.ctx()),
    );
    expect(paredes.rows).toHaveLength(4);
    expect(paredes.totals.count).toBe(4);

    const ambientes = resultados<{ rows: Array<{ area: number }>; totals: { count: number } }>(
      await c.registry.run('consulta.tabela.ambientes', {}, c.ctx()),
    );
    expect(ambientes.totals.count).toBe(1);
    expect(ambientes.rows[0]?.area).toBeGreaterThan(20);
    expect(ambientes.rows[0]?.area).toBeLessThan(24);

    const lajes = resultados<{ rows: unknown[] }>(
      await c.registry.run('consulta.tabela.lajes', {}, c.ctx()),
    );
    expect(lajes.rows).toHaveLength(0);
    expect(c.store.version).toBe(antes);
  });

  it('todas as ações são headless e as consultas não mutam', () => {
    for (const acao of docsActions) {
      expect(acao.headless, acao.id).toBe(true);
      if (acao.group === 'query') expect(acao.mutates, acao.id).toBe(false);
    }
    const ids = docsActions.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('parametros fora do schema viram invalid_params antes de executar', async () => {
    const erro = await erroDe(
      c.registry.run('viewport.adicionar', { sheetId: 'sht_1', kind: 'galpao' }, c.ctx()),
    );
    expect(erro.code).toBe('invalid_params');
    const erroDeCota = await erroDe(
      c.registry.run('cotas.automaticas', { levelId: 'lv_0', offset: 0 }, c.ctx()),
    );
    expect(erroDeCota.code).toBe('invalid_params');
  });
});
