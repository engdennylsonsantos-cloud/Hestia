import { describe, it } from 'vitest';
import { aplicarKit, corposDoNivel, planejarKit, retangulosDoKit } from '@hestia/engine';
import { createEmptyProject, KITS, makeRoom, makeWall, ProjectStore } from '@hestia/model';

describe('perfil kit', () => {
  it('aplicar kit', () => {
    const store = new ProjectStore(createEmptyProject('perfil-kit'));
    const pts = [{ x: 0, y: 0 }, { x: 0, y: 2.4 }, { x: 2.4, y: 2.4 }, { x: 2.4, y: 0 }];
    pts.forEach((a, i) => store.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b: pts[(i + 1) % 4]!, locationLine: 'finishInterior' }) }));
    store.exec({ type: 'addRoom', room: makeRoom({ id: 'r', levelId: 'lv_0', name: 'Banho', number: '1', point: { x: 1.2, y: 1.2 } }) });
    const kit = KITS.find((k) => k.id === 'kit_banho_social')!;
    for (let i = 0; i < 3; i++) {
      const s = new ProjectStore(store.project);
      const t0 = performance.now();
      const plano = planejarKit(s.project, kit, 'r');
      const t1 = performance.now();
      retangulosDoKit(s.project, plano);
      const t2 = performance.now();
      const r = aplicarKit(s, kit, 'r');
      const t3 = performance.now();
      const corpos = corposDoNivel(s.project, 'lv_0');
      const t4 = performance.now();
      console.log(`kit[${i}] planejar ${(t1 - t0).toFixed(1)} previa ${(t2 - t1).toFixed(1)} aplicar ${(t3 - t2).toFixed(1)} corpos ${(t4 - t3).toFixed(1)} n=${r.criados.length}/${corpos.length}`);
    }
  }, 120000);
});
