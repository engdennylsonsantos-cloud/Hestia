import type { CotaPlano, Familia, PlanoReferencia } from '@hestia/model';
import type { ReactElement } from 'react';
import type { VistaFamilia } from './familiaStore.ts';

/*
 * Sobreposição de planos de referência e cotas travadas nas vistas 2D da família (F4).
 */

export function posPlanoM(env: Record<string, unknown> | undefined, id: string): number {
  if (id === 'origem') return 0;
  const v = env?.[id];
  return typeof v === 'number' && Number.isFinite(v) ? v / 1000 : 0;
}

export function planosNaVista(
  planos: readonly PlanoReferencia[],
  vista: Exclude<VistaFamilia, '3d'>,
): Array<{ plano: PlanoReferencia; vertical: boolean }> {
  const out: Array<{ plano: PlanoReferencia; vertical: boolean }> = [];
  for (const plano of planos) {
    if (vista === 'planta') {
      if (plano.eixo === 'x') out.push({ plano, vertical: true });
      else if (plano.eixo === 'y') out.push({ plano, vertical: false });
    } else if (vista === 'frente') {
      if (plano.eixo === 'x') out.push({ plano, vertical: true });
      else if (plano.eixo === 'z') out.push({ plano, vertical: false });
    } else {
      if (plano.eixo === 'y') out.push({ plano, vertical: true });
      else if (plano.eixo === 'z') out.push({ plano, vertical: false });
    }
  }
  return out;
}

interface Props {
  familia: Familia;
  env: Record<string, unknown>;
  vista: Exclude<VistaFamilia, '3d'>;
  bounds: { minx: number; maxx: number; miny: number; maxy: number };
  arrasto: { id: string; mm: number } | null;
  onIniciarArrasto: (plano: PlanoReferencia, mm: number) => void;
}

export function FamiliaVistaPlanos({ familia, env, vista, bounds, arrasto, onIniciarArrasto }: Props): ReactElement {
  const margem = Math.max(0.15, (bounds.maxx - bounds.minx) * 0.25);
  const visiveis = planosNaVista(familia.planos, vista);
  const cotas = (familia.cotasPlano ?? []).filter((c: CotaPlano) => {
    if (vista === 'planta') return c.eixo === 'x' || c.eixo === 'y';
    if (vista === 'frente') return c.eixo === 'x' || c.eixo === 'z';
    return c.eixo === 'y' || c.eixo === 'z';
  });

  const posMm = (p: PlanoReferencia): number => (arrasto?.id === p.id ? arrasto.mm : posPlanoM(env, p.id) * 1000);

  return (
    <g data-auxiliar="planos-ref">
      {visiveis.map(({ plano, vertical }) => {
        const mm = posMm(plano);
        const m = mm / 1000;
        const coord = vertical ? m : -m;
        const x1 = vertical ? coord : bounds.minx - margem;
        const y1 = vertical ? bounds.miny - margem : coord;
        const x2 = vertical ? coord : bounds.maxx + margem;
        const y2 = vertical ? bounds.maxy + margem : coord;
        const hx = vertical ? coord : bounds.maxx + margem * 0.7;
        const hy = vertical ? bounds.miny - margem * 0.7 : coord;
        const clsAlca = `fam-pl-alca ${plano.trava ? 'travada' : vertical ? 'v' : 'h'}`;
        return (
          <g key={plano.id} data-plano-id={plano.id}>
            <line className="fam-pl-linha" x1={x1} y1={y1} x2={x2} y2={y2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
            <circle
              className={clsAlca}
              cx={hx} cy={hy} r={6} vectorEffect="non-scaling-stroke"
              onPointerDown={(e) => {
                if (plano.trava) return;
                e.stopPropagation();
                onIniciarArrasto(plano, mm);
              }}
            />
          </g>
        );
      })}
      {cotas.map((c, idx) => {
        const vertical = vista === 'planta' ? c.eixo === 'x' : vista === 'frente' ? c.eixo === 'x' : c.eixo === 'y';
        const pDe = c.dePlanoId === 'origem' ? 0 : (arrasto?.id === c.dePlanoId ? arrasto.mm / 1000 : posPlanoM(env, c.dePlanoId));
        const pAte = arrasto?.id === c.atePlanoId ? arrasto.mm / 1000 : posPlanoM(env, c.atePlanoId);
        const off = (idx + 1) * 0.08;
        const pos = vertical ? bounds.miny - margem * 0.4 - off : bounds.minx - margem * 0.4 - off;
        const ax = vertical ? pDe : pos, ay = vertical ? pos : -pDe;
        const bx = vertical ? pAte : pos, by = vertical ? pos : -pAte;
        return (
          <g key={c.id} data-cota-plano={c.id} className="fam-pl-cota">
            <line x1={ax} y1={ay} x2={bx} y2={by} vectorEffect="non-scaling-stroke" />
            <circle className={c.travada ? 'fam-pl-cota-pt travada' : 'fam-pl-cota-pt'} cx={(ax + bx) / 2} cy={(ay + by) / 2} r={c.travada ? 3.5 : 2} vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </g>
  );
}
