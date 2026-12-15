/**
 * Portas de AÇÃO, SESSÃO e CAPTURA oferecidas a suplementos (docs/ia/PLANO.md §5.2, decisão 0060).
 *
 * Aqui só há TIPOS e PORTÕES DE PERMISSÃO: nada de React, store ou `@hestia/action-api`. Os tipos abaixo são a forma
 * MÍNIMA duplicada de propósito de `@hestia/action-api` — este pacote é 0-dep (scripts/check-boundaries.mjs), e é o
 * mesmo motivo pelo qual `modelPort.ts` declara `ProjectSnapshot` opaco. O aplicativo implementa as portas
 * (`apps/web/src/plugins/actionPorts.ts`); os testes implementam sobre memória.
 *
 * Regras: cada chamada confere a CONCESSÃO de novo (a lista pode mudar durante a sessão) e a porta fixa o `pluginId`
 * (o suplemento só vê e dirige as PRÓPRIAS sessões). A profundidade de chamada de ação é limitada (≤ 3) para que uma
 * ação contribuída não vire recursão infinita entre suplementos.
 */

import type { PluginText } from './contributesTypes.ts';
import { PermissionDeniedError } from './modelPort.ts';
import { CAP_MODEL_READ, CAP_SESSION_OWN, CAP_VIEW_CAPTURE, type CapabilityV2 } from './permissions.ts';

/** Grupo de uma ação (mesma tabela do contrato congelado). */
export const ACTION_PORT_GROUPS = ['model', 'project', 'docs', 'content', 'query'] as const;
export type ActionPortGroup = (typeof ACTION_PORT_GROUPS)[number];

/** Permissão exigida por grupo, conferida a cada `run`. Duplicada de `@hestia/action-api` (0-dep). */
export const ACTION_GROUP_CAPABILITY: Readonly<Record<ActionPortGroup, CapabilityV2>> = {
  model: 'actions.model',
  project: 'actions.project',
  docs: 'actions.docs',
  content: 'actions.content',
  query: 'model.read',
};

/** Profundidade máxima de uma cadeia de ações (ação contribuída → ação do host → ...). */
export const ACTION_CALL_DEPTH_MAX = 3;

/** JSON Schema dos parâmetros: dado opaco aqui; quem valida é o registro do host antes de executar. */
export type ActionParams = { readonly [key: string]: unknown };

/** Forma pública de uma ação no catálogo (`list`/`describe`), sem a implementação. */
export interface ActionSummary {
  readonly id: string;
  readonly group: ActionPortGroup;
  readonly permission: string;
  readonly title: PluginText;
  readonly description?: PluginText;
  readonly params?: ActionParams;
  readonly mutates: boolean;
}

/** O que a ação devolve: `commands` seguem o caminho único de escrita; `result` é dado para o chamador. */
export interface ActionOutcome {
  readonly commands?: readonly unknown[];
  readonly result?: unknown;
}

/** Porta do host: catálogo e execução. O `pluginId` fixa a origem da chamada (auditoria e `ctx`). */
export interface ActionPort {
  list(): readonly ActionSummary[];
  describe(id: string): ActionSummary | undefined;
  run(id: string, params: ActionParams, pluginId: string): Promise<ActionOutcome>;
}

/** Cursor da sessão (observabilidade; a ação é parametrizada, não o clique). */
export interface ActionCursor {
  readonly x: number;
  readonly y: number;
  readonly label?: string;
  readonly visible: boolean;
}

export type ActionSessionViewKind = 'plan' | '3d' | 'section';

export interface ActionSessionView {
  readonly kind: ActionSessionViewKind;
  readonly levelId?: string;
  readonly sectionId?: string;
  readonly zoom?: number;
}

/** Sessão PRÓPRIA do suplemento (nunca a seleção/vista do humano, decisão D4). */
export interface ActionSessionInfo {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly agent: string | null;
  readonly cursor: ActionCursor;
  readonly selection: readonly string[];
  readonly view: ActionSessionView;
}

export interface ActionSessionOpenOptions {
  readonly name: string;
  readonly color?: string;
  readonly agent?: string | null;
  readonly view?: Partial<ActionSessionView>;
  readonly cursor?: Partial<ActionCursor>;
}

/**
 * Porta de sessões: `pluginId` acompanha toda chamada e a implementação recusa sessão de outro dono (`forbidden`).
 * `close(null)` fecha a única sessão do suplemento (erro se não houver exatamente uma).
 */
export interface SessionPort {
  open(options: ActionSessionOpenOptions, pluginId: string): ActionSessionInfo;
  close(id: string | null, pluginId: string): void;
  list(pluginId: string): readonly ActionSessionInfo[];
  info(id: string, pluginId: string): ActionSessionInfo;
  setCursor(id: string, patch: Partial<ActionCursor>, pluginId: string): ActionSessionInfo;
  setSelection(id: string, ids: readonly string[], pluginId: string): ActionSessionInfo;
}

export type ActionCaptureKind = 'plan' | '3d' | 'section' | 'sheet';

export interface ActionCaptureVec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ActionCaptureCamera {
  readonly eye: ActionCaptureVec3;
  readonly target: ActionCaptureVec3;
  readonly up?: ActionCaptureVec3;
  readonly fov?: number;
}

