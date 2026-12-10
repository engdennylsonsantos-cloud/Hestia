import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, localizacaoDe } from '@hestia/model';
import {
  aplicarLocalizacao,
  azimuteDaParede,
  comandoDeLocalizacao,
  convergenciaDaLocalizacao,
  definirTipo,
  editarFuso,
  editarGeo,
  editarUtm,
  formDaLocalizacao,
  formEhZero,
  formMudou,
  formatarGraus,
  grausParaRad,
  localizacaoDoForm,
  normalizarAngulo180,
  norteDeAzimuteDaParede,
  norteQuadriculaDeVerdadeiro,
  norteVerdadeiroDeAngulo,
  paredesDoNivel,
  parseGraus,
  problemaDoForm,
  radParaGraus,
  rotuloUtc,
  type FormLocalizacao,
} from './localizacaoForm.ts';

const FORTALEZA = { latitude: -3.7172, longitude: -38.5434 };
const FORTALEZA_E = 550702.5070359219;
const FORTALEZA_N = 9589118.830781749;

const form = (patch: Partial<FormLocalizacao> = {}): FormLocalizacao => ({
  tipo: 'utm',
  origemE: 333000,
  origemN: 7394000,
  utmZona: 23,
  hemisferio: 'S',
  latitude: null,
  longitude: null,
  cotaZero: 740.5,
  norteGraus: 30,
  sistema: 'SIRGAS 2000 / UTM 23S',
  fusoHoras: 0,
  fusoManual: false,
  ...patch,
});

describe('graus e radianos', () => {
  it('converte nos dois sentidos', () => {
    expect(grausParaRad(180)).toBeCloseTo(Math.PI, 12);
    expect(grausParaRad(90)).toBeCloseTo(Math.PI / 2, 12);
    expect(radParaGraus(Math.PI / 6)).toBe(30);
    expect(radParaGraus(grausParaRad(37.123456))).toBeCloseTo(37.123456, 9);
  });

  it('o formulário mostra graus e o modelo guarda radianos', () => {
    const l = localizacaoDoForm(form({ norteGraus: 45 }));
    expect(l.norteVerdadeiro).toBeCloseTo(Math.PI / 4, 12);
    const p = createEmptyProject();
    p.localizacao = l;
    expect(formDaLocalizacao(p).norteGraus).toBe(45);
  });
});

describe('graus decimais e GMS', () => {
  it('lê graus decimais com ponto ou vírgula e o sinal explícito', () => {
    expect(parseGraus('-3.7172')).toBeCloseTo(-3.7172, 10);
    expect(parseGraus('-3,7172')).toBeCloseTo(-3.7172, 10);
    expect(parseGraus('+12.5')).toBeCloseTo(12.5, 10);
  });

  it('lê graus, minutos e segundos com S/N e O/L', () => {
    expect(parseGraus('3°43\'02" S')).toBeCloseTo(-3.7172222222, 9);
    expect(parseGraus('3°43′02″ S')).toBeCloseTo(-3.7172222222, 9);
    expect(parseGraus('38°32\'36" O')).toBeCloseTo(-38.5433333333, 9);
    expect(parseGraus('38°32\'36" L')).toBeCloseTo(-38.5433333333, 9);
    expect(parseGraus('3 43 2 N')).toBeCloseTo(3.7172222222, 9);
  });

  it('recusa texto inválido e minutos/segundos fora da faixa', () => {
    expect(parseGraus('')).toBeNull();
    expect(parseGraus('abc')).toBeNull();
    expect(parseGraus('3°61\'00" S')).toBeNull();
    expect(parseGraus('3°43\'60" S')).toBeNull();
    expect(parseGraus('1°2\'3" N lixo')).toBeNull();
  });

  it('formata em graus decimais sem zeros à direita', () => {
    expect(formatarGraus(-3.7172)).toBe('-3.7172');
    expect(formatarGraus(0)).toBe('0');
  });
});

