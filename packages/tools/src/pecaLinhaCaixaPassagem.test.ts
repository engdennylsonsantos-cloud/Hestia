import { diagnosticarRede, trechoDeTubo } from '@hestia/engine';
import { familiaDaBiblioteca, isComponent, type Component } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { aplicarRemoverPecaEmLinha, planejarPecaEmLinha, podeRemoverPecaEmLinha } from './pecaLinhaPlano.ts';
import { aplicarPlanoTrecho } from './tuboPegadoresPlano.ts';
import { makeEnv } from './testEnv.ts';

/*
 * Ficha M55: inserir `fam_caixa_passagem` em eletroduto (rígido ou corrugado) via M15, sem erros de rede,
 * com desfazer em 1 passo e remoção fundindo os dois trechos novamente.
 */

const RIGIDO = 'fam_krona_eletrica_tubo_corte';
const CORRUGADO = 'fam_tigre_tigreflex_amarelo';
const CAIXA = 'fam_caixa_passagem';
const CRITICOS = new Set(['conexao_afastada', 'incompativel', 'ligacao_incompativel', 'conexoes_coladas', 'conexao_invalida']);

function cenaConduit(familiaTuboId: string) {
  const ctx = makeEnv();
  const fTubo = familiaDaBiblioteca(familiaTuboId)!;
  const fCaixa = familiaDaBiblioteca(CAIXA)!;
  ctx.store.exec({ type: 'upsertFamily', family: structuredClone(fTubo) });
  ctx.store.exec({ type: 'upsertFamily', family: structuredClone(fCaixa) });
  const tubo = trechoDeTubo([0, 1, 2.5], [2.6, 1, 2.5], fTubo, 20, { id: 'el_1', levelId: 'lv_0' })!;
  ctx.store.exec({ type: 'addComponent', component: tubo });
  return ctx;
}

describe('M55: caixa de passagem em linha no eletroduto (M15)', () => {
  it('insere fam_caixa_passagem em eletroduto rígido, conecta nas duas faces opostas, remove e desfaz em 1 Ctrl+Z', () => {
    const ctx = cenaConduit(RIGIDO);
    const snapAntes = JSON.stringify(ctx.store.project);
    const plano = planejarPecaEmLinha(ctx.store.project, 'el_1', CAIXA, { at: { x: 1.3, y: 1 } });
    expect(plano.bloqueado).toBeUndefined();

    const res = aplicarPlanoTrecho(ctx.env, plano, 'Inserir caixa de passagem');
    expect(res, res.ok ? '' : res.motivo).toMatchObject({ ok: true });

    const comps = Object.values(ctx.store.project.elements).filter(isComponent);
    const caixas = comps.filter((c) => c.familyId === CAIXA);
    const tubos = comps.filter((c) => c.familyId === RIGIDO);
    expect(caixas).toHaveLength(1);
    expect(tubos).toHaveLength(2);
    const cx = caixas[0]!;
    expect(Object.keys(cx.ligacoes ?? {})).toHaveLength(2);

    const erros = diagnosticarRede(ctx.store.project).filter((d) => CRITICOS.has(d.codigo));
    expect(erros).toEqual([]);

    expect(podeRemoverPecaEmLinha(ctx.store.project, cx.id)).toBe(true);
    const rem = aplicarRemoverPecaEmLinha(ctx.env, cx.id);
    expect(rem.ok).toBe(true);
    const compsPosRem = Object.values(ctx.store.project.elements).filter(isComponent);
    expect(compsPosRem.filter((c) => c.familyId === CAIXA)).toHaveLength(0);
    expect(compsPosRem.filter((c) => c.familyId === RIGIDO)).toHaveLength(1);

    ctx.store.undo(); // remove
    ctx.store.undo(); // insere
    expect(JSON.stringify(ctx.store.project)).toBe(snapAntes);
  });

  it('também permite inserir fam_caixa_passagem em eletroduto corrugado mantendo rede limpa e 1 Ctrl+Z', () => {
    const ctx = cenaConduit(CORRUGADO);
    const snapAntes = JSON.stringify(ctx.store.project);
    const plano = planejarPecaEmLinha(ctx.store.project, 'el_1', CAIXA, { s: 1.3 });
    expect(plano.bloqueado).toBeUndefined();

    const res = aplicarPlanoTrecho(ctx.env, plano, 'Inserir caixa de passagem');
    expect(res, res.ok ? '' : res.motivo).toMatchObject({ ok: true });

    const caixas = Object.values(ctx.store.project.elements).filter((e): e is Component => isComponent(e) && e.familyId === CAIXA);
    const tubos = Object.values(ctx.store.project.elements).filter((e): e is Component => isComponent(e) && e.familyId === CORRUGADO);
    expect(caixas).toHaveLength(1);
    expect(tubos).toHaveLength(2);
    expect(diagnosticarRede(ctx.store.project).filter((d) => CRITICOS.has(d.codigo))).toEqual([]);

    ctx.store.undo();
    expect(JSON.stringify(ctx.store.project)).toBe(snapAntes);
  });
});
