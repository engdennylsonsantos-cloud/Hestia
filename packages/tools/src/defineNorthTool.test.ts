import { describe, expect, it } from 'vitest';
import { createEmptyProject, ProjectStore } from '@hestia/model';
import { DefineNorthTool } from './annotationExtraTools.ts';
import { makeEnv } from './testEnv.ts';

function ptr(x: number, y: number, shift = false) {
  return { raw: { x, y }, shift, ctrl: false, alt: false };
}

function preparar() {
  const store = new ProjectStore(createEmptyProject());
  const { env, done } = makeEnv(store);
  const angulos: number[] = [];
  let cancelamentos = 0;
  env.definirNorteNaPlanta = (g) => angulos.push(g);
  env.cancelarDefinirNorte = () => { cancelamentos += 1; };
  return { store, env, done, angulos, cancelamentos: () => cancelamentos };
}

function anguloDe(origem: [number, number], direcao: [number, number], shift = false): number {
  const { env, angulos } = preparar();
  const tool = new DefineNorthTool(env);
  tool.click(ptr(origem[0], origem[1]));
  tool.click(ptr(direcao[0], direcao[1], shift));
  return angulos[0]!;
}

describe('ferramenta Definir norte na planta (ficha N3)', () => {
  it('0°: origem e direção no +y', () => {
    expect(anguloDe([0, 0], [0, 10])).toBeCloseTo(0, 9);
  });

  it('90°: direção no +x', () => {
    expect(anguloDe([0, 0], [10, 0])).toBeCloseTo(90, 9);
  });

  it('23,5°: direção medida a partir do +y, sentido horário', () => {
    const x = 10 * Math.tan((23.5 * Math.PI) / 180);
    expect(anguloDe([0, 0], [x, 10])).toBeCloseTo(23.5, 6);
  });

  it('ângulo negativo é normalizado para 0..360 (315°, não −45°)', () => {
    expect(anguloDe([0, 0], [-10, 10])).toBeCloseTo(315, 9);
  });

  it('Shift trava o ângulo em 1°', () => {
    const x = 10 * Math.tan((23.6 * Math.PI) / 180);
    expect(anguloDe([0, 0], [x, 10], true)).toBeCloseTo(24, 9);
  });

  it('mostra a linha elástica e o ângulo ao vivo', () => {
    const { env } = preparar();
    const tool = new DefineNorthTool(env);
    tool.click(ptr(0, 0));
    tool.move(ptr(0, 10));
    const kinds = tool.preview().map((i) => (i as { kind: string }).kind);
    const rotulo = tool.preview().find((i) => (i as { kind: string }).kind === 'label') as { text: string } | undefined;
    expect(kinds).toContain('line');
    expect(rotulo!.text).toBe('N 0°');
  });

  it('Esc não muda o projeto e reabre a Localização sem mudança', () => {
    const { store, env, cancelamentos } = preparar();
    const antes = JSON.stringify(store.project);
    const tool = new DefineNorthTool(env);
    tool.click(ptr(0, 0));
    tool.move(ptr(5, 5));
    tool.cancel();
    expect(JSON.stringify(store.project)).toBe(antes);
    expect(cancelamentos()).toBe(1);
  });

  it('entrada numérica do ângulo conclui a ferramenta', () => {
    const { env, angulos } = preparar();
    const tool = new DefineNorthTool(env);
    tool.click(ptr(0, 0));
    expect(tool.type('23,5')).toBe(true);
    expect(angulos[0]).toBeCloseTo(23.5, 6);
  });
});
