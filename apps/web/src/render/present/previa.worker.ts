/**
 * Web Worker de apresentação da prévia (0.2.8 — B1): tira WebGL2/WebGL1/Canvas2D e uploads de
 * textura da thread principal usando `OffscreenCanvas`.
 */

import { criarApresentadorCanvas2d, type ApresentadorPrevia, type CanvasDesenho, type QuadroApresentavel } from './frame.ts';
import { ApresentadorWebgl, ATRIBUTOS_GL, type CanvasGl, type ContextoGl } from './webgl.ts';
import type { WorkerMsgToMain, WorkerMsgToWorker } from './workerPresenter.ts';

interface WorkerScopeMinimal {
  onmessage: ((ev: { data: WorkerMsgToWorker }) => void) | null;
  postMessage(msg: WorkerMsgToMain, transfer?: Transferable[]): void;
}

let canvas: OffscreenCanvas | null = null;
let apresentador: ApresentadorPrevia | null = null;

function criarNaOffscreen(offscreen: OffscreenCanvas): ApresentadorPrevia | null {
  const alvo = offscreen as unknown as CanvasGl;
  const tentativas: Array<{ tipo: 'webgl2' | 'webgl'; gl2: boolean }> = [
    { tipo: 'webgl2', gl2: true },
    { tipo: 'webgl', gl2: false },
  ];
  for (const { tipo, gl2 } of tentativas) {
    let gl: ContextoGl | null = null;
    try {
      gl = alvo.getContext(tipo, { ...ATRIBUTOS_GL });
    } catch {
      gl = null;
    }
    if (!gl) continue;
    return ApresentadorWebgl.criar(alvo, gl, { gl2 });
  }
  return criarApresentadorCanvas2d(offscreen as unknown as CanvasDesenho, { adotarResolucaoDoQuadro: true });
}

const escopo = globalThis as unknown as WorkerScopeMinimal;

escopo.onmessage = ({ data: msg }) => {
  if (msg.t === 'init') {
    canvas = msg.canvas;
    if (msg.width > 0) canvas.width = msg.width;
    if (msg.height > 0) canvas.height = msg.height;
    apresentador = criarNaOffscreen(canvas);
    if (!apresentador) {
      escopo.postMessage({ t: 'error', reason: 'offscreen_sem_contexto' });
      return;
    }
    escopo.postMessage({ t: 'ready', descricao: `worker-${apresentador.descricao}` });
    return;
  }

  if (msg.t === 'resize') {
    if (canvas && msg.width > 0 && msg.height > 0) {
      if (canvas.width !== msg.width) canvas.width = msg.width;
      if (canvas.height !== msg.height) canvas.height = msg.height;
    }
    apresentador?.redimensionar(msg.width, msg.height);
    return;
  }

  if (msg.t === 'frame') {
    const { buffer, byteOffset, byteLength, ...meta } = msg;
    const pixels = new Uint8Array(buffer, byteOffset, byteLength);
    const quadro: QuadroApresentavel = { ...meta, pixels };
    let ok = false;
    try {
      ok = apresentador?.desenhar(quadro) === true;
    } catch {
      ok = false;
    }
    if (!ok) {
      escopo.postMessage({ t: 'recycle', buffer }, [buffer]);
      return;
    }
    escopo.postMessage({ t: 'recycle', buffer }, [buffer]);
    return;
  }

  if (msg.t === 'destroy') {
    apresentador?.destruir();
    apresentador = null;
    canvas = null;
  }
};
