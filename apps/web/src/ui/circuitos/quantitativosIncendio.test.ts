import { describe, expect, it } from 'vitest';
import { createEmptyProject, type Component, type Project } from '@hestia/model';
import { quantitativosIncendio, quantitativosIncendioTexto } from './quantitativosIncendio.ts';

/*
 * Ficha M99: quantitativo do preventivo de incêndio. Cena com 2 extintores PQS 6 kg, 1 extintor de CO2 4 kg e 12,5 m de tubo
 * DN 65 (12500 mm nas instâncias), mais o caso sem peças. Os números de referência são literais.
 */

/** Componente mínimo da família e do tipo pedidos, opcionalmente com valores de instância. */
function componente(p: Project, id: string, familyId: string, typeId: string | null, values?: Record<string, number>): Component {
  return { id, kind: 'component', familyId, typeId, levelId: p.levels[0]!.id, order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...(values === undefined ? {} : { values }) };
}

/** Projeto da cena: 2 PQS 6 kg, 1 CO2 4 kg e dois trechos de tubo DN 65 que somam 12,5 m (inseridos fora da ordem da legenda). */
function cena(): Project {
  const p = createEmptyProject('incendio');
  p.elements['co2'] = componente(p, 'co2', 'fam_inc_extintor_co2', 'co2_4');
  p.elements['tubo1'] = componente(p, 'tubo1', 'fam_tubo_inc', 'dn65', { L: 8000 });
  p.elements['pqs1'] = componente(p, 'pqs1', 'fam_inc_extintor_pqs', 'pqs6');
  p.elements['tubo2'] = componente(p, 'tubo2', 'fam_tubo_inc', 'dn65', { L: 4500 });
  p.elements['pqs2'] = componente(p, 'pqs2', 'fam_inc_extintor_pqs', 'pqs6');
  return p;
}

describe('linhas do quantitativo de incêndio (M99)', () => {
  it('uma linha por família e tipo, na ordem da legenda, e o tubo ao final', () => {
    const linhas = quantitativosIncendio(cena());
    expect(linhas.map((l) => l.familiaId)).toEqual(['fam_inc_extintor_pqs', 'fam_inc_extintor_co2', 'fam_tubo_inc']);
    expect(linhas.map((l) => l.quantidade)).toEqual([2, 1, 12.5]);
  });

  it('o extintor leva o rótulo da legenda e o tipo; o tubo leva o DN no tipo e no rótulo', () => {
    const linhas = quantitativosIncendio(cena());
    expect(linhas[0]).toEqual({ familiaId: 'fam_inc_extintor_pqs', tipoId: 'pqs6', rotulo: 'Extintor de pó químico', quantidade: 2 });
    expect(linhas[1]).toEqual({ familiaId: 'fam_inc_extintor_co2', tipoId: 'co2_4', rotulo: 'Extintor de CO2', quantidade: 1 });
    expect(linhas[2]).toEqual({ familiaId: 'fam_tubo_inc', tipoId: '65', rotulo: 'Tubo de incêndio DN 65', quantidade: 12.5 });
  });

  it('tubo sem L na instância é ignorado e peça fora de incêndio não entra', () => {
    const p = cena();
    p.elements['semComprimento'] = componente(p, 'semComprimento', 'fam_tubo_inc', 'dn65');
    p.elements['tomada'] = componente(p, 'tomada', 'fam_tomada_2p_t', 'padrao');
    const linhas = quantitativosIncendio(p);
    expect(linhas.map((l) => l.quantidade)).toEqual([2, 1, 12.5]);
  });

  it('peça de incêndio fora da legenda (conexão) entra com o nome da família, depois das linhas da legenda', () => {
    const p = cena();
    p.elements['joelho'] = componente(p, 'joelho', 'fam_inc_joelho90', 'dn65');
    const linhas = quantitativosIncendio(p);
    expect(linhas[2]).toEqual({ familiaId: 'fam_inc_joelho90', tipoId: 'dn65', rotulo: 'Joelho 90° de incêndio', quantidade: 1 });
    expect(linhas[3]!.familiaId).toBe('fam_tubo_inc');
  });

  it('projeto sem peças de incêndio devolve lista vazia', () => {
    expect(quantitativosIncendio(createEmptyProject('vazio'))).toEqual([]);
  });
});

describe('texto do quantitativo de incêndio (M99)', () => {
  it('uma linha por item e o total de peças ao final, sem contar o tubo', () => {
    const texto = quantitativosIncendioTexto(quantitativosIncendio(cena()));
    const linhas = texto.split('\n');
    expect(linhas).toEqual(['2 × Extintor de pó químico (pqs6)', '1 × Extintor de CO2 (co2_4)', '12,5 m × Tubo de incêndio DN 65', 'Total de peças: 3']);
  });

  it('texto vazio quando não há linhas', () => {
    expect(quantitativosIncendioTexto([])).toBe('');
  });
});
