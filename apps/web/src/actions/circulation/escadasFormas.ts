/**
 * Geradores de croqui por formato para `escada.criar` (`reta`, `reta_patamar`, `L`, `U`, `leque`, `caracol`)
 * usando os geradores de `@hestia/engine`.
 */

import { ActionError } from '@hestia/action-api';
import {
  SPIRAL_MAX_SWEEP,
  SPIRAL_MIN_INNER,
  generateLShape,
  generateSpiralRun,
  generateStraightRun,
  generateUShape,
  generateWinderL,
  type StairComponentSketch,
} from '@hestia/engine';
import type { StairGenerator } from '@hestia/model';
import type { ParteSketch, Ponto } from './common.ts';

export type FormatoEscada = 'reta' | 'reta_patamar' | 'L' | 'U' | 'leque' | 'caracol';

export const FORMATOS_ESCADA: readonly FormatoEscada[] = ['reta', 'reta_patamar', 'L', 'U', 'leque', 'caracol'];

export interface OpcoesFormaEscada {
  readonly formato: FormatoEscada;
  readonly base: Ponto;
  readonly dir: Ponto;
  readonly rotation: number;
  readonly width: number;
  readonly espelhos: number;
  readonly piso: number;
  readonly turn: 'left' | 'right';
  readonly landingDepth?: number;
  readonly gap?: number;
  readonly risersFirst?: number;
  readonly winderRisers?: number;
  readonly rInner?: number;
  readonly rOuter?: number;
  readonly sweep?: number;
}

function dividirLances(espelhos: number, risersFirst: number | undefined, minimoTotal: number): [number, number] {
  if (espelhos < minimoTotal) {
    throw new ActionError('invalid_params', `o formato escolhido exige ao menos ${minimoTotal} espelhos (calculado: ${espelhos})`, {
      espelhos,
      minimo: minimoTotal,
    });
  }
  const n1 = risersFirst ?? Math.ceil(espelhos / 2);
  if (!Number.isInteger(n1) || n1 < 2) {
    throw new ActionError('invalid_params', '"risersFirst" deve ser inteiro >= 2', { risersFirst: n1 });
  }
  const n2 = espelhos - n1;
  if (n2 < 2) {
    throw new ActionError('invalid_params', `o 2º lance precisa de ao menos 2 espelhos (restaram ${n2})`, {
      risersFirst: n1,
      risersSecond: n2,
    });
  }
  return [n1, n2];
}

function taguear(partes: readonly StairComponentSketch[], origem: StairGenerator): ParteSketch[] {
  return partes.map((parte): ParteSketch =>
    parte.kind === 'landing'
      ? { kind: 'landing', landing: parte.landing }
      : { kind: 'run', run: { ...parte.run, generatedBy: origem } },
  );
}

function gerarRetaComPatamar(o: OpcoesFormaEscada): ParteSketch[] {
  const [n1, n2] = dividirLances(o.espelhos, o.risersFirst, 4);
  const depth = o.landingDepth ?? o.width;
  if (!(depth > 0)) {
    throw new ActionError('invalid_params', '"landingDepth" deve ser positiva', { landingDepth: depth });
  }
  const lenD = Math.hypot(o.dir.x, o.dir.y) || 1;
  const d = { x: o.dir.x / lenD, y: o.dir.y / lenD };
  const n = { x: -d.y, y: d.x };
  const u0 = (n1 - 1) * o.piso;
  const u1 = u0 + depth;
  const hw = o.width / 2;
  const pt = (u: number, v: number): Ponto => ({
    x: o.base.x + d.x * u + n.x * v,
    y: o.base.y + d.y * u + n.y * v,
  });

  const run1 = generateStraightRun({ start: o.base, dir: d, width: o.width, risers: n1, tread: o.piso });
  const run2 = generateStraightRun({ start: pt(u1, 0), dir: d, width: o.width, risers: n2, tread: o.piso });
  const landing = {
    boundary: [
      { a: pt(u0, hw), b: pt(u0, -hw), sag: 0 },
      { a: pt(u0, -hw), b: pt(u1, -hw), sag: 0 },
      { a: pt(u1, -hw), b: pt(u1, hw), sag: 0 },
      { a: pt(u1, hw), b: pt(u0, hw), sag: 0 },
    ],
  };
  return [
    { kind: 'run', run: { ...run1, generatedBy: 'straight' } },
    { kind: 'landing', landing },
    { kind: 'run', run: { ...run2, generatedBy: 'straight' } },
  ];
}