describe('formulário da localização', () => {
  it('projeto sem localização começa com tudo zero e UTM padrão', () => {
    expect(formDaLocalizacao(createEmptyProject())).toEqual({
      tipo: 'utm',
      origemE: 0,
      origemN: 0,
      utmZona: 23,
      hemisferio: 'S',
      latitude: null,
      longitude: null,
      cotaZero: 0,
      norteGraus: 0,
      sistema: '',
      fusoHoras: 0,
      fusoManual: false,
    });
  });

  it('projeto antigo só com leste/norte continua abrindo, sem geográficas inventadas', () => {
    const p = { localizacao: { origemE: 333000, origemN: 7394000, cotaZero: 740, norteVerdadeiro: 0 } };
    const f = formDaLocalizacao(p);
    expect(f.utmZona).toBe(23);
    expect(f.hemisferio).toBe('S');
    expect(f.latitude).toBeNull();
    expect(f.longitude).toBeNull();
    expect(f.fusoHoras).toBe(0);
    expect(f.fusoManual).toBe(false);
    expect(formEhZero(f)).toBe(false);
  });

  it('o sistema só entra no modelo se tiver texto', () => {
    expect('sistema' in localizacaoDoForm(form({ sistema: '   ' }))).toBe(false);
    expect(localizacaoDoForm(form({ sistema: ' UTM ' })).sistema).toBe('UTM');
  });

  it('validação ao vivo com a regra do modelo (números finitos)', () => {
    expect(problemaDoForm(form())).toBeNull();
    expect(problemaDoForm(form({ origemE: Number.NaN }))).toEqual(expect.any(String));
    expect(problemaDoForm(form({ norteGraus: Number.POSITIVE_INFINITY }))).toEqual(expect.any(String));
    expect(problemaDoForm(form({ cotaZero: Number.NaN }), 'en')).toEqual(expect.any(String));
  });

  it('valida a zona (1..60) e as faixas de latitude e longitude', () => {
    expect(problemaDoForm(form({ utmZona: 0 }))).toEqual(expect.any(String));
    expect(problemaDoForm(form({ utmZona: 61 }))).toEqual(expect.any(String));
    expect(problemaDoForm(form({ utmZona: 23.5 }))).toEqual(expect.any(String));
    expect(problemaDoForm(form({ latitude: 91 }))).toEqual(expect.any(String));
    expect(problemaDoForm(form({ latitude: -91 }))).toEqual(expect.any(String));
    expect(problemaDoForm(form({ longitude: 181 }))).toEqual(expect.any(String));
    expect(problemaDoForm(form({ longitude: -181 }))).toEqual(expect.any(String));
    expect(problemaDoForm(form({ utmZona: 24, latitude: FORTALEZA.latitude, longitude: FORTALEZA.longitude }))).toBeNull();
  });

  it('formEhZero e formMudou', () => {
    const p = createEmptyProject();
    expect(formEhZero(formDaLocalizacao(p))).toBe(true);
    expect(formMudou(formDaLocalizacao(p), p)).toBe(false);
    expect(formMudou(form(), p)).toBe(true);
    expect(formEhZero(form())).toBe(false);
  });
});

