import type { Familia } from '@hestia/model';
import { describe, expect, it, vi } from 'vitest';
import { LOTE_PREAQUECIMENTO, aquecerBibliotecaEmLotes } from './preaquecerGaleria.ts';

const familia = (n: number): Familia => ({ id: `fam_teste_${n}`, nome: `Família ${n}` }) as Familia;

describe('pré-aquecimento da Biblioteca (ficha h-busca)', () => {
  it('desenha as miniaturas em lotes ociosos, uma vez cada, na ordem da galeria', () => {
    const familias = Array.from({ length: 15 }, (_, i) => familia(i));
    const fila: Array<() => void> = [];
    const desenhar = vi.fn();
    aquecerBibliotecaEmLotes(familias, (tarefa) => fila.push(tarefa), desenhar, 4);

    // O primeiro lote não roda na chamada: entra na fila ociosa.
    expect(desenhar).not.toHaveBeenCalled();
    expect(fila).toHaveLength(1);

    while (fila.length > 0) fila.shift()!();

    expect(desenhar).toHaveBeenCalledTimes(15);
    expect(desenhar.mock.calls.map(([f]) => (f as Familia).id)).toEqual(familias.map((f) => f.id));
  });

  it('cancelar interrompe os lotes seguintes (a Biblioteca aberta pausa o aquecimento)', () => {
    const familias = Array.from({ length: 5 }, (_, i) => familia(i));
    const fila: Array<() => void> = [];
    const desenhar = vi.fn();
    const cancelar = aquecerBibliotecaEmLotes(familias, (tarefa) => fila.push(tarefa), desenhar, 1);

    fila.shift()!(); // desenha a primeira e agenda a segunda
    cancelar();
    while (fila.length > 0) fila.shift()!();

    expect(desenhar).toHaveBeenCalledTimes(1);
  });

  it('não agenda nada para uma galeria vazia', () => {
    const fila: Array<() => void> = [];
    aquecerBibliotecaEmLotes([], (tarefa) => fila.push(tarefa), vi.fn());
    expect(fila).toHaveLength(0);
  });

  it('o lote padrão é de uma miniatura, para uma família pesada não segurar o quadro', () => {
    expect(LOTE_PREAQUECIMENTO).toBe(1);
  });
});
