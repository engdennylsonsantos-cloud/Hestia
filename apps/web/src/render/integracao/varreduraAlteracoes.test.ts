/**
 * Varredura "o que o dono muda na planta chega ao render?" (bug da luminária que mudou de altura e a luz ficou).
 *
 * Para cada tipo de alteração relevante, monta a cena do projeto ANTES e DEPOIS pelo mesmo caminho da view Render
 * (`montarCenaDoProjeto`, com o cache da `ModelScene` headless e da extração por entidade vivos entre as duas chamadas)
 * e exige que o envio ao backend (`decidirEnvioCena`, a decisão do `CanalCena`) NÃO seja `noop` e carregue o elemento
 * esperado (upsert da luz/entidade/material, ou remove da luz). Só TS, sem GPU.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  FAMILIA_ARMARIO,
  ProjectStore,
  createEmptyProject,
  familiaDaBiblioteca,
  makeFloor,
  makeSlab,
  makeWall,
  type Command,
  type Component,
  type Project,
} from '@hestia/model';
import type { SceneSnapshot } from '@hestia/plugin-api';
import { cameraInicial } from '../camera/orbit.ts';
import { decidirEnvioCena, type DecisaoEnvioCena } from '../session/envioCenaBinario.ts';
import { esquecerAvisosDeLuz } from '../../plugins/luzesDaCena.ts';
import { limparCacheCenaHost, montarCenaDoProjeto } from './cenaHost.ts';

const CAMERA = cameraInicial(null);
const FAMILIA_LUZ_SPOT_EMBUTIR = familiaDaBiblioteca('fam_luz_spot_embutir')!;
const FAMILIA_LUZ_PENDENTE = familiaDaBiblioteca('fam_luz_pendente')!;

const componente = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id,
  kind: 'component',
  familyId,
  typeId: null,
  levelId: 'lv_0',
  order: 0,
  x: 1,
  y: 1,
  z: 0,
  rotation: 0,
  mirrored: false,
  mark: id,
  ...extra,
});

/** Projeto-base: 2 níveis (0 m e 3 m), parede + porta + janela, piso, laje, móvel e três luminárias. */
function projetoBase(): Project {
  const p = createEmptyProject('varredura');
  p.componentFamilies = {
    [FAMILIA_ARMARIO.id]: structuredClone(FAMILIA_ARMARIO),
    [FAMILIA_LUZ_SPOT_EMBUTIR.id]: structuredClone(FAMILIA_LUZ_SPOT_EMBUTIR),
    [FAMILIA_LUZ_PENDENTE.id]: structuredClone(FAMILIA_LUZ_PENDENTE),
  };
  p.elements.w1 = { ...makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }), order: 1 };
  p.elements.w2 = { ...makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 4, y: 0 }, b: { x: 4, y: 4 } }), order: 2 };
  p.elements.o1 = {
    id: 'o1', kind: 'door', typeId: 'ot_p80', hostId: 'w1', offset: 1, flipHand: false, flipFacing: false, sillOverride: null, mark: 'P1',
  } as never;
  p.elements.o2 = {
    id: 'o2', kind: 'window', typeId: 'ot_j120', hostId: 'w1', offset: 3, flipHand: false, flipFacing: false, sillOverride: null, mark: 'J1',
  } as never;
  p.elements.f1 = {
    ...makeFloor({ id: 'f1', typeId: 'ft_ceram', levelId: 'lv_0', boundary: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] }),
    order: 3,
  };
  p.elements.s1 = {
    ...makeSlab({ id: 's1', typeId: 'ls_mac15', levelId: 'lv_1', boundary: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] }),
    order: 4,
  };
  p.elements.m1 = componente('m1', FAMILIA_ARMARIO.id, { typeId: 'A80', x: 2, y: 1 });
  p.elements.l1 = componente('l1', FAMILIA_LUZ_SPOT_EMBUTIR.id, { x: 2, y: 2, z: 2.7 });
  p.elements.l2 = componente('l2', FAMILIA_LUZ_PENDENTE.id, { typeId: 'a1500', x: 3, y: 3, z: 1.3 });
  // Luminária no nível de cima (elevação 3 m): a luz precisa sair em 3 + z.
  p.elements.l3 = componente('l3', FAMILIA_LUZ_SPOT_EMBUTIR.id, { levelId: 'lv_1', x: 1, y: 3, z: 2.7 });
  p.nextOrder = 10;
  return p;
}

