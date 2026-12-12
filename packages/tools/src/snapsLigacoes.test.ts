import { beforeEach, describe, expect, it } from 'vitest';
import { familiaDaBiblioteca, type Component, type Id, type SectionView } from '@hestia/model';
import { EletrodutoTool, FAMILIA_ELETRODUTO, opcoesEletroduto } from './eletrodutoTool.ts';
import { LigarTool } from './ligarTool.ts';
import { FAMILIA_TUBO_BIBLIOTECA, TuboTool, opcoesTubo } from './tuboTool.ts';
import { makeEnv, P } from './testEnv.ts';

function setupProjeto() {
  const { store, env } = makeEnv();
  const familias = [
    FAMILIA_TUBO_BIBLIOTECA,
    FAMILIA_ELETRODUTO,
    'fam_joelho90_esgoto',
    'fam_joelho90_esgoto',
    'fam_joelho45_esgoto',
    'fam_te_esgoto',
    'fam_juncao45_esgoto',
    'fam_reducao_esgoto',
    'fam_vaso_sanitario',
    'fam_krona_eletrica_caixa_4x4',
    'fam_caixa_passagem',
  ];
  store.transaction('setup-snaps', () => {
    for (const id of familias) {
      const f = familiaDaBiblioteca(id);
      if (f) store.exec({ type: 'upsertFamily', family: structuredClone(f) });
    }
    const addComp = (id: Id, familyId: string, x: number, y: number, z = 0) => {
      const fam = store.project.componentFamilies![familyId]!;
      const t0 = fam.tipos.find((t) => t.id === fam.tipoPadrao) ?? fam.tipos[0];
      const component: Component = {
        id,
        kind: 'component',
        familyId,
        typeId: t0?.id ?? null,
        levelId: env.levelId(),
        order: 0,
        x,
        y,
        z,
        rotation: 0,
        mirrored: false,
        values: { ...(t0?.valores ?? {}) },
        mark: id,
      };
      store.exec({ type: 'addComponent', component });
    };
    addComp('vaso1', 'fam_vaso_sanitario', 1.0, 2.0, 0);
    addComp('vaso2', 'fam_vaso_sanitario', 3.0, 2.0, 0);
    addComp('cx1', 'fam_krona_eletrica_caixa_4x4', 2.0, 2.0, 1.2);
  });
  return { store, project: store.project, env };
}

function comCorte(env: ReturnType<typeof makeEnv>['env']) {
  const sec: SectionView = {
    id: 'sec_1',
    kind: 'section',
    name: 'Corte 1',
    a: { x: 0, y: 2.35 },
    b: { x: 5, y: 2.35 },
    depth: 1.5,
    annotations: { dimensions: [], texts: [], detailLines: [], detailRegions: [], tags: [] },
  };
  env.section = () => ({
    id: sec.id,
    line: sec,
    elevation: false,
    annotations: () => sec.annotations!,
    setAnnotations: () => {},
    inferContext: () => ({} as never),
    result: () => ({} as never),
    hidden: () => new Set(),
  });
}

describe('L3 — snaps e dicas de pontos de ligação livres em planta, corte e 3D', () => {
  beforeEach(() => {
    opcoesTubo.dn = 100;
    opcoesTubo.z = 0;
    opcoesTubo.familiaId = FAMILIA_TUBO_BIBLIOTECA;
    opcoesEletroduto.dn = 20;
    opcoesEletroduto.z = 1.2;
    opcoesEletroduto.familiaId = FAMILIA_ELETRODUTO;
  });

  it('TuboTool em planta destaca portas livres próximas e exibe nome + DN na dica', () => {
    const { env } = setupProjeto();
    const t = new TuboTool(env);
    t.start();
    // Vaso em (1.0, 2.0), L=0.37, P=0.68 -> esgoto em (1.185, 2.38, 0), DN 100
    t.move(P(1.185, 2.38));
    const labels = t.preview().filter((i) => i.kind === 'label');
    expect(labels.some((l) => l.text.startsWith('Porta: ') && l.text.includes('esgoto') && l.text.includes('DN 100'))).toBe(true);
    // Porta da caixa elétrica (cx1) não deve entrar em Tubo de esgoto
    expect(labels.some((l) => l.text.includes('Entrada inferior'))).toBe(false);
  });

  it('EletrodutoTool em planta mostra todas as portas livres próximas da caixa e não pega portas de esgoto', () => {
    const { env } = setupProjeto();
    const e = new EletrodutoTool(env);
    e.start();
    // Caixa 4x4 em (2.0, 2.0, 1.2) -> porta 'd' em (2.0, 2.0)
    e.move(P(2.0, 2.0));
    const labels = e.preview().filter((i) => i.kind === 'label');
    expect(labels.some((l) => l.text.startsWith('Porta: '))).toBe(true);
    expect(labels.some((l) => l.text.includes('esgoto'))).toBe(false);
  });

  it('LigarTool em planta exibe portas livres próximas antes do 1º clique e destinos compatíveis após 1º clique', () => {
    const { env } = setupProjeto();
    const l = new LigarTool(env);
    l.start();
    l.move(P(1.185, 2.38));
    let labels = l.preview().filter((i) => i.kind === 'label');
    expect(labels.some((x) => x.text.startsWith('Porta: ') && x.text.includes('esgoto'))).toBe(true);
    l.click(P(1.185, 2.38));
    // Move perto do segundo vaso (x = 3.185, y = 2.38)
    l.move(P(3.185, 2.38));
    const polys = l.preview().filter((i) => i.kind === 'polygon');
    expect(polys.length).toBeGreaterThanOrEqual(2);
    labels = l.preview().filter((i) => i.kind === 'label');
    expect(labels.some((x) => x.text.startsWith('Porta: '))).toBe(true);
  });

  it('TuboTool e LigarTool no corte destacam portas livres próximas na vista de seção', () => {
    const { env } = setupProjeto();
    comCorte(env);
    const t = new TuboTool(env);
    t.start();
    // No corte em y=2.35 ao longo de +X, esgoto do vaso1 (1.185, 2.38, 0) projeta em t=1.185, z=0
    t.move(P(1.185, 0));
    const labelsT = t.preview().filter((i) => i.kind === 'label');
    expect(labelsT.some((l) => l.text.startsWith('Porta: ') && l.text.includes('DN 100'))).toBe(true);

    const l = new LigarTool(env);
    l.start();
    l.move(P(1.185, 0));
    const labelsL = l.preview().filter((i) => i.kind === 'label');
    expect(labelsL.some((x) => x.text.startsWith('Porta: '))).toBe(true);
  });

  it('TuboTool e LigarTool no 3D produzem marcadores 3D (livre e ativa) com dica de nome da porta', () => {
    const { env } = setupProjeto();
    const t = new TuboTool(env);
    t.start();
    t.move(P(1.185, 2.38, { ray3d: { origem: [1.185, 2.38, 1.5], direcao: [0, 0, -1] } }));
    const segs = t.preview3d();
    const ativa = segs.find((s) => s.portKind === 'ativa');
    expect(ativa?.label).toContain('Porta: ');
    expect(ativa?.label).toContain('DN 100');

    const l = new LigarTool(env);
    l.start();
    l.move(P(1.185, 2.38, { ray3d: { origem: [1.185, 2.38, 1.5], direcao: [0, 0, -1] } }));
    const segsL = l.preview3d();
    expect(segsL.some((s) => s.portKind === 'ativa' && s.label?.startsWith('Porta: '))).toBe(true);
  });
});