describe('coordenadas UTM e geográficas', () => {
  it('editar as geográficas recalcula o UTM, a zona e o hemisfério', () => {
    const f = editarGeo(form({ origemE: 0, origemN: 0, utmZona: 23, hemisferio: 'S' }), FORTALEZA);
    expect(f.origemE).toBeCloseTo(FORTALEZA_E, 3);
    expect(f.origemN).toBeCloseTo(FORTALEZA_N, 3);
    expect(f.utmZona).toBe(24);
    expect(f.hemisferio).toBe('S');
    expect(f.latitude).toBeCloseTo(FORTALEZA.latitude, 12);
    expect(f.longitude).toBeCloseTo(FORTALEZA.longitude, 12);
  });

  it('editar o UTM recalcula as geográficas', () => {
    const f = editarUtm(
      form({ origemE: 0, origemN: 0, latitude: null, longitude: null }),
      { origemE: FORTALEZA_E, origemN: FORTALEZA_N, utmZona: 24, hemisferio: 'S' },
    );
    expect(f.latitude).toBeCloseTo(FORTALEZA.latitude, 9);
    expect(f.longitude).toBeCloseTo(FORTALEZA.longitude, 9);
  });

  it('zerar o UTM limpa as geográficas, sem deixar o ponto antigo', () => {
    const comGeo = editarGeo(form({ origemE: 0, origemN: 0, latitude: null, longitude: null }), FORTALEZA);
    const zerado = editarUtm(comGeo, { origemE: 0, origemN: 0 });
    expect(zerado.latitude).toBeNull();
    expect(zerado.longitude).toBeNull();
    expect(zerado.fusoHoras).toBe(0);
  });

  it('alternar o tipo mantém o ponto', () => {
    const utm = editarGeo(form({ origemE: 0, origemN: 0, latitude: null, longitude: null, utmZona: 23, hemisferio: 'S' }), FORTALEZA);
    const geo = definirTipo(utm, 'geo');
    expect(geo.tipo).toBe('geo');
    expect(geo.origemE).toBeCloseTo(utm.origemE, 9);
    expect(geo.origemN).toBeCloseTo(utm.origemN, 9);

    const volta = definirTipo(geo, 'utm');
    expect(volta.tipo).toBe('utm');
    expect(volta.origemE).toBeCloseTo(utm.origemE, 9);
    expect(volta.origemN).toBeCloseTo(utm.origemN, 9);
    expect(volta.latitude).toBeCloseTo(FORTALEZA.latitude, 12);
    expect(volta.longitude).toBeCloseTo(FORTALEZA.longitude, 12);
  });

  it('o fuso é automático pela longitude e vira manual quando digitado', () => {
    const auto = editarGeo(form({ origemE: 0, origemN: 0, latitude: null, longitude: null }), FORTALEZA);
    expect(auto.fusoHoras).toBe(-3);
    expect(auto.fusoManual).toBe(false);

    const manual = editarFuso(auto, -2);
    expect(manual.fusoHoras).toBe(-2);
    expect(manual.fusoManual).toBe(true);

    const depois = editarGeo(manual, { longitude: -46.6333 });
    expect(depois.fusoHoras).toBe(-2);
    expect(depois.fusoManual).toBe(true);
  });

  it('o modelo guarda os dois tipos e reabre coerente; o fuso manual persiste', () => {
    const p = createEmptyProject();
    p.localizacao = localizacaoDoForm(
      form({
        origemE: FORTALEZA_E,
        origemN: FORTALEZA_N,
        utmZona: 24,
        hemisferio: 'S',
        latitude: FORTALEZA.latitude,
        longitude: FORTALEZA.longitude,
        fusoHoras: -2,
        fusoManual: true,
      }),
    );
    const f = formDaLocalizacao(p);
    expect(f.utmZona).toBe(24);
    expect(f.hemisferio).toBe('S');
    expect(f.latitude).toBeCloseTo(FORTALEZA.latitude, 12);
    expect(f.longitude).toBeCloseTo(FORTALEZA.longitude, 12);
    expect(f.fusoHoras).toBe(-2);
    expect(f.fusoManual).toBe(true);
  });
});

describe('aplicar', () => {
  it('grava setLocalizacao em um passo de desfazer, com o norte em radianos', () => {
    const s = new ProjectStore(createEmptyProject());
    expect(aplicarLocalizacao(s, form(), 'Definir')).toBeNull();
    const l = localizacaoDe(s.project);
    expect(l.origemE).toBe(333000);
    expect(l.origemN).toBe(7394000);
    expect(l.cotaZero).toBe(740.5);
    expect(l.norteVerdadeiro).toBeCloseTo(Math.PI / 6, 12);
    expect(l.sistema).toBe('SIRGAS 2000 / UTM 23S');
    expect(l.utmZona).toBe(23);
    expect(l.hemisferio).toBe('S');
    s.undo();
    expect(s.project.localizacao).toBeUndefined();
    s.redo();
    expect(s.project.localizacao?.origemE).toBe(333000);
  });

  it('grava também as coordenadas geográficas e o fuso quando o formulário os tem', () => {
    const s = new ProjectStore(createEmptyProject());
    const f = form({
      origemE: FORTALEZA_E,
      origemN: FORTALEZA_N,
      utmZona: 24,
      hemisferio: 'S',
      latitude: FORTALEZA.latitude,
      longitude: FORTALEZA.longitude,
      fusoHoras: -3,
      fusoManual: true,
    });
    expect(aplicarLocalizacao(s, f, 'Definir')).toBeNull();
    const l = localizacaoDe(s.project);
    expect(l.utmZona).toBe(24);
    expect(l.hemisferio).toBe('S');
    expect(l.latitude).toBeCloseTo(FORTALEZA.latitude, 12);
    expect(l.longitude).toBeCloseTo(FORTALEZA.longitude, 12);
    expect(l.fusoHoras).toBe(-3);
    expect(l.fusoManual).toBe(true);
  });

  it('tudo zero e sem sistema remove a localização (volta a ausente), também com desfazer', () => {
    const s = new ProjectStore(createEmptyProject());
    aplicarLocalizacao(s, form(), 'a');
    expect(comandoDeLocalizacao(form({ origemE: 0, origemN: 0, cotaZero: 0, norteGraus: 0, sistema: '' }))).toEqual({ type: 'setLocalizacao', localizacao: null });
    expect(aplicarLocalizacao(s, form({ origemE: 0, origemN: 0, cotaZero: 0, norteGraus: 0, sistema: '' }), 'b')).toBeNull();
    expect(s.project.localizacao).toBeUndefined();
    s.undo();
    expect(s.project.localizacao?.cotaZero).toBe(740.5);
  });

  it('formulário inválido devolve o problema e não muda o projeto nem o histórico', () => {
    const s = new ProjectStore(createEmptyProject());
    expect(aplicarLocalizacao(s, form({ origemN: Number.NaN }), 'x')).toEqual(expect.any(String));
    expect(s.project.localizacao).toBeUndefined();
    s.undo();
    expect(s.project.localizacao).toBeUndefined();
  });
});

