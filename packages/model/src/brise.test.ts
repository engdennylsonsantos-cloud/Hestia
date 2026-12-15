import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './defaults.ts';
import { ProjectStore } from './history.ts';
import { migrateProject } from './migrate.ts';
import {
  DEFAULT_TIPO_BRISE_ID,
  briseInterseccaoPlano,
  briseLength,
  briseModulos,
  brisePecas,
  brisePecasMundo,
  briseQuantities,
  layoutRipas,
  makeBrise,
  tipoBriseIssue,
  tipoBriseOf,
  tiposBrise,
  tiposBriseOf,
  type Brise,
  type TipoBrise,
} from './index.ts';
import { validateProject } from './validate.ts';
import { transformBrise } from './briseCommands.ts';

/** Projeto novo (lv_0 em 0, lv_1 em 3) com um brise no nível pedido. */
function projetoComBrise(brise: Omit<Brise, 'order'>, tipo?: (t: Record<string, TipoBrise>) => void) {
  const p = createEmptyProject('Teste');
  if (tipo) tipo(p.tiposBrise!);
  p.elements[brise.id] = { ...brise, order: 1 };
  return p;
}

const bVertical = (over: Partial<Brise> = {}): Brise => ({
  ...makeBrise({ id: 'b1', levelId: 'lv_0', typeId: DEFAULT_TIPO_BRISE_ID, a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, mark: 'BR-01', ...over }),
  order: 0,
  ...over,
});

describe('tipos de brise e arquivo antigo', () => {
  it('os cinco tipos prontos existem nos idiomas pedidos e todos são válidos', () => {
    const pt = tiposBrise('pt');
    expect(pt.map((t) => t.id)).toEqual([
      'brise_ripado_vertical',
      'brise_ripado_horizontal',
      'brise_modulos_fixos',
      'brise_modulos_correr',
      'brise_modulos_camarao',
    ]);
    for (const t of pt) expect(tipoBriseIssue(t, 'pt')).toBeNull();
    expect(tiposBrise('en')[0]!.name).toBe('Vertical wooden slat screen');
    expect(tiposBrise('es')[0]!.name).toBe('Celosía vertical de madera');
  });

  it('sem o mapa gravado (arquivo antigo) valem os tipos prontos por leitura', () => {
    const p = createEmptyProject('Teste');
    const tipo = p.tiposBrise![DEFAULT_TIPO_BRISE_ID]!;
    expect(tipo.direcaoRipas).toBe('vertical');
    expect(tipo.secaoRipas).toEqual({ largura: 0.05, espessura: 0.03 });
    expect(tipo.espacamento).toBe(0.05);
    expect(tipo.afastamento).toBe(0.15);
    expect(tipo.altura).toBe(2.8);
    expect(tipo.materialRipasId).toBe('mat_madeira');
    expect(tipo.estrutura).toMatchObject({ secaoLargura: 0.05, secaoEspessura: 0.05, espacamentoMaximo: 1.5, materialId: 'mat_aco' });
    // Leitura de um projeto sem `tiposBrise` (objeto mínimo): cai nos tipos prontos, sem lançar.
    const antigo = { ...p, elementos: p.elements } as unknown as typeof p;
    delete (antigo as { tiposBrise?: unknown }).tiposBrise;
    expect(Object.keys(tiposBriseOf(antigo)).sort()).toEqual(tiposBrise('pt').map((t) => t.id).sort());
    expect(tipoBriseOf(antigo, DEFAULT_TIPO_BRISE_ID).id).toBe(DEFAULT_TIPO_BRISE_ID);
    // O arquivo antigo migrado (sem o campo no JSON) abre com os tipos prontos.
    const raw = { ...structuredClone(p), schemaVersion: 37 } as Record<string, unknown>;
    delete raw.tiposBrise;
    const migrado = migrateProject(raw);
    expect(migrado.tiposBrise![DEFAULT_TIPO_BRISE_ID]).toBeDefined();
    expect(tipoBriseIssue(tipoBriseOf(migrado, DEFAULT_TIPO_BRISE_ID), 'pt')).toBeNull();
  });

  it('tipo inválido é recusado com mensagem (seção, espaçamento, direção, módulos)', () => {
    const base = structuredClone(tiposBrise('pt')[0]!);
    expect(tipoBriseIssue({ ...base, secaoRipas: { largura: 0, espessura: 0.03 } }, 'pt')).toBe('A seção das ripas precisa de largura e espessura maiores que zero.');
    expect(tipoBriseIssue({ ...base, espacamento: -0.01 }, 'pt')).toBe('O espaçamento das ripas não pode ser negativo.');
    expect(tipoBriseIssue({ ...base, direcaoRipas: 'diagonal' as never }, 'pt')).toBe('A direção das ripas do brise deve ser vertical ou horizontal.');
    expect(tipoBriseIssue({ ...base, modulos: { tipo: 'fixo', larguraModulo: 0 } }, 'pt')).toBe('Os módulos do brise precisam de um tipo válido e largura maior que zero.');
  });
});

