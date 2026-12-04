/**
 * Guarda-corpo manual num nível acima do térreo, sobre o Rust REAL (r16): o eixo, a malha 3D e a planta do próprio nível
 * usam a cota do nível; a planta do térreo não o mostra. Roda só em `npm run test:wasm`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeGuardaCorpo, type Project } from '@hestia/model';
import { ServicoGuardaCorpo, definirGerenciadorDoGuardaCorpo } from '../packages/engine/src/kernelGuardaCorpoServico.ts';
import { caminhoDoWasm } from '../packages/geom/src/kernel/caminhoWasm.ts';
import { GerenciadorKernelV2 } from '../packages/geom/src/kernel/v2/gerenciador.ts';

const caminho = caminhoDoWasm();
const bytes = existsSync(caminho) ? readFileSync(caminho) : null;
let ger: GerenciadorKernelV2 | null = null;

beforeAll(async () => {
  if (!bytes) return;
  try {
    ger = await GerenciadorKernelV2.dosBytes(bytes);
  } catch {
    ger = null;
  }
});

/** Guarda-corpo manual no topo (lv_1, elevação 3 m), com `cotaBase` relativa ao nível. */
function projetoNoNivelAlto(cotaBase = 0): Project {
  const s = new ProjectStore(createEmptyProject('Nível alto'));
  s.exec({
    type: 'addGuardaCorpo',
    guardaCorpo: makeGuardaCorpo({
      id: 'gc_alto',
      levelId: 'lv_1',
      typeId: 'gct_balaustres',
      cotaBase,
      hospedeiro: { tipo: 'manual', uso: 'varanda', caminho: [{ x: 0, y: 0, dz: 0 }, { x: 4, y: 0, dz: 0 }], fechado: false, ladoDeslocamento: 'esquerdo' },
    }),
  });
  return s.project;
}

describe('guarda-corpo num nível com elevação 3 m (Rust real)', () => {
  it.skipIf(!bytes)('eixo e malha 3D em Z = 3 e planta cortada só no nível dele', () => {
    expect(ger).not.toBeNull();
    definirGerenciadorDoGuardaCorpo(() => ger);
    const p = projetoNoNivelAlto();
    const srv = new ServicoGuardaCorpo(() => ger);

    const eixos = srv.eixos(p)!;
    expect(eixos).toHaveLength(1);
    for (const e of eixos) for (const trecho of e.trechos) for (const q of trecho) expect(q.z).toBeCloseTo(3, 6);

    const malhas = srv.malhas(p)!;
    expect(malhas).toHaveLength(1);
    const zs = malhas[0]!.partes.flatMap((parte) => parte.positions.filter((_, i) => i % 3 === 2));
    expect(zs.length).toBeGreaterThan(0);
    expect(Math.min(...zs)).toBeGreaterThanOrEqual(3 - 1e-6);
    expect(Math.max(...zs)).toBeGreaterThanOrEqual(3 + 1);

    const noNivel = srv.planta(p, 'lv_1', 3 + 1.2, 1)!;
    expect(noNivel.length).toBeGreaterThan(0);
    expect(noNivel.every((l) => l.guardaId === 'gc_alto')).toBe(true);
    expect(noNivel.some((l) => l.papel < 255)).toBe(true);

    const noTerreo = srv.planta(p, 'lv_0', 0 + 1.2, 1)!;
    expect(noTerreo).toHaveLength(0);
    srv.encerrar();
  });
});
