import { describe as suite, expect, it } from 'vitest';
import {
  createActionRegistry,
  type ActionContext,
  type ActionResult,
  type ProjectSnapshot,
} from '@hestia/action-api';
import {
  CURTAIN_PRESET_ID,
  FAMILIA_ARMARIO,
  applyCommand,
  buildFurnitureAsset,
  createEmptyProject,
  makeColumn,
  makeWall,
  validateProject,
  type Command,
  type Project,
} from '@hestia/model';
import { contentActions } from './index.ts';

const registry = createActionRegistry(contentActions);

function contexto(project: Project): ActionContext {
  let contador = 0;
  return {
    sessionId: 'teste',
    pluginId: null,
    rev: 1,
    read: () => project as unknown as ProjectSnapshot,
    newId: (prefix) => `${prefix}_${++contador}`,
  };
}

function aplicar(project: Project, commands: readonly unknown[] | undefined): Project {
  const copia = structuredClone(project);
  for (const comando of commands ?? []) applyCommand(copia, comando as Command);
  return copia;
}

function erros(p: Project): string[] {
  return validateProject(p)
    .filter((i) => i.severity === 'error')
    .map((i) => `${i.code}|${i.elementId ?? ''}`)
    .sort();
}

function semErrosNovos(antes: Project, depois: Project): void {
  const restante = new Map<string, number>();
  for (const codigo of erros(antes)) restante.set(codigo, (restante.get(codigo) ?? 0) + 1);
  const novos: string[] = [];
  for (const codigo of erros(depois)) {
    const n = restante.get(codigo) ?? 0;
    if (n > 0) restante.set(codigo, n - 1);
    else novos.push(codigo);
  }
  expect(novos).toEqual([]);
}

async function rodar(id: string, params: unknown, project: Project): Promise<ActionResult> {
  return registry.run(id, params, contexto(project));
}

function comParedes(): Project {
  const base = createEmptyProject('teste');
  return aplicar(base, [
    {
      type: 'addWall',
      wall: makeWall({
        id: 'w1',
        typeId: base.defaults.wallTypeId,
        levelId: 'lv_0',
        a: { x: 0, y: 0 },
        b: { x: 4, y: 0 },
      }),
    },
    {
      type: 'addWall',
      wall: makeWall({
        id: 'ct1',
        typeId: CURTAIN_PRESET_ID.vitrine,
        levelId: 'lv_0',
        a: { x: 0, y: 2 },
        b: { x: 4, y: 2 },
      }),
    },
  ]);
}

function comMovel(): Project {
  const asset = buildFurnitureAsset(
    {
      name: 'Cadeira',
      sourceFileName: 'cadeira.glb',
      sourceFormat: 'glb',
      defs: [
        {
          id: 'd1',
          name: 'malha',
          positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
          normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
          uvs: new Float32Array(0),
          indices: new Uint32Array([0, 1, 2]),
          groups: [{ start: 0, count: 3, materialIndex: 0 }],
        },
      ],
      materials: [{ name: 'tecido', color: [0.6, 0.3, 0.2], opacity: 1, category: 'fabric' }],
      textures: [],
    },
    'fa_teste',
  );
  return aplicar(createEmptyProject('teste'), [{ type: 'addFurnitureAsset', asset }]);
}

