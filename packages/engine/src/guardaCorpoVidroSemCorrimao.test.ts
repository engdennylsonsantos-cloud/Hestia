import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { GerenciadorKernelV2 } from '@hestia/geom';
import { ProjectStore, createEmptyProject, definirCorrimaoDoVidro, makeGuardaCorpo, type HospedeiroManual, type Project, type TipoGuardaCorpo } from '@hestia/model';
import { ServicoGuardaCorpo } from './kernelGuardaCorpoServico.ts';

const wasm = readFileSync(new URL('../../geom/assets/geom_wasm.wasm', import.meta.url));
let srv: ServicoGuardaCorpo;
let ger: GerenciadorKernelV2 | null = null;

beforeAll(async () => {
  ger = await GerenciadorKernelV2.dosBytes(wasm);
  srv = new ServicoGuardaCorpo(() => ger);
});

const caminho = (): HospedeiroManual['caminho'] => [
  { x: 0, y: 0, dz: 0 },
  { x: 4, y: 0, dz: 0 },
];

function projeto(tipoId: string, extra?: (tipo: TipoGuardaCorpo) => void): Project {
  const s = new ProjectStore(createEmptyProject());
  const tipo = structuredClone(s.project.tiposGuardaCorpo[tipoId]!);
  extra?.(tipo);
  if (extra) s.exec({ type: 'upsertTipoGuardaCorpo', tipo });
  s.exec({
    type: 'addGuardaCorpo',
    guardaCorpo: makeGuardaCorpo({
      id: 'gc',
      levelId: 'lv_0',
      typeId: tipoId,
      cotaBase: 0,
      hospedeiro: { tipo: 'manual', uso: 'varanda', caminho: caminho(), fechado: false, ladoDeslocamento: 'centro' },
    }),
  });
  return s.project;
}

const zMinMax = (positions: number[]): [number, number] => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 2; i < positions.length; i += 3) {
    lo = Math.min(lo, positions[i]!);
    hi = Math.max(hi, positions[i]!);
  }
  return [lo, hi];
};

describe('guarda-corpo de vidro sem corrimão: perfil U', () => {
  it('a malha não tem corrimão e tem painéis de vidro da biblioteca e o perfil de base em U', () => {
    const p = projeto('gct_vidro_perfil_u');
    const malhas = srv.malhas(p, 1);
    expect(malhas).not.toBeNull();
    const m = malhas!.find((x) => x.guardaId === 'gc')!;
    expect(m.partes.some((x) => x.papel === 'corrimao')).toBe(false);
    const trilho = m.partes.find((x) => x.papel === 'trilho')!;
    const painel = m.partes.find((x) => x.papel === 'painel')!;
    expect(trilho.materialId).toBe('mat_aluminio');
    expect(trilho.pecas).toBe(1);
    expect(painel.materialId).toBe('mat_vidro');
    expect(painel.pecas).toBe(4); // 4 m em painéis de até 1,2 m, com 2 cm de folga e extremidades livres
    const [tz0, tz1] = zMinMax(trilho.positions);
    const [pz0, pz1] = zMinMax(painel.positions);
    expect(tz0).toBeCloseTo(0, 5);
    expect(tz1).toBeCloseTo(0.05, 5);
    expect(pz0).toBeCloseTo(0.05, 5);
    expect(pz1).toBeCloseTo(1.1, 5);
  });

  it('quantidades: sem metros de corrimão; quatro painéis de vidro e um trilho de base', () => {
    const p = projeto('gct_vidro_perfil_u');
    const q = srv.quantidades(p)!.find((x) => x.guardaId === 'gc')!;
    expect(q.porPapel.some((x) => x.papel === 'corrimao')).toBe(false);
    expect(q.paineis).toBe(4);
    expect(q.areaPaineis).toBeCloseTo(4.095, 4);
    expect(q.porPapel.find((x) => x.papel === 'trilho')?.pecas).toBe(1);
  });

  it('planta: contorna os quatro painéis com folga entre eles e o perfil de base, sem corrimão', () => {
    const p = projeto('gct_vidro_perfil_u');
    const linhas = srv.planta(p, 'lv_0', 0.5, 1)!;
    const meus = linhas.filter((l) => l.guardaId === 'gc');
    const paineis = meus.filter((l) => l.papel === 5);
    expect(paineis).toHaveLength(4);
    expect(meus.filter((l) => l.papel === 3)).toHaveLength(0);
    expect(meus.filter((l) => l.papel === 2)).toHaveLength(1);
    const faixas = paineis
      .map((l) => [Math.min(...l.pontos.map((q) => q.x)), Math.max(...l.pontos.map((q) => q.x))] as const)
      .sort((a, b) => a[0] - b[0]);
    for (let i = 0; i + 1 < faixas.length; i++) expect(faixas[i + 1]![0] - faixas[i]![1]).toBeCloseTo(0.02, 5);
  });

  it('corte e elevação: mostram os painéis e o perfil de base, sem corrimão', () => {
    const p = projeto('gct_vidro_perfil_u');
    // Elevação: plano ao longo do caminho, olhando para +y.
    const elev = srv.corte(p, null, 0, -1, 1, 0, 2)!;
    const elevMeus = elev.linhas.filter((l) => l.guardaId === 'gc');
    expect(elevMeus.filter((l) => l.papel === 5)).toHaveLength(4);
    expect(elevMeus.filter((l) => l.papel === 2)).toHaveLength(1);
    expect(elevMeus.filter((l) => l.papel === 3)).toHaveLength(0);
    // Corte transversal no meio de um painel (x = 2,5): painel e perfil saem cortados.
    const corte = srv.corte(p, null, 2.5, -1, 0, 1, 2)!;
    const corteMeus = corte.linhas.filter((l) => l.guardaId === 'gc');
    expect(corteMeus.some((l) => l.papel === 5 && l.estilo === 0)).toBe(true);
    expect(corteMeus.some((l) => l.papel === 2 && l.estilo === 0)).toBe(true);
    expect(corteMeus.some((l) => l.papel === 3)).toBe(false);
  });
});