interface Caso {
  nome: string;
  /** Edição aplicada pela mesma porta do painel (`store.exec`). */
  editar: (store: ProjectStore) => void;
  /** Ids que precisam estar em `upserts` do delta (conteúdo novo). */
  upserts?: string[];
  /** Ids que precisam estar em `removes`. */
  removes?: string[];
  /** Entidades que ficam na cena sem malha (ocultas na vista): o upsert leva `mesh: null`. */
  semMalha?: string[];
}

const upd = (id: string, patch: Partial<Component>): Command => ({ type: 'updateComponent', id, patch } as Command);
const valor = (store: ProjectStore, id: string, chave: string, v: number | string | boolean): void => {
  const c = store.project.elements[id] as Component;
  store.exec(upd(id, { values: { ...(c.values ?? {}), [chave]: v } }));
};

const CASOS: Caso[] = [
  // ── luminária ──
  { nome: 'luminária: altura (z da instância)', editar: (s) => s.exec(upd('l1', { z: 2.2 })), upserts: ['luz:l1'] },
  { nome: 'luminária: altura da luminária de teto do nível de cima', editar: (s) => s.exec(upd('l3', { z: 2.2 })), upserts: ['luz:l3'] },
  { nome: 'luminária pendente: parâmetro altura total (A) com z preso ao teto', editar: (s) => {
    const c = s.project.elements.l2 as Component;
    s.exec(upd('l2', { z: 1.3 + (1500 - 1000) / 1000, values: { ...(c.values ?? {}), A: 1000 } }));
  }, upserts: ['luz:l2'] },
  { nome: 'luminária: posição no plano (x, y)', editar: (s) => s.exec(upd('l1', { x: 3, y: 3 })), upserts: ['luz:l1'] },
  { nome: 'luminária: rotação', editar: (s) => s.exec(upd('l1', { rotation: Math.PI / 2 })), upserts: ['luz:l1', 'l1'] },
  { nome: 'luminária: intensidade (fluxo lm)', editar: (s) => valor(s, 'l1', 'luz.fluxoLm', 2000), upserts: ['luz:l1'] },
  { nome: 'luminária: dimmer', editar: (s) => s.exec(upd('l1', { lightDimmer: 0.5 })), upserts: ['luz:l1'] },
  { nome: 'luminária: cor/temperatura (K)', editar: (s) => valor(s, 'l1', 'luz.kelvin', 2700), upserts: ['luz:l1'] },
  { nome: 'luminária: desligar', editar: (s) => s.exec(upd('l1', { lightOn: false })), removes: ['luz:l1'] },
  { nome: 'luminária: apagar do projeto', editar: (s) => s.exec({ type: 'deleteElements', ids: ['l1'] }), removes: ['luz:l1', 'l1'] },
  // ── parede ──
  { nome: 'parede: altura', editar: (s) => s.exec({ type: 'updateElements', ids: ['w1'], patch: { height: 3.4 } }), upserts: ['w1'] },
  { nome: 'parede: espessura (outro tipo)', editar: (s) => s.exec({ type: 'updateElements', ids: ['w2'], patch: { typeId: 'wt_ca20' } }), upserts: ['w2'] },
  { nome: 'parede: material da camada do tipo', editar: (s) => {
    const t = structuredClone(s.project.wallTypes.wt_alv14!);
    t.layers[0] = { ...t.layers[0]!, materialId: 'mat_madeira' };
    s.exec({ type: 'upsertWallType', wallType: t });
  }, upserts: ['w1'] },
  // ── portas e janelas ──
  { nome: 'porta: tipo (largura)', editar: (s) => s.exec({ type: 'updateElements', ids: ['o1'], patch: { typeId: 'ot_p90' } }), upserts: ['w1'] },
  { nome: 'porta: posição na parede', editar: (s) => s.exec({ type: 'updateElements', ids: ['o1'], patch: { offset: 1.5 } }), upserts: ['w1'] },
  { nome: 'janela: tipo', editar: (s) => s.exec({ type: 'updateElements', ids: ['o2'], patch: { typeId: 'ot_j150' } }), upserts: ['w1'] },
  { nome: 'janela: posição na parede', editar: (s) => s.exec({ type: 'updateElements', ids: ['o2'], patch: { offset: 2.6 } }), upserts: ['w1'] },
  // ── móvel / componente ──
  { nome: 'móvel: posição', editar: (s) => s.exec(upd('m1', { x: 3, y: 2 })), upserts: ['m1'] },
  { nome: 'móvel: rotação', editar: (s) => s.exec(upd('m1', { rotation: Math.PI / 2 })), upserts: ['m1'] },
  { nome: 'móvel: escala (parâmetro de largura)', editar: (s) => valor(s, 'm1', 'L', 1000), upserts: ['m1'] },
  { nome: 'móvel: material (sobreposição por slot)', editar: (s) => s.exec(upd('m1', { sobreposicoes: { 'c:comp_corpo': { materialId: 'mat_madeira' } } as never })), upserts: ['m1'] },
  // ── piso / laje ──
  { nome: 'piso: material (camada do tipo)', editar: (s) => {
    const t = structuredClone(s.project.floorTypes.ft_ceram!);
    t.layers[0] = { ...t.layers[0]!, materialId: 'mat_madeira' };
    s.exec({ type: 'upsertFloorType', floorType: t });
  }, upserts: ['f1'] },
  { nome: 'piso: espessura (camada do tipo)', editar: (s) => {
    const t = structuredClone(s.project.floorTypes.ft_ceram!);
    t.layers[0] = { ...t.layers[0]!, thickness: t.layers[0]!.thickness + 0.05 };
    s.exec({ type: 'upsertFloorType', floorType: t });
  }, upserts: ['f1'] },
  { nome: 'laje: espessura (camada do tipo)', editar: (s) => {
    const t = structuredClone(s.project.slabTypes.ls_mac15!);
    t.layers[0] = { ...t.layers[0]!, thickness: t.layers[0]!.thickness + 0.05 };
    s.exec({ type: 'upsertSlabType', slabType: t });
  }, upserts: ['s1'] },
  // ── material global ──
  { nome: 'material global: cor de material usado', editar: (s) => {
    s.exec({ type: 'upsertMaterial', material: { ...s.project.materials.mat_bloco14!, color: '#00ff00' } });
  }, upserts: ['mat_bloco14'] },
  // ── visibilidade ──
  { nome: 'visibilidade: ocultar elemento', editar: (s) => s.exec({ type: 'setViewHidden', target: { kind: '3d' }, hidden: { elements: ['w2'] } }), upserts: ['w2'], semMalha: ['w2'] },
  { nome: 'visibilidade: ocultar luminária', editar: (s) => s.exec({ type: 'setViewHidden', target: { kind: '3d' }, hidden: { elements: ['l1'] } }), removes: ['luz:l1', 'l1'] },
  // ── nível ──
  { nome: 'nível: elevação (luminária e laje do nível de cima)', editar: (s) => s.exec({ type: 'upsertLevel', level: { ...s.project.levels[1]!, elevation: 3.5 } }), upserts: ['luz:l3', 's1'] },
];

