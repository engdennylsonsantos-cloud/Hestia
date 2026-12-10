import { malhaDosCorpos, type CorpoResolvido, type PecaResolvida } from '@hestia/engine';
import type { Familia, FonteDeLuz, PlanoReferencia } from '@hestia/model';
import { useRef, useState, type ReactElement } from 'react';
import { useT } from '../../editor/i18n.ts';
import { corDaPeca, mm, visiveis, type Pt } from './familiaDesenho.ts';
import { FamiliaVistaPlanos, posPlanoM } from './FamiliaVistaPlanos.tsx';
import type { DetalheFamilia, VistaFamilia } from './familiaStore.ts';

/*
 * Vistas de frente, lateral e planta a partir das PEÇAS e CORPOS RESOLVIDOS (nunca das fórmulas).
 * Inclui planos de referência interativos por arraste e cotas travadas (F4).
 */

export interface FamiliaVistaProps {
  pecas: readonly PecaResolvida[];
  corpos?: readonly CorpoResolvido[];
  familia?: Familia;
  env?: Record<string, unknown>;
  mostrarPlanos?: boolean;
  onArrastarPlano?: (planoId: string, posMm: number) => void;
  vista: Exclude<VistaFamilia, '3d'>;
  sel: string | null;
  onSel: (id: string) => void;
  explodir: number;
  portas: boolean;
  detalhe: DetalheFamilia;
  /** Bloco `luz` da família: na planta desenha o símbolo de luminária (círculo com raios). */
  luz?: FonteDeLuz;
}

const fmt = (pts: Pt[]): string => pts.map((p) => p.join(',')).join(' ');
const LARG = 760;
const ALT = 440;

interface Forma {
  id: string;
  cor: string;
  pts: Pt[];
}

type Eixos = [number, number, number, number, number];

function eixos(p: PecaResolvida, vista: FamiliaVistaProps['vista']): Eixos {
  if (vista === 'frente') return [p.origem[0], p.origem[2], p.extensao[0], p.extensao[2], p.origem[1] + p.extensao[1] / 2];
  if (vista === 'lateral') return [p.origem[1], p.origem[2], p.extensao[1], p.extensao[2], p.origem[0] + p.extensao[0] / 2];
  return [p.origem[0], p.origem[1], p.extensao[0], p.extensao[1], p.origem[2] + p.extensao[2] / 2];
}

function caixasDosCorpos(corpos: readonly CorpoResolvido[], vista: FamiliaVistaProps['vista']): Forma[] {
  if (corpos.length === 0) return [];
  const { solidas } = malhaDosCorpos([...corpos]);
  const porCorpo = new Map<number, [number, number, number, number]>();
  for (let t = 0; t < solidas.pecaDoTriangulo.length; t++) {
    const idx = solidas.pecaDoTriangulo[t]!;
    let bb = porCorpo.get(idx);
    if (!bb) { bb = [Infinity, -Infinity, Infinity, -Infinity]; porCorpo.set(idx, bb); }
    for (let v = 0; v < 3; v++) {
      const vi = solidas.indices[t * 3 + v]!;
      const x = solidas.positions[vi * 3]!, y = solidas.positions[vi * 3 + 1]!, z = solidas.positions[vi * 3 + 2]!;
      const u = vista === 'lateral' ? y : x;
      const w = vista === 'planta' ? y : z;
      if (u < bb[0]) bb[0] = u; if (u > bb[1]) bb[1] = u;
      if (w < bb[2]) bb[2] = w; if (w > bb[3]) bb[3] = w;
    }
  }
  const out: Forma[] = [];
  for (const [idx, bb] of porCorpo) {
    const c = corpos[idx];
    if (!c || !Number.isFinite(bb[0])) continue;
    out.push({ id: c.id, cor: 'var(--fam-fundo)', pts: [[bb[0], -bb[2]], [bb[1], -bb[2]], [bb[1], -bb[3]], [bb[0], -bb[3]]] });
  }
  return out;
}

