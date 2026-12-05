/**
 * Barra do palco da prévia nativa (r12 — FP-08).
 *
 * Botões (Pausar/Galeria/Capturar) e indicadores (estado, amostras/alvo, fps, ms de quadro, ms de
 * GPU, escala e nível) vivem ABAIXO do retângulo reservado à superfície wgpu, nunca sobre ele: a
 * janela filha cobre só a área, então a barra não precisa de oclusor nem de recorte — o texto fica
 * sempre legível e os alvos de toque sempre livres. No modo web/canvas o palco continua usando o
 * `RenderHud` flutuante; a barra só existe com `renderNativo()` ligado (FP-07).
 *
 * Os valores vêm do store (`renderView.nativo`, espelho transitório de `render:state`/
 * `render:stats` — FP-05/FP-07). `formatarDesempenho` e `textoBarra` são puros no idioma: a vista é
 * só apresentação. Sem CSS inline (`UI §1.6`): classes `bpn-*` da folha própria.
 */

import { type ReactElement } from 'react';
import { fmtNum, t, useT, type Dict, type Lang } from '../../editor/i18n.ts';
import type { ModoRenderNativo } from '../../render/nativo/eventosNativos.ts';
import './barraPalcoNativa.css';

/** Nível de prévia do painel (FP-08: o segmento "nível" da barra; `renderViewSessao.preview`). */
export type NivelPrevia = 'draft' | 'balanced' | 'high';

/** Medidas de desempenho para a barra; `null` = o host ainda não falou daquele campo. */
export interface DesempenhoPalco {
  fps: number;
  frameMs: number | null;
  /** `null` quando o backend não tem cronômetro de GPU (`render:stats.gpuMs`). */
  gpuMs: number | null;
  /** Escala de render 0..1 (1 = 100%); `null` sem `render:stats`. */
  renderScale: number | null;
}

const ROTULO_ESTADO: Record<ModoRenderNativo, keyof Dict> = {
  interactive: 'rv_area_estado_interativo',
  refining: 'rv_area_estado_refinando',
  converged: 'rv_area_estado_convergido',
};

const ROTULO_NIVEL: Record<NivelPrevia, keyof Dict> = {
  draft: 'render.level.draft',
  balanced: 'render.level.balanced',
  high: 'render.level.high',
};

/**
 * Segmentos de desempenho da barra (puro): `59 fps`, `16,8 ms`, `GPU 12,3 ms` (só com cronômetro),
 * escala em `%` (`renderScale × 100` arredondado). fps inválido vira `0`; `frameMs`/`gpuMs`/
 * `renderScale` nulos saem de cena — antes do primeiro `render:stats` a barra não inventa medida.
 */
export function formatarDesempenho(lang: Lang, d: DesempenhoPalco): string[] {
  const fps = Number.isFinite(d.fps) && d.fps > 0 ? Math.round(d.fps) : 0;
  const out = [t(lang, 'render.perf.fps', { n: fps })];
  if (typeof d.frameMs === 'number' && Number.isFinite(d.frameMs) && d.frameMs >= 0) {
    out.push(t(lang, 'render.perf.frame', { n: fmtNum(d.frameMs, 1, lang) }));
  }
  if (typeof d.gpuMs === 'number' && Number.isFinite(d.gpuMs) && d.gpuMs >= 0) {
    out.push(t(lang, 'render.perf.gpu', { n: fmtNum(d.gpuMs, 1, lang) }));
  }
  if (typeof d.renderScale === 'number' && Number.isFinite(d.renderScale) && d.renderScale > 0) {
    out.push(t(lang, 'render.perf.scale', { n: Math.round(d.renderScale * 100) }));
  }
  return out;
}

