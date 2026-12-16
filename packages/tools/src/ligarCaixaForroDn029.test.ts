import { describe, expect, it } from 'vitest';
import { diagnosticarRede } from '@hestia/engine';
import { familiaDaBiblioteca, isComponent, type Component } from '@hestia/model';
import { planejarLigacao } from './ligarRota.ts';
import { ligacoesAbertas } from './tuboApoio.ts';
import { aplicarPlanoTrecho } from './tuboPegadoresPlano.ts';
import { makeEnv } from './testEnv.ts';

/*
 * Integração 0.2.9 (e-quadro): quadro e caixa de luz no DN 20 padrão, com a porta medida pelo `De` do tipo (boca de 25 mm).
 * O DN nominal da porta é o da instância, então a ligação não pode ser bloqueada por "DN diferente" nem exigir redução à toa.
 */

const QUADRO = 'fam_quadro_distribuicao_eletrico';
const CAIXA_4X2 = 'fam_caixa_4x2';
const CAIXA_OCTOGONAL = 'fam_caixa_octogonal';

type Ctx = ReturnType<typeof makeEnv>;

function colocar(ctx: Ctx, familyId: string, id: string, x: number, y: number, z: number): void {
  const fam = familiaDaBiblioteca(familyId);
  if (!fam) throw new Error(`família ausente: ${familyId}`);
  if (!ctx.store.project.componentFamilies?.[familyId]) ctx.store.exec({ type: 'upsertFamily', family: structuredClone(fam) });
  ctx.store.exec({
    type: 'addComponent',
    component: {
      id,
      kind: 'component',
      familyId,
      typeId: fam.tipoPadrao ?? fam.tipos[0]?.id ?? null,
      levelId: 'lv_0',
      x,
      y,
      z,
      rotation: 0,
      mirrored: false,
      values: {},
      mark: id,
    } as unknown as Component,
  });
}

const problemas = (ctx: Ctx): string[] =>
  diagnosticarRede(ctx.store.project)
    .filter((d) => ['conexao_afastada', 'incompativel', 'conexao_invalida', 'conexoes_coladas', 'ligacao_incompativel'].includes(d.codigo))
    .map((d) => `${d.codigo}:${d.motivo ?? ''}`);

function liga(ctx: Ctx, portaQuadro: string, caixaId: string, portaCaixa: string): void {
  const p = ctx.store.project;
  const abertas = ligacoesAbertas(p);
  const orig = abertas.find((l) => l.componentId === 'qd' && l.lig.id === portaQuadro)!;
  const dest = abertas.find((l) => l.componentId === caixaId && l.lig.id === portaCaixa)!;
  const alts = planejarLigacao(p, orig, { tipo: 'porta', alvo: dest });
  expect(alts[0]!.bloqueado, JSON.stringify(alts[0])).toBeUndefined();
  const res = aplicarPlanoTrecho(ctx.env, alts[0]!, 'Ligar quadro à caixa');
  expect(res.ok, JSON.stringify(res)).toBe(true);
  expect(problemas(ctx)).toEqual([]);
}

describe('quadro → caixa de luz no DN 20 padrão (porta com boca de 25 mm)', () => {
  it('liga o quadro à caixa 4×2 sem bloqueio e sem redução', () => {
    const ctx = makeEnv();
    colocar(ctx, QUADRO, 'qd', 0, 0, 1.5);
    colocar(ctx, CAIXA_4X2, 'cx', 2, 0, 0.3);
    liga(ctx, 'c', 'cx', 'a');
    const reducoes = Object.values(ctx.store.project.elements).filter(
      (e): e is Component => isComponent(e) && e.familyId === 'fam_eletroduto_reducao',
    );
    expect(reducoes).toEqual([]);
  });

  it('liga o quadro à caixa octogonal do forro sem bloqueio e sem redução', () => {
    const ctx = makeEnv();
    colocar(ctx, QUADRO, 'qd', 0, 0, 1.5);
    colocar(ctx, CAIXA_OCTOGONAL, 'cx', 2, 0, 2.9);
    liga(ctx, 'a', 'cx', 'd');
    const reducoes = Object.values(ctx.store.project.elements).filter(
      (e): e is Component => isComponent(e) && e.familyId === 'fam_eletroduto_reducao',
    );
    expect(reducoes).toEqual([]);
  });
});
