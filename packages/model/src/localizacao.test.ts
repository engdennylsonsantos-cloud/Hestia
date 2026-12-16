import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './defaults.ts';
import { ProjectStore } from './history.ts';
import { anguloQuadricula, cotaDoProjeto, cotaExibida, coordenadaDoProjeto, coordenadaReal, localizacaoDe, localizacaoIssue, LOCALIZACAO_ZERO, solDoProjeto, unificarLocalizacaoComRender } from './localizacao.ts';
import { migrateProject } from './migrate.ts';
import { renderIssues, renderSettingsOf } from './renderSettings.ts';

describe('cotaExibida e cotaDoProjeto (A.3 item 7)', () => {
  it('sem localizacao, a cota exibida é o próprio z', () => {
    const p = createEmptyProject();
    expect(localizacaoDe(p)).toBe(LOCALIZACAO_ZERO);
    expect(cotaExibida(p, 3.25)).toBe(3.25);
    expect(cotaDoProjeto(p, 3.25)).toBe(3.25);
  });

  it('com localizacao, soma e subtrai a altitude da cota zero', () => {
    const p = { localizacao: { origemE: 1, origemN: 2, cotaZero: 760.5, norteVerdadeiro: 0 } };
    expect(cotaExibida(p, -1.5)).toBeCloseTo(759, 12);
    expect(cotaDoProjeto(p, 759)).toBeCloseTo(-1.5, 12);
  });

  it('são inversas uma da outra', () => {
    const p = { localizacao: { origemE: 0, origemN: 0, cotaZero: 812.37, norteVerdadeiro: 0.1 } };
    for (const z of [-20, 0, 0.001, 1234.5]) expect(cotaDoProjeto(p, cotaExibida(p, z))).toBeCloseTo(z, 9);
  });

  it('setLocalizacao grava, valida e remove, com desfazer', () => {
    const s = new ProjectStore(createEmptyProject());
    const loc = { origemE: 500000, origemN: 7400000, cotaZero: 760, norteVerdadeiro: 0.3, sistema: 'SIRGAS 2000 / UTM 23S' };
    s.exec({ type: 'setLocalizacao', localizacao: loc });
    expect(s.project.localizacao).toEqual(loc);
    expect(cotaExibida(s.project, 1)).toBe(761);
    expect(() => s.exec({ type: 'setLocalizacao', localizacao: { ...loc, cotaZero: Number.NaN } })).toThrow();
    expect(s.project.localizacao).toEqual(loc);
    s.exec({ type: 'setLocalizacao', localizacao: null });
    expect(s.project.localizacao).toBeUndefined();
    s.undo();
    expect(s.project.localizacao).toEqual(loc);
    s.undo();
    expect(s.project.localizacao).toBeUndefined();
    s.redo();
    expect(s.project.localizacao).toEqual(loc);
  });

  it('localizacaoIssue recusa número não finito', () => {
    const ok = { origemE: 0, origemN: 0, cotaZero: 0, norteVerdadeiro: 0 };
    expect(localizacaoIssue(ok)).toBeNull();
    for (const k of ['origemE', 'origemN', 'cotaZero', 'norteVerdadeiro'] as const) expect(localizacaoIssue({ ...ok, [k]: Number.POSITIVE_INFINITY })).not.toBeNull();
  });
});

