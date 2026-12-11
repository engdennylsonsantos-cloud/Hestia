import { describe, expect, it } from 'vitest';
import { FAMILIAS_GALERIA, filtrarFamilias, prepararIndiceBusca, termosDeBusca } from './familiaNovo.ts';

const ids = (busca: string): string[] => filtrarFamilias(FAMILIAS_GALERIA, 'todas', busca).map((f) => f.id);

describe('busca da biblioteca por palavras (ficha h-busca)', () => {
  it('"caixa inspe" acha "Caixa de inspeção quadrada" (palavra parcial, sem o trecho inteiro)', () => {
    const achadas = filtrarFamilias(FAMILIAS_GALERIA, 'todas', 'caixa inspe');
    expect(achadas.some((f) => f.nome === 'Caixa de inspeção quadrada')).toBe(true);
  });

  it('"inspecao caixa" acha a mesma família (ordem livre e sem acento)', () => {
    const quadrada = FAMILIAS_GALERIA.find((f) => f.nome === 'Caixa de inspeção quadrada');
    expect(quadrada).toBeDefined();
    expect(ids('inspecao caixa')).toContain(quadrada?.id);
  });

  it('a busca sem acento ignora maiúsculas e acentos na consulta', () => {
    expect(ids('INSPEÇÃO')).toEqual(ids('inspecao'));
  });

  it('palavra que não existe em nenhuma família zera a lista (todas as palavras precisam casar)', () => {
    expect(ids('caixa zzqxw')).toEqual([]);
  });

  it('busca vazia ou só com espaços devolve a galeria inteira', () => {
    expect(ids('')).toHaveLength(FAMILIAS_GALERIA.length);
    expect(ids('   ')).toHaveLength(FAMILIAS_GALERIA.length);
    expect(termosDeBusca('  Caixa   de  inspeção ')).toEqual(['caixa', 'de', 'inspecao']);
  });

  it('o índice de busca preparado em segundo plano não muda o resultado', () => {
    const antes = ids('caixa');
    prepararIndiceBusca(FAMILIAS_GALERIA);
    prepararIndiceBusca(FAMILIAS_GALERIA);
    expect(ids('caixa')).toEqual(antes);
  });
});
