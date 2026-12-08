import { familiaDaBiblioteca } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import type { LigacaoResolvida } from './corposTipos.ts';
import { ligacoesCompativeis, type LigacaoNoMundo } from './ligacoesEncaixe.ts';
import { resolverFamilia } from './resolver.ts';

/*
 * Ficha M34: a água quente (CPVC) NÃO se conecta com a água fria (PVC). As duas famílias de tubo reto resolvem no motor e as
 * pontas ficam frente a frente com o mesmo tipo de seção; a compatibilidade é recusada pela regra de domínio, que vem antes
 * das de seção, bitola, direção e fluxo. Este teste fica no motor porque `ligacoesCompativeis` é do engine (o modelo não pode
 * importar o motor).
 */

const AQ = 'fam_tubo_aq';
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

describe('água quente × água fria: domínios não se conectam (ficha M34)', () => {
  it('as duas famílias de tubo reto existem e a de água quente declara domínio e sistema próprios', () => {
    const aq = ponta(AQ, 'dn22', 'a');
    expect(aq.dominio).toBe('agua_quente');
    expect(aq.sistema).toBe('Água quente');
    expect(aq.diametro).toBeCloseTo(0.022, 6);
    const af = ponta(AF, 'dn25', 'a');
    expect(af.dominio).toBe('agua_fria');
    expect(af.sistema).toBe('Água fria');
  });

  it('o par de pontas de água quente casa (controle): direções opostas, mesmo DN e mesmo domínio', () => {
    expect(ligacoesCompativeis(ponta(AQ, 'dn22', 'a'), ponta(AQ, 'dn22', 'b'))).toEqual({ ok: true });
  });

  it('ponta de água quente com ponta de água fria é recusada por domínio', () => {
    const aq = ponta(AQ, 'dn22', 'a');
    const af = ponta(AF, 'dn25', 'b');
    expect(ligacoesCompativeis(aq, af)).toEqual({ ok: false, motivo: 'domínios incompatíveis' });
    expect(ligacoesCompativeis(af, aq)).toEqual({ ok: false, motivo: 'domínios incompatíveis' });
  });

  it('nem a redução, o tê ou o registro de água quente aceitam água fria', () => {
    for (const [familiaId, tipoId] of [
      ['fam_aq_reducao', 'r22_15'],
      ['fam_aq_te', 'dn22'],
      ['fam_aq_registro_gaveta', 'dn22'],
      ['fam_aq_registro_pressao', 'dn22'],
    ] as const) {
      const aq = ponta(familiaId, tipoId, 'a');
      const af = ponta(AF, 'dn25', 'b');
      expect(ligacoesCompativeis(aq, af), familiaId).toEqual({ ok: false, motivo: 'domínios incompatíveis' });
    }
  });
});
