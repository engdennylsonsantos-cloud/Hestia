import { comandoEditarTipo, diagnosticarRede } from '@hestia/engine';
import { familiaDaBiblioteca, isComponent, type Component, type Familia, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { EletrodutoTool, FAMILIA_ELETRODUTO, opcoesEletroduto } from './eletrodutoTool.ts';
import { clickAt, makeEnv, P } from './testEnv.ts';

function errosDeRede(p: Project) {
  return diagnosticarRede(p).filter((d) =>
    ['conexao_afastada', 'incompativel', 'curvatura_fechada', 'conexoes_coladas'].includes(d.codigo),
  );
}

function criarCurva45DeTeste(): Familia {
  const base90 = familiaDaBiblioteca('fam_krona_eletrica_curva90');
  if (!base90) throw new Error('fam_krona_eletrica_curva90 ausente na biblioteca');
  const curva45 = structuredClone(base90);
  curva45.id = 'fam_teste_eletrica_curva45';
  curva45.nome = 'Curva 45 teste elétrica';
  // Na curva 90°, a boca 0 aponta para -Z ([0, 0, -1]); para desvio de 45°, a boca 1 aponta em +X/+Z a 135° da boca 0.
  const seg = curva45.ligacoes?.[1];
  if (seg) {
    const s = String(Math.SQRT1_2);
    seg.direcao = [s, '0', s];
    seg.posicao = ['54.6', '0', '54.6'];
  }
  return curva45;
}

describe('Eletroduto rígido: ângulos arbitrários, curvas 90°/45° e caixa no vértice (T2)', () => {
  it('aceita trecho inicial em 30° e insere curva 90° automática ao dobrar em 90° (120°)', () => {
    const ctx = makeEnv();
    opcoesEletroduto.familiaId = FAMILIA_ELETRODUTO;
    opcoesEletroduto.dn = 20;
    const t = new EletrodutoTool(ctx.env);
    t.start();

    const rad30 = Math.PI / 6;
    const p1 = [Math.cos(rad30) * 2, Math.sin(rad30) * 2] as const;
    const rad120 = (120 * Math.PI) / 180;
    const p2 = [p1[0] + Math.cos(rad120) * 2, p1[1] + Math.sin(rad120) * 2] as const;

    clickAt(t, 0, 0);
    clickAt(t, p1[0], p1[1]);
    const comps1 = Object.values(ctx.store.project.elements).filter(isComponent);
    expect(comps1).toHaveLength(1);
    expect(comps1[0]!.familyId).toBe(FAMILIA_ELETRODUTO);

    clickAt(t, p2[0], p2[1]);
    const comps2 = Object.values(ctx.store.project.elements).filter(isComponent);
    expect(comps2.filter((c) => c.familyId === FAMILIA_ELETRODUTO)).toHaveLength(2);
    expect(comps2.some((c) => c.familyId === 'fam_krona_eletrica_curva90')).toBe(true);
    expect(errosDeRede(ctx.store.project)).toEqual([]);
  });

  it('insere curva 45° automática em dobramento de 45° quando o tipo oferece curva45', () => {
    const ctx = makeEnv();
    opcoesEletroduto.familiaId = FAMILIA_ELETRODUTO;
    opcoesEletroduto.dn = 20;
    const curva45 = criarCurva45DeTeste();
    ctx.store.exec({ type: 'upsertFamily', family: curva45 });
    ctx.store.exec(comandoEditarTipo(ctx.store.project, 'krona_eletroduto_pvc', { regras: { curva45: curva45.id } }));

    const t = new EletrodutoTool(ctx.env);
    t.start();

    const rad30 = Math.PI / 6;
    const p1 = [Math.cos(rad30) * 2, Math.sin(rad30) * 2] as const;
    // Desvio de 45°: 30° + 45° = 75°.
    const rad75 = (75 * Math.PI) / 180;
    const p2 = [p1[0] + Math.cos(rad75) * 2, p1[1] + Math.sin(rad75) * 2] as const;

    clickAt(t, 0, 0);
    clickAt(t, p1[0], p1[1]);
    clickAt(t, p2[0], p2[1]);

    const comps = Object.values(ctx.store.project.elements).filter(isComponent);
    expect(comps.filter((c) => c.familyId === FAMILIA_ELETRODUTO)).toHaveLength(2);
    expect(comps.some((c) => c.familyId === curva45.id)).toBe(true);
    expect(errosDeRede(ctx.store.project)).toEqual([]);
  });

  it('bloqueia dobra de 60° sem criar trecho solto, avisa com proposta e insere caixa no vértice com C (1 Ctrl+Z desfaz)', () => {
    const ctx = makeEnv();
    const says: string[] = [];
    const env = { ...ctx.env, say: (m: string) => says.push(m) };
    opcoesEletroduto.familiaId = FAMILIA_ELETRODUTO;
    opcoesEletroduto.dn = 20;
    const t = new EletrodutoTool(env);
    t.start();

    const rad30 = Math.PI / 6;
    const p1 = [Math.cos(rad30) * 2, Math.sin(rad30) * 2] as const;
    // Desvio de 60°: 30° + 60° = 90°.
    const p2 = [p1[0], p1[1] + 2] as const;

    clickAt(t, 0, 0);
    clickAt(t, p1[0], p1[1]);
    expect(Object.values(ctx.store.project.elements).filter(isComponent)).toHaveLength(1);

    // Move e clica em 60°: deve bloquear (nenhum trecho novo criado) e propor caixa no vértice.
    t.move(P(p2[0], p2[1]));
    expect(t.preview().some((item) => item.kind === 'line' && item.tone === 'invalid')).toBe(true);
    t.click(P(p2[0], p2[1]));

    expect(Object.values(ctx.store.project.elements).filter(isComponent)).toHaveLength(1);
    const ultimaFala = says[says.length - 1] ?? '';
    expect(ultimaFala).toMatch(/60°/);
    expect(ultimaFala).toMatch(/caixa/i);
    const proposta = ctx.env.options().propostaCaixaVertice;
    expect(proposta).toBeDefined();
    expect(proposta!.anguloGraus).toBeCloseTo(60, 0);

    // Aceita com tecla 'c': insere caixa de passagem no vértice, limpa proposta e mantém rede sem erros.
    expect(t.key('c', false)).toBe(true);
    expect(ctx.env.options().propostaCaixaVertice).toBeUndefined();

    const compsDepois = Object.values(ctx.store.project.elements).filter(isComponent) as Component[];
    expect(compsDepois.some((c) => c.familyId === 'fam_caixa_passagem')).toBe(true);
    expect(errosDeRede(ctx.store.project)).toEqual([]);

    // 1 Ctrl+Z desfaz a inserção da caixa + continuação.
    ctx.store.undo();
    const compsDesfeitos = Object.values(ctx.store.project.elements).filter(isComponent);
    expect(compsDesfeitos.some((c) => c.familyId === 'fam_caixa_passagem')).toBe(false);
    expect(compsDesfeitos).toHaveLength(1);
  });
});
