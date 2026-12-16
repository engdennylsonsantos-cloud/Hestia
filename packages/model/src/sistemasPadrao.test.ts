import { describe, expect, it } from 'vitest';
import { SISTEMAS_PADRAO, sistemaPadraoDoDominio } from './sistemasPadrao.ts';

/*
 * Tabela dos sistemas padrão (ficha M64): dez linhas, chaves e siglas únicas, cor `#rrggbb` e busca pelo domínio.
 */

describe('SISTEMAS_PADRAO', () => {
  it('tem dez linhas, uma por domínio listado', () => {
    expect(SISTEMAS_PADRAO).toHaveLength(10);
  });

  it('chaves são `dominio:<dominio>` e não se repetem', () => {
    for (const s of SISTEMAS_PADRAO) expect(s.chave).toBe(`dominio:${s.dominio}`);
    const chaves = new Set(SISTEMAS_PADRAO.map((s) => s.chave));
    expect(chaves.size).toBe(SISTEMAS_PADRAO.length);
  });

  it('siglas não se repetem', () => {
    const siglas = new Set(SISTEMAS_PADRAO.map((s) => s.sigla));
    expect(siglas.size).toBe(SISTEMAS_PADRAO.length);
  });

  it('toda cor está no formato `#rrggbb`', () => {
    for (const s of SISTEMAS_PADRAO) expect(s.cor).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('busca pelo domínio devolve a linha certa', () => {
    expect(sistemaPadraoDoDominio('agua_fria')?.sigla).toBe('AF');
    expect(sistemaPadraoDoDominio('incendio')?.sigla).toBe('IN');
    expect(sistemaPadraoDoDominio('eletroduto')?.chave).toBe('dominio:eletroduto');
  });

  it('domínio desconhecido devolve undefined', () => {
    expect(sistemaPadraoDoDominio('nao_existe')).toBeUndefined();
  });
});