describe('coordenadaReal e coordenadaDoProjeto (norte verdadeiro, sentido horário a partir do +y)', () => {
  const loc = (norteVerdadeiro: number) => ({ localizacao: { origemE: 500000, origemN: 7000000, cotaZero: 760, norteVerdadeiro } });

  it('sem localização, a coordenada real é a própria coordenada do projeto', () => {
    expect(coordenadaReal({}, { x: 10, y: 20 })).toEqual({ leste: 10, norte: 20 });
  });

  it('norte 0: leste = origemE + x e norte = origemN + y (ponto (10, 20) → E 500010 / N 7000020)', () => {
    expect(coordenadaReal(loc(0), { x: 10, y: 20 })).toEqual({ leste: 500010, norte: 7000020 });
  });

  it('norte π/2 (90° horário): o +y do projeto aponta para o oeste (ponto (10, 20) → E 499980 / N 7000010)', () => {
    const r = coordenadaReal(loc(Math.PI / 2), { x: 10, y: 20 });
    expect(r.leste).toBeCloseTo(499980, 6);
    expect(r.norte).toBeCloseTo(7000010, 6);
  });

  it('norte π/4: o ponto (10, 0) cai 7,0710678 m ao leste e 7,0710678 m ao norte', () => {
    const r = coordenadaReal(loc(Math.PI / 4), { x: 10, y: 0 });
    expect(r.leste).toBeCloseTo(500007.0710678, 6);
    expect(r.norte).toBeCloseTo(7000007.0710678, 6);
  });

  it('ponto negativo, norte 0: (-5, -3) → E 499995 / N 6999997', () => {
    expect(coordenadaReal(loc(0), { x: -5, y: -3 })).toEqual({ leste: 499995, norte: 6999997 });
  });

  it('ponto negativo, norte π/2: (-5, -3) → E 500003 / N 6999995', () => {
    const r = coordenadaReal(loc(Math.PI / 2), { x: -5, y: -3 });
    expect(r.leste).toBeCloseTo(500003, 6);
    expect(r.norte).toBeCloseTo(6999995, 6);
  });

  it('inversa com valores literais: E 499980 / N 7000010 com norte π/2 volta para (10, 20)', () => {
    const p = coordenadaDoProjeto(loc(Math.PI / 2), { leste: 499980, norte: 7000010 });
    expect(p.x).toBeCloseTo(10, 6);
    expect(p.y).toBeCloseTo(20, 6);
  });

  it('ida e volta são inversas, com origem e norte quaisquer', () => {
    const p = { localizacao: { origemE: 500000, origemN: 7400000, cotaZero: 812.37, norteVerdadeiro: 0.3 } };
    for (const pt of [{ x: 12.5, y: -7.25 }, { x: -40, y: 0 }, { x: 0, y: 0 }]) {
      const back = coordenadaDoProjeto(p, coordenadaReal(p, pt));
      expect(back.x).toBeCloseTo(pt.x, 9);
      expect(back.y).toBeCloseTo(pt.y, 9);
    }
    for (const real of [{ leste: 500100, norte: 7400050 }, { leste: 499900, norte: 7399930.5 }]) {
      const back = coordenadaReal(p, coordenadaDoProjeto(p, real));
      expect(back.leste).toBeCloseTo(real.leste, 6);
      expect(back.norte).toBeCloseTo(real.norte, 6);
    }
  });

  it('cota exibida com cota zero 760 e z 2,5 vale 762,5 (literal)', () => {
    expect(cotaExibida(loc(0), 2.5)).toBe(762.5);
  });
});

describe('solDoProjeto — Localização manda, atmosphere é compatibilidade (N2)', () => {
  const atmosfera = { latitude: 10, longitude: 20, timeZone: 1, trueNorthOffset: 30 };

  it('com latitude/longitude na Localização, usa o local, o fuso e o norte dela', () => {
    const p = {
      localizacao: { origemE: 0, origemN: 0, cotaZero: 0, norteVerdadeiro: Math.PI / 2, latitude: -3.7172, longitude: -38.5434, fusoHoras: -3 },
      render: { atmosphere: atmosfera },
    };
    const sol = solDoProjeto(p as never);
    expect(sol.latitude).toBe(-3.7172);
    expect(sol.longitude).toBe(-38.5434);
    expect(sol.fusoHoras).toBe(-3);
    expect(sol.norteVerdadeiroGraus).toBeCloseTo(90, 9);
  });

  it('sem fuso gravado, o fuso é o automático round(longitude/15)', () => {
    const p = {
      localizacao: { origemE: 0, origemN: 0, cotaZero: 0, norteVerdadeiro: 0, latitude: -3.7172, longitude: -46.63 },
      render: { atmosphere: atmosfera },
    };
    expect(solDoProjeto(p as never).fusoHoras).toBe(-3);
  });

  it('sem latitude/longitude na Localização, cai nos campos antigos da atmosfera (compatibilidade)', () => {
    const p = { localizacao: { origemE: 0, origemN: 0, cotaZero: 0, norteVerdadeiro: 0 }, render: { atmosphere: atmosfera } };
    expect(solDoProjeto(p as never)).toEqual({ latitude: 10, longitude: 20, fusoHoras: 1, norteVerdadeiroGraus: 30 });
  });
});

