import type { HatchKind } from '@hestia/model';
import type { DxfPoint } from './dxf.ts';

/**
 * Hachuras da região preenchida no DXF (entidade HATCH). Cada padrão vira famílias de retas paralelas, como o AutoCAD
 * guarda um padrão: ângulo, deslocamento entre retas sucessivas (ao longo e ao lado da reta) e tracejado. Os números são
 * múltiplos do passo base `p` (metros de desenho), os mesmos de `packages/render/src/plan/hatch*.ts`: o desenho do
 * arquivo tem a mesma cara da tela e da prancha. O `io` não depende do `render`, por isso a tabela mora aqui.
 */
export interface DxfPatternLine {
  /** Ângulo da reta, em graus. */
  angle: number;
  /** Deslocamento entre retas sucessivas: ao longo da reta e ao lado dela (metros de desenho). */
  offset: { along: number; across: number };
  /** Tracejado: comprimento pintado (positivo) e vazio (negativo) alternados, em metros; vazio = reta contínua. */
  dashes: number[];
  /** Origem da reta base (metros de desenho). */
  base?: { x: number; y: number };
}

/**
 * Hachura (HATCH) de contornos fechados, o primeiro é o externo e os demais são furos. `solid` pinta com a cor; senão o
 * padrão vai pelas retas de `lines` (o AutoCAD guarda o padrão no próprio arquivo) girado de `angle` graus.
 */
export interface DxfHatchEntity {
  kind: 'hatch';
  layer: string;
  loops: ReadonlyArray<readonly DxfPoint[]>;
  /** Nome do padrão (`SOLID` ou o do tipo). */
  pattern: string;
  solid?: boolean;
  /** Giro do padrão, em graus (código 52). */
  angle?: number;
  lines?: readonly DxfPatternLine[];
  /** Cor própria `#rrggbb` (cor verdadeira, código 420); ausente = ByLayer. */
  rgb?: string;
}

interface Family {
  ang: number;
  pitch: number;
  on?: number;
  off?: number;
  phase?: number;
  shift?: number;
  /** Pontos: traços curtos de `p / 4` em linhas horizontais de passo `pitch`, as ímpares deslocadas meio passo. */
  dots?: boolean;
}

const L = (ang: number, pitch: number, extra: Partial<Family> = {}): Family => ({ ang, pitch, ...extra });
const D = (pitch: number): Family => ({ ang: 0, pitch, dots: true });

/** Famílias de cada padrão (passo base 1). */
export const DXF_HATCH_FAMILIES: Partial<Record<HatchKind, readonly Family[]>> = {
  diagonal: [L(45, 1)],
  cross: [L(45, 1), L(-45, 1)],
  dots: [{ ang: 0, pitch: 1, dots: true }],
  gesso: [L(0, 1, { on: 10 / 16, off: 6 / 16 })],
  brick: [L(45, 1), L(-45, 3)],
  concrete: [L(45, 3), D(1.3)],
  timber: [L(0, 0.8)],
  insulation: [L(45, 1, { on: 1.5, off: 0.75 })],
  earth: [L(-45, 2, { on: 1, off: 1 })],
  cmu: [L(0, 3), L(90, 3)],
  exposedBrick: [L(0, 1.5), L(90, 3, { on: 1.5, off: 1.5 })],
  rcConcrete: [L(45, 3), D(1.3), L(135, 6, { on: 2, off: 1 })],
  stone: [L(45, 2, { on: 1, off: 0.5 }), L(135, 3, { on: 0.75, off: 1.5, phase: 0.5 })],
  gravel: [D(1), D(1.7)],
  sand: [D(0.7)],
  eps: [L(0, 1.2, { on: 0.3, off: 0.9 })],
  woolZigzag: [L(45, 0.8, { on: 0.8, off: 0.8 }), L(135, 0.8, { on: 0.8, off: 0.8, phase: 0.8 })],
  gypsum: [L(45, 2, { on: 3, off: 1 })],
  timberEnd: [L(45, 2.4), L(135, 2.4)],
  steel: [L(45, 0.5)],
  horizontal: [L(0, 1)],
  vertical: [L(90, 1)],
  fill: [L(45, 1.5, { on: 2, off: 2 }), L(135, 1.5, { on: 2, off: 2, phase: 2 })],
  grass: [L(65, 2.4, { on: 0.55, off: 2.45 }), L(90, 2.4, { on: 0.65, off: 2.35, phase: 0.25 }), L(115, 2.4, { on: 0.55, off: 2.45, phase: 0.5 })],
  glass: [
    L(45, 4, { on: 1.4, off: 4.6, phase: 0.4, shift: -0.35 }),
    L(45, 4, { on: 2.2, off: 3.8, shift: 0 }),
    L(45, 4, { on: 1.4, off: 4.6, phase: 0.4, shift: 0.35 }),
  ],
};

