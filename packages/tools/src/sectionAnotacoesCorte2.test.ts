import { describe, expect, it } from 'vitest';
import type { Vec2 } from '@hestia/geom';
import type { SectionResult } from '@hestia/engine';
import { ProjectStore, createEmptyProject, makeWall, sectionAnnotationMoveCommands, sectionAnnotationsOf, type Id } from '@hestia/model';
import { sectionInferContext } from './sectionContext.ts';
import { clickAt, makeEnv, tool } from './testEnv.ts';
import type { SectionToolContext, ToolEnv } from './types.ts';

const v = (x: number, y: number): Vec2 => ({ x, y });
const secao: SectionResult = { length: 10, zMin: -1, zMax: 8, cut: [], silhouette: [], beyond: [], openings: [], membranes: [], levels: [] };

/** Ambiente com a parede e as duas vistas (corte e elevação); a vista ativa é escolhida pelo id. */
function ambiente(): { store: ProjectStore; env: ToolEnv } {
  const store = new ProjectStore(createEmptyProject());
  store.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 6, y: 0 }, height: 3 }) });
  for (const [id, kind] of [['sec', 'section'], ['elev', 'elevation']] as const) {
    store.exec({ type: 'addView', view: { id, name: id, kind, a: v(-1, -2), b: v(7, -2), depth: 20 } });
  }
  const { env } = makeEnv(store);
  return { store, env };
}

/** Contexto da vista ativa: anotações na própria vista e inferência em (t, z), como o controlador entrega. */
function vista(store: ProjectStore, env: ToolEnv, id: Id): SectionToolContext {
  const view = (): ReturnType<typeof sectionAnnotationsOf> => sectionAnnotationsOf(store.project.views.find((x) => x.id === id));
  const line = { a: v(-1, -2), b: v(7, -2), depth: 20 };
  const sec: SectionToolContext = {
    id,
    line,
    elevation: id === 'elev',
    annotations: view,
    setAnnotations: (annotations) => store.exec({ type: 'setSectionAnnotations', sectionId: id, annotations }),
    inferContext: (extra = {}) => sectionInferContext(secao, store.project, 'lv_0', 0.002, 0.1, { line, detailLines: view().detailLines }, extra),
    result: () => secao,
  };
  env.section = () => sec;
  return sec;
}

/** Cria cada tipo de anotação pela ferramenta real: cota vertical, cota alinhada, texto, chamada, linha e hachura. */
function criarTudo(store: ProjectStore, env: ToolEnv, id: Id): void {
  vista(store, env, id);
  const cota = tool('dimension', env);
  clickAt(cota, 1, 0);
  clickAt(cota, 1, 2);
  clickAt(cota, 0.5, 1);
  clickAt(cota, 0, 0);
  clickAt(cota, 2, 1);
  clickAt(cota, 1, 2);

  const texto = tool('text', env);
  clickAt(texto, 1, 2.5);
  expect(texto.type!('Nota do corte')).toBe(true);

  env.setSelection(['w1']);
  const etiqueta = tool('tag', env);
  clickAt(etiqueta, 0.5, 1);

  const linha = tool('detailLine', env);
  clickAt(linha, 0.5, 0.1);
  clickAt(linha, 2.5, 0.1);
  linha.cancel();

  const hachura = tool('filledRegion', env);
  clickAt(hachura, 0.5, 0.2);
  clickAt(hachura, 2.5, 0.2);
  clickAt(hachura, 2.5, 1.2);
  hachura.confirm();
}

