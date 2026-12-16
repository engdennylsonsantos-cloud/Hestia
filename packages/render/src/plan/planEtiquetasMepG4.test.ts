import { describe, expect, it } from 'vitest';
import { caixaDaEtiqueta, FONTE_ETIQUETA_MM, PASSOS_ETIQUETA_MM, posicionarEtiquetasMep, type EtiquetaMep } from './planEtiquetasMep.ts';
import { caixasSobrepostas } from './roofsRotulos.ts';
import { resolverRotulo } from './zoomOps.ts';

/*
 * Etiquetas MEP na prancha (G4 da vistoria de 11/12): o texto acompanha a escala da vista e a colisão não some com a
 * etiqueta: ela é deslocada em mm de papel e ganha linha de chamada do ponto original. Valores literais.
 */

const lab = (text: string, at: { x: number; y: number }, prioridade: number, fontMm = FONTE_ETIQUETA_MM): EtiquetaMep => ({
  label: { at, text, center: true, papel: { escala: 50, fontMm } },
  prioridade,
});

describe('posicionamento das etiquetas MEP', () => {
  it('duas etiquetas no mesmo ponto: as duas ficam, a segunda desloca e ganha linha de chamada', () => {
    const baixa = lab('z 0,30 m', { x: 2, y: 2 }, 2);
    const alta = lab('C1', { x: 2, y: 2 }, 3);
    const out = posicionarEtiquetasMep([baixa, alta]);
    expect(out.labels).toHaveLength(2);
    // A ordem de desenho continua a original; a prioridade decide só quem fica no lugar.
    expect(out.labels.map((l) => l.text)).toEqual(['z 0,30 m', 'C1']);
    expect(out.leaders).toHaveLength(1);
    expect(out.leaders[0]!.from).toEqual({ x: 2, y: 2 });
    const a = caixaDaEtiqueta(out.labels[0]!)!;
    const b = caixaDaEtiqueta(out.labels[1]!)!;
    expect(caixasSobrepostas(a, b)).toBe(false);
  });

  it('a de maior prioridade fica no lugar original (sem desvio extra)', () => {
    const out = posicionarEtiquetasMep([lab('DN 100', { x: 0, y: 0 }, 2), lab('C1', { x: 0, y: 0 }, 3)]);
    const alta = out.labels.find((l) => l.text === 'C1')!;
    expect(alta.at).toEqual({ x: 0, y: 0 });
    expect(alta.papel?.desvio).toBeUndefined();
  });

  it('a etiqueta deslocada sai em passos de papel (direita primeiro) e a linha termina no texto', () => {
    // Passo único para a direita: o desvio resultante é exatamente esse, na horizontal.
    const out = posicionarEtiquetasMep([lab('AAAA', { x: 0, y: 0 }, 2), lab('BBBB', { x: 0, y: 0 }, 3)], [[12, 0]]);
    const baixa = out.labels.find((l) => l.text === 'AAAA')!;
    expect(baixa.papel?.desvio?.mm).toBeCloseTo(12, 9);
    expect(baixa.papel?.desvio?.ux).toBe(1);
    expect(out.leaders[0]!.to.x).toBeGreaterThan(0);
    expect(PASSOS_ETIQUETA_MM[0]).toEqual([3, 0]);
  });

  it('é determinística: mesma entrada, mesma saída', () => {
    const entrada = [lab('A', { x: 1, y: 1 }, 1), lab('B', { x: 1, y: 1 }, 2), lab('C', { x: 20, y: 20 }, 1)];
    const um = posicionarEtiquetasMep(entrada);
    const dois = posicionarEtiquetasMep(entrada);
    expect(um.labels.map((l) => l.text)).toEqual(dois.labels.map((l) => l.text));
    expect(um.leaders).toEqual(dois.leaders);
  });

  it('não altera as etiquetas de entrada', () => {
    const a = lab('A', { x: 0, y: 0 }, 1);
    const b = lab('B', { x: 0, y: 0 }, 2);
    posicionarEtiquetasMep([a, b]);
    expect(a.label.papel?.desvio).toBeUndefined();
    expect(b.label.papel?.desvio).toBeUndefined();
  });
});

describe('tamanho do texto pela escala da vista', () => {
  it('os px saem de mm de papel × zoom × escala, como as demais anotações', () => {
    const a = resolverRotulo({ at: { x: 0, y: 0 }, text: 'DN 100', papel: { escala: 50, fontMm: FONTE_ETIQUETA_MM } }, 100);
    const b = resolverRotulo({ at: { x: 0, y: 0 }, text: 'DN 100', papel: { escala: 100, fontMm: FONTE_ETIQUETA_MM } }, 100);
    // 2,5 mm de papel a 1:50 = 0,125 m = 12,5 px no zoom de 100 px/m; a 1:100 = 25 px.
    expect(a.fontPx).toBe(12.5);
    expect(b.fontPx).toBe(25);
  });
});
