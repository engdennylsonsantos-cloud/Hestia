import { describe, expect, it } from 'vitest';
import { criarFilaMiniaturas, type AgendadorMiniaturas } from './filaMiniaturas.ts';

/** Agendador de teste com relógio próprio: guarda adiamentos e tarefas ociosas e só roda quando o teste manda. */
function agendadorDeTeste(relogio: { agora: number }) {
  const adiados: Array<{ em: number; tarefa: () => void; cancelado: boolean }> = [];
  const ociosos: Array<{ tarefa: () => void; cancelado: boolean }> = [];
  const agendador: AgendadorMiniaturas = {
    adiar(ms, tarefa) {
      const a = { em: relogio.agora + ms, tarefa, cancelado: false };
      adiados.push(a);
      return () => { a.cancelado = true; };
    },
    ocioso(tarefa) {
      const o = { tarefa, cancelado: false };
      ociosos.push(o);
      return () => { o.cancelado = true; };
    },
  };
  const avancar = (ms: number): void => {
    relogio.agora += ms;
    for (;;) {
      const i = adiados.findIndex((a) => !a.cancelado && a.em <= relogio.agora);
      if (i < 0) break;
      const [a] = adiados.splice(i, 1);
      a!.tarefa();
    }
  };
  const rodarOcioso = (): void => {
    const pendente = ociosos.findIndex((o) => !o.cancelado);
    if (pendente < 0) return;
    const [o] = ociosos.splice(pendente, 1);
    o!.tarefa();
  };
  return { agendador, avancar, rodarOcioso, adiados, ociosos };
}

describe('fila de miniaturas da Biblioteca', () => {
  it('enfileira várias miniaturas, mas roda uma por tempo ocioso e não perde nenhuma, na ordem', () => {
    const relogio = { agora: 1_000 };
    const a = agendadorDeTeste(relogio);
    const ultima = 1_000;
    const feitas: number[] = [];
    const fila = criarFilaMiniaturas({ agendador: a.agendador, agora: () => relogio.agora, ultimaInteracao: () => ultima, quietudeMs: 600 });
    for (let i = 0; i < 5; i++) fila.enfileirar(() => feitas.push(i));
    expect(fila.pendentes()).toBe(5);
    expect(feitas).toEqual([]);
    expect(a.adiados).toHaveLength(1); // espera a quietude de 600 ms
    a.avancar(600);
    expect(a.ociosos).toHaveLength(1);
    a.rodarOcioso();
    expect(feitas).toEqual([0]);
    expect(fila.pendentes()).toBe(4);
    expect(a.ociosos).toHaveLength(0); // só agenda de novo depois de ceder a thread
    expect(a.adiados).toHaveLength(1);
    a.avancar(0);
    expect(a.ociosos).toHaveLength(1);
    a.rodarOcioso();
    expect(feitas).toEqual([0, 1]);
    // Completa o resto da fila.
    for (let k = 0; k < 10 && feitas.length < 5; k++) {
      a.avancar(0);
      a.rodarOcioso();
    }
    expect(feitas).toEqual([0, 1, 2, 3, 4]);
    expect(fila.pendentes()).toBe(0);
  });

  it('interação do usuário adia a próxima miniatura de novo', () => {
    const relogio = { agora: 0 };
    const a = agendadorDeTeste(relogio);
    let ultima = 0;
    const feitas: number[] = [];
    const fila = criarFilaMiniaturas({ agendador: a.agendador, agora: () => relogio.agora, ultimaInteracao: () => ultima, quietudeMs: 600 });
    fila.enfileirar(() => { feitas.push(0); ultima = relogio.agora; });
    fila.enfileirar(() => feitas.push(1));
    a.avancar(600);
    a.rodarOcioso();
    expect(feitas).toEqual([0]);
    // A próxima macrotarefa roda, mas ainda falta quietude: volta a esperar 600 ms.
    a.avancar(0);
    expect(a.ociosos).toHaveLength(0);
    expect(a.adiados[0]?.em).toBe(relogio.agora + 600);
    a.avancar(599);
    expect(feitas).toEqual([0]);
    a.avancar(1);
    a.rodarOcioso();
    expect(feitas).toEqual([0, 1]);
  });

  it('cancelar uma miniatura pendente tira só ela da fila (a virtualização não perde as demais)', () => {
    const relogio = { agora: 0 };
    const a = agendadorDeTeste(relogio);
    const feitas: string[] = [];
    const fila = criarFilaMiniaturas({ agendador: a.agendador, agora: () => relogio.agora, ultimaInteracao: () => 0, quietudeMs: 0 });
    fila.enfileirar(() => feitas.push('a'));
    const cancelarB = fila.enfileirar(() => feitas.push('b'));
    fila.enfileirar(() => feitas.push('c'));
    cancelarB();
    for (let k = 0; k < 6; k++) {
      a.avancar(0);
      a.rodarOcioso();
    }
    expect(feitas).toEqual(['a', 'c']);
    expect(fila.pendentes()).toBe(0);
  });
});
