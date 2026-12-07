/**
 * Auxiliares das ações de circulação (docs/ia/PLANO.md §5, frente a5).
 *
 * Só leitura do projeto e validação de parâmetros: nada aqui abre diálogo, toca em `editor`/`useUi` ou aplica comando.
 * As ações devolvem `commands` e o host faz o ensaio, a prévia e a escrita atômica.
 */

import { ActionError, type ActionContext, type JsonValue, type ParamSchema } from '@hestia/action-api';
import type { SpiralParams, StairLandingSketch, StairRunSketch } from '@hestia/engine';
import {
  levelAbove,
  type Id,
  type Level,
  type Project,
  type StairCurve,
  type StairGenerator,
  type StairLanding,
  type StairRun,
} from '@hestia/model';

/** Recorte do projeto que estas ações leem; o host entrega o projeto como dado opaco. */
export function lerProjeto(ctx: ActionContext): Project {
  return ctx.read() as unknown as Project;
}

export type JsonObject = Readonly<Record<string, JsonValue>>;

export function texto(valor: JsonValue | undefined, campo: string): string {
  if (typeof valor !== 'string') throw new ActionError('invalid_params', `"${campo}" deve ser texto`);
  return valor;
}

export function numero(valor: JsonValue | undefined, campo: string): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new ActionError('invalid_params', `"${campo}" deve ser um número finito`);
  }
  return valor;
}

export function numeroOpcional(valor: JsonValue | undefined, campo: string): number | undefined {
  return valor === undefined ? undefined : numero(valor, campo);
}

export function booleano(valor: JsonValue | undefined, campo: string, padrao: boolean): boolean {
  if (valor === undefined) return padrao;
  if (typeof valor !== 'boolean') throw new ActionError('invalid_params', `"${campo}" deve ser booleano`);
  return valor;
}

export function objeto(valor: JsonValue | undefined, campo: string): JsonObject {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new ActionError('invalid_params', `"${campo}" deve ser um objeto`);
  }
  return valor as JsonObject;
}

export interface Ponto {
  readonly x: number;
  readonly y: number;
}

export function ponto(valor: JsonValue | undefined, campo: string): Ponto {
  const entrada = objeto(valor, campo);
  return { x: numero(entrada.x, `${campo}.x`), y: numero(entrada.y, `${campo}.y`) };
}

export const PONTO_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    x: { type: 'number' },
    y: { type: 'number' },
  },
  required: ['x', 'y'],
  additionalProperties: false,
};

function inexistente(tipo: string, campo: string, id: string): never {
  throw new ActionError('not_found', `${tipo} inexistente: "${id}"`, { [campo]: id });
}

export function nivelDe(p: Project, valor: JsonValue | undefined, campo = 'levelId'): Level {
  const id = texto(valor, campo);
  const nivel = p.levels.find((l) => l.id === id);
  if (!nivel) inexistente('nível', campo, id);
  return nivel;
}

/**
 * Id do tipo pedido, ou o primeiro do mapa quando ausente. Tipo inexistente é recusado aqui para a mensagem dizer qual
 * campo errou (o comando falharia no ensaio de qualquer jeito).
 */
export function tipoDe(
  tipos: Readonly<Record<string, unknown>>,
  valor: JsonValue | undefined,
  campo: string,
  rotulo: string,
): string {
  const padrao = Object.keys(tipos)[0];
  const id = valor === undefined ? padrao : texto(valor, campo);
  if (!id) {
    throw new ActionError('invalid_params', `informe "${campo}": o projeto não tem ${rotulo} padrão`, { [campo]: '' });
  }
  if (!Object.prototype.hasOwnProperty.call(tipos, id)) inexistente(rotulo, campo, id);
  return id;
}

/** Desnível total entre a base e o topo, já resolvido para o comando. */
export interface Cota {
  /** Nível de topo explícito ou o imediatamente acima; `null` quando não há (o topo usa `height`). */
  readonly topLevelId: Id | null;
  readonly baseOffset: number;
  readonly topOffset: number;
  /** Altura usada só sem nível acima. */
  readonly height: number;
  /** Desnível base→topo (m), sempre > 1 mm. */
  readonly H: number;
}