function formas2d(ps: readonly PecaResolvida[], vista: FamiliaVistaProps['vista']): Forma[] {
  const ordem = vista === 'planta'
    ? (a: PecaResolvida, b: PecaResolvida) => eixos(a, vista)[4] - eixos(b, vista)[4]
    : (a: PecaResolvida, b: PecaResolvida) => eixos(b, vista)[4] - eixos(a, vista)[4];
  return [...ps].sort(ordem).map((p) => {
    const [u, w, du, dw] = eixos(p, vista);
    const pts: Pt[] = [[u, -w], [u + du, -w], [u + du, -(w + dw)], [u, -(w + dw)]];
    return { id: p.id, cor: corDaPeca(p), pts };
  });
}

function Cota({ a, b, texto, k, tx, ty }: { a: Pt; b: Pt; texto: string; k: number; tx: number; ty: number }): ReactElement {
  const [x1, y1, x2, y2] = [a[0] * k + tx, a[1] * k + ty, b[0] * k + tx, b[1] * k + ty];
  const vert = x1 === x2;
  return (
    <g stroke="var(--fg-soft)" fill="var(--fg-soft)" strokeWidth={1}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <line x1={x1 - 4} y1={y1 - 4} x2={x1 + 4} y2={y1 + 4} />
      <line x1={x2 - 4} y1={y2 - 4} x2={x2 + 4} y2={y2 + 4} />
      <text x={(x1 + x2) / 2 + (vert ? -8 : 0)} y={(y1 + y2) / 2 + (vert ? 0 : -6)} textAnchor={vert ? 'end' : 'middle'} stroke="none" fontSize={11}>{texto}</text>
    </g>
  );
}

