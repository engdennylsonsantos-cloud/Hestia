import { describe, expect, it } from 'vitest';
import { PERFIL_PADRAO } from './perfis.ts';
import { ehConvexo, penetracao, penetracaoContorno } from './geometriaMoveis.ts';
import { amb, escadaReta, ligacao, paredeReta, planta, porta } from './fabrica.ts';
import type { AberturaAnalisavel, PlantaAnalisavel, Regra } from './tipos.ts';
import { CHEGADA_INTIMA, ESCADA_PATAMAR, ESCADA_SEM_GUARDA, PORTA_ARCO_ESCADA, PORTA_FRENTE_ESCADA, PORTA_JUNTO_ESCADA } from './regras/index.ts';

const roda = (r: Regra, p: PlantaAnalisavel) => (r.aplica({ planta: p, perfil: PERFIL_PADRAO }) ? r.verifica({ planta: p, perfil: PERFIL_PADRAO }) : []);

/** Dois pavimentos: térreo com a parede sul em y = 0 (e = 0,2) e o de cima com a parede norte em `yParede`. */
function duasPlantas(o: { y0: number; yFim: number; yParede?: number; portaNaParede?: boolean; topo?: string; abertura?: 'full' | 'none'; guarda?: { esquerdo: boolean; direito: boolean; avulsoNoTopo: boolean }; portas?: AberturaAnalisavel[] }): PlantaAnalisavel {
  const esc = escadaReta('e', 'p0', 'p1', { x: 3, y0: o.y0, yFim: o.yFim, ambienteBaseId: 'sala', ambienteTopoId: 'hall', abertura: o.abertura, guardaCorpo: o.guarda });
  const portaNaParede: AberturaAnalisavel[] = o.portaNaParede ? [{ ...porta('pn', 'hall', 'q', 0.9), paredeId: 'n', centro: { x: 3, y: o.yParede ?? 6 }, u: { x: 1, y: 0 }, n: { x: 0, y: 1 } }] : [];
  return planta([
    { ambientes: [amb('sala', 'sala', [0, 0, 6, 8])], paredes: [paredeReta('s', [0, 0], [6, 0], 0.2)], escadas: [esc], conexoes: [ligacao('sala', 'exterior')] },
    {
      ambientes: [amb('hall', 'circulacao', [0, 0, 6, o.yParede ?? 6]), amb('q', o.topo === 'quarto' ? 'quarto' : 'quarto', [0, o.yParede ?? 6, 6, 9])],
      paredes: [paredeReta('n', [0, o.yParede ?? 6], [6, o.yParede ?? 6], 0.1)],
      aberturas: [...portaNaParede, ...(o.portas ?? [])],
      conexoes: [ligacao('hall', 'q')],
    },
  ]);
}

describe('escada: patamar na chegada e na saída', () => {
  it('pé quase contra a parede: grave; com 1,5 m livres passa; com 0,9 m (de 1,0) é importante', () => {
    const contra = roda(ESCADA_PATAMAR, duasPlantas({ y0: 0.5, yFim: 4 }));
    expect(contra.filter((x) => x.pavimentoId === 'p0')).toHaveLength(1);
    expect(contra.find((x) => x.pavimentoId === 'p0')!.nivel).toBe('grave');
    expect(contra.find((x) => x.pavimentoId === 'p0')!.mensagem).toContain('nasce quase contra a parede');
    expect(roda(ESCADA_PATAMAR, duasPlantas({ y0: 1.6, yFim: 4, yParede: 6 }))).toHaveLength(0);
    const quase = roda(ESCADA_PATAMAR, duasPlantas({ y0: 0.95, yFim: 4, yParede: 6 }));
    expect(quase.find((x) => x.pavimentoId === 'p0')!.nivel).toBe('importante');
  });

  it('chegada contra a parede do pavimento de cima: grave; se há porta no eixo, a parede não conta aqui', () => {
    const contra = roda(ESCADA_PATAMAR, duasPlantas({ y0: 1.6, yFim: 5.5, yParede: 6 }));
    expect(contra.find((x) => x.pavimentoId === 'p1')!.nivel).toBe('grave');
    const comPorta = roda(ESCADA_PATAMAR, duasPlantas({ y0: 1.6, yFim: 5.5, yParede: 6, portaNaParede: true }));
    expect(comPorta.filter((x) => x.pavimentoId === 'p1')).toHaveLength(0);
  });
});