describe('anotações no corte e na elevação', () => {
  it('cria cota vertical, cota alinhada, texto, chamada, linha e hachura na própria vista', () => {
    const { store, env } = ambiente();
    criarTudo(store, env, 'sec');
    const a = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'sec'));
    expect(a.dimensions).toHaveLength(2);
    expect(a.dimensions[0]!.mode).toBe('vertical');
    expect(a.dimensions[1]!.mode).toBe('aligned');
    expect(a.texts).toHaveLength(1);
    expect(a.tags).toHaveLength(1);
    expect(a.tags[0]!.hostId).toBe('w1');
    expect(a.detailLines).toHaveLength(1);
    expect(a.detailRegions).toHaveLength(1);
    // Nada foi parar no nível: a vista é a dona.
    expect(store.project.levels[0]!.dimensions ?? []).toHaveLength(0);
    expect(store.project.levels[0]!.texts ?? []).toHaveLength(0);
    // A criação também é um passo de desfazer: some a última hachura, o resto fica.
    store.undo();
    expect(sectionAnnotationsOf(store.project.views.find((x) => x.id === 'sec')).detailRegions).toHaveLength(0);
    expect(sectionAnnotationsOf(store.project.views.find((x) => x.id === 'sec')).detailLines).toHaveLength(1);
  });

  it('as seis anotações também nascem na elevação', () => {
    const { store, env } = ambiente();
    criarTudo(store, env, 'elev');
    const a = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'elev'));
    expect(a.dimensions).toHaveLength(2);
    expect(a.texts).toHaveLength(1);
    expect(a.tags).toHaveLength(1);
    expect(a.detailLines).toHaveLength(1);
    expect(a.detailRegions).toHaveLength(1);
  });

  it('mover todas as anotações da vista é um passo de desfazer', () => {
    const { store, env } = ambiente();
    criarTudo(store, env, 'sec');
    const antes = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'sec'));
    const ids = [
      ...antes.dimensions.map((x) => x.id),
      ...antes.texts.map((x) => x.id),
      ...antes.tags.map((x) => x.id),
      ...antes.detailLines.map((x) => x.id),
      ...antes.detailRegions.map((x) => x.id),
    ];
    const cmds = sectionAnnotationMoveCommands(store.project, 'sec', 'lv_0', ids, { x: 0.4, y: 0.3 }, false);
    expect(cmds).toHaveLength(ids.length);
    const antesTexto = antes.texts[0]!.at;
    const antesLinha = { ...antes.detailLines[0]!.a };
    store.transaction('Mover', () => { for (const c of cmds) store.exec(c); });
    const depois = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'sec'));
    expect(depois.texts[0]!.at.x).toBeCloseTo(antesTexto.x + 0.4, 9);
    expect(depois.detailLines[0]!.a.x).toBeCloseTo(antesLinha.x + 0.4, 9);
    store.undo();
    const voltou = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'sec'));
    expect(voltou.texts[0]!.at).toEqual(antesTexto);
    expect(voltou.detailLines[0]!.a).toEqual(antesLinha);
  });

  it('edita cada anotação da vista pelo mesmo comando da planta e desfaz o conjunto', () => {
    const { store, env } = ambiente();
    criarTudo(store, env, 'elev');
    const a = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'elev'));
    const [dim, alinhada] = a.dimensions;
    const text = a.texts[0]!;
    const tag = a.tags[0]!;
    const line = a.detailLines[0]!;
    const region = a.detailRegions[0]!;
    store.transaction('Editar anotações', () => {
      store.exec({ type: 'updateDimension', levelId: 'lv_0', sectionId: 'elev', id: dim!.id, patch: { text: 'A', mode: 'horizontal' } });
      store.exec({ type: 'updateDimension', levelId: 'lv_0', sectionId: 'elev', id: alinhada!.id, patch: { text: 'B' } });
      store.exec({ type: 'updateText', levelId: 'lv_0', sectionId: 'elev', id: text.id, patch: { text: 'Editado' } });
      store.exec({ type: 'updateTag', levelId: 'lv_0', sectionId: 'elev', id: tag.id, patch: { orientation: 'vertical' } });
      store.exec({ type: 'updateDetailLine', levelId: 'lv_0', sectionId: 'elev', id: line.id, patch: { b: { x: line.b.x + 1, y: line.b.y } } });
      store.exec({ type: 'updateDetailRegion', levelId: 'lv_0', sectionId: 'elev', id: region.id, patch: { position: 'back' } });
    });
    const depois = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'elev'));
    expect(depois.dimensions[0]!.text).toBe('A');
    expect(depois.dimensions[0]!.mode).toBe('horizontal');
    expect(depois.texts[0]!.text).toBe('Editado');
    expect(depois.tags[0]!.orientation).toBe('vertical');
    expect(depois.detailLines[0]!.b.x).toBeCloseTo(line.b.x + 1, 9);
    expect(depois.detailRegions[0]!.position).toBe('back');
    store.undo();
    const voltou = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'elev'));
    expect(voltou.dimensions[0]!.text).toBeUndefined();
    expect(voltou.texts[0]!.text).toBe(text.text);
    expect(voltou.tags[0]!.orientation).toBe(tag.orientation);
    expect(voltou.detailLines[0]!.b).toEqual(line.b);
    expect(voltou.detailRegions[0]!.position).toBe(region.position);
  });

  it('a ferramenta Mover leva a linha de detalhe selecionada na vista e desfaz em um passo', () => {
    const { store, env } = ambiente();
    criarTudo(store, env, 'sec');
    const linha = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'sec')).detailLines[0]!;
    vista(store, env, 'sec');
    env.setSelection([linha.id]);
    const mover = tool('move', env);
    clickAt(mover, 0.5, 0.1);
    clickAt(mover, 1.5, 0.1);
    const depois = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'sec')).detailLines[0]!;
    expect(depois.a.x).toBeCloseTo(linha.a.x + 1, 9);
    expect(depois.b.x).toBeCloseTo(linha.b.x + 1, 9);
    store.undo();
    const voltou = sectionAnnotationsOf(store.project.views.find((x) => x.id === 'sec')).detailLines[0]!;
    expect(voltou.a).toEqual(linha.a);
    expect(voltou.b).toEqual(linha.b);
  });
});
