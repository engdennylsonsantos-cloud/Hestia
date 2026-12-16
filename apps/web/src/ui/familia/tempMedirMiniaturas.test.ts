import { describe, it } from 'vitest';
import { FAMILIAS_GALERIA } from './familiaNovo.ts';
import { desenharMiniatura } from './preaquecerGaleria.ts';
import { ehFamiliaMep, silhuetaMep } from '../miniaturaMep.ts';

describe('temp: custo das miniaturas', () => {
  it('lista as famílias mais caras', () => {
    const tempos: Array<[number, string, string]> = [];
    for (const f of FAMILIAS_GALERIA) {
      const t = performance.now();
      desenharMiniatura(f);
      tempos.push([performance.now() - t, f.id, f.nome]);
    }
    const total = tempos.reduce((a, [ms]) => a + ms, 0);
    console.log('total', Math.round(total), 'ms em', tempos.length, 'famílias');
    for (const [ms, id, nome] of tempos.sort((a, b) => b[0] - a[0]).slice(0, 25)) {
      const f = FAMILIAS_GALERIA.find((x) => x.id === id)!;
      const s = ehFamiliaMep(f) ? silhuetaMep(f, 120, 64) : null;
      console.log(Math.round(ms), 'ms', id, nome, 'tri=', s?.triangulos.length ?? '-');
    }
  }, 250_000);
});
