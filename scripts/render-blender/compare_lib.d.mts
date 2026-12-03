export interface ImagemRgba {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface DiferencaLuminancia {
  meanHestia: number;
  meanBlender: number;
  meanDiff: number;
  bias: number;
  rmse: number;
  linearMeanHestia: number;
  linearMeanBlender: number;
  linearMeanDiff: number;
}

export interface EstatisticasDeltaE {
  mean: number;
  p95: number;
  max: number;
}

export interface TemposAvaliacao {
  hestiaMs: number | null;
  blenderMs: number | null;
  speedup: number | null;
}

export interface ResultadoAvaliacao {
  id: string;
  name: string;
  aspect: string;
  description: string;
  width: number;
  height: number;
  lumDiff: DiferencaLuminancia;
  deltaE: EstatisticasDeltaE;
  ssim: number;
  nota: number;
  tempos: TemposAvaliacao;
  hestiaImg: ImagemRgba;
  blenderImg: ImagemRgba;
  heatmapImg: ImagemRgba;
  tripticoImg: ImagemRgba;
}

export interface Lacuna {
  prioridade: number;
  id: string;
  name: string;
  aspect: string;
  nota: number;
  ssim: number;
  deltaEMean: number;
  deltaEP95: number;
  lumMeanDiff: number;
  lumBias: number;
  diagnostico: string;
}

export interface OpcoesAvaliacao {
  id: string;
  name: string;
  aspect: string;
  description?: string;
  hestiaImg: ImagemRgba;
  blenderImg: ImagemRgba;
  metaHestia?: { elapsedMs?: number };
  metaBlender?: { elapsedMs?: number };
}

export declare function diferencaLuminancia(a: ImagemRgba, b: ImagemRgba): DiferencaLuminancia;
export declare function calcularNotaAspecto(entrada: {
  ssim: number;
  deltaEMean: number;
  lumMeanDiff: number;
}): number;
export declare function comporTriptico(
  hestia: ImagemRgba,
  blender: ImagemRgba,
  diferenca: ImagemRgba,
): ImagemRgba;
export declare function avaliarParImagens(opcoes: OpcoesAvaliacao): ResultadoAvaliacao;
export declare function ranquearLacunas(resultados: readonly ResultadoAvaliacao[]): Lacuna[];
