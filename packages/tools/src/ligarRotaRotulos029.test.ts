import { beforeEach, describe, expect, it } from 'vitest';
import { planejarLigacao, rotuloDePortaAPorta } from './ligarRota.ts';
import { ligacoesAbertas } from './tuboApoio.ts';
import { FAMILIA_ELETRODUTO, opcoesEletroduto } from './eletrodutoTool.ts';
import { clickAt, makeEnv, tool } from './testEnv.ts';

/*
 * Vistoria elétrica 11/12 (A6): as quatro opções do Ligar saíam todas "(Direto)". O rótulo passa a dizer o caminho de cada
 * alternativa (Direto, Pelo forro, Pela parede, Pelo piso), com sufixo quando dois caminhos recebem o mesmo nome.
 */

const pts = (...z: number[]): Array<{ xyz: [number, number, number]; alvo: null }> =>
  z.map((v, i) => ({ xyz: [i, 0, v] as [number, number, number], alvo: null }));

describe('rótulo do caminho porta a porta (A6)', () => {
  it('sem trecho intermediário é Direto; acima das duas portas, Pelo forro; abaixo, Pelo piso; no mesmo nível, Pela parede', () => {
    expect(rotuloDePortaAPorta(pts(1, 1), 1, 1)).toBe('Direto');
    expect(rotuloDePortaAPorta(pts(1, 1.6, 1), 1, 1)).toBe('Pelo forro');
    expect(rotuloDePortaAPorta(pts(1, 0.4, 1), 1, 1)).toBe('Pelo piso');
    expect(rotuloDePortaAPorta(pts(1, 1, 1), 1, 1)).toBe('Pela parede');
  });

  it('o rótulo segue o idioma da interface', () => {
    expect(rotuloDePortaAPorta(pts(1, 1), 1, 1, 'en')).toBe('Direct');
    expect(rotuloDePortaAPorta(pts(1, 1.6, 1), 1, 1, 'en')).toBe('Through ceiling');
    expect(rotuloDePortaAPorta(pts(1, 0.4, 1), 1, 1, 'es')).toBe('Por el piso');
  });
});

describe('Ligar: as alternativas têm rótulos distintos (A6)', () => {
  beforeEach(() => {
    opcoesEletroduto.dn = 20;
    opcoesEletroduto.z = 0.5;
    opcoesEletroduto.declividade = 0;
    opcoesEletroduto.familiaId = FAMILIA_ELETRODUTO;
  });

  it('duas pontas em cotas diferentes não saem todas como Direto e cada opção tem nome único', () => {
    const ctx = makeEnv();
    ctx.env.options().componentFamilyId = FAMILIA_ELETRODUTO;
    opcoesEletroduto.z = 0.2;
    const t1 = tool('eletroduto', ctx.env);
    clickAt(t1, 0, 0);
    clickAt(t1, 1.5, 0);
    t1.cancel();
    opcoesEletroduto.z = 0.8;
    const t2 = tool('eletroduto', ctx.env);
    clickAt(t2, 4, 2);
    clickAt(t2, 5.5, 2);
    t2.cancel();

    const p = ctx.store.project;
    const abertas = ligacoesAbertas(p);
    const orig = abertas.find((l) => Math.hypot(l.lig.posicaoMundo[0] - 1.5, l.lig.posicaoMundo[1]) < 0.05)!;
    const dest = abertas.find((l) => Math.hypot(l.lig.posicaoMundo[0] - 4, l.lig.posicaoMundo[1] - 2) < 0.05)!;
    const alts = planejarLigacao(p, orig, { tipo: 'porta', alvo: dest });
    expect(alts.length).toBeGreaterThanOrEqual(2);
    const rotulos = alts.map((a) => a.rotuloPeca);
    expect(rotulos.every((r) => r === 'Direto')).toBe(false);
    expect(new Set(rotulos).size).toBe(rotulos.length);
    for (const r of rotulos) expect(r).toMatch(/^(Direto|Pelo forro|Pela parede|Pelo piso)( \d+)?$/);
  });
});