export interface BarraPalcoNativaProps {
  /** Último `render:state.mode`; `null` = o host ainda não falou (texto de espera). */
  estado: ModoRenderNativo | null;
  /** Amostras acumuladas e alvo (`render:state`); sem estado, não aparecem. */
  amostras: number;
  amostrasAlvo: number;
  /** 0.2.8: captura final em andamento — o contador de amostras sai do texto (só tooltip) para não duplicar o "Refinando… NN %". */
  ocultarAmostras?: boolean;
  /** Medidas do tique (`render:stats`). */
  desempenho: DesempenhoPalco;
  /** Nível de prévia escolhido no painel (Qualidade). */
  nivel: NivelPrevia;
  pausado: boolean;
  onPausar?: () => void;
  onGaleria?: () => void;
  onCapturar?: () => void;
  /** Motivo curto no `title` do botão de captura bloqueado (como no HUD). */
  capturaBloqueada?: string | null;
}

/** Amostras acumuladas e alvo (`render:state`), no idioma. */
export function textoAmostras(lang: Lang, p: Pick<BarraPalcoNativaProps, 'amostras' | 'amostrasAlvo'>): string {
  return p.amostrasAlvo > 0
    ? t(lang, 'rv_area_amostras_alvo', { n: p.amostras, m: p.amostrasAlvo })
    : t(lang, 'rv_area_amostras', { n: p.amostras });
}

/** Linha de texto da barra: estado, amostras/alvo, desempenho e nível, unidos por ` · `. */
export function textoBarra(
  lang: Lang,
  p: Pick<BarraPalcoNativaProps, 'estado' | 'amostras' | 'amostrasAlvo' | 'desempenho' | 'nivel'> & { ocultarAmostras?: boolean },
): string {
  const partes: string[] = [];
  if (p.estado) {
    partes.push(t(lang, ROTULO_ESTADO[p.estado]));
    if (!p.ocultarAmostras) partes.push(textoAmostras(lang, p));
  } else {
    partes.push(t(lang, 'rv_barra_espera'));
  }
  partes.push(...formatarDesempenho(lang, p.desempenho));
  partes.push(t(lang, 'rv_barra_nivel', { n: t(lang, ROTULO_NIVEL[p.nivel]) }));
  return partes.join(' · ');
}

export function BarraPalcoNativa(props: BarraPalcoNativaProps): ReactElement {
  const { lang } = useT();
  const rotuloPausa = props.pausado ? t(lang, 'rv_session_resume') : t(lang, 'rv_session_pause');
  const rotuloGaleria = t(lang, 'render.hud.galeria');
  const rotuloCapturar = t(lang, 'rv_capture_still');
  return (
    <div className="bpn-barra" role="group" aria-label={t(lang, 'rv_barra_aria')} data-pausado={props.pausado}>
      <span className="bpn-estado" title={props.ocultarAmostras && props.estado ? textoAmostras(lang, props) : undefined}>
        {textoBarra(lang, props)}
      </span>
      {/* Os mesmos três alvos do HUD (32 px, 44 no toque), agora fora do retângulo nativo. */}
      <div className="bpn-acoes" role="group" aria-label={t(lang, 'rv_aria_hud_actions')}>
        <button
          type="button"
          className="bpn-btn"
          aria-label={rotuloPausa}
          aria-pressed={props.pausado}
          title={rotuloPausa}
          disabled={!props.onPausar}
          onClick={props.onPausar}
        >
          <span aria-hidden="true">{props.pausado ? '▶' : '❚❚'}</span>
        </button>
        <button
          type="button"
          className="bpn-btn"
          aria-label={rotuloGaleria}
          title={rotuloGaleria}
          disabled={!props.onGaleria}
          onClick={props.onGaleria}
        >
          <span aria-hidden="true">▦</span>
        </button>
        <button
          type="button"
          className="bpn-btn"
          aria-label={rotuloCapturar}
          title={props.capturaBloqueada ?? rotuloCapturar}
          disabled={!props.onCapturar || !!props.capturaBloqueada}
          onClick={props.onCapturar}
        >
          <span aria-hidden="true">◉</span>
        </button>
      </div>
    </div>
  );
}