suite('movel.inserir', () => {
  it('devolve addFurniture com o asset existente e os padrões pedidos', async () => {
    const project = comMovel();
    const resultado = await rodar('movel.inserir', { levelId: 'lv_0', x: 1, y: 2 }, project);
    expect(resultado.commands).toEqual([
      {
        type: 'addFurniture',
        furniture: expect.objectContaining({
          id: 'fu_1',
          kind: 'furniture',
          assetId: 'fa_teste',
          levelId: 'lv_0',
          x: 1,
          y: 2,
          z: 0,
          rotation: 0,
          scale: 1,
          mirrored: false,
          name: 'Cadeira',
        }),
      },
    ]);
    const depois = aplicar(project, resultado.commands);
    expect(depois.elements.fu_1).toMatchObject({ kind: 'furniture', assetId: 'fa_teste' });
    semErrosNovos(project, depois);
  });

  it('recusa projeto sem asset, asset/nível inexistente e parâmetros fora do schema', async () => {
    await expect(rodar('movel.inserir', { levelId: 'lv_0', x: 0, y: 0 }, createEmptyProject('teste'))).rejects.toMatchObject({
      code: 'invalid_params',
    });
    const project = comMovel();
    await expect(rodar('movel.inserir', { levelId: 'lv_0', assetId: 'fa_x', x: 0, y: 0 }, project)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(rodar('movel.inserir', { levelId: 'lv_x', x: 0, y: 0 }, project)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(rodar('movel.inserir', { levelId: 'lv_0', x: 0, y: 0, scale: 0 }, project)).rejects.toMatchObject({
      code: 'invalid_params',
    });
  });
});

suite('movel.listar', () => {
  it('é consulta e devolve assets e instâncias', async () => {
    const project = aplicar(comMovel(), [
      { type: 'addFurniture', furniture: { id: 'fu_9', kind: 'furniture', assetId: 'fa_teste', levelId: 'lv_0', x: 2, y: 3, z: 0, rotation: 0, scale: 1, mirrored: false, name: 'Cadeira' } },
    ]);
    const resultado = await rodar('movel.listar', {}, project);
    expect(resultado.commands).toBeUndefined();
    expect(resultado.result).toMatchObject({
      assets: [expect.objectContaining({ id: 'fa_teste', name: 'Cadeira' })],
      instances: [expect.objectContaining({ id: 'fu_9', assetId: 'fa_teste', levelId: 'lv_0' })],
    });
    expect(registry.describe('movel.listar')).toMatchObject({ group: 'query', mutates: false });
  });
});

suite('pilar.criar', () => {
  it('usa o primeiro tipo do projeto e devolve addColumn', async () => {
    const project = createEmptyProject('teste');
    const resultado = await rodar('pilar.criar', { levelId: 'lv_0', at: { x: 1, y: 1 } }, project);
    expect(resultado.commands).toEqual([
      {
        type: 'addColumn',
        column: expect.objectContaining({ id: 'c_1', kind: 'column', levelId: 'lv_0', at: { x: 1, y: 1 } }),
      },
    ]);
    const depois = aplicar(project, resultado.commands);
    expect(depois.elements.c_1).toMatchObject({ kind: 'column', typeId: 'ct_conc_20x40' });
    semErrosNovos(project, depois);
  });

  it('recusa nível/tipo inexistente e topo abaixo da base', async () => {
    const project = createEmptyProject('teste');
    await expect(rodar('pilar.criar', { levelId: 'lv_x', at: { x: 0, y: 0 } }, project)).rejects.toMatchObject({ code: 'not_found' });
    await expect(rodar('pilar.criar', { levelId: 'lv_0', typeId: 'ct_x', at: { x: 0, y: 0 } }, project)).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      rodar('pilar.criar', { levelId: 'lv_0', topLevelId: 'lv_0', at: { x: 0, y: 0 } }, project),
    ).rejects.toMatchObject({ code: 'invalid_params' });
  });
});

suite('viga.criar', () => {
  it('devolve addBeam com vão e tipo válidos', async () => {
    const project = createEmptyProject('teste');
    const resultado = await rodar('viga.criar', { levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 3, y: 0 } }, project);
    expect(resultado.commands).toEqual([
      {
        type: 'addBeam',
        beam: expect.objectContaining({ id: 'b_1', kind: 'beam', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 3, y: 0 } }),
      },
    ]);
    semErrosNovos(project, aplicar(project, resultado.commands));
  });

  it('recusa vão nulo, tipo inexistente e flecha acima de metade do vão', async () => {
    const project = createEmptyProject('teste');
    await expect(rodar('viga.criar', { levelId: 'lv_0', a: { x: 1, y: 1 }, b: { x: 1, y: 1 } }, project)).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(rodar('viga.criar', { levelId: 'lv_0', typeId: 'bt_x', a: { x: 0, y: 0 }, b: { x: 3, y: 0 } }, project)).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      rodar('viga.criar', { levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 3, y: 0 }, sag: 2 }, project),
    ).rejects.toMatchObject({ code: 'invalid_params' });
  });
});

suite('sapata.criar', () => {
  it('vincula a sapata a um pilar existente', async () => {
    const comPilar = aplicar(createEmptyProject('teste'), [
      { type: 'addColumn', column: makeColumn({ id: 'c0', typeId: 'ct_conc_20x40', levelId: 'lv_0', at: { x: 1, y: 1 } }) },
    ]);
    const resultado = await rodar('sapata.criar', { levelId: 'lv_0', at: { x: 1, y: 1 }, columnId: 'c0' }, comPilar);
    expect(resultado.commands).toEqual([
      {
        type: 'addFooting',
        footing: expect.objectContaining({ id: 'f_1', kind: 'footing', levelId: 'lv_0', columnId: 'c0' }),
      },
    ]);
    semErrosNovos(comPilar, aplicar(comPilar, resultado.commands));
  });

  it('recusa tipo e pilar inexistentes', async () => {
    const project = createEmptyProject('teste');
    await expect(rodar('sapata.criar', { levelId: 'lv_0', typeId: 'ft_x', at: { x: 0, y: 0 } }, project)).rejects.toMatchObject({ code: 'not_found' });
    await expect(rodar('sapata.criar', { levelId: 'lv_0', at: { x: 0, y: 0 }, columnId: 'c_x' }, project)).rejects.toMatchObject({ code: 'not_found' });
  });
});

