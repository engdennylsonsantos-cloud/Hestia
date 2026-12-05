import { describe, expect, it } from 'vitest';
import { buildTemplate, PERFIL_COMPACTO, PERFIL_PADRAO } from '@hestia/model';
import { analisarProjetoResolvido, ESPERADO_SOBRADO, ESPERADO_TERREO, geometriaParaCritico, sobradoRuim, terreoRuim } from './index.ts';

describe('crítico sobre projetos reais (motor + modelo)', () => {
  it('térreo ruim: acusa todos os problemas plantados, com o nível certo', () => {
    const r = analisarProjetoResolvido(terreoRuim(), PERFIL_PADRAO);
    const regras = new Set(r.problemas.map((p) => p.regraId));
    for (const id of ESPERADO_TERREO) expect(regras.has(id), id).toBe(true);
    const grave = (id: string, nome: string) => r.problemas.some((p) => p.regraId === id && p.nivel === 'grave' && p.mensagem.includes(nome));
    expect(grave('priv.entrada_intima', 'Quarto 1')).toBe(true);
    expect(grave('priv.quarto_passagem', 'Quarto 2')).toBe(true);
    expect(grave('luz.sem_janela', 'Cozinha')).toBe(true);
    expect(grave('priv.banho_cozinha_jantar', 'Cozinha')).toBe(true);
    expect(grave('circ.corredor_estreito', 'Corredor')).toBe(true);
    expect(r.notaGeral).toBeLessThan(2);
  });

  it('sobrado ruim: acusa os problemas plantados nos dois pavimentos', () => {
    const r = analisarProjetoResolvido(sobradoRuim(), PERFIL_PADRAO);
    const regras = new Set(r.problemas.map((p) => p.regraId));
    for (const id of ESPERADO_SOBRADO) expect(regras.has(id), id).toBe(true);
    expect(r.problemas.find((p) => p.regraId === 'vert.banho_pavimento')!.pavimentoId).toBe('lv_1');
    expect(r.problemas.find((p) => p.regraId === 'priv.quarto_passagem')!.pavimentoId).toBe('lv_1');
    expect(r.problemas.find((p) => p.regraId === 'priv.banho_cozinha_jantar')!.pavimentoId).toBe('lv_0');
    expect(r.planta.ligacoes[0]).toMatchObject({ deId: 'lv_0', paraId: 'lv_1', ambienteDe: 'T-a_esc', ambientePara: 'S-a_esc' });
    const esc = r.planta.pavimentos[0]!.escadas[0]!;
    expect(esc.largura).toBeCloseTo(0.7, 2);
    expect(esc.piso).toBeCloseTo(0.2, 2);
  });

  it('o modelo de casa com ambientes (casa-disciplinas) tem contornos resolvidos e é analisado nos dois níveis', () => {
    const p = buildTemplate('casa-disciplinas');
    const geo = geometriaParaCritico(p);
    expect(Object.values(geo.poligonos).every((x) => x !== null)).toBe(true);
    const r = analisarProjetoResolvido(p, PERFIL_PADRAO);
    expect(r.planta.pavimentos.filter((x) => x.ambientes.length > 0)).toHaveLength(2);
    expect(r.planta.pavimentos[0]!.moveis.length).toBeGreaterThan(0);
    expect(r.planta.pavimentos[0]!.moveis.every((m) => m.retangulo.length === 4)).toBe(true);
  });

  it('o perfil compacto acusa menos que o padrão no mesmo projeto', () => {
    const p = terreoRuim();
    expect(analisarProjetoResolvido(p, PERFIL_COMPACTO).problemas.length).toBeLessThan(analisarProjetoResolvido(p, PERFIL_PADRAO).problemas.length);
  });
});