describe('geometria, seção e espaçamento das ripas', () => {
  it('layoutRipas distribui ripas com folga livre, centradas no comprimento', () => {
    const um = layoutRipas(1, 0.1, 0.1);
    expect(um.quantidade).toBe(5);
    expect(um.passo).toBeCloseTo(0.2, 12);
    um.inicios.forEach((x, i) => expect(x).toBeCloseTo([0.05, 0.25, 0.45, 0.65, 0.85][i]!, 12));
    const quatro = layoutRipas(4, 0.05, 0.05);
    expect(quatro.quantidade).toBe(40);
    expect(quatro.passo).toBeCloseTo(0.1, 12);
    quatro.inicios.forEach((x, i) => expect(x).toBeCloseTo(0.025 + i * 0.1, 12));
    const colado = layoutRipas(1, 0.1, 0);
    expect(colado.quantidade).toBe(10);
    colado.inicios.forEach((x, i) => expect(x).toBeCloseTo(i * 0.1, 12));
    expect(layoutRipas(0, 0.1, 0.1)).toEqual({ quantidade: 0, passo: 0, inicios: [] });
    const negativo = layoutRipas(1, 0.1, -0.5);
    expect(negativo.quantidade).toBe(10);
    negativo.inicios.forEach((x, i) => expect(x).toBeCloseTo(i * 0.1, 12));
  });

  it('ripas verticais a→b: seção, afastamento à esquerda, base no nível + cotaBase e montantes atrás', () => {
    const b = bVertical({ cotaBase: 0.5 });
    const p = projetoComBrise(b);
    expect(briseLength(b)).toBe(4);
    const pecas = brisePecas(p, b);
    expect(pecas).toHaveLength(44);
    const ripas = pecas.filter((q) => q.tipo === 'ripa');
    expect(ripas).toHaveLength(40);
    expect(ripas[0]).toMatchObject({ tipo: 'ripa', materialId: 'mat_madeira' });
    expect(ripas[0]!.s0).toBeCloseTo(0.025, 12);
    expect(ripas[0]!.s1).toBeCloseTo(0.075, 12);
    expect(ripas[0]!.t0).toBeCloseTo(0.135, 12);
    expect(ripas[0]!.t1).toBeCloseTo(0.165, 12);
    expect(ripas[0]!.z0).toBe(0.5);
    expect(ripas[0]!.z1).toBe(3.3);
    expect(ripas[39]!.s0).toBeCloseTo(3.925, 12);
    expect(ripas[39]!.s1).toBeCloseTo(3.975, 12);
    const montantes = pecas.filter((q) => q.tipo === 'montante');
    expect(montantes).toHaveLength(4);
    expect(montantes[0]).toMatchObject({ materialId: 'mat_aco', s0: 0, s1: 0.05, z0: 0.5, z1: 3.3 });
    expect(montantes[0]!.t0).toBeCloseTo(0.085, 12);
    expect(montantes[0]!.t1).toBeCloseTo(0.135, 12);
    [0, 1.3166666666666667, 2.6333333333333333, 3.95].forEach((v, i) => expect(montantes[i]!.s0).toBeCloseTo(v, 9));
    const mundo = brisePecasMundo(p, b);
    expect(mundo[0]!.poligono).toHaveLength(4);
    expect(mundo[0]!.poligono[0]!.x).toBeCloseTo(0.025, 12);
    expect(mundo[0]!.poligono[0]!.y).toBeCloseTo(0.135, 12);
    expect(mundo[0]!.poligono[1]!.x).toBeCloseTo(0.075, 12);
    expect(mundo[0]!.poligono[1]!.y).toBeCloseTo(0.135, 12);
    expect(mundo[0]!.poligono[2]!.x).toBeCloseTo(0.075, 12);
    expect(mundo[0]!.poligono[2]!.y).toBeCloseTo(0.165, 12);
    expect(mundo[0]!.poligono[3]!.x).toBeCloseTo(0.025, 12);
    expect(mundo[0]!.poligono[3]!.y).toBeCloseTo(0.165, 12);
  });

  it('ripas horizontais repetem na altura e vencem o comprimento inteiro', () => {
    const b = bVertical({ typeId: 'brise_ripado_horizontal' });
    const p = projetoComBrise(b, (m) => { m['brise_ripado_horizontal'] = { ...m['brise_ripado_horizontal']!, estrutura: null }; });
    const pecas = brisePecas(p, b);
    expect(pecas).toHaveLength(28);
    expect(pecas.every((q) => q.tipo === 'ripa')).toBe(true);
    expect(pecas[0]).toMatchObject({ tipo: 'ripa', materialId: 'mat_madeira', s0: 0, s1: 4 });
    expect(pecas[0]!.t0).toBeCloseTo(0.135, 12);
    expect(pecas[0]!.t1).toBeCloseTo(0.165, 12);
    expect(pecas[0]!.z0).toBeCloseTo(0.025, 12);
    expect(pecas[0]!.z1).toBeCloseTo(0.075, 12);
    expect(pecas[27]!.z0).toBeCloseTo(2.725, 12);
    expect(pecas[27]!.z1).toBeCloseTo(2.775, 12);
    // O plano de corte em z = 0,04 corta só a primeira ripa horizontal; em z = 0,1 (folga) não corta nenhuma.
    expect(briseInterseccaoPlano(p, b, 0.04)).toHaveLength(1);
    expect(briseInterseccaoPlano(p, b, 0.1)).toHaveLength(0);
  });

  it('estrutura opcional: sem estrutura não há montantes; espaçamento máximo gera menos montantes', () => {
    const sem = projetoComBrise(bVertical(), (m) => { m[DEFAULT_TIPO_BRISE_ID] = { ...m[DEFAULT_TIPO_BRISE_ID]!, estrutura: null }; });
    expect(brisePecas(sem, bVertical()).filter((q) => q.tipo === 'montante')).toHaveLength(0);
    const largo = projetoComBrise(bVertical(), (m) => {
      m[DEFAULT_TIPO_BRISE_ID] = { ...m[DEFAULT_TIPO_BRISE_ID]!, estrutura: { secaoLargura: 0.05, secaoEspessura: 0.05, espacamentoMaximo: 2.5, materialId: 'mat_aco' } };
    });
    const ms = brisePecas(largo, bVertical()).filter((q) => q.tipo === 'montante');
    expect(ms).toHaveLength(3);
    expect(ms.map((q) => Number(q.s0.toFixed(3)))).toEqual([0, 1.975, 3.95]);
  });
});

