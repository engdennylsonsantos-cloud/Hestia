import { describe, expect, it } from 'vitest';
import { familiaDaBiblioteca, ILUMINACAO } from './familia/biblioteca/index.ts';
import { DISCIPLINA_DA_CATEGORIA } from './familia/categorias.ts';
import type { Familia } from './familia/tipos.ts';
import { categoriaDoElemento, ehPontoEletrico, podeEditar } from './index.ts';
import { CATEGORIA_DE_LUMINARIA, normalizarFamiliaDeLuminaria } from './luminaria.ts';
import { migrateProject } from './migrate.ts';
import { createEmptyProject } from './defaults.ts';
import { SCHEMA_VERSION, type Component, type Project } from './types.ts';
import { tipoSugeridoDaFamilia } from './circuitosEletricos.ts';

/*
 * Unificação da luminária (auditoria MEP 0.2.9, P1-1 e P2-5): o catálogo de iluminação passa a ser da categoria elétrica
 * `luminaria` (disciplina `eletrico`), selecionável e pintável na planta elétrica; a leitura de projeto antigo normaliza a
 * categoria `iluminacao` sem mudar `SCHEMA_VERSION` nem perder dado. Números e categorias são literais do contrato.
 */

const ID_ANTIGO = 'fam_luz_spot_embutir';

const antiga = (): Familia => {
  const { disciplina: _disciplina, ...semDisciplina } = familiaDaBiblioteca(ID_ANTIGO)!;
  return { ...semDisciplina, categoria: 'iluminacao' as const };
};

describe('catálogo de iluminação na categoria elétrica', () => {
  it('as oito famílias do catálogo são categoria luminaria e disciplina eletrico', () => {
    expect(ILUMINACAO).toHaveLength(8);
    for (const f of ILUMINACAO) {
      expect(f.categoria, f.id).toBe(CATEGORIA_DE_LUMINARIA);
      expect(f.disciplina, f.id).toBe('eletrico');
    }
  });

  it('a categoria luminaria é da disciplina elétrica (a antiga iluminacao fica só na leitura)', () => {
    expect(DISCIPLINA_DA_CATEGORIA.luminaria).toBe('eletrico');
  });
});

describe('leitura de projeto antigo com luminária de categoria iluminacao', () => {
  const projetoAntigo = (): Project => {
    const base = createEmptyProject('luminaria-antiga');
    const familia = antiga();
    const componente: Component = {
      id: 'cm_luz_antiga',
      kind: 'component',
      familyId: familia.id,
      typeId: null,
      levelId: base.levels[0]!.id,
      order: 0,
      x: 1,
      y: 2,
      z: 2.995,
      rotation: 0,
      mirrored: false,
      mark: '',
    };
    return {
      ...base,
      componentFamilies: { [familia.id]: familia },
      elements: { ...base.elements, [componente.id]: componente },
    };
  };

  it('normaliza categoria e disciplina sem mudar SCHEMA_VERSION e sem perder os outros campos', () => {
    const bruto = projetoAntigo();
    const lido = migrateProject(JSON.parse(JSON.stringify(bruto)));
    const antes = bruto.componentFamilies![ID_ANTIGO]!;
    const depois = lido.componentFamilies![ID_ANTIGO]!;
    expect(lido.schemaVersion).toBe(SCHEMA_VERSION);
    expect(depois.categoria).toBe('luminaria');
    expect(depois.disciplina).toBe('eletrico');
    // O resto da família é o mesmo (nome, peças, parâmetros, luz, montagem no teto).
    expect(depois).toEqual({ ...antes, categoria: 'luminaria', disciplina: 'eletrico' });
  });

  it('a luminária antiga seleciona na planta elétrica e entra num circuito (pintar)', () => {
    const lido = migrateProject(JSON.parse(JSON.stringify(projetoAntigo())));
    const componente = lido.elements.cm_luz_antiga as Component;
    expect(categoriaDoElemento(componente, lido)).toBe('electricalFixture');
    expect(podeEditar(lido, componente, 'eletrico', false)).toBe(true);
    expect(podeEditar(lido, componente, 'arquitetura', false)).toBe(false);
    expect(ehPontoEletrico(lido, componente)).toBe(true);
    expect(tipoSugeridoDaFamilia(componente.familyId)).toBe('iluminacao');
  });

  it('só a categoria iluminacao é normalizada; marcenaria e luminaria ficam como estão', () => {
    const marcenaria = { ...familiaDaBiblioteca('fam_luz_plafon')!, categoria: 'marcenaria' as const };
    expect(normalizarFamiliaDeLuminaria(marcenaria)).toBe(marcenaria);
    const luminaria = familiaDaBiblioteca('fam_luz_plafon')!;
    expect(normalizarFamiliaDeLuminaria(luminaria)).toBe(luminaria);
    expect(normalizarFamiliaDeLuminaria(antiga())).toMatchObject({ categoria: 'luminaria', disciplina: 'eletrico' });
  });
});
