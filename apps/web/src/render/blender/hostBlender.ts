/**
 * Ponte Tauri e preparacao de pedido para "Renderizar com Blender" (0.2.8).
 *
 * Isola o `invoke` dos comandos `blender_*` de `desktop/src-tauri/src/blender_render.rs` e prepara o
 * `.glb` a partir da mesma cena do render (`montarCenaDoProjeto` + `montarSettingsDoProjeto` +
 * camera ativa) com metadados compativeis com a galeria do Hestia.
 */

import type { Project } from '@hestia/model';
import type { RenderCamera } from '@hestia/plugin-api';
import type { PastaProjeto } from '../captura/pasta.ts';
import { criarMetadadosCaptura, type MetadadosCaptura } from '../captura/metadados.ts';
import { gerarPngProcedural } from '../integracao/proceduraisParaPng.ts';
import { montarCenaDoProjeto, montarSettingsDoProjeto } from '../integracao/cenaHost.ts';
import { cameraDaCenaDoProjeto, sessaoPadraoDoPainel } from '../integracao/exportarCenaProjeto.ts';
import { integracaoRenderView } from '../integracao/sessaoView.ts';
import { cameraInicial } from '../camera/orbit.ts';
import { exportarCenaParaGlb, type TexturaBytesGlb } from './exportarGlb.ts';

type Invoke = (comando: string, args?: Record<string, unknown>) => Promise<unknown>;

interface JanelaTauri {
  __TAURI__?: { core?: { invoke?: Invoke } };
  __TAURI_INTERNALS__?: { invoke?: Invoke };
}

function invokeDoTauri(): Invoke | null {
  const janela = globalThis as JanelaTauri;
  const invoke = janela.__TAURI__?.core?.invoke ?? janela.__TAURI_INTERNALS__?.invoke;
  return typeof invoke === 'function' ? invoke : null;
}

export const BLENDER_DOWNLOAD_URL = 'https://www.blender.org/download/';

export interface BlenderStatusHost {
  available: boolean;
  source: 'env' | 'config' | 'path' | 'system' | 'missing';
  path: string | null;
  version: string | null;
  downloadUrl: string;
}

export interface BlenderJobSnapshot {
  jobId: number;
  status: 'idle' | 'running' | 'done' | 'cancelled' | 'error';
  phase: string;
  fraction: number;
  sample: number;
  totalSamples: number;
  elapsedMs: number;
  outputPath: string | null;
  outputDir: string | null;
  fileName: string | null;
  error: string | null;
  downloadUrl: string | null;
}

export interface BlenderRenderRequestPayload {
  glbBase64: string;
  width: number;
  height: number;
  samples: number;
  format: 'PNG' | 'EXR';
  outputDir?: string;
  projeto?: PastaProjeto | null;
  skyMode: 'physical' | 'uniform' | 'none';
  sunLux: number;
  timeOfDay: number;
  date: string;
  lat: number;
  lon: number;
  tz: number;
  northOffset: number;
  exposureEv: number;
  fogDensity: number;
  fogHeight: number;
  tonemapping: 'agx' | 'aces';
  metadados: MetadadosCaptura;
}

export function emDesktopBlender(): boolean {
  return invokeDoTauri() !== null;
}

/** Converte `Uint8Array` para base64 em blocos para suportar `.glb` grandes sem estourar pilha. */
export function bytesParaBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i += CHUNK) {
    const sub = bytes.subarray(i, Math.min(i + CHUNK, bytes.byteLength));
    bin += String.fromCharCode(...sub);
  }
  return globalThis.btoa(bin);
}

function normalizarStatus(raw: unknown): BlenderStatusHost {
  const obj = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const src = obj.source;
  const source: BlenderStatusHost['source'] =
    src === 'env' || src === 'config' || src === 'path' || src === 'system' ? src : 'missing';
  return {
    available: obj.available === true,
    source,
    path: typeof obj.path === 'string' ? obj.path : null,
    version: typeof obj.version === 'string' ? obj.version : null,
    downloadUrl: typeof obj.downloadUrl === 'string' ? obj.downloadUrl : BLENDER_DOWNLOAD_URL,
  };
}

function normalizarJob(raw: unknown): BlenderJobSnapshot {
  const o = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const st = o.status;
  const status: BlenderJobSnapshot['status'] =
    st === 'running' || st === 'done' || st === 'cancelled' || st === 'error' ? st : 'idle';
  return {
    jobId: typeof o.jobId === 'number' ? o.jobId : 0,
    status,
    phase: typeof o.phase === 'string' ? o.phase : 'idle',
    fraction: typeof o.fraction === 'number' ? o.fraction : 0,
    sample: typeof o.sample === 'number' ? o.sample : 0,
    totalSamples: typeof o.totalSamples === 'number' ? o.totalSamples : 0,
    elapsedMs: typeof o.elapsedMs === 'number' ? o.elapsedMs : 0,
    outputPath: typeof o.outputPath === 'string' ? o.outputPath : null,
    outputDir: typeof o.outputDir === 'string' ? o.outputDir : null,
    fileName: typeof o.fileName === 'string' ? o.fileName : null,
    error: typeof o.error === 'string' ? o.error : null,
    downloadUrl: typeof o.downloadUrl === 'string' ? o.downloadUrl : null,
  };
}