describe('módulos, quantitativos e validação', () => {
  it('módulos fixos, de correr e camarão dividem o comprimento e contam folhas e áreas', () => {
    const p = createEmptyProject('Teste');
    const fixo = bVertical({ typeId: 'brise_modulos_fixos', b: { x: 3, y: 0 } });
    const modFixo = briseModulos(p, fixo);
    expect(modFixo).toEqual([
      { indice: 0, tipo: 'fixo', s0: 0, s1: 1, folhas: 1, movel: false },
      { indice: 1, tipo: 'fixo', s0: 1, s1: 2, folhas: 1, movel: false },
      { indice: 2, tipo: 'fixo', s0: 2, s1: 3, folhas: 1, movel: false },
    ]);
    const qFixo = briseQuantities(p, fixo);
    expect(qFixo.modulos).toBe(3);
    expect(qFixo.folhasFixas).toBe(3);
    expect(qFixo.folhasMoveis).toBe(0);
    expect(qFixo.areaFixa).toBeCloseTo(8.4, 12);
    expect(qFixo.areaMovel).toBe(0);

    const correr = bVertical({ typeId: 'brise_modulos_correr', b: { x: 2.5, y: 0 } });
    const modCorrer = briseModulos(p, correr);
    expect(modCorrer).toHaveLength(3);
    expect(modCorrer.every((m) => m.tipo === 'correr' && m.folhas === 2 && m.movel)).toBe(true);
    const qCorrer = briseQuantities(p, correr);
    expect(qCorrer.folhasMoveis).toBe(6);
    expect(qCorrer.areaMovel).toBeCloseTo(7, 12);
    expect(qCorrer.areaFixa).toBeCloseTo(0, 12);

    const camarao = bVertical({ typeId: 'brise_modulos_camarao', b: { x: 1.5, y: 0 } });
    expect(briseModulos(p, camarao)).toHaveLength(2);
    expect(briseQuantities(p, camarao).folhasMoveis).toBe(4);
  });

  it('quantitativos do ripado vertical de 4 m × 2,8 m com 40 ripas e 4 montantes', () => {
    const p = projetoComBrise(bVertical(), (m) => { m[DEFAULT_TIPO_BRISE_ID] = { ...m[DEFAULT_TIPO_BRISE_ID]!, cost: 50 }; });
    const q = briseQuantities(p, bVertical());
    expect(q.mark).toBe('BR-01');
    expect(q.comprimento).toBe(4);
    expect(q.altura).toBe(2.8);
    expect(q.areaPainel).toBeCloseTo(11.2, 12);
    expect(q.ripas).toBe(40);
    expect(q.comprimentoRipas).toBeCloseTo(112, 12);
    expect(q.volumeRipas).toBeCloseTo(0.168, 12);
    expect(q.montantes).toBe(4);
    expect(q.comprimentoMontantes).toBeCloseTo(11.2, 12);
    expect(q.volumeMontantes).toBeCloseTo(0.028, 12);
    expect(q.volumeTotal).toBeCloseTo(0.196, 12);
    expect(q.materialRipasId).toBe('mat_madeira');
    expect(q.materialEstruturaId).toBe('mat_aco');
    expect(q.custo).toBeCloseTo(560, 12);
  });

  it('validação aponta comprimento zero, tipo/nível ausente e tipo inválido', () => {
    const p = createEmptyProject('Teste');
    p.elements.b0 = { ...bVertical({ a: { x: 1, y: 1 }, b: { x: 1, y: 1 } }), order: 1 };
    p.elements.b1 = { ...bVertical({ id: 'b1', typeId: 'nao_existe', levelId: 'nao_existe' }), order: 2 };
    const issues = validateProject(p).filter((i) => i.elementId === 'b0' || i.elementId === 'b1');
    expect(issues.map((i) => i.code).sort()).toEqual(['brise-level-missing', 'brise-type-missing', 'brise-zero-length']);
  });
});

