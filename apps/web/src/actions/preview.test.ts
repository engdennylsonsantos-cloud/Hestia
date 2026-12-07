import { describe, expect, it } from 'vitest';
import { PluginIdIssuer, ProjectStore, createEmptyProject, makeWall } from '@hestia/model';
import { previewCommands, resumoDoDiff } from './preview.ts';

const PID = 'dev.teste.ia';

function cenario() {
  const store = new ProjectStore(createEmptyProject('pt'));
  const issuer = new PluginIdIssuer();
  const typeId = store.project.defaults.wallTypeId;
  const parede = (id: string, x = 0) => ({
    type: 'addWall',
    wall: makeWall({ id, typeId, levelId: 'lv_0', a: { x, y: 0 }, b: { x: x + 2, y: 0 } }),
  });
  store.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId, levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
  store.exec({ type: 'addWall', wall: makeWall({ id: 'w3', typeId, levelId: 'lv_0', a: { x: 20, y: 0 }, b: { x: 24, y: 0 } }) });
  return { store, issuer, parede };
}

describe('diff do ensaio (formato do mock)', () => {
  it('lote do host: criados, alterados e apagados, com ids, sem gravar', () => {
    const { store, parede } = cenario();
    const versao = store.version;
    const diff = previewCommands(store, [
      parede('w2', 10),
      { type: 'updateElements', ids: ['w1'], patch: { mark: 'P1x' } },
      { type: 'deleteElements', ids: ['w3'] },
    ]);
    expect(diff).toMatchObject({ ok: true, commands: 3, created: 1, changed: 1, deleted: 1, errors: [] });
    expect(diff.createdIds).toEqual(['w2']);
    expect(diff.changedIds).toEqual(['w1']);
    expect(diff.deletedIds).toEqual(['w3']);
    expect(resumoDoDiff(diff)).toEqual({ created: 1, changed: 1, deleted: 1, errors: [] });
    expect(store.version).toBe(versao);
    expect(Object.keys(store.project.elements).sort()).toEqual(['w1', 'w3']);
  });

  it('lote de suplemento passa pelo ensaio de plugin (id emitido e lista branca)', () => {
    const { store, issuer, parede } = cenario();
    const id = issuer.issue(PID, 'w');
    const diff = previewCommands(store, [parede(id, 20)], {
      pluginId: PID,
      isIssuedId: (x) => issuer.has(PID, x),
    });
    expect(diff).toMatchObject({ ok: true, created: 1, changed: 0, deleted: 0 });
    expect(diff.createdIds).toEqual([id]);

    const inventado = previewCommands(store, [parede('w_inventado', 30)], {
      pluginId: PID,
      isIssuedId: (x) => issuer.has(PID, x),
    });
    expect(inventado.ok).toBe(false);
    expect(inventado.errors[0]).toContain('não foi emitido');
    expect(inventado.details[0]).toMatchObject({ index: 0 });
  });

  it('erros do host vêm com índice e o lote continua sem gravar', () => {
    const { store } = cenario();
    const typeId = store.project.defaults.wallTypeId;
    const diff = previewCommands(store, [
      {
        type: 'addWall',
        wall: makeWall({ id: 'w2', typeId, levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 2, y: 0 }, tilt: 90 }),
      },
    ]);
    expect(diff.ok).toBe(false);
    expect(diff.created).toBe(0);
    expect(diff.details[0]?.index).toBe(0);
    expect(Object.keys(store.project.elements).sort()).toEqual(['w1', 'w3']);
  });

  it('lote vazio é válido; entrada que não é lista é recusada sem lançar', () => {
    const { store } = cenario();
    expect(previewCommands(store, [])).toMatchObject({ ok: true, commands: 0, created: 0 });
    const invalido = previewCommands(store, null as unknown as unknown[]);
    expect(invalido.ok).toBe(false);
    expect(invalido.errors[0]).toContain('lista');
  });
});
