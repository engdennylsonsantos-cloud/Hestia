import { describe, expect, it } from 'vitest';
import type { ComandoEletrico } from '@hestia/model';
import { idsDoComando, textoDoComando } from './ComandosSecao.tsx';

/** Ficha M56: textos e ids da seção "Comandos de iluminação" (a parte sem DOM). */
const cmd: ComandoEletrico = { id: 'k1', interruptorId: 'i1', luminariaIds: ['l1', 'l2'], tipo: 'paralelo', interruptoresExtras: ['i2'] };

describe('M56: seção Comandos', () => {
  it('seleciona interruptores e luminárias do comando', () => {
    expect(idsDoComando(cmd)).toEqual(['i1', 'i2', 'l1', 'l2']);
  });
  it('o texto diz o tipo e as contagens', () => {
    expect(textoDoComando(cmd)).toBe('Paralelo (2 pontos): 2 interruptor(es), 2 luminária(s)');
    expect(textoDoComando({ ...cmd, tipo: 'simples', interruptoresExtras: [] })).toBe('Simples: 1 interruptor(es), 2 luminária(s)');
  });
});
