/**
 * Ponteiro sobre a imagem nativa e "soltar material" (r14 / FP-12).
 *
 * O arrastar HTML5 do painel (`MaterialSphereThumb`) não atravessa a janela X filha: ela nunca
 * recebe o `drop`. Em vez dele, a interface escuta `dragstart`/`dragend` do documento; no `dragend`
 * pergunta ao host (`render_ponteiro_na_area`, `XQueryPointer`) onde o ponteiro está. Se está sobre
 * a imagem — e não sob um menu web —, vira o mesmo `onDropMaterial(id, nx, ny)` do canvas.
 *
 * Mesma convenção de `invoke` de `enviarViewportRect.ts` (sem `@tauri-apps/api`); fora do Tauri o
 * consultor devolve `null` e nada acontece.
 */

import { invokeDoViewport, type ObterInvokeViewport } from '../viewport/enviarViewportRect.ts';
import { normalizarPontoNaArea, type PontoNormalizado } from './entradaNativa.ts';

/** Nome do comando Tauri (`render_nativo::render_ponteiro_na_area`). */
export const COMANDO_PONTEIRO_NA_AREA = 'render_ponteiro_na_area';

export const TIPO_MATERIAL_ARRASTADO = 'application/x-hestia-material';

/** Ponteiro em px CSS relativos à área, ou `null` (fora da imagem, sob menu, sem prévia nativa). */
export type ConsultarPonteiro = () => Promise<{ x: number; y: number } | null>;

/** Consulta o host. Nunca rejeita: qualquer falha vira `null`. */
export function criarConsultaPonteiro(obterInvoke: ObterInvokeViewport = invokeDoViewport): ConsultarPonteiro {
  return async () => {
    const invoke = obterInvoke();
    if (!invoke) return null;
    try {
      const r = await invoke(COMANDO_PONTEIRO_NA_AREA);
      if (!r || typeof r !== 'object') return null;
      const { x, y } = r as { x?: unknown; y?: unknown };
      return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    } catch {
      return null;
    }
  };
}

/** O mínimo do `Document` usado (testável sem DOM). */
export interface DocumentoArrasto {
  addEventListener(tipo: string, ouvinte: (evento: EventoArrasto) => void): void;
  removeEventListener(tipo: string, ouvinte: (evento: EventoArrasto) => void): void;
}

export interface EventoArrasto {
  dataTransfer?: { getData(tipo: string): string } | null;
}

export interface OpcoesSoltarMaterial {
  documento: DocumentoArrasto;
  consultar: ConsultarPonteiro;
  /** Tamanho CSS da área da imagem; `null` antes da montagem. */
  area: () => { width: number; height: number } | null;
  aoSoltar: (materialId: string, ponto: PontoNormalizado) => void;
}

/** Id do material de um arrasto (os dois tipos que o thumb grava); `''` sem material. */
export function materialDoArrasto(evento: EventoArrasto): string {
  try {
    return evento.dataTransfer?.getData(TIPO_MATERIAL_ARRASTADO) || '';
  } catch {
    return '';
  }
}

/**
 * Liga `dragstart`/`dragend`; devolve o cancelamento. O `text/plain` genérico é ignorado de
 * propósito (qualquer arrasto de texto o usa): só o tipo do Hestia vale.
 */
export function ligarSoltarMaterialNativo(opcoes: OpcoesSoltarMaterial): () => void {
  let materialId = '';
  const aoIniciar = (evento: EventoArrasto): void => {
    materialId = materialDoArrasto(evento);
  };
  const aoTerminar = (): void => {
    const id = materialId;
    materialId = '';
    if (!id) return;
    void opcoes.consultar().then((ponteiro) => {
      const area = opcoes.area();
      if (!ponteiro || !area) return;
      const ponto = normalizarPontoNaArea(ponteiro, area);
      if (ponto) opcoes.aoSoltar(id, ponto);
    });
  };
  opcoes.documento.addEventListener('dragstart', aoIniciar);
  opcoes.documento.addEventListener('dragend', aoTerminar);
  return () => {
    opcoes.documento.removeEventListener('dragstart', aoIniciar);
    opcoes.documento.removeEventListener('dragend', aoTerminar);
  };
}
