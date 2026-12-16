import { describe, expect, it } from 'vitest';
import { createEmptyProject, type Component } from '@hestia/model';
import { idsDoArrasto } from './arrastoComponente3d.ts';

/*
 * Ficha M51 no 3D: o arrasto de um dispositivo elétrico leva a caixa e os outros dispositivos dela; o arrasto da caixa leva
 * os dispositivos. O clique continua sendo o líder do arrasto.
 */

function componente(id: string, extras: Partial<Component> = {}): Component {
  return {
    id,
    kind: 'component',
    familyId: 'fam_tomada_2p_t',
    typeId: null,
    levelId: 'lv_0',
    order: 1,
    x: 0,
    y: 0,
    z: 0,
    rotation: 0,
    mirrored: false,
    mark: id,
    ...extras,
  };
}

function projetoComCaixa() {
  const p = createEmptyProject('t');
  p.elements.cx = componente('cx', { familyId: 'fam_caixa_4x4' });
  p.elements.d1 = componente('d1', { caixaId: 'cx' });
  p.elements.d2 = componente('d2', { caixaId: 'cx' });
  p.elements.solto = componente('solto');
  return p;
}

describe('idsDoArrasto com ponto elétrico na caixa', () => {
  it('arrastar o dispositivo leva a caixa e o outro dispositivo da mesma caixa', () => {
    expect(idsDoArrasto(projetoComCaixa(), 'd1')).toEqual(['d1', 'cx', 'd2']);
  });

  it('arrastar a caixa leva os dispositivos dela', () => {
    expect(idsDoArrasto(projetoComCaixa(), 'cx')).toEqual(['cx', 'd1', 'd2']);
  });

  it('componente sem caixa continua sozinho', () => {
    expect(idsDoArrasto(projetoComCaixa(), 'solto')).toEqual(['solto']);
  });
});
