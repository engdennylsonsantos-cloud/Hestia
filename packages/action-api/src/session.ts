/** Sessões de agente: cursor, seleção e vista PRÓPRIOS (D3/D4). A sessão nunca mexe na vista do humano. */

import { ActionError } from './types.ts';

export interface Cursor {
  readonly x: number;
  readonly y: number;
  /** Rótulo curto exibido ao lado do cursor (ex.: o nome do subagente). */
  readonly label?: string;
  readonly visible: boolean;
}

export type SessionViewKind = 'plan' | '3d' | 'section';

export interface SessionView {
  readonly kind: SessionViewKind;
  readonly levelId?: string;
  readonly sectionId?: string;
  readonly zoom?: number;
}

export interface SessionInfo {
  readonly id: string;
  readonly name: string;
  /** Cor do cursor ghost, `#rrggbb`. */
  readonly color: string;
  /** Cliente que abriu (ex.: `opencode`); `null` para a interface humana. */
  readonly agent: string | null;
  readonly cursor: Cursor;
  readonly selection: readonly string[];
  readonly view: SessionView;
}

export interface OpenSessionOptions {
  readonly name: string;
  readonly color?: string;
  readonly agent?: string | null;
  readonly view?: Partial<SessionView>;
  readonly cursor?: Partial<Cursor>;
}

export interface SessionHost {
  open(options: OpenSessionOptions): SessionInfo;
  close(id: string): void;
  list(): readonly SessionInfo[];
  info(id: string): SessionInfo;
  setCursor(id: string, patch: Partial<Cursor>): SessionInfo;
  setSelection(id: string, ids: readonly string[]): SessionInfo;
  setView(id: string, patch: Partial<SessionView>): SessionInfo;
}

/** Paleta dos cursores ghost: cores distinguíveis em tema claro e escuro. */
export const SESSION_COLORS = ['#b5523a', '#2f6f9f', '#2f8f5b', '#8a5bb5', '#b58a2f', '#9f2f6f'] as const;

export const SESSION_LIMITS = {
  maxSessions: 12,
  maxNameLength: 40,
  maxSelection: 10_000,
  maxCoordinate: 1_000_000,
} as const;

const COR = /^#[0-9a-f]{6}$/i;
const VISTAS: readonly SessionViewKind[] = ['plan', '3d', 'section'];

function numeroFinito(valor: number, rotulo: string): number {
  if (!Number.isFinite(valor) || Math.abs(valor) > SESSION_LIMITS.maxCoordinate) {
    throw new ActionError('invalid_params', `${rotulo} inválido`);
  }
  return valor;
}

/** Host de sessões em memória. O app estende este mesmo contrato para desenhar os cursores. */
export function createSessionHost(gerarId: () => string = sequencial()): SessionHost {
  const sessoes = new Map<string, SessionInfo>();

  const exigir = (id: string): SessionInfo => {
    const s = sessoes.get(id);
    if (!s) throw new ActionError('not_found', `sessão desconhecida: "${id}"`);
    return s;
  };

  const trocar = (id: string, mudanca: Partial<SessionInfo>): SessionInfo => {
    const atual = exigir(id);
    const proximo: SessionInfo = { ...atual, ...mudanca };
    sessoes.set(id, proximo);
    return proximo;
  };

  return {
    open(options) {
      const nome = options.name.trim();
      if (!nome || nome.length > SESSION_LIMITS.maxNameLength) {
        throw new ActionError('invalid_params', `nome da sessão deve ter 1..${SESSION_LIMITS.maxNameLength} caracteres`);
      }
      if (sessoes.size >= SESSION_LIMITS.maxSessions) {
        throw new ActionError('forbidden', `limite de ${SESSION_LIMITS.maxSessions} sessões`);
      }
      const cor = options.color ?? SESSION_COLORS[sessoes.size % SESSION_COLORS.length] ?? SESSION_COLORS[0];
      if (!COR.test(cor)) throw new ActionError('invalid_params', `cor inválida: "${cor}"`);
      const vista = options.view ?? {};
      const kind = vista.kind ?? 'plan';
      if (!VISTAS.includes(kind)) throw new ActionError('invalid_params', `vista inválida: "${String(kind)}"`);
      const id = gerarId();
      const sessao: SessionInfo = {
        id,
        name: nome,
        color: cor,
        agent: options.agent ?? null,
        cursor: {
          x: numeroFinito(options.cursor?.x ?? 0, 'cursor.x'),
          y: numeroFinito(options.cursor?.y ?? 0, 'cursor.y'),
          ...(options.cursor?.label ? { label: options.cursor.label.slice(0, 40) } : {}),
          visible: options.cursor?.visible ?? true,
        },
        selection: [],
        view: {
          kind,
          ...(vista.levelId ? { levelId: vista.levelId } : {}),
          ...(vista.sectionId ? { sectionId: vista.sectionId } : {}),
          ...(vista.zoom !== undefined ? { zoom: numeroFinito(vista.zoom, 'vista.zoom') } : {}),
        },
      };
      sessoes.set(id, sessao);
      return sessao;
    },
    close(id) {
      exigir(id);
      sessoes.delete(id);
    },
    list: () => [...sessoes.values()],
    info: (id) => exigir(id),
    setCursor(id, patch) {
      const atual = exigir(id).cursor;
      return trocar(id, {
        cursor: {
          x: numeroFinito(patch.x ?? atual.x, 'cursor.x'),
          y: numeroFinito(patch.y ?? atual.y, 'cursor.y'),
          ...(patch.label !== undefined ? { label: patch.label.slice(0, 40) } : atual.label ? { label: atual.label } : {}),
          visible: patch.visible ?? atual.visible,
        },
      });
    },
    setSelection(id, ids) {
      if (ids.length > SESSION_LIMITS.maxSelection) {
        throw new ActionError('invalid_params', `seleção acima de ${SESSION_LIMITS.maxSelection} ids`);
      }
      for (const item of ids) {
        if (typeof item !== 'string' || !item.trim()) throw new ActionError('invalid_params', 'id de seleção inválido');
      }
      return trocar(id, { selection: [...new Set(ids)] });
    },
    setView(id, patch) {
      const atual = exigir(id).view;
      const kind = patch.kind ?? atual.kind;
      if (!VISTAS.includes(kind)) throw new ActionError('invalid_params', `vista inválida: "${String(kind)}"`);
      return trocar(id, {
        view: {
          kind,
          ...(patch.levelId !== undefined ? { levelId: patch.levelId } : atual.levelId ? { levelId: atual.levelId } : {}),
          ...(patch.sectionId !== undefined
            ? { sectionId: patch.sectionId }
            : atual.sectionId
              ? { sectionId: atual.sectionId }
              : {}),
          ...(patch.zoom !== undefined
            ? { zoom: numeroFinito(patch.zoom, 'vista.zoom') }
            : atual.zoom !== undefined
              ? { zoom: atual.zoom }
              : {}),
        },
      });
    },
  };
}

function sequencial(): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `ses_${n}`;
  };
}
