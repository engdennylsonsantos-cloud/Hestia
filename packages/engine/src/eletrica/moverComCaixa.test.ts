import { createEmptyProject, type Component, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { expandirMovimentoComCaixa } from './moverComCaixa.ts';

/*
 * Mover o ponto elétrico junto com a caixa (ficha M51). Os envolvidos são lidos de `Component.caixaId`: o dispositivo conhece a
 * caixa e a caixa conhece os dispositivos. A função é pura e só devolve os ids que devem andar juntos, o primeiro da entrada
 * continua líder do arrasto.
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

function caixa(id: string): Component {
  return componente(id, { familyId: 'fam_caixa_4x4' });
}

/** Projeto com a caixa cx, a tomada d1 nela e o interruptor d2 na mesma caixa. */
function projetoComCaixa(): Project {
  const p = createEmptyProject('t');
  p.elements.cx = caixa('cx');
  p.elements.d1 = componente('d1', { caixaId: 'cx' });
  p.elements.d2 = componente('d2', { caixaId: 'cx' });
  p.elements.solto = componente('solto');
  return p;
}

describe('expandirMovimentoComCaixa', () => {
  it('mover um dispositivo leva a caixa e os outros dispositivos dela, depois dos ids pedidos', () => {
    expect(expandirMovimentoComCaixa(projetoComCaixa(), ['d1'])).toEqual(['d1', 'cx', 'd2']);
  });

  it('mover a caixa leva todos os dispositivos dela', () => {
    expect(expandirMovimentoComCaixa(projetoComCaixa(), ['cx'])).toEqual(['cx', 'd1', 'd2']);
  });

  it('mover um dispositivo da caixa com ela já selecionada não repete ids', () => {
    expect(expandirMovimentoComCaixa(projetoComCaixa(), ['d2', 'cx'])).toEqual(['d2', 'cx', 'd1']);
  });

  it('componente sem caixa e id inexistente não levam ninguém', () => {
    expect(expandirMovimentoComCaixa(projetoComCaixa(), ['solto'])).toEqual(['solto']);
    expect(expandirMovimentoComCaixa(projetoComCaixa(), ['nao_existe'])).toEqual([]);
  });

  it('caixaId apontando para peça que não existe não arrasta o que faltou', () => {
    const p = createEmptyProject('t');
    p.elements.d1 = componente('d1', { caixaId: 'sumiu' });
    expect(expandirMovimentoComCaixa(p, ['d1'])).toEqual(['d1']);
  });

  it('a função é pura: não altera o projeto', () => {
    const p = projetoComCaixa();
    const antes = JSON.stringify(p);
    expandirMovimentoComCaixa(p, ['d1']);
    expect(JSON.stringify(p)).toBe(antes);
  });
});