/**
 * Resolve nível de topo, offsets e altura de uma escada/rampa. Sem `topLevelId`, usa o nível imediatamente acima (como
 * a ferramenta); sem nível acima, o topo é base + `height` (padrão do tipo de elemento).
 */
export function cotaDe(p: Project, nivel: Level, params: JsonObject, alturaPadrao: number): Cota {
  const baseOffset = numeroOpcional(params.baseOffset, 'baseOffset') ?? 0;
  const topOffset = numeroOpcional(params.topOffset, 'topOffset') ?? 0;
  const height = numeroOpcional(params.height, 'height') ?? alturaPadrao;
  let topo: Level | null;
  if (params.topLevelId === undefined) {
    topo = levelAbove(p, nivel.id);
  } else {
    const id = texto(params.topLevelId, 'topLevelId');
    const achado = p.levels.find((l) => l.id === id);
    if (!achado) inexistente('nível do topo', 'topLevelId', id);
    topo = achado;
  }
  const H = topo ? topo.elevation + topOffset - (nivel.elevation + baseOffset) : height;
  if (!(H > 0.001)) {
    throw new ActionError('invalid_params', 'o topo precisa ficar acima da base (desnível > 1 mm)', { H });
  }
  return { topLevelId: topo?.id ?? null, baseOffset, topOffset, height, H };
}

/** Direção de subida unitária a partir do ângulo em radianos (0 = +x), como a rotação do croqui. */
export function direcao(radianos: number): { x: number; y: number } {
  if (!Number.isFinite(radianos)) throw new ActionError('invalid_params', '"rotation" deve ser um número finito');
  return { x: Math.cos(radianos), y: Math.sin(radianos) };
}

const copiarCurva = (c: StairCurve): StairCurve => ({ a: { ...c.a }, b: { ...c.b }, sag: c.sag });

/**
 * Lance do rascunho do motor com a origem que o planejador grava. `StairRunSketch` do motor ainda não declara
 * `generatedBy` (o `tagRuns` de `planRamp` o acrescenta), então a ação tipa o acréscimo aqui.
 */
export type LanceSketch = StairRunSketch & { generatedBy?: StairGenerator; spiral?: SpiralParams };

/** Componente do rascunho do motor, com o lance já tipado com `generatedBy`. */
export type ParteSketch =
  | { readonly kind: 'run'; readonly run: LanceSketch }
  | { readonly kind: 'landing'; readonly landing: StairLandingSketch };

/**
 * Croqui do motor (`generateStraightRun`/`planRamp`) → componentes do modelo, com ids novos do host. O modelo é
 * imutável: cada curva vira uma cópia e o comando nunca compartilha arrays com o rascunho.
 */
export function componentesDe(
  partes: readonly ParteSketch[],
  novoId: (prefixo: string) => string,
): Array<StairRun | StairLanding> {
  return partes.map((parte): StairRun | StairLanding => {
    if (parte.kind === 'landing') {
      return { id: novoId('p'), kind: 'landing', boundary: parte.landing.boundary.map(copiarCurva) };
    }
    const lance: StairRun = {
      id: novoId('r'),
      kind: 'run',
      boundaryLeft: parte.run.boundaryLeft.map(copiarCurva),
      boundaryRight: parte.run.boundaryRight.map(copiarCurva),
      risers: parte.run.risers.map(copiarCurva),
      path: parte.run.path.map(copiarCurva),
    };
    if (parte.run.generatedBy) lance.generatedBy = parte.run.generatedBy;
    if (parte.run.spiral) {
      lance.spiral = {
        center: { x: parte.run.spiral.center.x, y: parte.run.spiral.center.y },
        rInner: parte.run.spiral.rInner,
        rOuter: parte.run.spiral.rOuter,
        startAngle: parte.run.spiral.startAngle,
        sweep: parte.run.spiral.sweep,
      };
    }
    return lance;
  });
}
