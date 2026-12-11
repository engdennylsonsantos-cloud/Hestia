import { describe, expect, it } from 'vitest';
import { diagnosticarRede } from '@hestia/engine';
import { createEmptyProject, familiaDaBiblioteca, makeRoom, makeWall, ProjectStore, type Component } from '@hestia/model';
import { ligarTodasAsPortas } from './ligarTodas.ts';

/*
 * Regressão do lote de ligação (vistoria hidro 029, G6): ao rodar `ligarTodasAsPortas` de novo num projeto em que as rotas
 * curtas já foram usadas, uma recusa de rota pode chegar como exceção (ligação entre sistemas de domínios diferentes). Ela
 * tem de virar porta pendente no resumo, não derrubar a ação. O teste monta o banheiro da vistoria (água fria, água quente
 * e esgoto, com os três aparelhos) e repete o lote.
 */

function ambiente(store: ProjectStore, levelId: string) {
  return {
    project: () => store.project,
    exec: (c: Parameters<typeof store.exec>[0]) => store.exec(c),
    transaction: (l: string, fn: () => void) => store.transaction(l, fn),
    say: () => {},
    done: () => {},
    levelId: () => levelId,
    selection: () => [],
    setSelection: () => {},
    gridStep: () => 0.1,
    metersPerPixel: () => 0.01,
    options: () => ({} as never),
  };
}

function prumada(store: ProjectStore, familyId: string, typeId: string, x: number, y: number, id: string): void {
  const fam = familiaDaBiblioteca(familyId)!;
  store.exec({ type: 'upsertFamily', family: structuredClone(fam) });
  const tipo = fam.tipos.find((t) => t.id === typeId);
  store.exec({
    type: 'addComponent',
    component: {
      id: `pr_${id}`,
      kind: 'component',
      familyId,
      typeId,
      levelId: 'lv_0',
      x,
      y,
      z: 0,
      rotation: 0,
      mirrored: false,
      values: { ...(tipo?.valores ?? {}) },
      mark: '',
    },
  });
}

function aparelho(store: ProjectStore, familiaId: string, x: number, y: number, rotation = Math.PI): Component {
  const fam = familiaDaBiblioteca(familiaId)!;
  const tipo = fam.tipos.find((t) => t.id === fam.tipoPadrao)!;
  const id = `kit_${familiaId}`;
  store.exec({ type: 'upsertFamily', family: structuredClone(fam) });
  store.exec({
    type: 'addComponent',
    component: {
      id,
      kind: 'component',
      familyId: familiaId,
      typeId: fam.tipoPadrao ?? null,
      levelId: 'lv_0',
      x,
      y,
      z: 0,
      rotation,
      mirrored: false,
      values: { ...tipo.valores },
      mark: '',
    },
  });
  return store.project.elements[id] as Component;
}

function banheiro(): ProjectStore {
  const store = new ProjectStore(createEmptyProject('ligar-todas-repeticao'));
  const pts = [{ x: 0, y: 0 }, { x: 0, y: 2.4 }, { x: 2.4, y: 2.4 }, { x: 2.4, y: 0 }];
  pts.forEach((a, i) =>
    store.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b: pts[(i + 1) % 4]!, locationLine: 'finishInterior' }) }),
  );
  store.exec({ type: 'addRoom', room: makeRoom({ id: 'r', levelId: 'lv_0', name: 'Banho', number: '1', point: { x: 1.2, y: 1.2 } }) });
  prumada(store, 'fam_prumada_af', 'dn25', 0.7, 0.6, 'af_vaso');
  prumada(store, 'fam_prumada_af', 'dn25', 0.8, 1, 'af_lav');
  prumada(store, 'fam_prumada_af', 'dn25', 1.77, 0.6, 'af_chu');
  prumada(store, 'fam_prumada_aq', 'dn22', 2.1, 0.5, 'aq_chu');
  prumada(store, 'fam_prumada_esgoto', 'dn100', 1.1, 0.2, 'esg_vaso');
  prumada(store, 'fam_prumada_esgoto', 'dn100', 0.6, 1.8, 'esg_lav');
  aparelho(store, 'fam_vaso_sanitario', 1.06, 0.72);
  aparelho(store, 'fam_lavatorio', 0.42, 0.9);
  aparelho(store, 'fam_chuveiro_misturador', 1.95, 0.75);
  return store;
}

describe('ligar todas as portas: repetir o lote', () => {
  it('não lança exceção e não deixa a rede inconsistente', () => {
    const store = banheiro();
    const env = ambiente(store, 'lv_0');
    const primeira = ligarTodasAsPortas(env as never, {});
    expect(primeira.ligadas).toBeGreaterThan(0);
    // Repetir no mesmo projeto: as portas já ligadas saem da lista e as restantes podem ser recusadas (domínio sem rede).
    // A recusa vira "pendente"; antes da correção a exceção de sistema de domínio diferente derrubava a chamada inteira.
    const segunda = ligarTodasAsPortas(env as never, {});
    expect(segunda.ligadas + segunda.pendentes).toBeGreaterThan(0);
    expect(diagnosticarRede(store.project).filter((d) => d.codigo === 'incompativel')).toEqual([]);
  });
});
