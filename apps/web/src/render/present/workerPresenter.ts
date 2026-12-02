/**
 * Apresentador off-main-thread por Worker + OffscreenCanvas (0.2.8 — B1).
 *
 * Mantém no máximo 2 quadros em voo (`inFlight <= 2`, latest-wins para excedentes) e reaproveita
 * `ArrayBuffer` devolvidos pelo worker (e um único `pendenteBuffer` sob backpressure) para não
 * gerar lixo de 8,3 MB na linha principal. Inclui sonda segura de WebGL em `OffscreenCanvas`
 * antes de transferir o controle do `<canvas>` real e callback `aoFalhar` para fallback estável.
 */

import type { ApresentadorPrevia, CanvasDesenho, QuadroApresentavel } from './frame.ts';
import { diag } from '../integracao/diagRender.ts';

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
  /** Dispara em falha assíncrona do worker (`error`, `onerror` ou timeout de `ready`). */
  aoFalhar?: (motivo: string) => void;
  /** Prazo máximo para o worker responder `ready` (default 2000 ms; 0 = desliga). */
  readyTimeoutMs?: number;
}

const MAX_EM_VOO = 2;
const READY_TIMEOUT_MS = 2_000;

interface MetaQuadro {
  frameId: number;
  width: number;
  height: number;
  stride: number;
  format: 'rgba8' | 'bgra8';
  colorSpace: 'srgb' | 'linear';
  byteLength: number;
}

let offscreenWebglSuportado: boolean | null = null;

/** Apenas para testes: limpa o cache da sonda de OffscreenCanvas WebGL. */
export function resetarSondaOffscreenParaTeste(): void {
  offscreenWebglSuportado = null;
}

/**
 * Sonda não-destrutiva: testa num `OffscreenCanvas(1, 1)` descartável se WebGL2/WebGL funciona
 * sem tocar no `<canvas>` real (WebKitGTK implementa `transferControlToOffscreen`, mas retorna
 * `null` para WebGL em `OffscreenCanvas`).
 */
export function suportaOffscreenWebgl(): boolean {
  if (offscreenWebglSuportado !== null) return offscreenWebglSuportado;
  if (typeof OffscreenCanvas !== 'function') {
    offscreenWebglSuportado = false;
    return false;
  }
  try {
    const probe = new OffscreenCanvas(1, 1);
    const gl2 = probe.getContext('webgl2', { antialias: false, depth: false, stencil: false }) as {
      getExtension?(name: string): { loseContext?(): void } | null;
    } | null;
    if (gl2) {
      gl2.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      offscreenWebglSuportado = true;
      return true;
    }
    const gl1 = probe.getContext('webgl', { antialias: false, depth: false, stencil: false }) as {
      getExtension?(name: string): { loseContext?(): void } | null;
    } | null;
    if (gl1) {
      gl1.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      offscreenWebglSuportado = true;
      return true;
    }
  } catch {
    // Sem suporte WebGL em OffscreenCanvas.
  }
  offscreenWebglSuportado = false;
  return false;
}

