import { SISTEMAS_PADRAO, type DominioLigacao } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { COR_DOMINIO } from './corDoDominio.ts';

/*
 * Contrato entre a tabela de sistemas padrão (model, ficha M64) e o mapa de cores do render: para cada domínio listado,
 * a cor `#rrggbb` da tabela é o mesmo valor hexadecimal de `COR_DOMINIO`.
 */

const DOMINIOS: DominioLigacao[] = [
  'agua_fria',
  'agua_quente',
  'esgoto',
  'ventilacao',
  'pluvial',
  'gas',
  'incendio',
  'eletrica_forca',
  'eletroduto',
  'eletrocalha',
];

describe('SISTEMAS_PADRAO × COR_DOMINIO', () => {
  it('cada domínio listado tem linha na tabela e a cor casa com COR_DOMINIO', () => {
    for (const d of DOMINIOS) {
      const linha = SISTEMAS_PADRAO.find((s) => s.dominio === d);
      expect(linha).toBeDefined();
      const hex = `#${COR_DOMINIO[d].toString(16).padStart(6, '0')}`;
      expect(linha!.cor).toBe(hex);
    }
  });
});
