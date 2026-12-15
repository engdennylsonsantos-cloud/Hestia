import { describe, expect, it } from 'vitest';
import { createEmptyProject } from '@hestia/model';
import { cameraInicial } from '../camera/orbit.ts';
import { montarCenaDoProjeto, terrenoDaCena } from './cenaHost.ts';

describe('terrenoDaCena (supressão do plano sintético sobre terreno com malha)', () => {
  it('retorna undefined quando não há terreno visível com geometria', () => {
    expect(terrenoDaCena([])).toBeUndefined();
    expect(
      terrenoDaCena([
        { id: 'TER-01', kind: 'terrain', visible: false, mesh: { vertexCount: 3, indexCount: 3, positions: [], indices: [], groups: [], hash: 'h' } },
        { id: 'TER-02', kind: 'terrain', visible: true, mesh: null },
        { id: 'TER-03', kind: 'terrain', visible: true, mesh: { vertexCount: 0, indexCount: 0, positions: [], indices: [], groups: [], hash: 'h2' } },
        { id: 'PIS-01', kind: 'pool', visible: true, mesh: { vertexCount: 3, indexCount: 3, positions: [], indices: [], groups: [], hash: 'h3' } },
      ]),
    ).toBeUndefined();
  });

  it('retorna o id do primeiro terreno visível com triângulos', () => {
    expect(
      terrenoDaCena([
        { id: 'TER-OCULTO', kind: 'terrain', visible: false, mesh: { vertexCount: 3, indexCount: 3, positions: [], indices: [], groups: [], hash: 'h0' } },
        { id: 'TER-REAL', kind: 'terrain', visible: true, mesh: { vertexCount: 4, indexCount: 6, positions: [], indices: [], groups: [], hash: 'h1' } },
      ]),
    ).toBe('TER-REAL');
  });

  it('montarCenaDoProjeto mantém terrain.entityId ausente em projeto vazio', () => {
    const cena = montarCenaDoProjeto(createEmptyProject(), {
      camera: cameraInicial(null),
      revision: 1,
      projectId: 'prj-vazio',
    });
    expect(cena.terrain?.entityId).toBeUndefined();
    expect(cena.terrain?.planeFallback?.color).toBe('#9d9c96');
  });
});