/** Gera as partes do croqui da escada conforme `o.formato`. */
export function gerarPartesEscada(o: OpcoesFormaEscada): ParteSketch[] {
  switch (o.formato) {
    case 'reta': {
      const esboco = generateStraightRun({
        start: o.base,
        dir: o.dir,
        width: o.width,
        risers: o.espelhos,
        tread: o.piso,
      });
      return [{ kind: 'run', run: { ...esboco, generatedBy: 'straight' } }];
    }

    case 'reta_patamar':
      return gerarRetaComPatamar(o);

    case 'L': {
      const [n1, n2] = dividirLances(o.espelhos, o.risersFirst, 4);
      const depth = o.landingDepth ?? o.width;
      if (depth + 1e-9 < o.width) {
        throw new ActionError('invalid_params', 'na escada em L, "landingDepth" precisa ser >= "width"', {
          landingDepth: depth,
          width: o.width,
        });
      }
      return taguear(
        generateLShape({
          start: o.base,
          dir: o.dir,
          width: o.width,
          risersFirst: n1,
          risersSecond: n2,
          tread: o.piso,
          turn: o.turn,
          landingDepth: depth,
        }),
        'lshape',
      );
    }

    case 'U': {
      const [n1, n2] = dividirLances(o.espelhos, o.risersFirst, 4);
      const depth = o.landingDepth ?? o.width;
      const gap = o.gap ?? 0.1;
      if (!(depth > 0)) throw new ActionError('invalid_params', '"landingDepth" deve ser positiva');
      if (gap < 0) throw new ActionError('invalid_params', '"gap" não pode ser negativo');
      return taguear(
        generateUShape({
          start: o.base,
          dir: o.dir,
          width: o.width,
          risersFirst: n1,
          risersSecond: n2,
          tread: o.piso,
          turn: o.turn,
          landingDepth: depth,
          gap,
        }),
        'ushape',
      );
    }

    case 'leque': {
      const winderRisers = o.winderRisers ?? 3;
      if (!Number.isInteger(winderRisers) || winderRisers < 2) {
        throw new ActionError('invalid_params', '"winderRisers" deve ser inteiro >= 2');
      }
      // Os dois extremos do leque são compartilhados com os lances adjacentes: N_total = n1 + n2 + winderRisers - 2.
      const somaRetos = o.espelhos - winderRisers + 2;
      const [n1, n2] = dividirLances(somaRetos, o.risersFirst, 4);
      const partes = generateWinderL({
        start: o.base,
        dir: o.dir,
        width: o.width,
        risersFirst: n1,
        risersSecond: n2,
        tread: o.piso,
        turn: o.turn,
        winderRisers,
      });
      return partes.map((parte, i): ParteSketch =>
        parte.kind === 'landing'
          ? { kind: 'landing', landing: parte.landing }
          : { kind: 'run', run: { ...parte.run, generatedBy: i === 1 ? 'winder' : 'straight' } },
      );
    }

    case 'caracol': {
      const rInner = o.rInner ?? 0.25;
      const rOuter = o.rOuter ?? rInner + o.width;
      if (rInner < SPIRAL_MIN_INNER) {
        throw new ActionError('invalid_params', `"rInner" deve ser >= ${SPIRAL_MIN_INNER} m`, { rInner });
      }
      if (!(rOuter > rInner)) {
        throw new ActionError('invalid_params', '"rOuter" deve ser maior que "rInner"', { rInner, rOuter });
      }
      const rm = (rInner + rOuter) / 2;
      const sinal = o.turn === 'right' ? -1 : 1;
      const padraoSweep = sinal * Math.min(2 * Math.PI, ((o.espelhos - 1) * o.piso) / rm);
      const sweep = o.sweep ?? padraoSweep;
      if (!(Math.abs(sweep) > 1e-6 && Math.abs(sweep) <= SPIRAL_MAX_SWEEP + 1e-9)) {
        throw new ActionError('invalid_params', `"sweep" deve ter módulo em (0, 4π] rad`, { sweep });
      }
      const esboco = generateSpiralRun({
        center: o.base,
        rInner,
        rOuter,
        startAngle: o.rotation,
        sweep,
        risers: o.espelhos,
      });
      return [{ kind: 'run', run: esboco }];
    }
  }
}
