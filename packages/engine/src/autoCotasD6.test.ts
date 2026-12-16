import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeWall, type Dimension, type Project, type Vec2 } from '@hestia/model';
import { cotasAutomaticas } from './autoCotas.ts';

/** D-6: lados sem aberturas não repetem a mesma cadeia em camadas diferentes. */
function parede(s: ProjectStore, id: string, a: Vec2, b: Vec2): void {
  s.exec({
    type: 'addWall',
    wall: makeWall({ id, typeId: 'wt_alv14', levelId: 'lv_0', a, b, flipped: true, joinStart: { kind: 'butt', flip: false }, joinEnd: { kind: 'butt', flip: false } }),
  });
}

function sala(largura = 6, profundidade = 4): Project {
  const s = new ProjectStore(createEmptyProject());
  parede(s, 's', { x: 0, y: 0 }, { x: largura, y: 0 });
  parede(s, 'l', { x: largura, y: 0 }, { x: largura, y: profundidade });
  parede(s, 'n', { x: largura, y: profundidade }, { x: 0, y: profundidade });
  parede(s, 'o', { x: 0, y: profundidade }, { x: 0, y: 0 });
  return s.project;
}

const comp = (d: Dimension): number => Math.round(Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) * 1000) / 1000;

describe('D-6: deduplicação das cadeias automáticas', () => {
  it('sem aberturas, as camadas paredes/contorno/total viram uma cadeia só quando as coordenadas coincidem (eixo)', () => {
    const cotas = cotasAutomaticas(sala(3.9, 4), 'lv_0', { lados: 'sul', espessura: 'eixo' });
    expect(cotas.map(comp)).toEqual([3.9]);
  });

  it('sem aberturas no lado, o padrão (vão livre) gera só as duas cadeias distintas do lado', () => {
    const cotas = cotasAutomaticas(sala(), 'lv_0', { lados: 'sul' });
    expect(cotas.map(comp).sort((a, b) => a - b)).toEqual([5.816, 6.184]);
    const assinaturas = new Set(cotas.map((d) => `${d.a.x.toFixed(3)}:${d.b.x.toFixed(3)}`));
    expect(assinaturas.size).toBe(cotas.length);
  });

  it('a deduplicação vale para cada lado sem abertura de uma planta com divisória interna', () => {
    const s = new ProjectStore(sala());
    parede(s, 'div', { x: 3, y: 0 }, { x: 3, y: 4 });
    const cotas = cotasAutomaticas(s.project, 'lv_0');
    for (const lado of ['sul', 'norte', 'oeste', 'leste']) {
      const doLado = cotas.filter((d) => d.id.startsWith(`auto-lv_0-${lado}-`));
      const sequencias = new Set<string>();
      const porCamada = new Map<string, string[]>();
      for (const d of doLado) {
        const camada = d.id.split('-')[3]!;
        porCamada.set(camada, [...(porCamada.get(camada) ?? []), `${comp(d)}`]);
      }
      for (const seq of porCamada.values()) {
        const chave = [...seq].sort().join('/');
        expect(sequencias.has(chave)).toBe(false);
        sequencias.add(chave);
      }
    }
  });
});
