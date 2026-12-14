import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GerenciadorKernelV2 } from '@hestia/geom';
import { ProjectStore, createEmptyProject, makeGuardaCorpo } from '@hestia/model';
import { ServicoGuardaCorpo } from './kernelGuardaCorpoServico.ts';

/**
 * Regressão da diagonal espúria na planta: o vidro do guarda-corpo num caminho em L tem só os trechos retos do
 * caminho. Antes, o contorno de planta ligava as duas pontas do vão por uma corda (retângulo fino na diagonal),
 * que aparecia como um risco de canto a canto sobre a laje.
 */
describe('guarda-corpo: painel de vidro em caminho em L na planta', () => {
  it('contorna cada trecho do caminho, sem a corda diagonal entre as pontas', async () => {
    const bytes = readFileSync(new URL('../../geom/assets/geom_wasm.wasm', import.meta.url));
    const ger = await GerenciadorKernelV2.dosBytes(bytes);
    const srv = new ServicoGuardaCorpo(() => ger);
    const s = new ProjectStore(createEmptyProject());
    s.exec({
      type: 'addGuardaCorpo',
      guardaCorpo: makeGuardaCorpo({
        id: 'gc',
        levelId: 'lv_0',
        typeId: 'gct_vidro',
        cotaBase: 0,
        hospedeiro: {
          tipo: 'manual',
          uso: 'varanda',
          caminho: [{ x: 0, y: 0, dz: 0 }, { x: 4, y: 0, dz: 0 }, { x: 4, y: 3, dz: 0 }],
          fechado: false,
          ladoDeslocamento: 'centro',
        },
      }),
    });
    const linhas = srv.planta(s.project, 'lv_0', 1.2, 1);
    expect(linhas).not.toBeNull();
    const paineis = linhas!.filter((l) => l.guardaId === 'gc' && l.papel === 5);
    expect(paineis).toHaveLength(2);
    for (const l of paineis) {
      const pts = l.pontos;
      expect(pts[0]).toEqual(pts[pts.length - 1]);
      for (let i = 0; i + 1 < pts.length; i++) {
        const d = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y);
        expect(d).toBeLessThan(4.05);
      }
    }
  });
});
