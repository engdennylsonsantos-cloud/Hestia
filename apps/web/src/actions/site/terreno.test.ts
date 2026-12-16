import { describe, expect, it } from 'vitest';
import { ActionError, createActionRegistry, type ActionContext, type JsonValue, type ProjectSnapshot } from '@hestia/action-api';
import { applyCommand, areaAnelComSinal, createEmptyProject, type Command, type Project } from '@hestia/model';
import { terrenoActions } from './terreno.ts';

const registry = createActionRegistry(terrenoActions);

interface Cenario {
  readonly base: Project;
  readonly ensaio: Project;
  comandos: Command[];
  run(id: string, params: Readonly<Record<string, JsonValue>>): Promise<{ id?: string; comandos: readonly Command[] }>;
}

function cenario(): Cenario {
  const base = createEmptyProject('teste');
  const ensaio = structuredClone(base);
  const comandos: Command[] = [];
  let sequencia = 0;
  const c: Cenario = {
    base,
    ensaio,
    comandos,
    async run(id, params) {
      const ctx: ActionContext = {
        sessionId: 'teste',
        pluginId: null,
        rev: 1,
        read: () => structuredClone(ensaio) as unknown as ProjectSnapshot,
        newId: (prefixo) => `${prefixo}_${++sequencia}`,
      };
      const saida = await registry.run(id, params, ctx);
      const gerados = (saida.commands ?? []) as readonly Command[];
      for (const comando of gerados) applyCommand(ensaio, comando);
      c.comandos.push(...gerados);
      const resultado = saida.result;
      const idNovo =
        typeof resultado === 'object' && resultado !== null && !Array.isArray(resultado) && typeof resultado.id === 'string'
          ? resultado.id
          : undefined;
      return { ...(idNovo ? { id: idNovo } : {}), comandos: gerados };
    },
  };
  return c;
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

const PONTOS = [
  { x: 0, y: 0, z: 1 },
  { x: 10, y: 0, z: 2 },
  { x: 10, y: 10, z: 3 },
  { x: 0, y: 10, z: 2.5 },
];

const QUADRADO = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

function anel(xy: readonly number[]): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i + 1 < xy.length; i += 2) out.push({ x: xy[i]!, y: xy[i + 1]! });
  return out;
}

describe('terreno.criar', () => {
  it('monta o addTerrain com fontes, borda normalizada e tipo padrão', async () => {
    const c = cenario();
    const r = await c.run('terreno.criar', {
      nome: 'Terreno',
      pontos: PONTOS,
      curvas: [{ z: 2, pontos: [{ x: 0, y: 0 }, { x: 5, y: 5 }], fechada: false }],
      quebras: [{ pontos: [{ x: 0, y: 0, z: 1 }, { x: 5, y: 5, z: 2 }] }],
      borda: [...QUADRADO].reverse(),
      mestraCada: 4,
      espessuraBase: 5,
    });
    expect(r.id).toBe('tn_1');
    expect(r.comandos).toHaveLength(1);
    const comando = r.comandos[0] as Extract<Command, { type: 'addTerrain' }>;
    expect(comando.type).toBe('addTerrain');
    expect(comando.terrain).toMatchObject({
      id: 'tn_1',
      kind: 'terrain',
      levelId: 'lv_0',
      name: 'Terreno',
      tipoId: 'tntype_std',
      mestraCada: 4,
      espessuraBase: 5,
    });
    expect(comando.terrain.pontos).toEqual([0, 0, 1, 10, 0, 2, 10, 10, 3, 0, 10, 2.5]);
    expect(comando.terrain.curvas).toEqual([{ z: 2, xy: [0, 0, 5, 5], fechada: false }]);
    expect(comando.terrain.quebras).toEqual([{ xyz: [0, 0, 1, 5, 5, 2] }]);
    // A borda veio horária e o comando a entrega anti-horária, com os mesmos vértices.
    expect(comando.terrain.borda).toHaveLength(8);
    expect(areaAnelComSinal(anel(comando.terrain.borda!))).toBeGreaterThan(0);
  });

  it('usa o nível pedido e permite material e cor', async () => {
    const c = cenario();
    const r = await c.run('terreno.criar', {
      levelId: 'lv_1',
      pontos: PONTOS,
      materialId: 'mat_concreto',
      cor: '#123456',
      mostrarExistente: true,
    });
    const comando = r.comandos[0] as Extract<Command, { type: 'addTerrain' }>;
    expect(comando.terrain).toMatchObject({ levelId: 'lv_1', materialId: 'mat_concreto', color: '#123456', mostrarExistente: true });
  });

  it('recusa nível, tipo de terreno e material inexistentes', async () => {
    const c = cenario();
    const semNivel = await erroDe(c.run('terreno.criar', { pontos: PONTOS, levelId: 'lv_99' }));
    expect(semNivel.code).toBe('not_found');
    expect(semNivel.details).toMatchObject({ levelId: 'lv_99' });

    const semTipo = await erroDe(c.run('terreno.criar', { pontos: PONTOS, tipoId: 'tntype_999' }));
    expect(semTipo.code).toBe('not_found');
    expect(semTipo.details).toMatchObject({ tipoId: 'tntype_999' });

    const semMaterial = await erroDe(c.run('terreno.criar', { pontos: PONTOS, materialId: 'mat_999' }));
    expect(semMaterial.code).toBe('not_found');
  });

  it('recusa pontos não finitos, fora do limite, borda inválida e curva com um ponto', async () => {
    const c = cenario();
    const naoFinito = await erroDe(c.run('terreno.criar', { pontos: [{ x: 0, y: 0, z: Number.NaN }, ...PONTOS.slice(1)] }));
    expect(naoFinito.code).toBe('invalid_params');

    const fora = await erroDe(c.run('terreno.criar', { pontos: [{ x: 0, y: 0, z: 1 }, { x: 100_001, y: 0, z: 2 }, { x: 0, y: 10, z: 3 }] }));
    expect(fora.code).toBe('invalid_params');

    const bordaCruzada = await erroDe(
      c.run('terreno.criar', {
        pontos: PONTOS,
        borda: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
          { x: 10, y: 0 },
          { x: 0, y: 10 },
        ],
      }),
    );
    expect(bordaCruzada.code).toBe('invalid_params');

    const curvaCurta = await erroDe(c.run('terreno.criar', { pontos: PONTOS, curvas: [{ z: 1, pontos: [{ x: 0, y: 0 }] }] }));
    expect(curvaCurta.code).toBe('invalid_params');

    const semPontos = await erroDe(c.run('terreno.criar', { pontos: [] }));
    expect(semPontos.code).toBe('invalid_params');
  });
});

