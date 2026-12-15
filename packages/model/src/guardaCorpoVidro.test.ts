import { describe, expect, it } from 'vitest';
import { corrimaoDoVidro, definirCorrimaoDoVidro, temVidroNoPreenchimento, tipoGuardaCorpoIssue, tiposGuardaCorpo } from './guardaCorpo.ts';
import type { PainelGC, TipoGuardaCorpo } from './guardaCorpoTypes.ts';

const porId = (lang: 'pt' | 'en' | 'es' = 'pt'): Map<string, TipoGuardaCorpo> => new Map(tiposGuardaCorpo(lang).map((t) => [t.id, t]));
const painelDe = (t: TipoGuardaCorpo): PainelGC => {
  const p = t.preenchimentos.find((x) => x.tipo === 'painel');
  if (!p || p.tipo !== 'painel') throw new Error('sem painel');
  return p;
};

describe('guarda-corpo de vidro sem corrimão', () => {
  it('traz os dois tipos novos no catálogo, em português, inglês e espanhol, todos válidos', () => {
    for (const lang of ['pt', 'en', 'es'] as const) {
      const tipos = porId(lang);
      expect(tipos.get('gct_vidro_perfil_u')?.name, lang).toBeTruthy();
      expect(tipos.get('gct_vidro_pincas')?.name, lang).toBeTruthy();
      for (const id of ['gct_vidro_perfil_u', 'gct_vidro_pincas']) expect(tipoGuardaCorpoIssue(tipos.get(id)!, lang), `${lang}/${id}`).toBeNull();
    }
    expect(porId('pt').get('gct_vidro_perfil_u')?.name).toBe('Vidro sem corrimão (perfil U)');
    expect(porId('en').get('gct_vidro_perfil_u')?.name).toBe('Glass without handrail (U profile)');
    expect(porId('es').get('gct_vidro_perfil_u')?.name).toBe('Vidrio sin pasamanos (perfil U)');
    expect(porId('pt').get('gct_vidro_pincas')?.name).toBe('Vidro sem corrimão (pinças laterais)');
    expect(porId('en').get('gct_vidro_pincas')?.name).toBe('Glass without handrail (side clamps)');
    expect(porId('es').get('gct_vidro_pincas')?.name).toBe('Vidrio sin pasamanos (pinzas laterales)');
  });

  it('perfil U: vidro laminado de 12 mm material da biblioteca, sem corrimão, preso no perfil de base poligonal em U', () => {
    const t = porId().get('gct_vidro_perfil_u')!;
    expect(t.altura).toBe(1.1);
    expect(t.corrimaos).toHaveLength(0);
    expect(temVidroNoPreenchimento(t)).toBe(true);
    expect(corrimaoDoVidro(t)).toBe('nenhum');
    const p = painelDe(t);
    expect(p.familia).toBe('vidro');
    expect(p.espessura).toBe(0.012);
    expect(p.materialId).toBe('mat_vidro');
    expect(p.folgaLateral).toBe(0.02);
    expect(p.larguraMaxima).toBe(1.2);
    expect(p.base).toEqual({ de: 'trilho', indice: 0 });
    expect(p.topo).toEqual({ de: 'altura' });
    expect(t.trilhos).toHaveLength(1);
    const base = t.trilhos[0]!;
    expect(base.altura).toBe(0.025);
    expect(base.materialId).toBe('mat_aluminio');
    expect(base.perfil.forma).toBe('poligono');
    expect(base.perfil.pontos).toHaveLength(8);
    expect(t.postes.inicio.ativo || t.postes.fim.ativo || t.postes.canto.ativo).toBe(false);
  });

  it('pinças laterais: vidro laminado de 10 mm sem corrimão nem perfil de base, fixado em montantes delgados', () => {
    const t = porId().get('gct_vidro_pincas')!;
    expect(t.altura).toBe(1.1);
    expect(t.corrimaos).toHaveLength(0);
    expect(t.trilhos).toHaveLength(0);
    expect(temVidroNoPreenchimento(t)).toBe(true);
    const p = painelDe(t);
    expect(p.familia).toBe('vidro');
    expect(p.espessura).toBe(0.01);
    expect(p.materialId).toBe('mat_vidro');
    expect(p.folgaLateral).toBe(0.02);
    expect(p.base).toEqual({ de: 'hospedeiro' });
    expect(p.topo).toEqual({ de: 'altura' });
    expect(t.folgaInferior).toBe(0.02);
    expect(t.postes.inicio.ativo).toBe(true);
    expect(t.postes.fim.ativo).toBe(true);
    expect(t.postes.canto.ativo).toBe(true);
    expect(t.postes.intermediario.ativo).toBe(true);
    expect(t.postes.intermediario.modo).toBe('espacamento-maximo');
    expect(t.postes.intermediario.espacamento).toBe(1.2);
    expect(t.postes.intermediario.perfil).toEqual({ forma: 'circular', largura: 0.03, altura: 0 });
  });

  it('altura, espessura do vidro, folga entre painéis e material do perfil são configuráveis e continuam válidos', () => {
    const base = structuredClone(porId().get('gct_vidro_perfil_u')!);
    const p = painelDe(base);
    p.espessura = 0.016;
    p.folgaLateral = 0.03;
    base.trilhos[0]!.materialId = 'mat_aco';
    base.altura = 1.25;
    expect(tipoGuardaCorpoIssue(base)).toBeNull();
    expect(painelDe(base).espessura).toBe(0.016);
    expect(painelDe(base).folgaLateral).toBe(0.03);
    expect(base.trilhos[0]!.materialId).toBe('mat_aco');
    expect(base.altura).toBe(1.25);
  });

  it('opção corrimão nenhum/tubular nos tipos de vidro existentes ajusta o topo dos painéis e mantém o tipo válido', () => {
    const original = structuredClone(porId().get('gct_vidro')!);
    expect(temVidroNoPreenchimento(original)).toBe(true);
    expect(corrimaoDoVidro(original)).toBe('tubular');
    expect(painelDe(original).topo).toEqual({ de: 'corrimao', indice: 0 });

    const sem = definirCorrimaoDoVidro(original, 'nenhum');
    expect(sem.corrimaos).toHaveLength(0);
    expect(corrimaoDoVidro(sem)).toBe('nenhum');
    expect(painelDe(sem).topo).toEqual({ de: 'altura' });
    expect(tipoGuardaCorpoIssue(sem)).toBeNull();
    expect(original.corrimaos).toHaveLength(1);

    const deVolta = definirCorrimaoDoVidro(sem, 'tubular');
    expect(deVolta.corrimaos).toHaveLength(1);
    expect(deVolta.corrimaos[0]!.funcao).toBe('corrimao');
    expect(deVolta.corrimaos[0]!.altura).toBe(deVolta.altura);
    expect(painelDe(deVolta).topo).toEqual({ de: 'corrimao', indice: 0 });
    expect(tipoGuardaCorpoIssue(deVolta)).toBeNull();
  });
});
