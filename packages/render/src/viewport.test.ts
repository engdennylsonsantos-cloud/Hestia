import { describe, expect, it } from 'vitest';
import { MIN_ZOOM, fitBox, worldToScreen, zoomAt, type Viewport } from './viewport.ts';

const view: Viewport = { cx: 0, cy: 0, zoom: 60, width: 1500, height: 900 };

describe('fitBox', () => {
  it('enquadra uma caixa de 15 km na tela', () => {
    const box = { minX: 0, minY: 0, maxX: 15000, maxY: 15000 };
    const v = fitBox(view, box);
    expect(v.zoom).toBeCloseTo(Math.min((1500 - 120) / 15000, (900 - 120) / 15000), 9);
    expect(v.zoom).toBeGreaterThan(MIN_ZOOM);
    for (const p of [{ x: 0, y: 0 }, { x: 15000, y: 0 }, { x: 0, y: 15000 }, { x: 15000, y: 15000 }]) {
      const s = worldToScreen(v, p);
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThanOrEqual(1500);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeLessThanOrEqual(900);
    }
  });
});

describe('zoomAt', () => {
  it('usa o mesmo limite mínimo do enquadramento', () => {
    expect(zoomAt(view, { x: 750, y: 450 }, 1e-9).zoom).toBe(MIN_ZOOM);
  });
});
