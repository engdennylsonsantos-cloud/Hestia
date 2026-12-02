/**
 * Testes unitários do apresentador em Worker + OffscreenCanvas (`workerPresenter.ts`, B1).
 */

import { describe, expect, it, vi } from 'vitest';
import type { QuadroApresentavel } from './frame.ts';
import {
  criarApresentadorWorker,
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

    // Devolver o primeiro buffer despacha automaticamente o quadro 4 (último pendente).
    d.enviarParaMain({ t: 'recycle', buffer: buf1 });
    const frameMsgsDepois = d.msgs.filter((m) => m.msg.t === 'frame');
    expect(frameMsgsDepois).toHaveLength(3);
    const enviadoDepois = frameMsgsDepois[2]!.msg as Extract<WorkerMsgToWorker, { t: 'frame' }>;
    expect(enviadoDepois.frameId).toBe(4);
    expect(enviadoDepois.buffer).toBe(buf1);

    ap!.redimensionar(1920, 1080);
    expect(d.msgs.some((m) => m.msg.t === 'resize' && m.msg.width === 1920 && m.msg.height === 1080)).toBe(true);

    ap!.destruir();
    expect(d.terminate).toHaveBeenCalledTimes(1);
    expect(ap!.desenhar(quadro(5))).toBe(false);
  });
});
