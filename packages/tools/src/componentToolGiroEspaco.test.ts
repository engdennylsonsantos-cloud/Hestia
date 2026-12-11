import { describe, expect, it } from 'vitest';
import { FAMILIA_ARMARIO, isComponent } from '@hestia/model';
import { makeEnv, P, tool } from './testEnv.ts';

function ctxComFamilia() {
  const ctx = makeEnv();
  ctx.store.exec({ type: 'upsertFamily', family: structuredClone(FAMILIA_ARMARIO) });
  ctx.options.componentFamilyId = FAMILIA_ARMARIO.id;
  ctx.options.componentTypeId = 'A80';
  return ctx;
}

const componentes = (ctx: ReturnType<typeof makeEnv>) =>
  Object.values(ctx.store.project.elements).filter(isComponent);

describe('ferramenta Componente: Espaço gira antes de confirmar', () => {
  it('cada toque em Espaço gira 90° em Z e o clique grava a rotação girada', () => {
    const ctx = ctxComFamilia();
    const t = tool('component', ctx.env);
    t.move(P(1, 2));
    t.space?.();
    t.click(P(1, 2));
    expect(componentes(ctx)[0]!.rotation).toBeCloseTo(Math.PI / 2, 9);
  });

  it('Espaço e R giram no mesmo sentido de 90° e podem ser combinados', () => {
    const ctx = ctxComFamilia();
    const t = tool('component', ctx.env);
    t.move(P(1, 2));
    t.space?.();
    t.key?.('r');
    t.click(P(1, 2));
    expect(componentes(ctx)[0]!.rotation).toBeCloseTo(Math.PI, 9);
  });
});
