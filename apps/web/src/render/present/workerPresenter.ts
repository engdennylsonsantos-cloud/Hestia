/**
 * Apresentador off-main-thread por Worker + OffscreenCanvas (0.2.8 — B1).
 *
 * Mantém no máximo 2 quadros em voo (`inFlight <= 2`, latest-wins para excedentes) e reaproveita
 * `ArrayBuffer` devolvidos pelo worker para não gerar lixo de memória na linha principal.
 */

import type { ApresentadorPrevia, CanvasDesenho, QuadroApresentavel } from './frame.ts';

export type WorkerMsgToWorker =
  | { t: 'init'; canvas: OffscreenCanvas; width: number; height: number }
  | {
      t: 'frame';
      frameId: number;
      width: number;
      height: number;
      stride: number;
      format: 'rgba8' | 'bgra8';
      colorSpace: 'srgb' | 'linear';
      buffer: ArrayBuffer;
      byteOffset: number;
      byteLength: number;
    }
  | { t: 'resize'; width: number; height: number }
  | { t: 'destroy' };

export type WorkerMsgToMain =
  | { t: 'ready'; descricao: string }
  | { t: 'recycle'; buffer: ArrayBuffer }
  | { t: 'error'; reason: string };

export interface WorkerLike {
  onmessage: ((ev: { data: WorkerMsgToMain }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  postMessage(msg: WorkerMsgToWorker, transfer?: Transferable[]): void;
  terminate(): void;
}

export interface CanvasComOffscreen extends CanvasDesenho {
  transferControlToOffscreen?(): OffscreenCanvas;
}

export interface OpcoesApresentadorWorker {
  criarWorker?: () => WorkerLike;
}

const MAX_EM_VOO = 2;

interface QuadroCopiado {
  frameId: number;
  width: number;
  height: number;
  stride: number;
  format: 'rgba8' | 'bgra8';
  colorSpace: 'srgb' | 'linear';
  buffer: ArrayBuffer;
  byteOffset: number;
  byteLength: number;
}

export class ApresentadorWorker implements ApresentadorPrevia {
  readonly descricao = 'worker-offscreen-webgl';
  private readonly pool: ArrayBuffer[] = [];
  private emVoo = 0;
  private pendente: QuadroCopiado | null = null;
  private destruido = false;
  private falhou = false;

  constructor(private readonly worker: WorkerLike) {
    worker.onmessage = ({ data: msg }) => {
      if (this.destruido) return;
      if (msg.t === 'recycle') {
        this.emVoo = Math.max(0, this.emVoo - 1);
        this.guardarBuffer(msg.buffer);
        this.despacharPendente();
      } else if (msg.t === 'error') {
        this.falhou = true;
      }
    };
    worker.onerror = () => {
      this.falhou = true;
    };
  }

  desenhar(quadro: QuadroApresentavel): boolean {
    if (this.destruido || this.falhou) return false;
    const { width, height, pixels } = quadro;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return false;
    const bytes = width * height * 4;
    if (pixels.length < bytes) return false;
    const slice = pixels.subarray(0, bytes);
    const podeTransferir = quadro.transferivel === true && pixels.buffer instanceof ArrayBuffer;

    if (this.emVoo >= MAX_EM_VOO) {
      let buffer: ArrayBuffer;
      let byteOffset = 0;
      if (podeTransferir) {
        if (this.pendente) this.guardarBuffer(this.pendente.buffer);
        buffer = pixels.buffer as ArrayBuffer;
        byteOffset = pixels.byteOffset;
      } else {
        if (this.pendente && this.pendente.buffer.byteLength >= bytes) {
          buffer = this.pendente.buffer;
        } else {
          if (this.pendente) this.guardarBuffer(this.pendente.buffer);
          buffer = this.adquirirBuffer(bytes);
        }
        new Uint8Array(buffer, 0, bytes).set(slice);
      }
      this.pendente = {
        frameId: quadro.frameId,
        width,
        height,
        stride: quadro.stride,
        format: quadro.format,
        colorSpace: quadro.colorSpace,
        buffer,
        byteOffset,
        byteLength: bytes,
      };
      return true;
    }

    if (podeTransferir) {
      this.enviarBuffer(quadro, pixels.buffer as ArrayBuffer, pixels.byteOffset, bytes);
    } else {
      const buffer = this.adquirirBuffer(bytes);
      new Uint8Array(buffer, 0, bytes).set(slice);
      this.enviarBuffer(quadro, buffer, 0, bytes);
    }
    return true;
  }

  redimensionar(largura: number, altura: number): void {
    if (this.destruido || !Number.isInteger(largura) || !Number.isInteger(altura) || largura <= 0 || altura <= 0) {
      return;
    }
    this.worker.postMessage({ t: 'resize', width: largura, height: altura });
  }

  destruir(): void {
    if (this.destruido) return;
    this.destruido = true;
    this.pendente = null;
    this.pool.length = 0;
    try {
      this.worker.postMessage({ t: 'destroy' });
    } catch {
      // Worker pode já ter encerrado.
    }
    this.worker.terminate();
  }

  private adquirirBuffer(bytes: number): ArrayBuffer {
    while (this.pool.length > 0) {
      const candidato = this.pool.pop()!;
      if (candidato.byteLength >= bytes) return candidato;
    }
    return new ArrayBuffer(bytes);
  }

  private guardarBuffer(buffer: ArrayBuffer): void {
    if (this.pool.length < MAX_EM_VOO + 2) {
      this.pool.push(buffer);
    }
  }

  private enviarBuffer(
    quadro: Omit<QuadroApresentavel, 'pixels'>,
    buffer: ArrayBuffer,
    byteOffset: number,
    byteLength: number,
  ): void {
    this.emVoo += 1;
    this.worker.postMessage(
      {
        t: 'frame',
        frameId: quadro.frameId,
        width: quadro.width,
        height: quadro.height,
        stride: quadro.stride,
        format: quadro.format,
        colorSpace: quadro.colorSpace,
        buffer,
        byteOffset,
        byteLength,
      },
      [buffer],
    );
  }

  private despacharPendente(): void {
    if (this.destruido || this.falhou || this.emVoo >= MAX_EM_VOO || !this.pendente) return;
    const prox = this.pendente;
    this.pendente = null;
    this.enviarBuffer(prox, prox.buffer, prox.byteOffset, prox.byteLength);
  }
}

export function criarApresentadorWorker(
  canvas: CanvasDesenho,
  opcoes: OpcoesApresentadorWorker = {},
): ApresentadorPrevia | null {
  const alvo = canvas as CanvasComOffscreen;
  if (typeof alvo.transferControlToOffscreen !== 'function') return null;
  if (!opcoes.criarWorker && typeof Worker !== 'function') return null;

  let offscreen: OffscreenCanvas;
  try {
    offscreen = alvo.transferControlToOffscreen();
  } catch {
    return null;
  }

  let worker: WorkerLike;
  try {
    worker =
      opcoes.criarWorker?.() ??
      (new Worker(new URL('./previa.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike);
  } catch {
    return null;
  }

  const apresentador = new ApresentadorWorker(worker);
  try {
    worker.postMessage(
      { t: 'init', canvas: offscreen, width: canvas.width, height: canvas.height },
      [offscreen as unknown as Transferable],
    );
  } catch {
    apresentador.destruir();
    return null;
  }
  return apresentador;
}
