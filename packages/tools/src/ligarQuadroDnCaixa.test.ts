import { familiaDaBiblioteca, makeLevel, type CircuitoEletrico, type Component, type Id } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { diagnosticarRede, planejarLigacaoDeTodos } from '@hestia/engine';
import { makeEnv } from './testEnv.ts';
import { gravarLigacoes } from './ligarQuadro.ts';

/*
 * Ficha 0.2.9 (G2): caixa de parede 4×2 (porta medida pelo `De` do tipo = 25 mm, DN nominal 20) ligada ao quadro e a outra caixa.
 * O trecho compartilhado de caixa para caixa tem de sair em DN 20; antes saía em DN 25 e o próprio programa acusava "DN incoerente".
 */

const FAM_CAIXA = 'fam_caixa_4x2';
const FAM_TUBO = 'fam_krona_eletrica_tubo_corte';

const comp = (id: Id, familyId: string, x: number, y: number, z: number, extra: Partial<Component> = {}): Omit<Component, 'order'> => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', x, y, z, rotation: 0, mirrored: false, mark: id, ...extra,
});

function cena() {
  const { store } = makeEnv();
  for (const id of ['fam_quadro_distribuicao_eletrico', FAM_TUBO, FAM_CAIXA, 'fam_tomada_2p_t']) {
    store.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(id)!) });
  }
  store.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_0', name: 'Térreo', elevation: 0 }) });
  store.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_1', name: 'Superior', elevation: 3.0 }) });
  store.exec({ type: 'setNotaProjeto', chave: 'eletroduto.descontoLaje', valor: 250 });
  store.exec({ type: 'addComponent', component: comp('qd', 'fam_quadro_distribuicao_eletrico', 0, 2, 1.5) });
  for (const [n, x] of [[1, 3], [2, 5]] as const) {
    store.exec({ type: 'addComponent', component: comp(`cx${n}`, FAM_CAIXA, x, 1, 0.4) });
    store.exec({ type: 'addComponent', component: comp(`tom${n}`, 'fam_tomada_2p_t', x, 1, 0.4, { caixaId: `cx${n}` }) });
    const circuito: CircuitoEletrico = {
      id: `C${n}`, nome: `C${n}`, tipo: 'tomadas_uso_geral', quadroId: 'qd', tensao: 127, cor: '#1c7ed6',
      pontos: [{ componenteId: `tom${n}`, potenciaVA: 600 }],
    };
    store.exec({ type: 'addCircuitoEletrico', circuito });
  }
  return store;
}

describe('G2: ligar ao quadro com caixa 4×2 não grava eletroduto em DN incoerente', () => {
  it('o trecho caixa→caixa compartilhado sai em DN 20 e a rede não acusa "DN incoerente"', () => {
    const store = cena();
    const planos = planejarLigacaoDeTodos(store.project);
    expect(planos.flatMap((pl) => pl.semLigacao)).toEqual([]);
    expect(planos[1]!.rotas[0]!.para.componentId).toBe('cx1');

    const resultado = gravarLigacoes(store, 'lv_0', planos);
    expect(resultado.recusados).toEqual([]);

    const tubos = Object.values(store.project.elements).filter((e): e is Component => e.kind === 'component' && e.familyId === FAM_TUBO);
    expect(tubos.length).toBeGreaterThanOrEqual(2);
    expect(tubos.map((t) => t.values?.DN)).toEqual(tubos.map(() => 20));
    expect(diagnosticarRede(store.project).filter((d) => d.codigo === 'dn_incoerente')).toEqual([]);
  });
});