export class ApresentadorWorker implements ApresentadorPrevia {
  readonly descricao = 'worker-offscreen-webgl';
  private readonly pool: ArrayBuffer[] = [];
  private emVoo = 0;
  private pendenteMeta: MetaQuadro | null = null;
  private pendenteBuffer: ArrayBuffer | null = null;
  private destruido = false;
  private falhou = false;
  private pronto = false;
  private timerReady: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly worker: WorkerLike,
    private readonly aoFalhar?: (motivo: string) => void,
    readyTimeoutMs = READY_TIMEOUT_MS,
  ) {
    if (readyTimeoutMs > 0 && typeof setTimeout === 'function') {
      this.timerReady = setTimeout(() => {
        this.timerReady = null;
        if (!this.pronto && !this.destruido && !this.falhou) {
          this.marcarFalha('worker_ready_timeout');
        }
      }, readyTimeoutMs);
    }

    worker.onmessage = ({ data: msg }) => {
      if (this.destruido) return;
      if (msg.t === 'ready') {
        this.pronto = true;
        this.limparTimerReady();
      } else if (msg.t === 'recycle') {
        this.emVoo = Math.max(0, this.emVoo - 1);
        this.guardarBuffer(msg.buffer);
        this.despacharPendente();
      } else if (msg.t === 'error') {
        this.marcarFalha(msg.reason);
      }
    };
    worker.onerror = (ev) => {
      const msg = (ev as { message?: string } | null)?.message ?? 'worker_onerror';
      this.marcarFalha(msg);
    };
  }

  desenhar(quadro: QuadroApresentavel): boolean {
    if (this.destruido || this.falhou) return false;
    const { width, height, pixels } = quadro;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return false;
    const bytes = width * height * 4;
    if (pixels.length < bytes) return false;

    if (this.emVoo >= MAX_EM_VOO) {
      if (!this.pendenteBuffer || this.pendenteBuffer.byteLength < bytes) {
        this.pendenteBuffer = this.adquirirBuffer(bytes);
      }
      new Uint8Array(this.pendenteBuffer, 0, bytes).set(pixels.subarray(0, bytes));
      this.pendenteMeta = {
        frameId: quadro.frameId,
        width,
        height,
        stride: quadro.stride,
        format: quadro.format,
        colorSpace: quadro.colorSpace,
        byteLength: bytes,
      };
      return true;
    }

    this.enviar(quadro, pixels.subarray(0, bytes));
    return true;
  }

  redimensionar(largura: number, altura: number): void {
    if (this.destruido || this.falhou || !Number.isInteger(largura) || !Number.isInteger(altura) || largura <= 0 || altura <= 0) {
      return;
    }
    this.worker.postMessage({ t: 'resize', width: largura, height: altura });
  }

  destruir(): void {
    if (this.destruido) return;
    this.destruido = true;
    this.limparTimerReady();
    this.pendenteMeta = null;
    this.pendenteBuffer = null;
    this.pool.length = 0;
    try {
      this.worker.postMessage({ t: 'destroy' });
    } catch {
      // Worker pode já ter encerrado.
    }
    this.worker.terminate();
  }

  private limparTimerReady(): void {
    if (this.timerReady === null) return;
    clearTimeout(this.timerReady);
    this.timerReady = null;
  }

  private marcarFalha(motivo: string): void {
    if (this.falhou || this.destruido) return;
    this.falhou = true;
    this.limparTimerReady();
    diag(`present: worker fallback=${motivo}`);
    this.destruir();
    this.aoFalhar?.(motivo);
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

  private enviar(quadro: Omit<QuadroApresentavel, 'pixels'>, slice: Uint8Array): void {
    const buffer = this.adquirirBuffer(slice.byteLength);
    new Uint8Array(buffer, 0, slice.byteLength).set(slice);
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
        byteOffset: 0,
        byteLength: slice.byteLength,
      },
      [buffer],
    );
  }

  private despacharPendente(): void {
    if (this.destruido || this.falhou || this.emVoo >= MAX_EM_VOO || !this.pendenteMeta || !this.pendenteBuffer) return;
    const meta = this.pendenteMeta;
    const buffer = this.pendenteBuffer;
    this.pendenteMeta = null;
    this.pendenteBuffer = this.pool.pop() ?? null;
    this.emVoo += 1;
    this.worker.postMessage(
      {
        t: 'frame',
        frameId: meta.frameId,
        width: meta.width,
        height: meta.height,
        stride: meta.stride,
        format: meta.format,
        colorSpace: meta.colorSpace,
        buffer,
        byteOffset: 0,
        byteLength: meta.byteLength,
      },
      [buffer],
    );
  }
}

export function criarApresentadorWorker(
  canvas: CanvasDesenho,
  opcoes: OpcoesApresentadorWorker = {},
): ApresentadorPrevia | null {
  const alvo = canvas as CanvasComOffscreen;
  if (typeof alvo.transferControlToOffscreen !== 'function') return null;
  if (!opcoes.criarWorker && typeof Worker !== 'function') return null;
  // Quando há `OffscreenCanvas` real (navegador/WebKitGTK) ou produção, sonda WebGL antes de transferir o canvas.
  if ((!opcoes.criarWorker || typeof OffscreenCanvas === 'function') && !suportaOffscreenWebgl()) {
    return null;
  }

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

  const apresentador = new ApresentadorWorker(worker, opcoes.aoFalhar, opcoes.readyTimeoutMs);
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
