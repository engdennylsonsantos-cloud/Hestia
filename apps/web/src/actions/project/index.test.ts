import { describe as suite, expect, it } from 'vitest';
import {
  ActionError,
  createActionRegistry,
  type ActionContext,
  type ProjectSnapshot,
} from '@hestia/action-api';
import { createEmptyProject, makeStair, type Project } from '@hestia/model';
import { projectActions } from './index.ts';

const registry = createActionRegistry(projectActions);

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

function primeiro<T>(lista: readonly T[]): T {
  const valor = lista[0];
  if (valor === undefined) throw new Error('lista vazia');
  return valor;
}

suite('nivel.criar', () => {
  it('gera o id pelo contexto e devolve um Level completo em upsertLevel', async () => {
    const project = createEmptyProject('Teste');
    const resultado = await registry.run(
      'nivel.criar',
      { name: 'Cobertura', elevation: 6 },
      contexto(project),
    );
    expect(resultado.commands).toEqual([
      {
        type: 'upsertLevel',
        level: {
          id: 'lv_1',
          name: 'Cobertura',
          elevation: 6,
          viewRange: { top: 2.3, cut: 1.2, bottom: 0, depth: 0, direction: 'down' },
        },
      },
    ]);
    expect(resultado.result).toEqual({ id: 'lv_1' });
  });

  it('fixa o topo automático das escadas antes de inserir um nível no meio (release 0.2.8)', async () => {
    const project = createEmptyProject('Teste');
    const acima = project.levels[1]!;
    project.elements['st1'] = { ...makeStair({ id: 'st1', typeId: Object.keys(project.stairTypes)[0] ?? 'stt', levelId: 'lv_0' }), order: 1 } as never;
    const resultado = await registry.run('nivel.criar', { name: 'Meio', elevation: acima.elevation / 2 }, contexto(project));
    expect(resultado.commands).toEqual([
      { type: 'updateElements', ids: ['st1'], patch: { topLevelId: acima.id } },
      expect.objectContaining({ type: 'upsertLevel' }),
    ]);
  });

  it('recusa parâmetros fora do schema', async () => {
    const project = createEmptyProject('Teste');
    await expect(
      registry.run('nivel.criar', { name: '', elevation: 3 }, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(
      registry.run('nivel.criar', { name: 'Pav. 2', elevation: '3' }, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
  });
});

suite('nivel.editar', () => {
  it('preserva o intervalo de vista e os demais campos do nível', async () => {
    const project = createEmptyProject('Teste');
    const atual = project.levels[1]!;
    const resultado = await registry.run(
      'nivel.editar',
      { levelId: atual.id, name: 'Pavimento tipo', elevation: 3.2 },
      contexto(project),
    );
    expect(resultado.commands).toEqual([
      { type: 'upsertLevel', level: { ...atual, name: 'Pavimento tipo', elevation: 3.2 } },
    ]);
    expect(resultado.result).toEqual({ id: atual.id });
  });

  it('recusa nível inexistente e edição sem campos', async () => {
    const project = createEmptyProject('Teste');
    await expect(
      registry.run('nivel.editar', { levelId: 'lv_nao_existe', name: 'X' }, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(
      registry.run('nivel.editar', { levelId: 'lv_0' }, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
  });
});

suite('projeto.renomear', () => {
  it('devolve setProjectName com o nome aparado', async () => {
    const project = createEmptyProject('Teste');
    const resultado = await registry.run('projeto.renomear', { name: '  Casa térrea  ' }, contexto(project));
    expect(resultado.commands).toEqual([{ type: 'setProjectName', name: 'Casa térrea' }]);
    await expect(
      registry.run('projeto.renomear', { name: '   ' }, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
  });
});

suite('projeto.unidades', () => {
  it('mescla só as grandezas informadas com as unidades atuais', async () => {
    const project = createEmptyProject('Teste');
    project.settings.units = { length: { unit: 'mm', decimals: 0 }, currency: 'R$' };
    const resultado = await registry.run(
      'projeto.unidades',
      { units: { area: { unit: 'cm2', decimals: 1 }, decimalSymbol: ',' } },
      contexto(project),
    );
    expect(resultado.commands).toEqual([
      {
        type: 'setSettings',
        patch: {
          units: {
            length: { unit: 'mm', decimals: 0 },
            currency: 'R$',
            area: { unit: 'cm2', decimals: 1 },
            decimalSymbol: ',',
          },
        },
      },
    ]);
  });

  it('recusa unidade inválida e casas decimais fora do diálogo', async () => {
    const project = createEmptyProject('Teste');
    await expect(
      registry.run('projeto.unidades', { units: { length: { unit: 'kg', decimals: 1 } } }, contexto(project)),
    ).rejects.toBeInstanceOf(ActionError);
    await expect(
      registry.run('projeto.unidades', { units: { length: { unit: 'm', decimals: 9 } } }, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(
      registry.run('projeto.unidades', { units: {} }, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
  });
});

suite('projeto.defaults', () => {
  it('valida os tipos padrão e devolve setDefaults', async () => {
    const project = createEmptyProject('Teste');
    const wallTypeId = primeiro(Object.keys(project.wallTypes));
    const portas = Object.values(project.openingTypes).filter((t) => t.kind === 'door');
    const janelas = Object.values(project.openingTypes).filter((t) => t.kind === 'window');
    const doorTypeId = primeiro(portas).id;
    const windowTypeId = primeiro(janelas).id;
    const resultado = await registry.run(
      'projeto.defaults',
      { wallTypeId, doorTypeId, windowTypeId, wallHeight: 2.7 },
      contexto(project),
    );
    expect(resultado.commands).toEqual([
      { type: 'setDefaults', patch: { wallTypeId, doorTypeId, windowTypeId, wallHeight: 2.7 } },
    ]);
  });

  it('recusa tipo inexistente, tipo com a categoria errada e objeto vazio', async () => {
    const project = createEmptyProject('Teste');
    const janela = primeiro(Object.values(project.openingTypes).filter((t) => t.kind === 'window'));
    await expect(
      registry.run('projeto.defaults', { wallTypeId: 'wt_nao_existe' }, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(
      registry.run('projeto.defaults', { doorTypeId: janela.id }, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(
      registry.run('projeto.defaults', {}, contexto(project)),
    ).rejects.toMatchObject({ code: 'invalid_params' });
  });
});

suite('nivel.listar', () => {
  it('é consulta e devolve id, nome e elevação', async () => {
    const project = createEmptyProject('Teste');
    const resultado = await registry.run('nivel.listar', {}, contexto(project));
    expect(resultado.commands).toBeUndefined();
    expect(resultado.result).toEqual({
      levels: project.levels.map((l) => ({ id: l.id, name: l.name, elevation: l.elevation })),
    });
    expect(registry.describe('nivel.listar')).toMatchObject({ group: 'query', mutates: false });
  });
});
