import { familiaDaBiblioteca } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import type { LigacaoResolvida } from './corposTipos.ts';
import { ligacoesCompativeis, type LigacaoNoMundo } from './ligacoesEncaixe.ts';
import { resolverFamilia } from './resolver.ts';

/*
 * Ficha M35: o gás NÃO se conecta com a água fria. As duas famílias de tubo reto resolvem no motor e as pontas ficam frente a
 * frente com o mesmo tipo de seção e a mesma bitola (DN 20); a compatibilidade é recusada pela regra de domínio, que vem antes
 * das de seção, bitola, direção e fluxo. Este teste fica no motor porque `ligacoesCompativeis` é do engine (o modelo não pode
 * importar o motor).
 */

const GAS = 'fam_tubo_gas';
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

describe('gás × água fria: domínios não se conectam (ficha M35)', () => {
  it('as duas famílias de tubo reto existem e a de gás declara domínio e sistema próprios', () => {
    const gas = ponta(GAS, 'dn20', 'a');
    expect(gas.dominio).toBe('gas');
    expect(gas.sistema).toBe('Gás');
    expect(gas.diametro).toBeCloseTo(0.02, 6);
    const af = ponta(AF, 'dn20', 'a');
    expect(af.dominio).toBe('agua_fria');
    expect(af.sistema).toBe('Água fria');
  });

  it('o par de pontas de gás casa (controle): direções opostas, mesma bitola e mesmo domínio', () => {
    expect(ligacoesCompativeis(ponta(GAS, 'dn20', 'a'), ponta(GAS, 'dn20', 'b'))).toEqual({ ok: true });
  });

  it('ponta de gás com ponta de água fria é recusada por domínio', () => {
    const gas = ponta(GAS, 'dn20', 'a');
    const af = ponta(AF, 'dn20', 'b');
    expect(ligacoesCompativeis(gas, af)).toEqual({ ok: false, motivo: 'domínios incompatíveis' });
    expect(ligacoesCompativeis(af, gas)).toEqual({ ok: false, motivo: 'domínios incompatíveis' });
  });

  it('nem as conexões, o registro ou o ponto de gás aceitam água fria', () => {
    for (const [familiaId, tipoId] of [
      ['fam_gas_joelho90', 'dn20'],
      ['fam_gas_te', 'dn20'],
      ['fam_gas_luva', 'dn20'],
      ['fam_gas_reducao', 'r25_20'],
      ['fam_gas_registro', 'dn20'],
      ['fam_gas_ponto', 'dn20'],
    ] as const) {
      const gas = ponta(familiaId, tipoId, 'a');
      const af = ponta(AF, 'dn20', 'b');
      expect(ligacoesCompativeis(gas, af), familiaId).toEqual({ ok: false, motivo: 'domínios incompatíveis' });
    }
  });
});