describe('escada: portas junto à escada', () => {
  it('soleira a 0,55 m do último degrau: grave; a 0,9 m passa', () => {
    const perto = roda(PORTA_JUNTO_ESCADA, duasPlantas({ y0: 1.6, yFim: 5.4, yParede: 6, portaNaParede: true }));
    expect(perto).toHaveLength(1);
    expect(perto[0]!.nivel).toBe('grave');
    expect(perto[0]!.mensagem).toContain('sai-se da escada direto na porta');
    expect(roda(PORTA_JUNTO_ESCADA, duasPlantas({ y0: 1.6, yFim: 4.9, yParede: 6, portaNaParede: true }))).toHaveLength(0);
  });

  it('arco da folha dentro do patamar de chegada: grave', () => {
    const arco: AberturaAnalisavel = {
      ...porta('pa', 'hall', 'q', 0.8),
      centro: { x: 2.2, y: 5.1 },
      u: { x: 0, y: 1 },
      n: { x: 1, y: 0 },
      varredura: [[{ x: 2.2, y: 4.7 }, { x: 3.0, y: 4.7 }, { x: 2.9, y: 5.5 }, { x: 2.2, y: 5.5 }]],
    };
    const r = roda(PORTA_ARCO_ESCADA, duasPlantas({ y0: 1.6, yFim: 4.4, yParede: 8, portas: [arco] }));
    expect(r).toHaveLength(1);
    expect(r[0]!.mensagem).toContain('dentro do patamar de chegada');
    const longe = { ...arco, varredura: [[{ x: 0.2, y: 0.6 }, { x: 1, y: 0.6 }, { x: 1, y: 1.4 }]] };
    expect(roda(PORTA_ARCO_ESCADA, duasPlantas({ y0: 1.6, yFim: 4.4, yParede: 8, portas: [longe] }))).toHaveLength(0);
  });

  it('frente da porta sobre os degraus: grave', () => {
    const lateral: AberturaAnalisavel = { ...porta('pl', 'sala', 'x', 0.8), centro: { x: 2.0, y: 3 }, u: { x: 0, y: 1 }, n: { x: -1, y: 0 } };
    const p = planta([
      { ambientes: [amb('sala', 'sala', [0, 0, 6, 8])], paredes: [paredeReta('s', [0, 0], [6, 0], 0.2)], aberturas: [lateral], escadas: [escadaReta('e', 'p0', 'p1', { x: 3, y0: 1.6, yFim: 4.4 })] },
      { ambientes: [amb('hall', 'circulacao', [0, 0, 6, 8])] },
    ]);
    const r = roda(PORTA_FRENTE_ESCADA, p);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('grave');
    expect(roda(PORTA_JUNTO_ESCADA, p)).toHaveLength(0); // já acusada como frente
  });
});

describe('escada: chegada e guarda-corpo', () => {
  it('chegando dentro de um quarto: importante; num hall passa; num ambiente sem passagem: importante', () => {
    const p = planta([
      { ambientes: [amb('sala', 'sala', [0, 0, 6, 8])], escadas: [escadaReta('e', 'p0', 'p1', { x: 3, y0: 1.6, yFim: 4.4, ambienteBaseId: 'sala', ambienteTopoId: 'q' })] },
      { ambientes: [amb('q', 'quarto', [0, 0, 6, 8])] },
    ]);
    const r = roda(CHEGADA_INTIMA, p);
    expect(r).toHaveLength(2); // o quarto é íntimo; e a sala do pé não tem porta nenhuma
    expect(r.find((x) => x.pavimentoId === 'p1')!.mensagem).toContain('ambiente íntimo');
    expect(r.find((x) => x.pavimentoId === 'p0')!.mensagem).toContain('não leva a circulação');
    expect(r.every((x) => x.nivel === 'importante')).toBe(true);
    expect(roda(CHEGADA_INTIMA, duasPlantas({ y0: 1.6, yFim: 4.4 }))).toHaveLength(0);
  });

  it('furo da laje sem guarda-corpo: importante; com os dois lados ou sem furo passa', () => {
    const sem = roda(ESCADA_SEM_GUARDA, duasPlantas({ y0: 1.6, yFim: 4.4, abertura: 'full', guarda: { esquerdo: true, direito: false, avulsoNoTopo: false } }));
    expect(sem).toHaveLength(1);
    expect(sem[0]!.pavimentoId).toBe('p1');
    expect(roda(ESCADA_SEM_GUARDA, duasPlantas({ y0: 1.6, yFim: 4.4, abertura: 'full', guarda: { esquerdo: true, direito: true, avulsoNoTopo: false } }))).toHaveLength(0);
    expect(roda(ESCADA_SEM_GUARDA, duasPlantas({ y0: 1.6, yFim: 4.4, abertura: 'full', guarda: { esquerdo: false, direito: false, avulsoNoTopo: true } }))).toHaveLength(0);
    expect(roda(ESCADA_SEM_GUARDA, duasPlantas({ y0: 1.6, yFim: 4.4, abertura: 'none', guarda: { esquerdo: false, direito: false, avulsoNoTopo: false } }))).toHaveLength(0);
  });
});

describe('contorno côncavo: recorte de polígonos em vez de eixo de separação', () => {
  // L: a perna horizontal (0..3 × 0..1) e a vertical (0..1 × 0..3); a reentrância é o quadrado 1..3 × 1..3
  const L = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 3 }, { x: 0, y: 3 }];
  const faixa = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  it('faixa dentro da reentrância (sem degrau): zero; o SAT acusaria sobreposição com o fecho convexo', () => {
    expect(ehConvexo(L)).toBe(false);
    const naReentrancia = faixa(1.5, 1.5, 2.5, 2.5);
    expect(penetracao(naReentrancia, L)).toBeGreaterThan(0.2);
    expect(penetracaoContorno(naReentrancia, L)).toBe(0);
  });
  it('faixa sobre a perna do L: penetração real; sobre contorno convexo mantém o SAT', () => {
    expect(penetracaoContorno(faixa(0.2, 0.2, 2, 0.8), L)).toBeCloseTo(0.6, 2);
    const ret = faixa(0, 0, 2, 1);
    expect(ehConvexo(ret)).toBe(true);
    expect(penetracaoContorno(faixa(0.5, 0.5, 3, 3), ret)).toBeCloseTo(penetracao(faixa(0.5, 0.5, 3, 3), ret), 6);
  });
});
