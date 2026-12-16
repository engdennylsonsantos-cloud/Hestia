import { describe, expect, it } from 'vitest';
import { computeSection, resolveLevel } from '@hestia/engine';
import {
  DEFAULT_AREA_GRAPHICS,
  DEFAULT_TAG_FIELDS,
  ProjectStore,
  buildTemplate,
  createEmptyProject,
  makeLevel,
  makePlanView,
  makeRoom,
  makeWall,
  sectionAnnotationsOf,
  type AreaPlan,
  type Id,
  type Project,
  type SectionView,
  type SheetViewport,
} from '@hestia/model';
import {
  LIGHT,
  areaPlanPartsOf,
  buildPlanDrawList,
  buildPlanDrawListPapel,
  buildSectionDrawList,
  levelBox,
  partsOf,
  planPartsOf,
  sectionBox,
  sectionPartsOf,
  toPaper,
  viewMappingOf,
} from '@hestia/render';
import { areaPlanDxf } from './dxfAreaPlan.ts';
import { dxfGeometryOf, planDxf, sectionDxfGeometryOf } from './dxfExport.ts';
import { visibilityOf } from './viewVisibility.ts';

/*
 * "Para verificar em casa" (10/12/2026): a prancha precisa mostrar o mesmo que a tela para QUALQUER disciplina do
 * projeto. Aqui a tela é a lista de desenho que o app monta com os conjuntos de `visibilityOf`; a prancha é a lista de
 * `planPartsOf`/`areaPlanPartsOf`/`sectionPartsOf`, e o DXF é comparado pelos ids ocultos/listas de desenho. Projeto: o
 * modelo de exemplo das disciplinas (térreo e pavimento 2).
 */

const PISO = 'lv_0';
const PAV2 = 'lv_1';

type EstadoDeVista = Parameters<typeof visibilityOf>[1];

const estadoPlanta = (levelId: Id, planViewId: Id | null = null): EstadoDeVista =>
  ({ view: 'plan', planKind: 'floor', levelId, areaPlanId: null, planViewId, sectionId: null, viewTemp: {}, minhaDisciplina: null, liberarEdicao: false } as unknown as EstadoDeVista);
const estadoArea = (levelId: Id, areaPlanId: Id): EstadoDeVista =>
  ({ view: 'plan', planKind: 'area', levelId, areaPlanId, planViewId: null, sectionId: null, viewTemp: {}, minhaDisciplina: null, liberarEdicao: false } as unknown as EstadoDeVista);
const estadoCorte = (sectionId: Id): EstadoDeVista =>
  ({ view: 'section', planKind: 'floor', levelId: PISO, areaPlanId: null, planViewId: null, sectionId, viewTemp: {}, minhaDisciplina: null, liberarEdicao: false } as unknown as EstadoDeVista);

const centro = (b: { minX: number; minY: number; maxX: number; maxY: number }) => ({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 });
const viewport = (view: SheetViewport['view'], scale = 100): SheetViewport => ({ id: 'vp_teste', view, at: { x: 20, y: 20 }, size: { w: 200, h: 150 }, scale });

function projeto(): Project {
  return buildTemplate('casa-disciplinas');
}

/** Entrada da lista de desenho de uma planta, com exatamente os conjuntos que o canvas recebe de `visibilityOf`. */
function entradaDaPlanta(p: Project, levelId: Id, planId: Id | undefined, vp: SheetViewport, vis: ReturnType<typeof visibilityOf>) {
  const m = viewMappingOf(vp, centro(levelBox(p, levelId)!));
  const entrada = {
    project: p,
    levelId,
    ...(planId === undefined ? {} : { planId }),
    hidden: vis.hidden,
    halftone: vis.halftone,
    apresentacoes: vis.apresentacoes,
    resolved: resolveLevel(p, levelId),
    below: null,
    viewport: { cx: m.cx, cy: m.cy, zoom: m.zoom, width: m.width, height: m.height },
    theme: LIGHT,
    dark: false,
    selection: [],
    hover: null,
    preview: [],
    inference: null,
    showGrid: false,
    lang: 'pt' as const,
  };
  return { entrada, m };
}

/** Lista da prancha de uma planta (rótulos em papel, como a folha os usa), com os conjuntos da tela. */
function telaDaPlanta(p: Project, levelId: Id, planId: Id | undefined, vp: SheetViewport, vis: ReturnType<typeof visibilityOf>) {
  const { entrada, m } = entradaDaPlanta(p, levelId, planId, vp, vis);
  return partsOf(buildPlanDrawListPapel(entrada), toPaper(vp, m), LIGHT);
}