suite('familia.carregar e componente.criar', () => {
  it('carrega a família validada e cria o componente com a família inline', async () => {
    const project = createEmptyProject('teste');
    const familia = await rodar('familia.carregar', { family: structuredClone(FAMILIA_ARMARIO) }, project);
    const comFamilia = aplicar(project, familia.commands);
    expect(comFamilia.componentFamilies?.fam_armario_baixo).toBeDefined();
    semErrosNovos(project, comFamilia);

    const inline = await rodar(
      'componente.criar',
      { levelId: 'lv_0', x: 1, y: 1, family: structuredClone(FAMILIA_ARMARIO) },
      project,
    );
    expect(inline.commands?.map((c) => (c as { type: string }).type)).toEqual(['upsertFamily', 'addComponent']);
    const depois = aplicar(project, inline.commands);
    expect(depois.elements.cm_1).toMatchObject({ kind: 'component', familyId: 'fam_armario_baixo', typeId: 'A80' });
    semErrosNovos(project, depois);

    const existente = await rodar(
      'componente.criar',
      { familyId: 'fam_armario_baixo', levelId: 'lv_0', typeId: 'A60', x: 2, y: 2 },
      comFamilia,
    );
    expect(existente.commands?.map((c) => (c as { type: string }).type)).toEqual(['addComponent']);
    semErrosNovos(comFamilia, aplicar(comFamilia, existente.commands));
  });

  it('recusa família inválida, repetida inline e tipo inexistente', async () => {
    const project = createEmptyProject('teste');
    const ruim = structuredClone(FAMILIA_ARMARIO);
    ruim.pecas[0]!.espessura = '+';
    await expect(rodar('familia.carregar', { family: ruim }, project)).rejects.toMatchObject({ code: 'invalid_params' });

    const comFamilia = aplicar(project, (await rodar('familia.carregar', { family: structuredClone(FAMILIA_ARMARIO) }, project)).commands);
    await expect(
      rodar('componente.criar', { levelId: 'lv_0', x: 0, y: 0, family: structuredClone(FAMILIA_ARMARIO) }, comFamilia),
    ).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(
      rodar('componente.criar', { familyId: 'fam_armario_baixo', levelId: 'lv_0', typeId: 'Z9', x: 0, y: 0 }, comFamilia),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      rodar('componente.criar', { familyId: 'fam_x', levelId: 'lv_0', x: 0, y: 0 }, project),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

suite('grade.criar', () => {
  it('cria a grade com o tipo padrão e aplica sem erros', async () => {
    const project = createEmptyProject('teste');
    const resultado = await rodar('grade.criar', { points: [{ x: 0, y: 0 }, { x: 0, y: 5 }] }, project);
    expect(resultado.commands).toEqual([
      {
        type: 'addGrid',
        grid: expect.objectContaining({ id: 'grid_1', name: '1', typeId: 'gt_6mm', points: [{ x: 0, y: 0 }, { x: 0, y: 5 }] }),
      },
    ]);
    const depois = aplicar(project, resultado.commands);
    expect(depois.grids).toHaveLength(1);
    semErrosNovos(project, depois);
  });

  it('cria o tipo de grade novo antes da grade', async () => {
    const project = createEmptyProject('teste');
    const resultado = await rodar(
      'grade.criar',
      { points: [{ x: 0, y: 0 }, { x: 4, y: 0 }], gridType: { name: 'Grade fina', pattern: 'solid' } },
      project,
    );
    expect(resultado.commands?.map((c) => (c as { type: string }).type)).toEqual(['addGridType', 'addGrid']);
    const depois = aplicar(project, resultado.commands);
    expect(depois.gridTypes?.gt_1).toMatchObject({ name: 'Grade fina', pattern: 'solid' });
    semErrosNovos(project, depois);
  });

  it('recusa nome repetido, tipo inexistente, menos de dois pontos e arco com três pontos', async () => {
    const project = createEmptyProject('teste');
    await expect(rodar('grade.criar', { points: [{ x: 0, y: 0 }] }, project)).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(rodar('grade.criar', { points: [{ x: 0, y: 0 }, { x: 1, y: 0 }], typeId: 'gt_x' }, project)).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      rodar('grade.criar', { points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }], sag: 0.2 }, project),
    ).rejects.toMatchObject({ code: 'invalid_params' });

    const comGrade = aplicar(project, (await rodar('grade.criar', { points: [{ x: 0, y: 0 }, { x: 0, y: 5 }] }, project)).commands);
    await expect(rodar('grade.criar', { points: [{ x: 1, y: 0 }, { x: 1, y: 5 }], name: '1' }, comGrade)).rejects.toMatchObject({ code: 'invalid_params' });
  });
});

suite('face.pintar', () => {
  it('devolve setFacePaint para uma face disponível e material existente', async () => {
    const project = comParedes();
    const resultado = await rodar('face.pintar', { elementId: 'w1', face: 'sideExt', materialId: 'mat_tinta' }, project);
    expect(resultado.commands).toEqual([
      { type: 'setFacePaint', elementId: 'w1', entry: { face: 'sideExt', layer: 'all', materialId: 'mat_tinta' } },
    ]);
    const depois = aplicar(project, resultado.commands);
    expect((depois.elements.w1 as { facePaints?: unknown[] }).facePaints).toHaveLength(1);
    semErrosNovos(project, depois);
  });

  it('recusa elemento/face/material inexistente', async () => {
    const project = comParedes();
    await expect(rodar('face.pintar', { elementId: 'w_x', face: 'sideExt', materialId: 'mat_tinta' }, project)).rejects.toMatchObject({ code: 'not_found' });
    await expect(rodar('face.pintar', { elementId: 'w1', face: 'topo', materialId: 'mat_tinta' }, project)).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(rodar('face.pintar', { elementId: 'w1', face: 'sideExt', materialId: 'mat_x' }, project)).rejects.toMatchObject({ code: 'not_found' });
  });
});

suite('parede.inclinar', () => {
  it('devolve setWallTilt em um passo e aplica', async () => {
    const project = comParedes();
    const resultado = await rodar('parede.inclinar', { ids: ['w1', 'ct1'], tilt: 10 }, project);
    expect(resultado.commands).toEqual([{ type: 'setWallTilt', ids: ['w1', 'ct1'], tilt: 10 }]);
    const depois = aplicar(project, resultado.commands);
    expect((depois.elements.w1 as { tilt?: number }).tilt).toBe(10);
    semErrosNovos(project, depois);
  });

  it('recusa ângulo fora da faixa, parede inexistente e parede com perfil superior', async () => {
    const project = comParedes();
    await expect(rodar('parede.inclinar', { ids: ['w1'], tilt: 61 }, project)).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(rodar('parede.inclinar', { ids: ['w_x'], tilt: 5 }, project)).rejects.toMatchObject({ code: 'not_found' });

    const comPerfil = aplicar(project, [
      {
        type: 'addWall',
        wall: makeWall({
          id: 'wp',
          typeId: project.defaults.wallTypeId,
          levelId: 'lv_0',
          a: { x: 0, y: 5 },
          b: { x: 4, y: 5 },
          topProfile: [{ t: 0, h: 2.8 }, { t: 4, h: 3.2 }],
        }),
      },
    ]);
    await expect(rodar('parede.inclinar', { ids: ['wp'], tilt: 10 }, comPerfil)).rejects.toMatchObject({ code: 'invalid_params' });
  });
});

suite('cortina.linha e cortina.painel', () => {
  it('adiciona linha e define painel em parede cortina', async () => {
    const project = comParedes();
    const linha = await rodar('cortina.linha', { wallId: 'ct1', axis: 'u', pos: 2 }, project);
    expect(linha.commands).toEqual([
      { type: 'addGridLine', wallId: 'ct1', line: { id: 'gl_1', axis: 'u', pos: 2 } },
    ]);
    const comLinha = aplicar(project, linha.commands);
    expect((comLinha.elements.ct1 as { curtain?: { addedLines?: unknown[] } }).curtain?.addedLines).toHaveLength(1);
    semErrosNovos(project, comLinha);

    const painel = await rodar('cortina.painel', { wallId: 'ct1', i: 0, j: 0, panelTypeId: 'pnl_solido_alu_4' }, comLinha);
    expect(painel.commands).toEqual([
      { type: 'setCellPanel', wallId: 'ct1', i: 0, j: 0, panelTypeId: 'pnl_solido_alu_4' },
    ]);
    const comPainel = aplicar(comLinha, painel.commands);
    expect((comPainel.elements.ct1 as { curtain?: { cells?: unknown[] } }).curtain?.cells).toHaveLength(1);
    semErrosNovos(project, comPainel);
  });

  it('recusa parede que não é cortina, posição fora do vão e painel inexistente', async () => {
    const project = comParedes();
    await expect(rodar('cortina.linha', { wallId: 'w1', axis: 'u', pos: 2 }, project)).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(rodar('cortina.linha', { wallId: 'ct1', axis: 'u', pos: 10 }, project)).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(
      rodar('cortina.painel', { wallId: 'ct1', i: 0, j: 0, panelTypeId: 'pnl_x' }, project),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});