describe('comandos, transformação e desfazer', () => {
  it('adicionar, alterar, apagar e mexer no tipo viram passos de desfazer', () => {
    const store = new ProjectStore(createEmptyProject('Teste'));
    const brise = makeBrise({ id: 'b1', levelId: 'lv_0', typeId: DEFAULT_TIPO_BRISE_ID, a: { x: 0, y: 0 }, b: { x: 4, y: 0 } });
    store.exec({ type: 'addBrise', brise });
    expect(store.undoLabel).toBe('Criar brise');
    expect((store.project.elements.b1 as Brise).order).toBe(1);
    store.exec({ type: 'updateBrise', id: 'b1', patch: { cotaBase: 0.5, altura: 3, afastamento: 0.2 } });
    expect(store.project.elements.b1).toMatchObject({ cotaBase: 0.5, altura: 3, afastamento: 0.2 });
    const tipo = { ...store.project.tiposBrise![DEFAULT_TIPO_BRISE_ID]!, name: 'Meu ripado', espacamento: 0.1 };
    store.exec({ type: 'upsertTipoBrise', tipo });
    expect(store.project.tiposBrise![DEFAULT_TIPO_BRISE_ID]!.name).toBe('Meu ripado');
    expect(() => store.exec({ type: 'deleteTipoBrise', id: DEFAULT_TIPO_BRISE_ID })).toThrow();
    store.exec({ type: 'deleteBrise', id: 'b1' });
    expect(store.project.elements.b1).toBeUndefined();

    store.undo();
    expect(store.project.elements.b1).toBeDefined();
    store.undo();
    expect(store.project.tiposBrise![DEFAULT_TIPO_BRISE_ID]!.name).toBe('Ripado vertical de madeira');
    store.undo();
    expect(store.project.elements.b1).toMatchObject({ cotaBase: 0, altura: null, afastamento: null });
    store.undo();
    expect(store.project.elements.b1).toBeUndefined();
    store.redo();
    expect(store.project.elements.b1).toBeDefined();
  });

  it('transformBrise move, gira e espelha o traçado; no espelho inverte a→b para manter o afastamento à esquerda', () => {
    const b = bVertical();
    const movido = transformBrise(b, { kind: 'translate', d: { x: 2, y: 3 } });
    expect(movido.a).toEqual({ x: 2, y: 3 });
    expect(movido.b).toEqual({ x: 6, y: 3 });
    const girado = transformBrise(b, { kind: 'rotate', about: { x: 0, y: 0 }, angle: Math.PI / 2 });
    expect(girado.a.x).toBeCloseTo(0, 12);
    expect(girado.a.y).toBeCloseTo(0, 12);
    expect(girado.b.x).toBeCloseTo(0, 12);
    expect(girado.b.y).toBeCloseTo(4, 12);
    const espelhado = transformBrise(b, { kind: 'mirror', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } });
    expect(espelhado.a).toEqual({ x: 4, y: 0 });
    expect(espelhado.b).toEqual({ x: 0, y: 0 });
    // O painel original estava em y = +0,15; refletido na linha y = 0, fica em y = -0,15.
    const p = projetoComBrise(espelhado);
    const pecas = brisePecasMundo(p, { ...espelhado, order: 0 });
    expect(pecas[0]!.poligono.every((q) => q.y < 0)).toBe(true);
  });
});
