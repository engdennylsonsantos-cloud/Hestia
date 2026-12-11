import { describe, expect, it } from 'vitest';
import { createEmptyProject, familiaDaBiblioteca, type Component, type Project } from '@hestia/model';
import { LIGHT } from '@hestia/render';
import { previaDoComponenteEmPlanta } from './previaInsercaoBloco.ts';

function projetoComVaso(): Project {
  const base = createEmptyProject();
  const familia = familiaDaBiblioteca('fam_vaso_sanitario');
  if (!familia) throw new Error('família do vaso deveria existir na biblioteca');
  return { ...base, componentFamilies: { ...(base.componentFamilies ?? {}), [familia.id]: familia } };
}

describe('prévia da inserção ao vivo com o desenho real da família', () => {
  it('usa o símbolo de planta do vaso (bojo e caixa) e não só o retângulo da pegada', () => {
    const p = projetoComVaso();
    const c: Component = {
      id: 'previa',
      kind: 'component',
      familyId: 'fam_vaso_sanitario',
      typeId: null,
      levelId: p.levels[0]!.id,
      x: 2,
      y: 1,
      z: 0,
      rotation: 0,
      mirrored: false,
      mark: '',
      order: 0,
    };
    const previa = previaDoComponenteEmPlanta(p, c, LIGHT);
    expect(previa.length).toBeGreaterThanOrEqual(4);
    // O contorno da bacia tem o bojo em arco (muitos pontos) e detalhes internos; um retângulo teria 4.
    expect(previa.filter((i) => i.kind === 'polygon').length).toBeGreaterThanOrEqual(2);
    expect(previa.some((i) => i.kind === 'polygon' && i.ring.length > 4)).toBe(true);
  });

  it('acompanha a rotação da peça', () => {
    const p = projetoComVaso();
    const base: Component = {
      id: 'previa',
      kind: 'component',
      familyId: 'fam_vaso_sanitario',
      typeId: null,
      levelId: p.levels[0]!.id,
      x: 0,
      y: 0,
      z: 0,
      rotation: 0,
      mirrored: false,
      mark: '',
      order: 0,
    };
    const reta = previaDoComponenteEmPlanta(p, base, LIGHT);
    const girada = previaDoComponenteEmPlanta(p, { ...base, rotation: Math.PI / 2 }, LIGHT);
    const chave = (itens: ReturnType<typeof previaDoComponenteEmPlanta>): string =>
      itens
        .map((i) => (i.kind === 'polygon' ? `p:${i.ring.map((q) => `${q.x.toFixed(3)},${q.y.toFixed(3)}`).join(';')}` : i.kind === 'line' ? `l:${i.a.x.toFixed(3)},${i.a.y.toFixed(3)},${i.b.x.toFixed(3)},${i.b.y.toFixed(3)}` : i.kind))
        .join('|');
    expect(chave(girada)).not.toBe(chave(reta));
  });
});