export interface ActionCaptureBBox {
  readonly min: { readonly x: number; readonly y: number };
  readonly max: { readonly x: number; readonly y: number };
}

export interface ActionCaptureRequest {
  readonly kind: ActionCaptureKind;
  readonly levelId?: string;
  readonly sectionId?: string;
  readonly sheetId?: string;
  readonly width?: number;
  readonly height?: number;
  readonly camera?: ActionCaptureCamera;
  readonly bbox?: ActionCaptureBBox;
}

export interface ActionCaptureResult {
  readonly kind: ActionCaptureKind;
  readonly mime: 'image/png';
  /** PNG em base64 (sem prefixo `data:`). */
  readonly base64: string;
  readonly width: number;
  readonly height: number;
}

/** Porta de captura: o host desenha a vista; o contrato só transporta os bytes. */
export interface CapturePort {
  capture(request: ActionCaptureRequest): Promise<ActionCaptureResult>;
}

/** Erro de limite/forma do portão de ações (não é falta de permissão). */
export class ActionPortError extends Error {
  constructor(readonly code: 'not_found' | 'depth' | 'unknown_group' | 'limit') {
    super(`action_${code}`);
    this.name = 'ActionPortError';
  }
}

// ---- vistas entregues ao suplemento (o `pluginId` já está fixado; a concessão é conferida a cada chamada) ----

export interface PluginActionsApi {
  list(): readonly ActionSummary[];
  describe(id: string): ActionSummary | undefined;
  run(id: string, params?: ActionParams): Promise<ActionOutcome>;
}

export interface PluginSessionApi {
  open(options: ActionSessionOpenOptions): ActionSessionInfo;
  /** Sem `id`: fecha a única sessão do suplemento. */
  close(id?: string): void;
  list(): readonly ActionSessionInfo[];
  info(id: string): ActionSessionInfo;
  /** Sem `patch`: lê o cursor da sessão; com `patch`: atualiza e devolve o novo cursor. */
  cursor(id: string, patch?: Partial<ActionCursor>): ActionCursor;
  /** Sem `ids`: lê a seleção da sessão; com `ids`: substitui e devolve a nova seleção. */
  selection(id: string, ids?: readonly string[]): readonly string[];
}

export interface PluginCaptureApi {
  capture(request: ActionCaptureRequest): Promise<ActionCaptureResult>;
}

/**
 * Portão das ações. `list`/`describe` exigem `model.read` (descobrir o catálogo é ler o modelo); `run` exige a
 * permissão do GRUPO da ação e também `model.read` (dependência declarada no manifesto). A profundidade é contada por
 * instância (o host serializa as chamadas de um mesmo suplemento).
 */
export function pluginActionsApi(
  port: ActionPort,
  pluginId: string,
  granted: () => readonly string[],
  maxDepth: number = ACTION_CALL_DEPTH_MAX,
): PluginActionsApi {
  const need = (cap: string): void => {
    if (!granted().includes(cap)) throw new PermissionDeniedError(cap);
  };
  const limit = Math.max(1, Math.min(Math.floor(maxDepth), ACTION_CALL_DEPTH_MAX));
  let depth = 0;
  return {
    list() {
      need(CAP_MODEL_READ);
      return port.list();
    },
    describe(id) {
      need(CAP_MODEL_READ);
      return port.describe(id);
    },
    async run(id, params) {
      need(CAP_MODEL_READ);
      if (depth >= limit) throw new ActionPortError('depth');
      const resumo = port.describe(id);
      if (!resumo) throw new ActionPortError('not_found');
      const cap = ACTION_GROUP_CAPABILITY[resumo.group];
      if (!cap) throw new ActionPortError('unknown_group');
      need(cap);
      depth += 1;
      try {
        return await port.run(id, params ?? {}, pluginId);
      } finally {
        depth -= 1;
      }
    },
  };
}

/** Portão das sessões: `session.own` a cada chamada; a posse da sessão é conferida pela porta (`pluginId`). */
export function pluginSessionApi(port: SessionPort, pluginId: string, granted: () => readonly string[]): PluginSessionApi {
  const need = (): void => {
    if (!granted().includes(CAP_SESSION_OWN)) throw new PermissionDeniedError(CAP_SESSION_OWN);
  };
  return {
    open(options) {
      need();
      return port.open(options, pluginId);
    },
    close(id) {
      need();
      port.close(id ?? null, pluginId);
    },
    list() {
      need();
      return port.list(pluginId);
    },
    info(id) {
      need();
      return port.info(id, pluginId);
    },
    cursor(id, patch) {
      need();
      return patch ? port.setCursor(id, patch, pluginId).cursor : port.info(id, pluginId).cursor;
    },
    selection(id, ids) {
      need();
      return ids ? port.setSelection(id, ids, pluginId).selection : port.info(id, pluginId).selection;
    },
  };
}

/** Portão da captura: `view.capture` a cada chamada. */
export function pluginCaptureApi(port: CapturePort, granted: () => readonly string[]): PluginCaptureApi {
  return {
    capture(request) {
      if (!granted().includes(CAP_VIEW_CAPTURE)) throw new PermissionDeniedError(CAP_VIEW_CAPTURE);
      return port.capture(request);
    },
  };
}
