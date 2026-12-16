import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './defaults.ts';
import { migrateProject } from './migrate.ts';
import { idEletricaGenerico, migrarIdsEletrica } from './migrarIdsEletrica.ts';

describe('migração dos ids da linha elétrica (sem nome de empresa)', () => {
  it('troca os ids antigos de famílias e tipo, em chaves e valores', () => {
    expect(idEletricaGenerico('fam_krona_eletrica_tubo_corte')).toBe('fam_eletrica_tubo_corte');
    expect(idEletricaGenerico('fam_tigre_tigreflex_amarelo')).toBe('fam_eletroduto_corrugado_amarelo');
    expect(idEletricaGenerico('krona_eletroduto_pvc')).toBe('eletroduto_pvc_rigido');
    expect(idEletricaGenerico('tigreflex_corrugado_reforcado')).toBe('eletroduto_corrugado_reforcado');
    expect(idEletricaGenerico('fam_caixa_4x4')).toBe('fam_caixa_4x4');
  });

  it('projeto salvo com ids antigos abre com os ids novos e é idempotente', () => {
    const p = JSON.parse(JSON.stringify(createEmptyProject('t'))) as Record<string, unknown>;
    p.componentFamilies = { fam_krona_eletrica_tubo_corte: { id: 'fam_krona_eletrica_tubo_corte', nome: 'x' } };
    (p.elements as Record<string, unknown>).c1 = { id: 'c1', kind: 'component', familyId: 'fam_krona_eletrica_tubo_corte', typeId: 'dn20' };
    p.tiposTubulacaoEdicoes = { krona_eletroduto_pvc: { alinhamentoExcentrica: 'eixo' } };
    const aberto = migrateProject(p);
    expect(Object.keys(aberto.componentFamilies ?? {})).toEqual(['fam_eletrica_tubo_corte']);
    expect((aberto.componentFamilies as Record<string, { id: string }>).fam_eletrica_tubo_corte!.id).toBe('fam_eletrica_tubo_corte');
    expect((aberto.elements.c1 as unknown as { familyId: string }).familyId).toBe('fam_eletrica_tubo_corte');
    expect(Object.keys(aberto.tiposTubulacaoEdicoes ?? {})).toEqual(['eletroduto_pvc_rigido']);
    const de_novo = migrarIdsEletrica(aberto as unknown as Record<string, unknown>);
    expect(JSON.stringify(de_novo)).toBe(JSON.stringify(aberto));
  });
});
