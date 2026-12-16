import { describe, expect, it } from 'vitest';
import { addTubo, ESG, novaLoja } from './correcaoRedeFixtures.ts';
import { planejarCorrecao } from './correcaoRede.ts';
import { diagnosticarRede } from './diagnosticoRede.ts';

describe('correção local com índice espacial em projeto grande', () => {
  it('planeja pontas abertas e conexões em 300 trechos sem falso positivo nem lentidão', () => {
    const s = novaLoja([ESG.tubo, ESG.tampao]);
    for (let i = 0; i < 150; i++) {
      const y = i * 2;
      addTubo(s, `a_${i}`, ESG.tubo, [0, y, 0.5], [2, y, 0.5], 100);
      addTubo(s, `b_${i}`, ESG.tubo, [2.002, y, 0.5], [4, y, 0.5], 100);
    }
    const avisos = diagnosticarRede(s.project).filter((d) => d.codigo === 'ligacao_aberta');
    expect(avisos.length).toBeGreaterThanOrEqual(300);

    const t0 = performance.now();
    const planos = avisos.map((d) => planejarCorrecao(s.project, d));
    const ms = performance.now() - t0;

    expect(planos.every((r) => r.ok)).toBe(true);
    expect(ms).toBeLessThan(2000);
  });
});
