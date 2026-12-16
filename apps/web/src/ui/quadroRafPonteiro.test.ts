import { describe, expect, it } from 'vitest';
import { criarCoalescedorDeValor, type AgendadorDeQuadro } from './quadroRaf.ts';

function agendadorDeTeste(): AgendadorDeQuadro & { rodar(): void; cancelados: number[] } {
  let seq = 0;
  const fila = new Map<number, () => void>();
  const cancelados: number[] = [];
  return {
    agendar(fn) {
      const id = ++seq;
      fila.set(id, fn);
      return id;
    },
    cancelar(id) {
      cancelados.push(id);
      fila.delete(id);
    },
    rodar() {
      const pendentes = [...fila.entries()];
      fila.clear();
      for (const [, fn] of pendentes) fn();
    },
    cancelados,
  };
}

describe('coalescedor do último ponteiro da prévia (um por quadro)', () => {
  it('vários movimentos no mesmo quadro viram uma única aplicação, com o último valor', () => {
    const ag = agendadorDeTeste();
    const aplicados: string[] = [];
    const c = criarCoalescedorDeValor<string>(ag, (v) => aplicados.push(v));
    c.agendar('a');
    c.agendar('b');
    c.agendar('c');
    expect(c.pendente()).toBe(true);
    expect(aplicados).toEqual([]);
    ag.rodar();
    expect(aplicados).toEqual(['c']);
    expect(c.pendente()).toBe(false);
  });

  it('soltar aplica o pendente na hora e cancela o quadro; sem pendente devolve false', () => {
    const ag = agendadorDeTeste();
    const aplicados: string[] = [];
    const c = criarCoalescedorDeValor<string>(ag, (v) => aplicados.push(v));
    c.agendar('x');
    expect(c.soltar()).toBe(true);
    expect(aplicados).toEqual(['x']);
    expect(ag.cancelados).toHaveLength(1);
    expect(c.soltar()).toBe(false);
  });

  it('cancelar descarta o pendente sem aplicar (fim da vista)', () => {
    const ag = agendadorDeTeste();
    const aplicados: string[] = [];
    const c = criarCoalescedorDeValor<string>(ag, (v) => aplicados.push(v));
    c.agendar('x');
    c.cancelar();
    ag.rodar();
    expect(aplicados).toEqual([]);
    expect(c.pendente()).toBe(false);
  });
});
