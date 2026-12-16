import { createEmptyProject, familiaDaBiblioteca, makeLevel, type CircuitoEletrico, type Component, type Id, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { planejarLigacaoDeTodos } from './ligarCircuitoAoQuadro.ts';

/*
 * Ficha 0.2.9 (G2): a caixa de parede 4×2 tem a porta medida pelo `De` do tipo (25 mm no DN 20), mas o DN nominal da entrada é o
 * `DN` da instância (20 mm). O trecho de eletroduto tem de nascer no DN da porta (20), e não no diâmetro medido do conector (25):
 * era assim que o quadro de cargas acusava "DN incoerente" nos trechos compartilhados de caixa para caixa.
 */

const IDS = ['fam_quadro_distribuicao_eletrico', 'fam_caixa_4x2', 'fam_tomada_2p_t'];

const comp = (id: Id, familyId: string, x: number, y: number, z: number, extra: Partial<Component> = {}): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x, y, z, rotation: 0, mirrored: false, mark: id, ...extra,
});

function projeto(): Project {
  const p = createEmptyProject('dn-porta');
  return {
    ...p,
    levels: [makeLevel({ id: 'lv_0', name: 'Térreo', elevation: 0 }), makeLevel({ id: 'lv_1', name: 'Superior', elevation: 3 })],
    componentFamilies: Object.fromEntries(IDS.map((id) => [id, structuredClone(familiaDaBiblioteca(id)!)])),
    elements: {
      qd: comp('qd', 'fam_quadro_distribuicao_eletrico', 0, 2, 1.5),
      cx1: comp('cx1', 'fam_caixa_4x2', 3, 1, 0.4),
      cx2: comp('cx2', 'fam_caixa_4x2', 5, 1, 0.4),
      tom1: comp('tom1', 'fam_tomada_2p_t', 3, 1, 0.4, { caixaId: 'cx1' }),
      tom2: comp('tom2', 'fam_tomada_2p_t', 5, 1, 0.4, { caixaId: 'cx2' }),
    },
    circuitosEletricos: {
      C1: circuito('C1', 'tom1'),
      C2: circuito('C2', 'tom2'),
    },
  };
}

function circuito(id: string, ponto: Id): CircuitoEletrico {
  return { id, nome: id, tipo: 'tomadas_uso_geral', quadroId: 'qd', tensao: 127, cor: '#1c7ed6', pontos: [{ componenteId: ponto, potenciaVA: 600 }] };
}

describe('G2: o trecho nasce no DN nominal da porta', () => {
  it('caixa 4×2 (porta De 25, DN 20) para caixa 4×2 gera trecho DN 20, e não DN 25', () => {
    const planos = planejarLigacaoDeTodos(projeto());
    expect(planos.flatMap((pl) => pl.semLigacao)).toEqual([]);
    expect(planos[0]!.rotas[0]!.dn).toBe(20);
    expect(planos[1]!.rotas).toHaveLength(1);
    expect(planos[1]!.rotas[0]!.para.componentId).toBe('cx1');
    expect(planos[1]!.rotas[0]!.dn).toBe(20);
  });

  it('as portas do quadro e da caixa expõem o DN nominal da instância', () => {
    const planos = planejarLigacaoDeTodos(projeto());
    expect(planos[0]!.rotas[0]!.de.dn).toBe(20);
    expect(planos[0]!.rotas[0]!.para.dn).toBe(20);
  });
});