describe('guarda-corpo de vidro sem corrimão: pinças laterais', () => {
  it('sem corrimão nem perfil de base: malha e planta com vidro da biblioteca e montantes de fixação', () => {
    const p = projeto('gct_vidro_pincas');
    const m = srv.malhas(p, 1)!.find((x) => x.guardaId === 'gc')!;
    expect(m.partes.some((x) => x.papel === 'corrimao')).toBe(false);
    expect(m.partes.some((x) => x.papel === 'trilho')).toBe(false);
    expect(m.partes.find((x) => x.papel === 'painel')?.materialId).toBe('mat_vidro');
    expect(m.partes.find((x) => x.papel === 'poste')?.materialId).toBe('mat_aco');
    expect(m.partes.find((x) => x.papel === 'poste')?.pecas).toBe(5);
    const linhas = srv.planta(p, 'lv_0', 0.5, 1)!.filter((l) => l.guardaId === 'gc');
    expect(linhas.filter((l) => l.papel === 5)).toHaveLength(4);
    expect(linhas.filter((l) => l.papel === 0)).toHaveLength(5);
    expect(linhas.filter((l) => l.papel === 3)).toHaveLength(0);
  });
});

describe('corrimão: nenhum no vidro existente', () => {
  it('o tipo vidro existente com corrimão nenhum desenha só os painéis de vidro', () => {
    const p = projeto('gct_vidro', (tipo) => {
      const sem = definirCorrimaoDoVidro(tipo, 'nenhum');
      Object.assign(tipo, sem);
    });
    const m = srv.malhas(p, 1)!.find((x) => x.guardaId === 'gc')!;
    expect(m.partes.some((x) => x.papel === 'corrimao')).toBe(false);
    expect(m.partes.find((x) => x.papel === 'painel')?.materialId).toBe('mat_vidro');
    const linhas = srv.planta(p, 'lv_0', 0.5, 1)!.filter((l) => l.guardaId === 'gc');
    expect(linhas.some((l) => l.papel === 3)).toBe(false);
    expect(linhas.some((l) => l.papel === 5)).toBe(true);
  });
});