describe('bloco Norte verdadeiro (N2)', () => {
  it('normaliza ângulos em (−180, 180]', () => {
    expect(normalizarAngulo180(190)).toBe(-170);
    expect(normalizarAngulo180(-180)).toBe(180);
    expect(normalizarAngulo180(0)).toBe(0);
  });

  it('rótulo do fuso e convergência zero no meridiano central', () => {
    expect(rotuloUtc(-3)).toBe('UTC−3');
    expect(rotuloUtc(5.5)).toBe('UTC+5,5');
    expect(convergenciaDaLocalizacao(form({ latitude: -3.7172, longitude: -45, utmZona: 23 }))).toBeCloseTo(0, 12);
    expect(convergenciaDaLocalizacao(form({ latitude: null, longitude: null }))).toBeNull();
  });

  it('quadrícula UTM vira norte verdadeiro subtraindo a convergência; verdadeiro fica como está', () => {
    expect(norteVerdadeiroDeAngulo(10, 'verdadeiro', 2)).toBe(10);
    expect(norteVerdadeiroDeAngulo(10, 'quadricula', 2)).toBe(8);
    expect(norteVerdadeiroDeAngulo(-179, 'quadricula', 2)).toBe(179);
  });

  it('referência da projeção (EPSG:31983, São Paulo, γ = +0,651415°): com o +y do projeto no norte verdadeiro, a quadrícula é +γ e o verdadeiro volta a 0', () => {
    const gamma = convergenciaDaLocalizacao(form({ latitude: -23.55, longitude: -46.63, utmZona: 23 }))!;
    expect(gamma).toBeCloseTo(0.651415, 5); // convergência meridiana conferida na projeção (-46.63, -23.55)
    expect(norteQuadriculaDeVerdadeiro(0, gamma)).toBeCloseTo(0.651415, 5);
    expect(norteVerdadeiroDeAngulo(norteQuadriculaDeVerdadeiro(0, gamma), 'quadricula', gamma)).toBeCloseTo(0, 12);
  });

  it('azimute de uma parede: norte = ângulo do projeto − azimute medido', () => {
    const parede = { id: 'w1', nome: 'P1', comprimento: 10, anguloGraus: 30 };
    expect(norteDeAzimuteDaParede(parede, 45)).toBe(-15);
    expect(azimuteDaParede(parede, -15)).toBe(45);
  });

  it('lista só as paredes do nível, com comprimento e ângulo do eixo', () => {
    const p = {
      elements: {
        w1: { id: 'w1', kind: 'wall', levelId: 'lv1', mark: 'P1', a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
        w2: { id: 'w2', kind: 'wall', levelId: 'lv2', mark: 'P2', a: { x: 0, y: 0 }, b: { x: 0, y: 10 } },
      },
    };
    const paredes = paredesDoNivel(p as never, 'lv1');
    expect(paredes).toHaveLength(1);
    expect(paredes[0]?.nome).toBe('P1');
    expect(paredes[0]?.comprimento).toBe(10);
    expect(paredes[0]?.anguloGraus).toBe(90);
  });
});