function cenaDe(p: Project, revision: number): SceneSnapshot {
  return montarCenaDoProjeto(p, { camera: CAMERA, revision, projectId: 'prj-varredura' });
}

/** Aplica o delta v2 sobre a cena anterior como o backend faz (upsert por id, remove por id). */
function aplicarV2(anterior: SceneSnapshot, upserts: ReadonlyArray<{ id: string }>, removes: readonly string[]): Set<string> {
  const ids = new Set<string>([
    ...anterior.entities.map((e) => e.id),
    ...anterior.materials.map((m) => m.id),
    ...anterior.textures.map((t) => t.id),
    ...(anterior.lights ?? []).map((l) => l.id),
  ]);
  for (const u of upserts) ids.add(u.id);
  for (const r of removes) ids.delete(r);
  return ids;
}

describe('varredura: toda alteração da planta chega ao render (cena antes x depois)', () => {
  beforeEach(() => {
    limparCacheCenaHost();
    esquecerAvisosDeLuz();
  });

  it('a cena-base tem as três luzes e as entidades esperadas', () => {
    const cena = cenaDe(projetoBase(), 1);
    expect((cena.lights ?? []).map((l) => l.id)).toEqual(['luz:l1', 'luz:l2', 'luz:l3']);
    for (const id of ['w1', 'w2', 'f1', 's1', 'm1', 'l1']) expect(cena.entities.map((e) => e.id)).toContain(id);
  });

  it.each(CASOS)('$nome', (caso) => {
    const store = new ProjectStore(projetoBase());
    const antes = cenaDe(store.project, 1);
    caso.editar(store);
    const depois = cenaDe(store.project, 2);

    const decisao: DecisaoEnvioCena = decidirEnvioCena(antes, depois);
    expect(decisao.modo, 'a edição não pode virar noop').not.toBe('noop');

    // Delta v2 ou snapshot completo: o que o backend passa a ter tem de refletir a edição.
    if (decisao.modo === 'snapshot') return;
    expect(decisao.modo).toBe('deltaV2');
    if (decisao.modo !== 'deltaV2') return;
    const idsUpsert = decisao.delta.upserts.map((u) => u.id);
    for (const id of caso.upserts ?? []) expect(idsUpsert, `upsert de ${id}`).toContain(id);
    for (const id of caso.removes ?? []) expect(decisao.delta.removes, `remove de ${id}`).toContain(id);
    for (const id of caso.semMalha ?? []) {
      const enviado = decisao.delta.upserts.find((u) => u.id === id) as { mesh?: unknown } | undefined;
      expect(enviado?.mesh ?? null, `${id} sem malha`).toBeNull();
    }
    // Coerência: aplicar o delta sobre a cena anterior produz o conjunto de ids da nova.
    const esperados = new Set<string>([
      ...depois.entities.map((e) => e.id),
      ...depois.materials.map((m) => m.id),
      ...depois.textures.map((t) => t.id),
      ...(depois.lights ?? []).map((l) => l.id),
    ]);
    expect([...aplicarV2(antes, decisao.delta.upserts, decisao.delta.removes)].sort()).toEqual([...esperados].sort());
  });

  it('a luz de um pavimento acima do térreo sai em elevação do nível + z (mundo), como a malha da instância', () => {
    const cena = cenaDe(projetoBase(), 1);
    const luz = (cena.lights ?? []).find((l) => l.id === 'luz:l3')!;
    // spot embutir: posição local z = -10 mm; nível 1 em 3 m; instância em z = 2,7 m.
    expect(luz.position.z).toBeCloseTo(3 + 2.7 - 0.01, 4);
    const terreo = (cena.lights ?? []).find((l) => l.id === 'luz:l1')!;
    expect(terreo.position.z).toBeCloseTo(2.7 - 0.01, 4);
  });

  it('sequência de edições na MESMA sessão (caches vivos): cada passo muda a luz enviada', () => {
    const store = new ProjectStore(projetoBase());
    let anterior = cenaDe(store.project, 1);
    const alturas: number[] = [];
    for (const [i, z] of [2.4, 2.1, 1.8, 2.6].entries()) {
      store.exec(upd('l1', { z }));
      const atual = cenaDe(store.project, i + 2);
      const luz = (atual.lights ?? []).find((l) => l.id === 'luz:l1')!;
      alturas.push(luz.position.z);
      const decisao = decidirEnvioCena(anterior, atual);
      expect(decisao.modo).not.toBe('noop');
      anterior = atual;
    }
    expect(alturas).toEqual([2.39, 2.09, 1.79, 2.59].map((v) => expect.closeTo(v, 1)));
  });
});
