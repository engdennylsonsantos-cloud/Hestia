import { beforeEach, describe, expect, it } from 'vitest';
import { familiaDaBiblioteca, isComponent, type Component } from '@hestia/model';
import { opcoesEletroduto } from './eletrodutoTool.ts';
import { TEXTO_INSERIR_CAIXA } from './ligarTool.ts';
import { clickAt, makeEnv, P, tool } from './testEnv.ts';

/*
 * Derivar do meio do eletroduto continua proibido (mensagem orienta a derivar de uma caixa); agora o próprio aviso oferece
 * "Inserir caixa de passagem aqui" (tecla C): parte o eletroduto e põe a caixa de passagem em linha, numa transação.
 */

const RIGIDO = 'fam_krona_eletrica_tubo_corte';
const CAIXA = 'fam_caixa_passagem';
const comps = (ctx: ReturnType<typeof makeEnv>): Component[] => Object.values(ctx.store.project.elements).filter(isComponent);

function cena() {
  const ctx = makeEnv();
  ctx.store.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(RIGIDO)!) });
  ctx.store.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(CAIXA)!) });
  opcoesEletroduto.familiaId = RIGIDO;
  opcoesEletroduto.dn = 20;
  opcoesEletroduto.z = 2.5;
  const t = tool('eletroduto', ctx.env);
  clickAt(t, 0, 0);
  clickAt(t, 4, 0);
  t.cancel();
  const ramal = tool('eletroduto', ctx.env);
  clickAt(ramal, 2, 3);
  clickAt(ramal, 2, 2);
  ramal.cancel();
  return ctx;
}

beforeEach(() => {
  opcoesEletroduto.dn = 20;
  opcoesEletroduto.declividade = 0;
});

describe('Ligar: derivação no meio do eletroduto e "Inserir caixa de passagem aqui"', () => {
  it('o aviso de derivação bloqueada continua orientando a caixa e agora oferece inserir a caixa ali (tecla C)', () => {
    const ctx = cena();
    const msgs: string[] = [];
    ctx.env.say = (m: string) => { msgs.push(m); };
    const t = tool('ligar', ctx.env);
    clickAt(t, 2, 2);
    t.move(P(2, 0));
    const bloqueio = msgs.find((m) => m.startsWith('Bloqueado:'));
    expect(bloqueio).toMatch(/não dá para derivar do meio do tubo/);
    expect(bloqueio).toMatch(/derive de uma caixa/);
    expect(bloqueio).toContain(TEXTO_INSERIR_CAIXA);
  });

  it('a tecla C parte o eletroduto, põe a caixa de passagem e desfaz em um Ctrl+Z', () => {
    const ctx = cena();
    const antes = JSON.stringify(ctx.store.project);
    const msgs: string[] = [];
    ctx.env.say = (m: string) => { msgs.push(m); };
    const t = tool('ligar', ctx.env) as ReturnType<typeof tool> & { key(tecla: string, shift?: boolean): boolean };
    clickAt(t, 2, 2);
    t.move(P(2, 0));
    expect(comps(ctx).filter((c) => c.familyId === CAIXA)).toHaveLength(0);
    expect(t.key('c')).toBe(true);
    const caixas = comps(ctx).filter((c) => c.familyId === CAIXA);
    expect(caixas).toHaveLength(1);
    expect(Math.abs(caixas[0]!.x - 2)).toBeLessThan(0.2);
    expect(msgs.at(-1)).toMatch(/Caixa de passagem inserida/);
    ctx.store.undo();
    expect(JSON.stringify(ctx.store.project)).toBe(antes);
  });

  it('sem derivação bloqueada a tecla C não faz nada', () => {
    const ctx = cena();
    const t = tool('ligar', ctx.env) as ReturnType<typeof tool> & { key(tecla: string, shift?: boolean): boolean };
    expect(t.key('c')).toBe(false);
    clickAt(t, 2, 2);
    expect(t.key('c')).toBe(false);
    expect(comps(ctx).filter((c) => c.familyId === CAIXA)).toHaveLength(0);
  });
});
