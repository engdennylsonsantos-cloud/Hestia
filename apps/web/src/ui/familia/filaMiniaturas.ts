/*
 * Fila das miniaturas da Biblioteca de móveis: cada família é desenhada (ou tem a miniatura 3D gerada) numa tarefa
 * própria, só depois da quietude do usuário e num tempo ocioso. Antes, todos os cartões visíveis agendavam o desenho para
 * o mesmo período ocioso e a soma virava uma tarefa longa de ~1,3 s na primeira abertura; aqui a fila roda no máximo um
 * item por vez e cede a thread entre eles, sem descartar nenhum resultado (o cache de cada miniatura é o mesmo).
 *
 * Módulo sem DOM: o relógio e o agendamento vêm injetados (`filaMiniaturas.test.ts` usa fila/relógio falsos).
 */

export interface AgendadorMiniaturas {
  /** Agenda para depois de `ms` (macrotarefa) e devolve o cancelamento. */
  adiar(ms: number, tarefa: () => void): () => void;
  /** Agenda para tempo ocioso (ou o próximo quadro, sem `requestIdleCallback`) e devolve o cancelamento. */
  ocioso(tarefa: () => void): () => void;
}

export interface FilaMiniaturas {
  /** Enfileira uma tarefa; devolve a função que a cancela enquanto ainda não rodou. */
  enfileirar(tarefa: () => void): () => void;
  /** Quantas tarefas ainda estão na fila (diagnóstico e testes). */
  pendentes(): number;
}

export interface OpcoesFilaMiniaturas {
  agendador: AgendadorMiniaturas;
  /** Relógio em ms (padrão `performance.now`). */
  agora?: () => number;
  /** Marca da última interação da pessoa na Biblioteca, no mesmo relógio. */
  ultimaInteracao: () => number;
  /** Quietude mínima sem interação antes de rodar cada miniatura. */
  quietudeMs: number;
}

interface Item {
  tarefa: () => void;
  cancelado: boolean;
}

/** Fila FIFO: no máximo uma miniatura por tempo ocioso, com nova tentativa depois de cada tarefa. */
export function criarFilaMiniaturas({ agendador, agora = () => Date.now(), ultimaInteracao, quietudeMs }: OpcoesFilaMiniaturas): FilaMiniaturas {
  const fila: Item[] = [];
  let cancelarAgendamento: (() => void) | null = null;

  const cancelarPendente = (): void => {
    cancelarAgendamento?.();
    cancelarAgendamento = null;
  };
  const tirarCancelados = (): Item | undefined => {
    let item = fila.shift();
    while (item !== undefined && item.cancelado) item = fila.shift();
    return item;
  };
  const agendarOcioso = (): void => {
    const falta = quietudeMs - (agora() - ultimaInteracao());
    if (falta > 0) {
      cancelarAgendamento = agendador.adiar(falta, agendarOcioso);
      return;
    }
    cancelarAgendamento = agendador.ocioso(() => {
      cancelarAgendamento = null;
      if (fila.length === 0) return;
      const faltaAgora = quietudeMs - (agora() - ultimaInteracao());
      if (faltaAgora > 0) {
        agendarOcioso();
        return;
      }
      const item = tirarCancelados();
      if (item === undefined) return;
      try {
        item.tarefa();
      } finally {
        // Cede a thread (nova macrotarefa) antes do próximo tempo ocioso: nunca várias miniaturas na mesma tarefa.
        if (fila.some((x) => !x.cancelado)) cancelarAgendamento = agendador.adiar(0, agendarOcioso);
      }
    });
  };
  const planejar = (): void => {
    if (fila.length === 0 || cancelarAgendamento !== null) return;
    const falta = quietudeMs - (agora() - ultimaInteracao());
    if (falta > 0) cancelarAgendamento = agendador.adiar(falta, agendarOcioso);
    else agendarOcioso();
  };

  return {
    enfileirar(tarefa) {
      const item: Item = { tarefa, cancelado: false };
      fila.push(item);
      planejar();
      return () => {
        item.cancelado = true;
        const i = fila.indexOf(item);
        if (i >= 0) fila.splice(i, 1);
        if (fila.length === 0) cancelarPendente();
      };
    },
    pendentes: () => fila.length,
  };
}