export async function blenderStatusHost(): Promise<BlenderStatusHost> {
  const invoke = invokeDoTauri();
  if (!invoke) {
    return { available: false, source: 'missing', path: null, version: null, downloadUrl: BLENDER_DOWNLOAD_URL };
  }
  const res = await invoke('blender_status');
  return normalizarStatus(res);
}

export async function blenderPickExecutableHost(): Promise<string | null> {
  const invoke = invokeDoTauri();
  if (!invoke) return null;
  const picked = await invoke('blender_pick_executable');
  return typeof picked === 'string' && picked.length > 0 ? picked : null;
}

export async function blenderPickOutputDirHost(): Promise<string | null> {
  const invoke = invokeDoTauri();
  if (!invoke) return null;
  const picked = await invoke('blender_pick_output_dir');
  return typeof picked === 'string' && picked.length > 0 ? picked : null;
}

export async function blenderRenderStartHost(request: BlenderRenderRequestPayload): Promise<BlenderJobSnapshot> {
  const invoke = invokeDoTauri();
  if (!invoke) throw new Error('Blender headless so e suportado no aplicativo desktop');
  return normalizarJob(await invoke('blender_render_start', { request }));
}

export async function blenderRenderPollHost(): Promise<BlenderJobSnapshot> {
  const invoke = invokeDoTauri();
  if (!invoke) return normalizarJob(null);
  return normalizarJob(await invoke('blender_render_poll'));
}

export async function blenderRenderCancelHost(): Promise<BlenderJobSnapshot> {
  const invoke = invokeDoTauri();
  if (!invoke) return normalizarJob(null);
  return normalizarJob(await invoke('blender_render_cancel'));
}

export interface OpcoesPedidoBlender {
  width: number;
  height: number;
  samples: number;
  format: 'PNG' | 'EXR';
  outputDir?: string;
  projeto?: PastaProjeto | null;
  camera?: RenderCamera;
}

/**
 * Monta o `.glb` do projeto, materializa texturas procedurais disponiveis e empacota o pedido completo
 * para o Blender Cycles headless (`sky`, `sun`, `exposure`, `AgX`, metadados da galeria).
 */
export async function prepararRequisicaoBlender(
  project: Project,
  opcoes: OpcoesPedidoBlender,
): Promise<BlenderRenderRequestPayload> {
  const cameraSessao = integracaoRenderView().sessaoOuNula()?.cameraAtual();
  const base = montarCenaDoProjeto(project, {
    camera: opcoes.camera ?? cameraSessao ?? cameraInicial(null),
    revision: 1,
    projectId: `projeto:${project.name}`,
  });
  const camera = opcoes.camera ?? cameraSessao ?? cameraDaCenaDoProjeto(project, base);
  const settings = montarSettingsDoProjeto(project, sessaoPadraoDoPainel());

  const texturasBytes = new Map<string, TexturaBytesGlb>();
  for (const tex of base.textures) {
    const id = tex.id;
    const isProc = id.startsWith('proc:') || id.startsWith('comp_') || id.startsWith('basica:');
    if (!isProc) continue;
    try {
      const mat = await gerarPngProcedural(id);
      if (mat.ok) {
        texturasBytes.set(id, { bytes: mat.bytes, mime: 'image/png' });
      }
    } catch {
      // Textura procedural indisponivel fora do navegador cai graciosamente na cor base.
    }
  }

  const glb = exportarCenaParaGlb(base, { camera, texturasBytes });
  const atm = settings.atmosphere;
  const fmtExt = opcoes.format.toLowerCase() as 'png' | 'exr';
  const metadados = criarMetadadosCaptura({
    camera,
    settings,
    output: {
      width: opcoes.width,
      height: opcoes.height,
      samples: opcoes.samples,
      formats: [fmtExt],
    },
    imagem: `blender.${fmtExt}`,
    formato: fmtExt,
    criadoEmEpochMs: Date.now(),
    projetoNome: project.name || 'Projeto',
  });

  return {
    glbBase64: bytesParaBase64(glb.bytes),
    width: opcoes.width,
    height: opcoes.height,
    samples: opcoes.samples,
    format: opcoes.format,
    ...(opcoes.outputDir?.trim() ? { outputDir: opcoes.outputDir.trim() } : {}),
    ...(opcoes.projeto ? { projeto: opcoes.projeto } : {}),
    skyMode: 'physical',
    sunLux: Math.max(0, atm.sun.intensity) * 100_000,
    timeOfDay: atm.timeOfDay,
    date: atm.date,
    lat: atm.latitude,
    lon: atm.longitude,
    tz: atm.timeZone,
    northOffset: atm.trueNorthOffset,
    exposureEv: atm.exposure.mode === 'manual' ? atm.exposure.ev : 0,
    fogDensity: atm.fog.density,
    fogHeight: atm.fog.height,
    tonemapping: 'agx',
    metadados,
  };
}
