import { describe, expect, it } from 'vitest';
import { tamanhoDoQuadro } from './tamanhoDoQuadro.ts';

/*
 * Auditoria de desempenho da interação (lag-ui): a barra de opções varia 1 px de altura entre ferramentas e cada variação refazia o
 * buffer da GPU da planta (~200 ms em software). Variação pequena mantém o tamanho (mesma referência, sem re-render).
 */
describe('tamanho do quadro da GPU', () => {
  it('sem tamanho anterior, vale o medido', () => {
    const novo = { w: 1308, h: 606 };
    expect(tamanhoDoQuadro({ w: 0, h: 0 }, novo)).toBe(novo);
  });

  it('variação de 1 px na altura (barra de opções) mantém o tamanho, com a MESMA referência', () => {
    const atual = { w: 1308, h: 606 };
    expect(tamanhoDoQuadro(atual, { w: 1308, h: 605 })).toBe(atual);
    expect(tamanhoDoQuadro(atual, { w: 1309, h: 607 })).toBe(atual);
  });

  it('variação acima da tolerância (janela, painel acoplado, barra de opções quebrada em duas linhas) refaz', () => {
    const atual = { w: 1308, h: 606 };
    const novo = { w: 1308, h: 592 };
    expect(tamanhoDoQuadro(atual, novo)).toBe(novo);
    const largo = { w: 1100, h: 606 };
    expect(tamanhoDoQuadro(atual, largo)).toBe(largo);
  });

  it('pequenas variações não se acumulam: a comparação é com o último tamanho aplicado', () => {
    let atual = { w: 1000, h: 600 };
    const inicio = atual;
    for (const h of [601, 602, 600, 601]) atual = tamanhoDoQuadro(atual, { w: 1000, h });
    expect(atual).toBe(inicio);
    const depois = tamanhoDoQuadro(atual, { w: 1000, h: 603 });
    expect(depois).toEqual({ w: 1000, h: 603 });
  });
});
