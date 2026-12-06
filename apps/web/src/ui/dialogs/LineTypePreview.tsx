import type { ReactElement } from 'react';
import {
  LINE_STYLE_AUTO_COLOR,
  detailLineLengthText,
  graphicsOf,
  lineLabelSpec,
  lineWeightMm,
  type DetailLine,
  type LineStyle,
} from '@hestia/model';
import { useT } from '../../editor/i18n.ts';
import { useProject } from '../../editor/controller.ts';
import { useUnits } from '../useUnits.ts';
import './kitMigrados.css';

/** Ciclo do padrão em mm de papel (o mesmo da planta: `LINE_PATTERN_CYCLES` do render) e escala da prévia. */
const CICLO: Record<Exclude<LineStyle['pattern'], 'solid'>, readonly number[]> = {
  dashed: [4, 2],
  hidden: [2, 1.2],
  dotted: [0.5, 1.4],
  'dash-dot': [6, 1.4, 0.5, 1.4],
};
/** Pixels por mm de papel na prévia (só para o desenho caber; o peso usa a tabela do projeto em 1:100). */
const PX_MM = 4;
const SAMPLE: DetailLine = { id: 'previa', a: { x: 0, y: 0 }, b: { x: 3.5, y: 0 } };

/**
 * Prévia ao vivo do tipo de linha de detalhe: uma linha de 3,50 m com o padrão, o peso (tabela do projeto, escala 1:100) e a cor
 * do tipo e, se ligado, o texto do comprimento com a fonte, o tamanho, a unidade, as casas, o prefixo e o sufixo do tipo.
 * `compact` é a miniatura da lista de tipos (sem texto).
 */
export function LineTypePreview({ type, compact = false }: { type: LineStyle; compact?: boolean }): ReactElement {
  const { t } = useT();
  const p = useProject();
  const units = useUnits();
  const mm = lineWeightMm(graphicsOf(p).lineWeights, type.weight, 100);
  const largura = Math.max(1, mm * (compact ? 3 : 5));
  const cor = type.color === LINE_STYLE_AUTO_COLOR ? 'currentColor' : type.color;
  const ciclo = type.pattern === 'solid' ? null : CICLO[type.pattern];
  const spec = lineLabelSpec(p, type);
  const texto = type.showLength ? detailLineLengthText(SAMPLE, units, type) : '';
  const y = compact ? 20 : 62;
  const x0 = 12;
  const x1 = compact ? 108 : 228;
  const fs = spec.textMm * PX_MM;
  return (
    <svg
      className={compact ? 'line-type-preview compact' : 'dim-style-preview'}
      viewBox={compact ? '0 0 120 40' : '0 0 240 100'}
      role="img"
      aria-label={t('ls_a11y_preview', { name: type.name })}
    >
      <line
        x1={x0}
        y1={y}
        x2={x1}
        y2={y}
        stroke={cor}
        strokeWidth={largura}
        strokeDasharray={ciclo ? ciclo.map((v) => v * (compact ? 2 : PX_MM)).join(' ') : undefined}
        color="var(--fg)"
      />
      {texto && !compact ? (
        <text x={(x0 + x1) / 2} y={y - largura / 2 - spec.offsetMm * PX_MM - 2} textAnchor="middle" fontSize={fs} fontFamily={spec.font} fill={cor} color="var(--fg)">
          {texto}
        </text>
      ) : null}
    </svg>
  );
}
