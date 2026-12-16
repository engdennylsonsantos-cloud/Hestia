import { describe, expect, it } from 'vitest';
import { PERFIL_PADRAO } from '@hestia/model';
import { analisarProjetoResolvido } from './critico.ts';
import { ESPERADO_PORTAS, portasCritico } from './fixtureCriticoPortas.ts';
import { aleatoriaCritico, ESPERADO_RACIONAL, racionalCritico } from './fixtureCriticoRacional.ts';

describe('crítico: projeto de portas', () => {
  const r = analisarProjetoResolvido(portasCritico(), PERFIL_PADRAO);
  const portas = r.problemas.filter((p) => p.regraId.startsWith('porta.'));

  it('cada regra de porta aparece, e só nas casinhas com defeito (linha de cima / lado esquerdo)', () => {
    const regras = new Set(portas.map((p) => p.regraId));
    for (const id of ESPERADO_PORTAS) expect(regras.has(id), id).toBe(true);
    const ids = (id: string) => portas.filter((p) => p.regraId === id).flatMap((p) => p.elementoIds);
    expect(ids('porta.canto')).toEqual(['P10-p']);
    expect(ids('porta.dobradica')).toEqual(['P20-p']);
    expect(ids('porta.arcos_cruzados').sort()).toEqual(['P30-pA', 'P30-pB']);
    expect(ids('porta.banho_pequeno_sentido')).toEqual(['P40-p', 'P40-vaso']);
    expect(ids('porta.alinhamento').sort()).toEqual(['P5-d1', 'P5-d3']);
    expect(ids('porta.cabeceira').every((i) => i.startsWith('P60-'))).toBe(true);
    expect(ids('porta.vista_direta')).toEqual(['P70-pBanho', 'P70-vaso']);
  });

  it('toda correção de porta traz a medida e a sugestão estruturada', () => {
    for (const p of portas) {
      expect(p.sugestaoEstruturada, p.regraId).toBeDefined();
      expect(p.medido, p.regraId).toBeDefined();
      expect(p.sugestao.length).toBeGreaterThan(10);
    }
    const canto = portas.find((p) => p.regraId === 'porta.canto')!;
    expect(canto.sugestaoEstruturada).toMatchObject({ acao: 'mover_abertura', elementoId: 'P10-p' });
    expect(portas.find((p) => p.regraId === 'porta.dobradica')!.sugestaoEstruturada!.acao).toBe('inverter_dobradica');
  });

  it('mensagens e sugestões de porta não trazem ids internos (só o campo estruturado)', () => {
    for (const p of portas) {
      const ids = [...p.elementoIds, ...(p.sugestaoEstruturada?.elementoId ? [p.sugestaoEstruturada.elementoId] : [])];
      for (const id of ids) expect(`${p.mensagem} ${p.sugestao}`, `${p.regraId} ${id}`).not.toContain(id);
    }
  });

  it('nenhum texto cita norma, código ou lei', () => {
    for (const p of r.problemas) expect(`${p.mensagem} ${p.sugestao}`).not.toMatch(/\b(norma|nbr|lei|código|artigo)\b/i);
  });
});

describe('crítico: racionalidade da planta', () => {
  it('a casa racional não tem nenhum achado de racionalidade; a aleatória tem todos os esperados', () => {
    const boa = analisarProjetoResolvido(racionalCritico(), PERFIL_PADRAO);
    expect(boa.problemas.filter((p) => p.familia === 'racionalidade')).toHaveLength(0);
    const ruim = analisarProjetoResolvido(aleatoriaCritico(), PERFIL_PADRAO);
    const regras = new Set(ruim.problemas.map((p) => p.regraId));
    for (const id of ESPERADO_RACIONAL) expect(regras.has(id), id).toBe(true);
    expect(ruim.problemas.filter((p) => p.regraId === 'rac.dentes').map((p) => p.medido).sort()).toEqual([0.07, 0.07, 0.08, 0.12, 0.12]);
    expect(ruim.problemas.filter((p) => p.regraId === 'dim.area_excessiva')).toHaveLength(2);
    expect(boa.problemas.some((p) => p.regraId === 'dim.area_excessiva')).toBe(false);
    expect(ruim.notaGeral).toBeLessThan(boa.notaGeral);
    expect(ruim.problemas.filter((p) => p.regraId === 'rac.apoio_pavimentos').every((p) => p.pavimentoId === 'lv_1')).toBe(true);
  });
});
