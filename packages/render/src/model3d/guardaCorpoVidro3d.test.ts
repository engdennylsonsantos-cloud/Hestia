import { describe, expect, it } from 'vitest';
import { buildGuardaCorpoSolids } from './guardaCorpo3d.ts';

describe('guarda-corpo de vidro sem corrimão na vista 3D', () => {
  it('vidro e perfil de base viram lotes da categoria railing com os materiais do projeto', () => {
    const tri = [0, 0, 0, 1, 0, 0, 0, 1, 0];
    const lotes = buildGuardaCorpoSolids([
      {
        guardaId: 'gc',
        partes: [
          { papel: 'painel', materialId: 'mat_vidro', positions: tri, indices: [0, 1, 2], pecas: 4 },
          { papel: 'trilho', materialId: 'mat_aluminio', positions: tri, indices: [0, 1, 2], pecas: 1 },
        ],
      },
    ]);
    expect(lotes.map((l) => l.materialId).sort()).toEqual(['mat_aluminio', 'mat_vidro']);
    expect(lotes.every((l) => l.category === 'railing')).toBe(true);
    const vidro = lotes.find((l) => l.materialId === 'mat_vidro')!;
    expect(vidro.positions).toHaveLength(9);
    expect(vidro.normals).toHaveLength(9);
    expect(vidro.ids).toEqual([{ id: 'gc', start: 0, count: 3 }]);
  });
});
