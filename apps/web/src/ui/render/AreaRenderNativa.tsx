/**
 * Área reservada ao render nativo (r02 — frente do renderizador na 0.2.8).
 *
 * O div ocupa todo o espaço disponível e é transparente: é o retângulo que a interface reserva para
 * a superfície wgpu desenhada direto na janela. Nada de canvas nem imagem pela web — só o texto
 * discreto de estado (modo, amostras/alvo, fps) por cima, resolvido pelo dicionário no idioma ativo.
 * O retângulo atual sai por `aoMudarRetangulo` (no máximo um envio por quadro; ver o hook) e o div
 * é entregue ao palco por `refDaArea` (r09: é nele que a entrada de câmera monta no modo nativo).
 *
 * Sem CSS inline (`UI §1.6`): só classes `arn-*` da folha `areaRenderNativa.css`.
 */

import { useRef, type ReactElement } from 'react';
import { t, useT, type Dict } from '../../editor/i18n.ts';
import { useViewportRect, type ViewportRect } from '../../render/viewport/useViewportRect.ts';
import './areaRenderNativa.css';

/** Ciclo de vida do renderizador informado pela web (`F2`; o nome cru não aparece na interface). */
export type AreaRenderNativaEstado = 'interactive' | 'refining' | 'converged';

export interface AreaRenderNativaProps {
  /** Estado atual do acumulado (r12/FP-07: o último `render:state.mode` do store, não um default). */
  estado: AreaRenderNativaEstado;
  /** Amostras acumuladas no quadro atual (`render:state.samples`). */
  amostras: number;
  /** r09: alvo de amostras do acumulado (`render:state.targetSamples`); 0/ausente = só a contagem. */
  amostrasAlvo?: number;
  /**
   * 0.2.8: durante a captura final a faixa de progresso já mostra "Refinando… NN %"; o contador de
   * amostras da prévia sai do texto (fica só no tooltip) para não haver dois indicadores.
   */
  ocultarAmostras?: boolean;
  /** Quadros por segundo medidos (r12/FP-07: `render:stats.fps` no nativo; 0 quando parado). */
  fps: number;
  /** Recebe o retângulo reservado sempre que ele muda (montagem incluída). */
  aoMudarRetangulo: (rect: ViewportRect) => void;
  /** r09: entrega o div da área ao palco (é nele que a entrada de câmera monta no modo nativo). */
  refDaArea?: (elemento: HTMLDivElement | null) => void;
}

/** Rótulo i18n de cada estado. */
const ROTULO_ESTADO: Record<AreaRenderNativaEstado, keyof Dict> = {
  interactive: 'rv_area_estado_interativo',
  refining: 'rv_area_estado_refinando',
  converged: 'rv_area_estado_convergido',
};

/** `60 fps` — formato do HUD (`formatarFps`), invariável entre idiomas. */
export function formatarFpsArea(fps: number): string {
  const valor = Number.isFinite(fps) && fps > 0 ? Math.round(fps) : 0;
  return `${valor} fps`;
}

export function AreaRenderNativa({
  estado,
  amostras,
  amostrasAlvo,
  ocultarAmostras = false,
  fps,
  aoMudarRetangulo,
  refDaArea,
}: AreaRenderNativaProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useViewportRect(ref, aoMudarRetangulo);
  const { lang } = useT();
  const estadoTxt = t(lang, ROTULO_ESTADO[estado]);
  // r09: com o alvo conhecido, o HUD mostra a fração do acumulado (`render:state`).
  const amostrasTxt =
    amostrasAlvo && amostrasAlvo > 0
      ? t(lang, 'rv_area_amostras_alvo', { n: amostras, m: amostrasAlvo })
      : t(lang, 'rv_area_amostras', { n: amostras });
  return (
    <div
      ref={(elemento) => {
        ref.current = elemento;
        refDaArea?.(elemento);
      }}
      className="arn-area"
      // r09: a entrada de câmera monta aqui no lugar do canvas — foco por clique/Tab como no canvas.
      tabIndex={0}
    >
      <span className="arn-estado" aria-live="polite" title={ocultarAmostras ? amostrasTxt : undefined}>
        {ocultarAmostras ? `${estadoTxt} · ${formatarFpsArea(fps)}` : `${estadoTxt} · ${amostrasTxt} · ${formatarFpsArea(fps)}`}
      </span>
    </div>
  );
}