export function FamiliaVista({ pecas, corpos = [], familia, env, mostrarPlanos = true, onArrastarPlano, vista, sel, onSel, explodir, portas, detalhe, luz }: FamiliaVistaProps): ReactElement {
  const { t } = useT();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [arrasto, setArrasto] = useState<{ plano: PlanoReferencia; mm: number } | null>(null);

  const ps = visiveis(pecas, detalhe, portas, explodir * 0.07);
  const formas = [...formas2d(ps, vista), ...caixasDosCorpos(corpos, vista)];
  const todos = formas.flatMap((f) => f.pts);
  if (!todos.length && !(mostrarPlanos && familia && familia.planos.length > 0)) {
    return <svg viewBox={`0 0 ${LARG} ${ALT}`}><text x={20} y={30} fill="var(--danger)">{t('fam_ui_sem_pecas')}</text></svg>;
  }
  const xs = todos.length ? todos.map((p) => p[0]) : [0, 0.5];
  const ys = todos.length ? todos.map((p) => p[1]) : [-0.5, 0];
  if (mostrarPlanos && familia) {
    for (const p of familia.planos) {
      const m = posPlanoM(env, p.id);
      if ((vista !== 'lateral' && p.eixo === 'x') || (vista === 'lateral' && p.eixo === 'y')) xs.push(m);
      else if ((vista === 'planta' && p.eixo === 'y') || (vista !== 'planta' && p.eixo === 'z')) ys.push(-m);
    }
  }
  const [minx, maxx, miny, maxy] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = 70;
  const k = Math.min((LARG - pad * 2) / (maxx - minx || 1), (ALT - pad * 2) / (maxy - miny || 1));
  const tx = (LARG - (maxx - minx) * k) / 2 - minx * k;
  const ty = (ALT - (maxy - miny) * k) / 2 - miny * k;
  const m = 26 / k;
  const largura = mm(maxx - minx);
  const altura = mm(maxy - miny);
  const horizontal = vista === 'lateral' ? `P ${largura}` : `L ${largura}`;
  const vertical = vista === 'planta' ? `P ${altura}` : `A ${altura}`;
  const localLuz = luz?.posicaoLocalMm;
  const centroLuz: Pt = localLuz !== undefined
    ? [localLuz.x / 1000, -localLuz.y / 1000]
    : [(minx + maxx) / 2, (miny + maxy) / 2];
  const raioLuz = Math.max(0.03, Math.min(0.15, Math.max(maxx - minx, maxy - miny) * 0.25));

  const planoMmDoPonteiro = (clientX: number, clientY: number, plano: PlanoReferencia): number | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    const vx = ((clientX - r.left) / r.width) * LARG;
    const vy = ((clientY - r.top) / r.height) * ALT;
    const verticalPlano = vista === 'planta' ? plano.eixo === 'x' : vista === 'frente' ? plano.eixo === 'x' : plano.eixo === 'y';
    const worldM = verticalPlano ? (vx - tx) / k : -((vy - ty) / k);
    return Math.round(worldM * 1000);
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${LARG} ${ALT}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={t('fam_ui_vista_aria', { vista })}
      onPointerMove={(e) => {
        if (!arrasto) return;
        const novo = planoMmDoPonteiro(e.clientX, e.clientY, arrasto.plano);
        if (novo !== null) setArrasto({ ...arrasto, mm: novo });
      }}
      onPointerUp={() => {
        if (arrasto && onArrastarPlano) onArrastarPlano(arrasto.plano.id, arrasto.mm);
        setArrasto(null);
      }}
    >
      <g transform={`translate(${tx},${ty}) scale(${k})`} strokeLinejoin="round">
        {formas.map((f, idx) => (
          <g key={`${f.id}-${idx}`} data-id={f.id} className="fam-vista-peca" onClick={() => onSel(f.id)}>
            <polygon points={fmt(f.pts)} fill={f.cor} fillOpacity={vista === 'planta' ? 0.75 : 1} stroke={f.id === sel ? 'var(--accent)' : 'var(--line-strong)'} strokeWidth={f.id === sel ? 2 : 0.8} vectorEffect="non-scaling-stroke" />
          </g>
        ))}
        {luz !== undefined && vista === 'planta' && (
          <g data-auxiliar="luz" fill="none" stroke="var(--accent)" strokeWidth={1.2}>
            <circle cx={centroLuz[0]} cy={centroLuz[1]} r={raioLuz} vectorEffect="non-scaling-stroke" />
            {[45, 135, 225, 315].map((graus) => {
              const a = (graus * Math.PI) / 180;
              return (
                <line
                  key={graus}
                  x1={centroLuz[0] + raioLuz * Math.cos(a)}
                  y1={centroLuz[1] + raioLuz * Math.sin(a)}
                  x2={centroLuz[0] + raioLuz * 1.6 * Math.cos(a)}
                  y2={centroLuz[1] + raioLuz * 1.6 * Math.sin(a)}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </g>
        )}
        {mostrarPlanos && familia && env && (
          <FamiliaVistaPlanos
            familia={familia}
            env={env}
            vista={vista}
            bounds={{ minx, maxx, miny, maxy }}
            arrasto={arrasto ? { id: arrasto.plano.id, mm: arrasto.mm } : null}
            onIniciarArrasto={(plano, curMm) => setArrasto({ plano, mm: curMm })}
          />
        )}
      </g>
      {explodir === 0 && vista === 'frente' && <><Cota a={[minx, maxy + m]} b={[maxx, maxy + m]} texto={horizontal} k={k} tx={tx} ty={ty} /><Cota a={[minx - m, miny]} b={[minx - m, maxy]} texto={vertical} k={k} tx={tx} ty={ty} /></>}
      {explodir === 0 && vista === 'lateral' && <><Cota a={[minx, maxy + m]} b={[maxx, maxy + m]} texto={horizontal} k={k} tx={tx} ty={ty} /><Cota a={[minx - m, miny]} b={[minx - m, maxy]} texto={vertical} k={k} tx={tx} ty={ty} /></>}
      {explodir === 0 && vista === 'planta' && <><Cota a={[minx, maxy + m]} b={[maxx, maxy + m]} texto={horizontal} k={k} tx={tx} ty={ty} /><Cota a={[maxx + m, miny]} b={[maxx + m, maxy]} texto={vertical} k={k} tx={tx} ty={ty} /></>}
      <text x={10} y={ALT - 8} fill="var(--fg-faint)" fontSize={11}>vista: {vista} · dimensões em mm · nível de detalhe: {detalhe}{explodir > 0 ? ' · explodido' : ''}</text>
    </svg>
  );
}
