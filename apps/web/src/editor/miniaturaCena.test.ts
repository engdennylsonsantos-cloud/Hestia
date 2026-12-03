import { describe, expect, it, vi } from 'vitest';
import {
  capturarMiniaturaDaPrevia,
  capturarMiniaturaDaVista,
  COMANDO_MINIATURA_VISTA,
  decodificarRgbaBase64,
  MINIATURA_CENA_ALTURA,
  MINIATURA_CENA_LARGURA,
} from './miniaturaCena.ts';

const L = MINIATURA_CENA_LARGURA;
const A = MINIATURA_CENA_ALTURA;

/** RGBA8 `160×90` em base64 como o host devolve. */
function rgbaBase64(valor = 77): string {
  const bytes = new Uint8Array(L * A * 4).fill(valor);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

describe('miniatura de cena sem quadro na web (fallback)', () => {
  it('sem DOM nem quadro recebido a miniatura do último quadro é undefined', () => {
    expect(capturarMiniaturaDaPrevia()).toBeUndefined();
  });

  it('prévia não nativa: usa o último quadro e nem consulta o host', async () => {
    const invoke = vi.fn();
    const r = await capturarMiniaturaDaVista({
      nativo: () => false,
      obterInvoke: () => invoke,
      ultimoQuadro: () => 'data:image/webp;base64,ULTIMO',
    });
    expect(r).toBe('data:image/webp;base64,ULTIMO');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('nativa fora do Tauri ou sem o comando: cai no último quadro (undefined no nativo)', async () => {
    expect(await capturarMiniaturaDaVista({ nativo: () => true, obterInvoke: () => null, ultimoQuadro: () => undefined })).toBeUndefined();
    const falha = async () => {
      throw new Error('comando ausente');
    };
    expect(await capturarMiniaturaDaVista({ nativo: () => true, obterInvoke: () => falha, ultimoQuadro: () => 'x' })).toBe('x');
  });
});

describe('miniatura de cena pelo host da prévia nativa (FP-11)', () => {
  it('pede 160×90 ao host, decodifica o RGBA e codifica a miniatura', async () => {
    const invoke = vi.fn(async () => ({ width: L, height: A, rgba: rgbaBase64(77) }));
    const codificar = vi.fn((px: Uint8ClampedArray) => `data:image/webp;base64,${px.length}:${px[0]}`);
    const r = await capturarMiniaturaDaVista({ nativo: () => true, obterInvoke: () => invoke, codificar, ultimoQuadro: () => undefined });
    expect(invoke).toHaveBeenCalledWith(COMANDO_MINIATURA_VISTA, { largura: L, altura: A });
    expect(r).toBe(`data:image/webp;base64,${L * A * 4}:77`);
  });

  it('host sem imagem (null), tamanho errado ou base64 truncado: sem miniatura, sem erro', async () => {
    const codificar = vi.fn(() => 'nunca');
    const caso = async (resposta: unknown) =>
      capturarMiniaturaDaVista({ nativo: () => true, obterInvoke: () => async () => resposta, codificar, ultimoQuadro: () => undefined });
    expect(await caso(null)).toBeUndefined();
    expect(await caso({ width: 64, height: 36, rgba: rgbaBase64() })).toBeUndefined();
    expect(await caso({ width: L, height: A, rgba: 'AAAA' })).toBeUndefined();
    expect(await caso({ width: L, height: A })).toBeUndefined();
    expect(codificar).not.toHaveBeenCalled();
  });

  it('decodificarRgbaBase64 confere o tamanho esperado', () => {
    expect(decodificarRgbaBase64(rgbaBase64(9), L, A)?.length).toBe(L * A * 4);
    expect(decodificarRgbaBase64(rgbaBase64(9), L + 1, A)).toBeNull();
    expect(decodificarRgbaBase64('!!!', L, A)).toBeNull();
  });
});
