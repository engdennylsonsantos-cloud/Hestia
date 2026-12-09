import { createEmptyProject, makeRoom, makeWall, ProjectStore, type Kit } from '@hestia/model';
import type { Vec2 } from '@hestia/geom';
import { describe, expect, it } from 'vitest';
import { planejarKit, retangulosDoKit } from './kits.ts';

/*
 * Prévia ao vivo do kit (ficha M45): retângulos dos itens planejados, no mundo, girados pela pose. O kit de teste é local e não tem
 * ponto elétrico; o ambiente é o retângulo 2000 x 2400 dos testes do planejamento.
 */

const KIT: Kit = {
  id: 'kit_previa_teste', nome: 'Banheiro de teste', ambiente: 'banho', larguraMinMm: 1500, profundidadeMinMm: 1800,
  itens: [
    { familiaId: 'fam_vaso_sanitario', ancora: 'parede_fundo', deslocamentoMm: [700, 0], rotacaoRelativa: 0 },
    { familiaId: 'fam_lavatorio', ancora: 'parede_lateral', deslocamentoMm: [500, 0], rotacaoRelativa: 0 },
    { familiaId: 'fam_chuveiro_misturador', ancora: 'canto', deslocamentoMm: [450, 0], rotacaoRelativa: 0 },
  ],
};

const ring = (pts: Array<[number, number]>): Vec2[] => pts.map(([x, y]) => ({ x, y }));

function ambiente(pts: Vec2[], ponto: Vec2): ProjectStore {
  const s = new ProjectStore(createEmptyProject('kits-previa'));
  pts.forEach((a, i) => s.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b: pts[(i + 1) % pts.length]!, locationLine: 'finishInterior' }) }));
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'r', levelId: 'lv_0', name: 'Banho', number: '1', point: ponto }) });
  return s;
}

const retangulo = (w: number, h: number): ProjectStore => ambiente(ring([[0, 0], [0, h], [w, h], [w, 0]]), { x: w / 2, y: h / 2 });

describe('retangulosDoKit', () => {
  it('devolve um retângulo de quatro cantos por item planejado', () => {
    const s = retangulo(2, 2.4);
    const plano = planejarKit(s.project, KIT, 'r');
    const rets = retangulosDoKit(s.project, plano);
    expect(rets.map((r) => r.indice)).toEqual(plano.itens.map((i) => i.indice));
    for (const r of rets) {
      expect(r.anel).toHaveLength(4);
      for (const canto of r.anel) expect(Number.isFinite(canto.x) && Number.isFinite(canto.y)).toBe(true);
    }
  });

  it('o retângulo do vaso fica a 20 mm da parede de referência, como o item planejado', () => {
    const s = retangulo(2, 2.4);
    const rets = retangulosDoKit(s.project, planejarKit(s.project, KIT, 'r'));
    const vaso = rets[0]!.anel;
    const xs = vaso.map((p) => p.x);
    const ys = vaso.map((p) => p.y);
    const distancias = [Math.min(...xs), 2 - Math.max(...xs), Math.min(...ys), 2.4 - Math.max(...ys)];
    expect(distancias.some((d) => Math.abs(d - 0.02) < 1e-6)).toBe(true);
  });

  it('girar o kit gira os retângulos da prévia', () => {
    const s = retangulo(3, 3);
    const a = retangulosDoKit(s.project, planejarKit(s.project, KIT, 'r'));
    const b = retangulosDoKit(s.project, planejarKit(s.project, KIT, 'r', { giros: 1 }));
    expect(b).toHaveLength(a.length);
    expect(b[0]!.anel).not.toEqual(a[0]!.anel);
  });

  it('é puro: calcular os retângulos não muda o projeto', () => {
    const s = retangulo(2, 2.4);
    const antes = s.project;
    retangulosDoKit(s.project, planejarKit(s.project, KIT, 'r'));
    expect(s.project).toBe(antes);
  });
});
