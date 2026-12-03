/**
 * Exportador glTF 2.0 binario (.glb) a partir do projeto ou do conteudo de cena (`SceneContentComLuzes` / `SceneSnapshot`).
 *
 * O nucleo puro vive em `./glbCore.ts` para permitir reuso direto em scripts Node sem dependencias de runtime do editor.
 */

import type { Project } from '@hestia/model';
import type { RenderCamera } from '@hestia/plugin-api';
import { montarCenaDoProjeto } from '../integracao/cenaHost.ts';
import { cameraDaCenaDoProjeto } from '../integracao/exportarCenaProjeto.ts';
import { cameraInicial } from '../camera/orbit.ts';
import {
  exportarCenaParaGlb,
  hexSrgbParaLinear,
  parsearGlb,
  type OpcoesGlb,
  type ResultadoGlb,
  type ResumoGlb,
  type TexturaBytesGlb,
} from './glbCore.ts';

export {
  exportarCenaParaGlb,
  hexSrgbParaLinear,
  parsearGlb,
  type OpcoesGlb,
  type ResultadoGlb,
  type ResumoGlb,
  type TexturaBytesGlb,
};

/** Exporta um `Project` completo para `.glb` usando a mesma montagem de cena do render (`montarCenaDoProjeto`). */
export function exportarProjetoParaGlb(
  project: Project,
  opcoes: { camera?: RenderCamera; texturasBytes?: ReadonlyMap<string, TexturaBytesGlb>; revision?: number } = {},
): ResultadoGlb {
  const cena = montarCenaDoProjeto(project, {
    camera: opcoes.camera ?? cameraInicial(null),
    revision: opcoes.revision ?? 1,
    projectId: `projeto:${project.name}`,
  });
  const camera = opcoes.camera ?? cameraDaCenaDoProjeto(project, cena);
  return exportarCenaParaGlb(cena, { camera, texturasBytes: opcoes.texturasBytes });
}