/**
 * Retas do padrão `kind` para o passo base `p` (metros de desenho). Vazio para `solid` e `none` (o sólido é o padrão
 * SOLID da própria HATCH). O padrão fica no ângulo próprio; o giro do tipo vai no ângulo da HATCH (código 52).
 */
export function dxfPatternLines(kind: HatchKind, p: number): DxfPatternLine[] {
  const fams = DXF_HATCH_FAMILIES[kind] ?? [];
  return fams.map((f): DxfPatternLine => {
    const a = (f.ang * Math.PI) / 180;
    const n = { x: -Math.sin(a), y: Math.cos(a) };
    // Origem da reta base deslocada ao lado (shift); a fase corre ao longo da reta.
    const base = { x: n.x * (f.shift ?? 0) * p + Math.cos(a) * (f.phase ?? 0) * p, y: n.y * (f.shift ?? 0) * p + Math.sin(a) * (f.phase ?? 0) * p };
    if (f.dots) {
      const step = f.pitch * p;
      const dot = p / 4;
      // Linhas horizontais de passo `step`; a seguinte entra meio passo adiante (as ímpares deslocadas).
      return { angle: 0, offset: { along: step / 2, across: step }, dashes: [dot, -(step - dot)] };
    }
    const dashes = f.on !== undefined && f.off !== undefined ? [f.on * p, -f.off * p] : [];
    return { angle: f.ang, offset: { along: 0, across: f.pitch * p }, dashes, ...(base.x !== 0 || base.y !== 0 ? { base } : {}) };
  });
}

/** Corpo da entidade HATCH (depois do cabeçalho comum e do ponto de elevação): padrão, contornos e linhas do padrão. */
export function writeHatch(
  e: DxfHatchEntity,
  handle: string,
  common: (handle: string, type: string) => void,
  rec: (code: number, value: string | number) => void,
  len: (v: number) => string,
  fmt: (v: number) => string,
): void {
  common(handle, 'HATCH');
  if (e.rgb && /^#[0-9a-fA-F]{6}$/.test(e.rgb)) rec(420, parseInt(e.rgb.slice(1), 16));
  rec(100, 'AcDbHatch');
  rec(10, len(0));
  rec(20, len(0));
  rec(30, len(0));
  rec(210, fmt(0));
  rec(220, fmt(0));
  rec(230, fmt(1));
  rec(2, e.pattern);
  rec(70, e.solid === true ? 1 : 0);
  rec(71, 0);
  rec(91, e.loops.length);
  e.loops.forEach((loop, i) => {
    // Contorno de polilinha (flag 2); o primeiro é o externo (flag 1 junto).
    rec(92, i === 0 ? 3 : 2);
    rec(72, 0);
    rec(73, 1);
    rec(93, loop.length);
    for (const pt of loop) { rec(10, len(pt.x)); rec(20, len(pt.y)); }
    rec(97, 0);
  });
  rec(75, 0);
  rec(76, 1);
  if (e.solid !== true) {
    rec(52, fmt(e.angle ?? 0));
    rec(41, fmt(1));
    rec(77, 0);
    const lines = e.lines ?? [];
    rec(78, lines.length);
    for (const ln of lines) {
      rec(53, fmt(ln.angle));
      rec(43, len(ln.base?.x ?? 0));
      rec(44, len(ln.base?.y ?? 0));
      rec(45, len(ln.offset.along));
      rec(46, len(ln.offset.across));
      rec(79, ln.dashes.length);
      for (const d of ln.dashes) rec(49, len(d));
    }
  }
  rec(47, fmt(1));
  rec(98, 0);
}
