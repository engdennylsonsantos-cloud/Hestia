/**
 * Recurso caro compartilhado por contagem de referência (aqui: o contexto WebGL das prévias de material), com RETENÇÃO: ao
 * soltar a última referência o recurso não é destruído na hora, e sim depois de `retencaoMs` sem uso. Abrir e fechar o
 * diálogo repetidas vezes reaproveita o contexto e os programas já compilados, em vez de criar o WebGL, o ambiente e os
 * shaders de novo a cada abertura (centenas de ms de tarefa longa).
 */
export interface RecursoCompartilhado<T> {
  /** Cria o recurso na primeira referência (ou reaproveita o retido) e conta mais uma. */
  obter(): T;
  /** Solta uma referência; sem nenhuma, agenda o descarte para depois da retenção. */
  liberar(): void;
  /** O recurso já existe (em uso ou retido)? Quem chama usa isto para decidir se pode pedir já ou deve esperar o quadro pintar. */
  pronto(): boolean;
  /** Descarta agora, mesmo com referências (teste e desmontagem geral). */
  descartarJa(): void;
}

export function criarRecursoCompartilhado<T>(criar: () => T, descartar: (v: T) => void, retencaoMs: number): RecursoCompartilhado<T> {
  let valor: T | null = null;
  let usos = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancelarTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  const descartarJa = (): void => {
    cancelarTimer();
    if (valor !== null) descartar(valor);
    valor = null;
    usos = 0;
  };
  return {
    obter(): T {
      cancelarTimer();
      valor ??= criar();
      usos++;
      return valor;
    },
    liberar(): void {
      if (valor === null || usos === 0) return;
      if (--usos > 0) return;
      cancelarTimer();
      timer = setTimeout(() => {
        timer = null;
        if (usos === 0) descartarJa();
      }, retencaoMs);
    },
    pronto: () => valor !== null,
    descartarJa,
  };
}