/** Conteúdo da lista de desenho que não depende de zoom nem de papel: preenchimentos, traços e textos dos rótulos. */
function conteudoDaLista(list: ReturnType<typeof buildPlanDrawList>) {
  return {
    fills: list.fills.map((f) => f.color).sort(),
    strokes: list.strokes.length,
    textos: list.labels.map((l) => l.text).sort(),
  };
}

describe('prancha igual à tela para todas as disciplinas (plantas)', () => {
  it('cada planta (padrão e de disciplina) tem a mesma lista de desenho da tela e o DXF respeita os ocultos', () => {
    const p = projeto();
    const alvos: Array<{ nome: string; levelId: Id; planId?: Id }> = [
      { nome: 'padrão', levelId: PISO },
      ...(p.planViews ?? []).map((pv) => ({ nome: pv.discipline, levelId: pv.levelId, planId: pv.id })),
    ];
    for (const alvo of alvos) {
      const vp = viewport({ kind: 'plan', levelId: alvo.levelId, ...(alvo.planId === undefined ? {} : { planId: alvo.planId }) });
      const vis = visibilityOf(p, estadoPlanta(alvo.levelId, alvo.planId ?? null));
      // O caso não é vazio: toda disciplina tem algo oculto ou esmaecido.
      expect(vis.hidden.size + vis.halftone.size, `${alvo.nome} sem tons`).toBeGreaterThan(0);
      const prancha = planPartsOf(p, alvo.levelId, vp, 'pt', alvo.planId);
      expect(prancha, `prancha × tela: ${alvo.nome}`).toEqual(telaDaPlanta(p, alvo.levelId, alvo.planId, vp, vis));
      // O conteúdo (preenchimentos, traços e textos) é o mesmo da lista da tela; só a medida dos rótulos muda do pixel para o papel.
      const { entrada } = entradaDaPlanta(p, alvo.levelId, alvo.planId, vp, vis);
      expect(conteudoDaLista(buildPlanDrawListPapel(entrada)), `conteúdo prancha × tela: ${alvo.nome}`).toEqual(conteudoDaLista(buildPlanDrawList(entrada)));
      // DXF: tudo o que a tela oculta (Hide in View + tom `hidden`) sai da geometria.
      const geo = dxfGeometryOf(p, alvo.levelId, true, undefined, alvo.planId);
      expect((geo.structuralHidden ?? []).filter((id) => vis.hidden.has(id)), `DXF ocultos: ${alvo.nome}`).toHaveLength(vis.hidden.size);
    }
  });

  it('a planta padrão leva o Hide in View do nível ao DXF (antes era ignorado)', () => {
    const base = projeto();
    const comOculto: Project = {
      ...base,
      levels: base.levels.map((l) => (l.id === PISO ? { ...l, hidden: { categories: ['wall'] } } : l)),
    };
    expect(dxfGeometryOf(comOculto, PISO).clusters).toEqual([]);
    expect(planDxf(comOculto, PISO).length).toBeLessThan(planDxf(base, PISO).length);
  });

  it('numa planta só de paredes, Estrutura desenha a Arquitetura em meio-tom como a tela (4 contornos a mais)', () => {
    // O caso do teste `planViewSheet` (duas plantas do mesmo nível): paredes + uma sala.
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'upsertLevel', level: makeLevel({ id: PAV2, name: 'Pavimento 2', elevation: 3 }) });
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: 5 },
      { x: 4, y: 5 },
      { x: 4, y: 0 },
    ];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      s.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: PISO, a, b, locationLine: 'finishInterior' }) });
    });
    s.exec({ type: 'addRoom', room: makeRoom({ id: 'r1', levelId: PISO, name: 'Sala', number: '101', point: { x: 2, y: 2.5 } }) });
    s.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_est', levelId: PISO, name: 'Estrutura', discipline: 'estrutura' }) });
    const p = s.project;
    const vp = viewport({ kind: 'plan', levelId: PISO, planId: 'pv_est' });
    const vis = visibilityOf(p, estadoPlanta(PISO, 'pv_est'));
    const prancha = planPartsOf(p, PISO, vp, 'pt', 'pv_est');
    expect(prancha).toEqual(telaDaPlanta(p, PISO, 'pv_est', vp, vis));
    // A tela desenha o desenho normal (100 traços) + 4 contornos de meio-tom das paredes de Arquitetura.
    expect(prancha.paths).toHaveLength(104);
  });
});

