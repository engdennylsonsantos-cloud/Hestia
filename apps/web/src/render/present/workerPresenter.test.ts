/**
 * Testes unitários do apresentador em Worker + OffscreenCanvas (`workerPresenter.ts`, B1).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QuadroApresentavel } from './frame.ts';
import { criarApresentadorPrevia } from './apresentador.ts';
import {
  criarApresentadorWorker,
  resetarSondaOffscreenParaTeste,
  type CanvasComOffscreen,
  type WorkerLike,
  type WorkerMsgToMain,
  type WorkerMsgToWorker,
} from './workerPresenter.ts';

function quadro(frameId: number, w = 2, h = 2): QuadroApresentavel {
  const pixels = new Uint8Array(w * h * 4);
  pixels.fill(frameId & 0xff);
  return { frameId, width: w, height: h, stride: w * 4, format: 'rgba8', colorSpace: 'srgb', pixels };
}

function criarDublesWorker() {
  const msgs: Array<{ msg: WorkerMsgToWorker; transfer: Transferable[] | undefined }> = [];
  const offscreen = { width: 0, height: 0 } as unknown as OffscreenCanvas;
  const terminate = vi.fn();
  const worker: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: vi.fn((msg: WorkerMsgToWorker, transfer?: Transferable[]) => {
      msgs.push({ msg, transfer });
    }),
    terminate,
  };
  const canvas: CanvasComOffscreen = {
    width: 1280,
    height: 720,
    getContext: () => null,
    transferControlToOffscreen: vi.fn(() => offscreen),
  };
  const enviarParaMain = (data: WorkerMsgToMain) => worker.onmessage?.({ data });
  return { msgs, offscreen, worker, canvas, terminate, enviarParaMain };
}

afterEach(() => {
  resetarSondaOffscreenParaTeste();
  delete (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
});

describe('ApresentadorWorker — apresentação fora da thread principal (0.2.8 B1)', () => {
  it('devolve null quando o canvas não suporta transferControlToOffscreen', () => {
    const canvas = { width: 100, height: 100, getContext: () => null };
    expect(criarApresentadorWorker(canvas, { criarWorker: () => criarDublesWorker().worker })).toBeNull();
  });

  it('devolve null quando transferControlToOffscreen lança erro', () => {
    const d = criarDublesWorker();
    d.canvas.transferControlToOffscreen = () => {
      throw new Error('já transferido');
    };
    expect(criarApresentadorWorker(d.canvas, { criarWorker: () => d.worker })).toBeNull();
  });

  it('transfere o OffscreenCanvas na inicialização e recicla ArrayBuffer sem perder último quadro', () => {
    const d = criarDublesWorker();
    const ap = criarApresentadorWorker(d.canvas, { criarWorker: () => d.worker });
    expect(ap).not.toBeNull();
    expect(ap!.descricao).toBe('worker-offscreen-webgl');
    expect(d.msgs[0]?.msg).toMatchObject({ t: 'init', width: 1280, height: 720 });
    expect(d.msgs[0]?.transfer).toHaveLength(1);

    // Envia 4 quadros em rajada: apenas 2 ficam em voo; o 3º é substituído pelo 4º (latest-wins).
    expect(ap!.desenhar(quadro(1))).toBe(true);
    expect(ap!.desenhar(quadro(2))).toBe(true);
    expect(ap!.desenhar(quadro(3))).toBe(true);
    expect(ap!.desenhar(quadro(4))).toBe(true);

    const frameMsgsAntes = d.msgs.filter((m) => m.msg.t === 'frame');
    expect(frameMsgsAntes).toHaveLength(2);
    const buf1 = (frameMsgsAntes[0]!.msg as Extract<WorkerMsgToWorker, { t: 'frame' }>).buffer;
    const buf2 = (frameMsgsAntes[1]!.msg as Extract<WorkerMsgToWorker, { t: 'frame' }>).buffer;

    // Devolver o primeiro buffer despacha automaticamente o quadro 4 (último pendente) sem nova cópia.
    d.enviarParaMain({ t: 'recycle', buffer: buf1 });
    const frameMsgsDepois = d.msgs.filter((m) => m.msg.t === 'frame');
    expect(frameMsgsDepois).toHaveLength(3);
    const enviadoDepois = frameMsgsDepois[2]!.msg as Extract<WorkerMsgToWorker, { t: 'frame' }>;
    expect(enviadoDepois.frameId).toBe(4);

    // Enfileira quadro 5 e recicla buf2: buf1 foi reaproveitado no pendente e é enviado agora.
    expect(ap!.desenhar(quadro(5))).toBe(true);
    d.enviarParaMain({ t: 'recycle', buffer: buf2 });
    const frame5 = d.msgs.filter((m) => m.msg.t === 'frame')[3]!.msg as Extract<WorkerMsgToWorker, { t: 'frame' }>;
    expect(frame5.frameId).toBe(5);
    expect(frame5.buffer).toBe(buf1);

    ap!.redimensionar(1920, 1080);
    expect(d.msgs.some((m) => m.msg.t === 'resize' && m.msg.width === 1920 && m.msg.height === 1080)).toBe(true);

    ap!.destruir();
    expect(d.terminate).toHaveBeenCalledTimes(1);
    expect(ap!.desenhar(quadro(6))).toBe(false);
  });

  it('sonda negativa de OffscreenCanvas WebGL cai para main thread sem chamar transferControlToOffscreen', () => {
    (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class {
      getContext(): null {
        return null;
      }
    };
    resetarSondaOffscreenParaTeste();
    const d = criarDublesWorker();
    expect(criarApresentadorWorker(d.canvas, { criarWorker: () => d.worker })).toBeNull();
    expect(d.canvas.transferControlToOffscreen).not.toHaveBeenCalled();

    const ctx2d = {
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
    };
    const canvasMain = {
      width: 100,
      height: 100,
      getContext: (t: string) => (t === '2d' ? ctx2d : null),
      transferControlToOffscreen: vi.fn(),
    };
    const ap = criarApresentadorPrevia(canvasMain);
    expect(ap).not.toBeNull();
    expect(ap!.descricao).toBe('canvas2d');
    expect(canvasMain.transferControlToOffscreen).not.toHaveBeenCalled();
  });

  it('erro assíncrono no worker chama aoFalhar, encerra o worker e recusa novos quadros', () => {
    const d = criarDublesWorker();
    const falhas: string[] = [];
    const ap = criarApresentadorWorker(d.canvas, {
      criarWorker: () => d.worker,
      aoFalhar: (m) => falhas.push(m),
      readyTimeoutMs: 0,
    });
    expect(ap).not.toBeNull();
    d.enviarParaMain({ t: 'error', reason: 'offscreen_sem_webgl' });
    expect(falhas).toEqual(['offscreen_sem_webgl']);
    expect(d.terminate).toHaveBeenCalledTimes(1);
    expect(ap!.desenhar(quadro(1))).toBe(false);
  });

  it('sob backpressure reutiliza o mesmo pendenteBuffer sem alocar a cada quadro descartado', () => {
    const d = criarDublesWorker();
    const ap = criarApresentadorWorker(d.canvas, { criarWorker: () => d.worker, readyTimeoutMs: 0 });
    expect(ap).not.toBeNull();
    d.enviarParaMain({ t: 'ready', descricao: 'worker-webgl2' });

    const RealArrayBuffer = globalThis.ArrayBuffer;
    let allocs = 0;
    const SpyAB = new Proxy(RealArrayBuffer, {
      construct(target, args) {
        allocs += 1;
        return new target(...(args as [number]));
      },
    });
    (globalThis as { ArrayBuffer: ArrayBufferConstructor }).ArrayBuffer = SpyAB;
    try {
      expect(ap!.desenhar(quadro(1, 4, 4))).toBe(true);
      expect(ap!.desenhar(quadro(2, 4, 4))).toBe(true);
      const allocsEmVoo = allocs;
      expect(allocsEmVoo).toBe(2);

      // Envia vários quadros descartados em rajada: apenas 1 buffer pendente pode ser alocado e reutilizado.
      for (let i = 3; i <= 10; i += 1) {
        expect(ap!.desenhar(quadro(i, 4, 4))).toBe(true);
      }
      expect(allocs - allocsEmVoo).toBe(1);
    } finally {
      (globalThis as { ArrayBuffer: ArrayBufferConstructor }).ArrayBuffer = RealArrayBuffer;
    }
  });
});
