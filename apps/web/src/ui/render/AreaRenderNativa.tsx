/**
 * Área reservada ao render nativo (r02 — frente do renderizador na 0.2.8).
 *
 * O div ocupa todo o espaço disponível e é transparente: é o retângulo que a interface reserva para
 * a superfície wgpu desenhada direto na janela. Nada de canvas nem imagem pela web — só o texto
 * discreto de estado (modo, amostras, fps) por cima, resolvido pelo dicionário no idioma ativo.
 * O retângulo atual sai por `aoMudarRetangulo` (no máximo um envio por quadro; ver o hook).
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
  /** Estado atual do acumulado. */
  estado: AreaRenderNativaEstado;
  /** Amostras acumuladas no quadro atual. */
  amostras: number;
  /** Quadros por segundo medidos na web (0 quando parado). */
  fps: number;
  /** Recebe o retângulo reservado sempre que ele muda (montagem incluída). */
  aoMudarRetangulo: (rect: ViewportRect) => void;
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

export function AreaRenderNativa({ estado, amostras, fps, aoMudarRetangulo }: AreaRenderNativaProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useViewportRect(ref, aoMudarRetangulo);
  const { lang } = useT();
  const estadoTxt = t(lang, ROTULO_ESTADO[estado]);
  const amostrasTxt = t(lang, 'rv_area_amostras', { n: amostras });
  return (
    <div ref={ref} className="arn-area">
      <span className="arn-estado" aria-live="polite">
        {`${estadoTxt} · ${amostrasTxt} · ${formatarFpsArea(fps)}`}
      </span>
    </div>
  );
}
