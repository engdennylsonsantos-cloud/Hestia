import { applyCommand as aplicar, createEmptyProject, FAMILIA_FORMATO, FAMILIA_VERSAO, type Familia, type Project, type Simbolo2D } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { componentsPlanOps } from './planComponents.ts';
import { LIGHT } from './types.ts';

function cena(simbolos: Simbolo2D[]): Project {
  const p = createEmptyProject('t');
  const familia: Familia = {
    formato: FAMILIA_FORMATO,
    versao: FAMILIA_VERSAO,
    id: 'fam_teste_f5',
    nome: 'Teste F5',
    categoria: 'loucas',
    disciplina: 'hidrossanitario',
    descricao: 'Teste de máscara e detalhe',
    unidade: 'mm',
    hospedagem: 'nivel',
    origem: 'canto',
    parametros: [
      { id: 'L', nome: 'L', tipo: 'comprimento', escopo: 'instancia', padrao: 400, min: 100, max: 1000, grupo: 'D' },
      { id: 'P', nome: 'P', tipo: 'comprimento', escopo: 'instancia', padrao: 600, min: 100, max: 1000, grupo: 'D' },
      { id: 'A', nome: 'A', tipo: 'comprimento', escopo: 'instancia', padrao: 400, min: 100, max: 1000, grupo: 'D' },
    ],
    planos: [],
    pecas: [],
    corpos: [
      {
        id: 'c1',
        nome: 'Caixa',
        papel: 'corpo',
        forma: { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: 'L', altura: 'P' }, comprimento: 'A' },
        quadro: { origem: ['L / 2', 'P / 2', '0'] },
      },
    ],
    aninhados: [],
    ferragens: [],
    tipos: [{ id: 'padrao', nome: 'Padrão', valores: { L: 400, P: 600, A: 400 } }],
    tipoPadrao: 'padrao',
    simbolos,
  };
  aplicar(p, { type: 'upsertFamily', family: familia });
  p.elements.c1 = {
    id: 'c1', kind: 'component', familyId: familia.id, typeId: 'padrao', levelId: p.levels[0]!.id, order: 1,
    x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: 'c1',
  };
  return p;
}

describe('símbolos 2D: máscara e nível de detalhe na planta (F5)', () => {
  it('região de máscara emite FillOp com fundo da vista, contorno opcional e traço tracejado', () => {
    const p = cena([
      {
        id: 'symb',
        nome: 'Bacia',
        vistas: ['planta'],
        plano: 'xy',
        detalhe: ['grosso'],
        substituiGeometria: true,
        primitivos: [
          { tipo: 'mascara', pontos: [['0', '0'], ['400', '0'], ['400', '600'], ['0', '600']], borda: true },
          { tipo: 'circulo', centro: ['200', '300'], raio: '80', tracejado: true },
        ],
      },
    ]);

    const grosso = componentsPlanOps(p, p.levels[0]!.id, LIGHT, undefined, false, 'coarse');
    expect(grosso.fills).toHaveLength(1);
    expect(grosso.fills[0]!.simbolo).toBe(true);
    expect(grosso.fills[0]!.color).toBe(LIGHT.bg);
    expect(grosso.strokes.some((s) => s.closed && s.dash === undefined)).toBe(true);
    expect(grosso.strokes.some((s) => s.dash !== undefined)).toBe(true);

    // No detalhe fino, o símbolo exclusivo de detalhe grosso não substitui mais a geometria: entra o corpo real.
    const fino = componentsPlanOps(p, p.levels[0]!.id, LIGHT, undefined, false, 'fine');
    expect(fino.fills.some((f) => f.simbolo)).toBe(false);
    expect(fino.strokes.some((s) => s.dash !== undefined)).toBe(false);
    expect(fino.strokes.length).toBeGreaterThan(0);
  });
});
