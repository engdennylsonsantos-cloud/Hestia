/**
 * Tipos públicos e do documento JSON do exportador `.glb` (`glbCore.ts`, limite de linhas de
 * `docs/01 §9`). Ficam aqui para os módulos do exportador não dependerem do núcleo.
 */

import type { RenderCamera, SceneCamera } from '@hestia/plugin-api';

/** Nó genérico do documento glTF (o contrato é validado pelo consumidor, não pelo exportador). */
export type GltfJson = Record<string, unknown>;

/** Bytes brutos de imagem embutidos no chunk BIN do .glb. */
export interface TexturaBytesGlb {
  bytes: Uint8Array;
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
}

export interface OpcoesGlb {
  camera?: RenderCamera | SceneCamera;
  texturasBytes?: ReadonlyMap<string, TexturaBytesGlb>;
  generator?: string;
}

export interface ResumoGlb {
  malhas: number;
  nos: number;
  materiais: number;
  texturas: number;
  luzes: number;
  triangulos: number;
  temCamera: boolean;
}

export interface ResultadoGlb {
  bytes: Uint8Array;
  resumo: ResumoGlb;
}