describe('migração N2 — render antigo vira Localização na abertura', () => {
  const base = () => JSON.parse(JSON.stringify(createEmptyProject())) as ReturnType<typeof createEmptyProject>;

  it('só o render: copia lat/lon e converte o norte de graus para radianos', () => {
    const raw = base();
    (raw as unknown as Record<string, unknown>).render = { version: 1, atmosphere: { latitude: -23.55, longitude: -46.63, trueNorthOffset: 90 } };
    const p = migrateProject(raw);
    expect(p.localizacao?.latitude).toBe(-23.55);
    expect(p.localizacao?.longitude).toBe(-46.63);
    expect(p.localizacao?.norteVerdadeiro).toBeCloseTo(Math.PI / 2, 12);
  });

  it('só a Localização: nada é sobrescrito', () => {
    const raw = base();
    raw.localizacao = { origemE: 0, origemN: 0, cotaZero: 0, norteVerdadeiro: 0.1, latitude: -3.7172, longitude: -38.5434 };
    (raw as unknown as Record<string, unknown>).render = { version: 1, atmosphere: { latitude: 0, longitude: 0, trueNorthOffset: 0 } };
    const p = migrateProject(raw);
    expect(p.localizacao).toEqual(raw.localizacao);
  });

  it('ambos divergentes: mantém a Localização e registra o aviso de projeto', () => {
    const raw = base();
    raw.localizacao = { origemE: 0, origemN: 0, cotaZero: 0, norteVerdadeiro: 0.1, latitude: -3.7172, longitude: -38.5434 };
    (raw as unknown as Record<string, unknown>).render = { version: 1, atmosphere: { latitude: 10, longitude: 20, trueNorthOffset: 30 } };
    const p = migrateProject(raw);
    expect(p.localizacao).toEqual(raw.localizacao);
    expect(renderIssues(p).map((i) => i.code)).toContain('render-localizacao-unificada');
  });

  it('é idempotente', () => {
    const raw = base();
    (raw as unknown as Record<string, unknown>).render = { version: 1, atmosphere: { latitude: -23.55, longitude: -46.63, trueNorthOffset: 90 } };
    const uma = unificarLocalizacaoComRender(raw);
    const duas = unificarLocalizacaoComRender(uma);
    expect(duas.localizacao).toEqual(uma.localizacao);
  });
});

describe('o sol do fio muda quando o norte da Localização muda (N2)', () => {
  const projeto = (norte: number) => ({
    ...createEmptyProject(),
    localizacao: { origemE: 0, origemN: 0, cotaZero: 0, norteVerdadeiro: norte, latitude: -3.7172, longitude: -38.5434 },
  });

  it('norte 0 e norte π/2 dão verdadeiros 0° e 90° no sol e no settings do render', () => {
    const a = projeto(0);
    const b = projeto(Math.PI / 2);
    expect(solDoProjeto(a).norteVerdadeiroGraus).toBe(0);
    expect(solDoProjeto(b).norteVerdadeiroGraus).toBeCloseTo(90, 9);
    expect(renderSettingsOf(a).atmosphere.trueNorthOffset).toBe(0);
    expect(renderSettingsOf(b).atmosphere.trueNorthOffset).toBeCloseTo(90, 9);
  });
});

describe('ângulo da quadrícula (θ + γ), referência da projeção', () => {
  // São Paulo (−23,55; −46,63), SIRGAS 2000 / UTM 23S (EPSG:31983). 100 m geodésicos para o norte verdadeiro dão
  // (dE, dN) = (−1,1368; 99,9877) na quadrícula; para leste verdadeiro, (99,9877; 1,1368) (pyproj, γ ≈ +0,65°).
  const SP = { origemE: 0, origemN: 0, cotaZero: 0, norteVerdadeiro: 0, utmZona: 23, hemisferio: 'S' as const, latitude: -23.55, longitude: -46.63 };
  it('com θ = 0, o +y do projeto (norte verdadeiro) cai na quadrícula como na projeção de referência', () => {
    const r = coordenadaReal({ localizacao: SP }, { x: 0, y: 100 });
    expect(r.leste).toBeCloseTo(-1.1368, 2);
    expect(r.norte).toBeCloseTo(99.99, 1);
  });
  it('sem zona ou sem latitude/longitude não corrige: o ângulo é o próprio norte verdadeiro', () => {
    const { latitude: _la, ...semLat } = SP;
    expect(anguloQuadricula(semLat)).toBe(0);
    expect(anguloQuadricula({ ...SP, utmZona: undefined })).toBe(0);
    expect(anguloQuadricula({ ...SP, norteVerdadeiro: 0.3 })).toBeCloseTo(0.3 + (0.6514 * Math.PI) / 180, 4);
  });
  it('coordenadaDoProjeto desfaz coordenadaReal com a correção', () => {
    const p = { localizacao: { ...SP, origemE: 333000, origemN: 7394000, norteVerdadeiro: 0.5 } };
    const back = coordenadaDoProjeto(p, coordenadaReal(p, { x: 12.5, y: -7 }));
    expect(back.x).toBeCloseTo(12.5, 9);
    expect(back.y).toBeCloseTo(-7, 9);
  });
});
