import { familiaDaBiblioteca, makeLevel, type CircuitoEletrico, type Component, type Id } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { diagnosticarRede, planejarLigacaoDeTodos } from '@hestia/engine';
import { makeEnv } from './testEnv.ts';
import { gravarLigacoes } from './ligarQuadro.ts';

/*
 * Ficha 0.2.9 (G1 e G2): "Ligar todos os circuitos ao quadro" numa casa com 8 circuitos. Antes, o quadro tinha 4 entradas (uma por
 * eletroduto) e a rota nascia em DN 25 contra portas DN 20 ("DN incoerente"). Agora o quadro tem 12 entradas e cada trecho nasce
 * no DN da porta do ponto.
 */

const comp = (id: Id, familyId: string, x: number, y: number, z: number, extra: Partial<Component> = {}): Omit<Component, 'order'> => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', x, y, z, rotation: 0, mirrored: false, mark: id, ...extra,
});

const FAM_CAIXA = 'fam_krona_eletrica_caixa_4x4';

function casaOitoCircuitos() {
  const { store } = makeEnv();
  for (const id of ['fam_quadro_distribuicao_eletrico', 'fam_krona_eletrica_tubo_corte', FAM_CAIXA, 'fam_tomada_2p_t']) {
    store.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(id)!) });
  }
  store.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_0', name: 'Térreo', elevation: 0 }) });
  store.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_1', name: 'Superior', elevation: 3.0 }) });
  store.exec({ type: 'setNotaProjeto', chave: 'eletroduto.descontoLaje', valor: 250 });
  store.exec({ type: 'addComponent', component: comp('qd', 'fam_quadro_distribuicao_eletrico', 0, 2, 1.5) });

  // Oito pontos de tomada, cada um na sua caixa 4x4, em duas filas à frente do quadro.
  const posicoes: [number, number][] = [[3, 1], [5, 1], [7, 1], [9, 1], [3, 4], [5, 4], [7, 4], [9, 4]];
  posicoes.forEach(([x, y], i) => {
    const n = i + 1;
    store.exec({ type: 'addComponent', component: comp(`cx${n}`, FAM_CAIXA, x, y, 0.4) });
    store.exec({ type: 'addComponent', component: comp(`tom${n}`, 'fam_tomada_2p_t', x, y, 0.4, { caixaId: `cx${n}` }) });
    const circuito: CircuitoEletrico = {
      id: `C${n}`, nome: `C${n}`, tipo: 'tomadas_uso_geral', quadroId: 'qd', tensao: 127, cor: '#1c7ed6',
      pontos: [{ componenteId: `tom${n}`, potenciaVA: 600 }],
    };
    store.exec({ type: 'addCircuitoEletrico', circuito });
  });
  return store;
}

describe('ficha 0.2.9 G1/G2: ligar a casa de 8 circuitos ao quadro', () => {
  it('liga todos sem "quadro sem porta livre" e sem nenhum erro "DN incoerente"', () => {
    const store = casaOitoCircuitos();
    const planos = planejarLigacaoDeTodos(store.project);
    expect(planos.flatMap((pl) => pl.semLigacao)).toEqual([]);

    const res = gravarLigacoes(store, 'lv_0', planos);
    expect(res.recusados).toEqual([]);
    expect(res.gravados).toBeGreaterThanOrEqual(8);

    const incoerentes = diagnosticarRede(store.project).filter((d) => d.codigo === 'dn_incoerente');
    expect(incoerentes).toEqual([]);
  });

  it('o quadro tem uma entrada por posição de disjuntor (12) e os ids antigos continuam', () => {
    const fam = structuredClone(familiaDaBiblioteca('fam_quadro_distribuicao_eletrico')!);
    const ids = (fam.ligacoes ?? []).map((l) => l.id);
    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
    expect(ids.slice(0, 4)).toEqual(['a', 'b', 'c', 'd']);
  });
});