describe('terreno.regiao.criar', () => {
  it('cria a região no nível do terreno, com contorno anti-horário', async () => {
    const c = cenario();
    const terreno = await c.run('terreno.criar', { pontos: PONTOS, levelId: 'lv_1' });
    const r = await c.run('terreno.regiao.criar', {
      terrenoId: terreno.id!,
      papel: 'plataforma',
      nome: 'Plataforma 1',
      contorno: [...QUADRADO].reverse(),
      cota: 1.5,
      inclinacao: 0.02,
      taludeCorte: 1,
    });
    expect(r.id).toBe('rg_2');
    const comando = r.comandos[0] as Extract<Command, { type: 'addTerrainRegion' }>;
    expect(comando.regiao).toMatchObject({
      id: 'rg_2',
      kind: 'terrainRegion',
      levelId: 'lv_1',
      terrenoId: 'tn_1',
      papel: 'plataforma',
      name: 'Plataforma 1',
      cota: 1.5,
      inclinacao: 0.02,
      taludeCorte: 1,
      permeavel: false,
    });
    expect(areaAnelComSinal(comando.regiao.contorno)).toBeGreaterThan(0);
  });

  it('a subdivisão nasce permeável e herda o nível do terreno', async () => {
    const c = cenario();
    const terreno = await c.run('terreno.criar', { pontos: PONTOS });
    const r = await c.run('terreno.regiao.criar', { terrenoId: terreno.id!, papel: 'subdivisao', contorno: QUADRADO });
    const comando = r.comandos[0] as Extract<Command, { type: 'addTerrainRegion' }>;
    expect(comando.regiao).toMatchObject({ papel: 'subdivisao', permeavel: true, cota: 0, levelId: 'lv_0' });
  });

  it('recusa terreno inexistente, papel fora da lista, contorno inválido e inclinação acima de 1', async () => {
    const c = cenario();
    const semTerreno = await erroDe(c.run('terreno.regiao.criar', { terrenoId: 'tn_99', papel: 'plataforma', contorno: QUADRADO }));
    expect(semTerreno.code).toBe('not_found');
    expect(semTerreno.details).toMatchObject({ terrenoId: 'tn_99' });

    const terreno = await c.run('terreno.criar', { pontos: PONTOS });
    const papelRuim = await erroDe(c.run('terreno.regiao.criar', { terrenoId: terreno.id!, papel: 'morro', contorno: QUADRADO }));
    expect(papelRuim.code).toBe('invalid_params');

    const doisPontos = await erroDe(
      c.run('terreno.regiao.criar', { terrenoId: terreno.id!, papel: 'plataforma', contorno: QUADRADO.slice(0, 2) }),
    );
    expect(doisPontos.code).toBe('invalid_params');

    const inclinacao = await erroDe(
      c.run('terreno.regiao.criar', { terrenoId: terreno.id!, papel: 'plataforma', contorno: QUADRADO, inclinacao: 1.5 }),
    );
    expect(inclinacao.code).toBe('invalid_params');
  });
});
