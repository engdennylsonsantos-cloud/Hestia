import { familiaDaBiblioteca } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import type { LigacaoResolvida } from './corposTipos.ts';
import { ligacoesCompativeis, type LigacaoNoMundo } from './ligacoesEncaixe.ts';
import { resolverFamilia } from './resolver.ts';

/*
 * Ficha M36: o incêndio NÃO se conecta com a água fria. As duas famílias de tubo reto resolvem no motor e as pontas ficam frente a
 * frente com o mesmo tipo de seção e a mesma bitola (DN 50, comum às duas tabelas); a compatibilidade é recusada pela regra de
 * domínio, que vem antes das de seção, bitola, direção e fluxo. Este teste fica no motor porque `ligacoesCompativeis` é do engine
 * (o modelo não pode importar o motor).
 */

const INC = 'fam_tubo_inc';
const AF = 'fam_tubo_agua_fria';

/** Ligação resolvida no mundo com o componente na origem: posição e direção locais valem como mundo. */
function noMundo(l: LigacaoResolvida): LigacaoNoMundo {
  return { ...l, posicaoMundo: [l.posicao[0], l.posicao[1], l.posicao[2]], direcaoMundo: [l.direcao[0], l.direcao[1], l.direcao[2]] };
}

/** Ponta `id` da família no tipo dado, já no mundo. */
function ponta(familiaId: string, tipoId: string, id: string): LigacaoNoMundo {
  const f = familiaDaBiblioteca(familiaId);
  if (!f) throw new Error(`família ausente: ${familiaId}`);
  const r = resolverFamilia(f, { tipoId });
  expect(r.erros).toEqual([]);
  const l = (r.ligacoes ?? []).find((x) => x.id === id);
  if (!l) throw new Error(`ligação ausente: ${familiaId}.${id}`);
  return noMundo(l);
}

describe('incêndio × água fria: domínios não se conectam (ficha M36)', () => {
  it('as duas famílias de tubo reto existem e a de incêndio declara domínio e sistema próprios', () => {
    const inc = ponta(INC, 'dn50', 'a');
    expect(inc.dominio).toBe('incendio');
    expect(inc.sistema).toBe('Incêndio');
    expect(inc.diametro).toBeCloseTo(0.05, 6);
    const af = ponta(AF, 'dn50', 'a');
    expect(af.dominio).toBe('agua_fria');
    expect(af.sistema).toBe('Água fria');
  });

  it('o par de pontas de incêndio casa (controle): direções opostas, mesma bitola e mesmo domínio', () => {
    expect(ligacoesCompativeis(ponta(INC, 'dn50', 'a'), ponta(INC, 'dn50', 'b'))).toEqual({ ok: true });
  });

  it('ponta de incêndio com ponta de água fria é recusada por domínio', () => {
    const inc = ponta(INC, 'dn50', 'a');
    const af = ponta(AF, 'dn50', 'b');
    expect(ligacoesCompativeis(inc, af)).toEqual({ ok: false, motivo: 'domínios incompatíveis' });
    expect(ligacoesCompativeis(af, inc)).toEqual({ ok: false, motivo: 'domínios incompatíveis' });
  });

  it('nem os joelhos, o tê, a luva, a redução ou o registro aceitam água fria', () => {
    for (const [familiaId, tipoId] of [
      ['fam_inc_joelho90', 'dn50'],
      ['fam_inc_joelho45', 'dn50'],
      ['fam_inc_te', 'dn50'],
      ['fam_inc_luva', 'dn50'],
      ['fam_inc_reducao', 'r50_40'],
      ['fam_inc_uniao', 'dn50'],
      ['fam_inc_registro_gaveta', 'dn50'],
    ] as const) {
      const inc = ponta(familiaId, tipoId, 'a');
      const af = ponta(AF, 'dn50', 'b');
      expect(ligacoesCompativeis(inc, af), familiaId).toEqual({ ok: false, motivo: 'domínios incompatíveis' });
    }
  });
});