describe('prancha igual à tela para todas as disciplinas (cortes)', () => {
  it('corte de Estrutura: a prancha recebe o tom da disciplina e o DXF omite o que está oculto', () => {
    const base = projeto();
    const view: SectionView = { id: 'sec_estrutura', name: 'Corte Estrutura', kind: 'section', a: { x: 0, y: -1 }, b: { x: 0, y: 9 }, depth: 10, discipline: 'estrutura' };
    const p: Project = { ...base, views: [view] };
    const vp = viewport({ kind: 'section', sectionId: view.id });
    const vis = visibilityOf(p, estadoCorte(view.id));
    expect(vis.apresentacoes.plumbingFixture?.tone).toBe('hidden');
    // Tela: a mesma seção e os mesmos conjuntos que o canvas do corte usa.
    const section = computeSection(p, { a: view.a, b: view.b, depth: view.depth });
    const m = viewMappingOf(vp, centro(sectionBox(section)));
    const tela = partsOf(
      buildSectionDrawList({
        project: p,
        section,
        viewport: { cx: m.cx, cy: m.cy, zoom: m.zoom, width: m.width, height: m.height },
        theme: LIGHT,
        dark: false,
        showGrid: false,
        hidden: vis.hidden,
        apresentacoes: vis.apresentacoes,
        annotations: sectionAnnotationsOf(view),
        levelExtents: view.levelExtents,
        levelHeads: view.levelHeads,
      }),
      toPaper(vp, m),
      LIGHT,
    );
    expect(sectionPartsOf(p, view.id, vp)).toEqual(tela);
    // DXF: categoria com tom `hidden` não entra; o Hide in View de elemento também não.
    const geo = sectionDxfGeometryOf(p, view.id);
    const categorias = new Set([...geo.cut, ...geo.beyond].map((x) => x.category));
    expect(categorias.has('plumbingFixture')).toBe(false);
    expect(categorias.has('electricalFixture')).toBe(false);
    // Hide in View da categoria parede: nenhuma peça de parede no DXF do corte.
    const comParedeOculta: Project = { ...p, views: [{ ...view, hidden: { categories: ['wall'] } }] };
    expect(sectionDxfGeometryOf(comParedeOculta, view.id).cut.some((x) => x.category === 'wall')).toBe(false);
  });
});

describe('prancha de área: ocultos e tons iguais aos da tela', () => {
  const ap = (hidden?: AreaPlan['hidden']): AreaPlan => ({
    id: 'ap_teste',
    name: 'Planta de área',
    levelId: PISO,
    scale: 100,
    graphics: { ...DEFAULT_AREA_GRAPHICS, tagDefault: { ...DEFAULT_AREA_GRAPHICS.tagDefault, fields: [...DEFAULT_TAG_FIELDS] } },
    tags: [],
    ...(hidden === undefined ? {} : { hidden }),
  });

  it('a lista da prancha é a da tela, com o tom da disciplina e o Hide in View da área', () => {
    const base = projeto();
    const plan = ap({ categories: ['wall'] });
    const p: Project = { ...base, areaPlans: [plan] };
    const vp = viewport({ kind: 'areaPlan', planId: plan.id });
    const vis = visibilityOf(p, estadoArea(PISO, plan.id));
    const m = viewMappingOf(vp, centro(levelBox(p, PISO)!));
    const areaDoDesenho: AreaPlan = { ...plan, scale: vp.scale, graphics: { ...plan.graphics, referenceLines: plan.graphics.referenceLinesPrint ? plan.graphics.referenceLines : 'never' } };
    const entrada = {
      project: p,
      levelId: PISO,
      hidden: vis.hidden,
      halftone: vis.halftone,
      apresentacoes: vis.apresentacoes,
      resolved: resolveLevel(p, PISO),
      below: null,
      areaPlan: areaDoDesenho,
      viewport: { cx: m.cx, cy: m.cy, zoom: m.zoom, width: m.width, height: m.height },
      theme: LIGHT,
      dark: false,
      selection: [],
      hover: null,
      preview: [],
      inference: null,
      showGrid: false,
      lang: 'pt' as const,
    };
    const tela = partsOf(buildPlanDrawListPapel(entrada), toPaper(vp, m), LIGHT);
    // Mesmo conteúdo da lista da tela (preenchimentos, traços e textos); só a medida dos rótulos muda do pixel para o papel.
    expect(conteudoDaLista(buildPlanDrawListPapel(entrada))).toEqual(conteudoDaLista(buildPlanDrawList(entrada)));
    expect(areaPlanPartsOf(p, plan.id, vp)).toEqual(tela);
  });

  it('o DXF da planta de área respeita o Hide in View dela (antes era ignorado)', () => {
    const base = projeto();
    const semOculto: Project = { ...base, areaPlans: [ap()] };
    const comOculto: Project = { ...base, areaPlans: [ap({ categories: ['wall'] })] };
    expect(areaPlanDxf(comOculto, 'ap_teste').length).toBeLessThan(areaPlanDxf(semOculto, 'ap_teste').length);
  });
});
