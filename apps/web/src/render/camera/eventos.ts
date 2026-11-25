/**
 * Eventos e alvos da entrada da câmera do render (W28-C3): tipos mínimos, sem DOM obrigatório.
 *
 * A view passa o canvas e a `window` reais; os testes passam dublês. `emCampoEditavel` é a regra
 * única de `UI §6.2/§6.4`: nenhuma tecla de navegação dispara em texto, select, slider ou
 * `contenteditable`.
 */

export interface EventoTecla {
  key: string;
  code?: string;
  shiftKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  target?: unknown;
  preventDefault(): void;
  stopPropagation(): void;
  stopImmediatePropagation?(): void;
}

export interface EventoPonteiro {
  button: number;
  clientX: number;
  clientY: number;
  pointerId?: number;
  target?: unknown;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  preventDefault?(): void;
  stopPropagation?(): void;
}

export interface EventoRoda {
  deltaY: number;
  target?: unknown;
  preventDefault?(): void;
}

/** `dblclick`: só o pixel e o alvo importam para o "ir ao ponto". */
export interface EventoClique {
  clientX: number;
  clientY: number;
  target?: unknown;
  preventDefault?(): void;
  stopPropagation?(): void;
}

export interface AlvoCamera {
  addEventListener(tipo: string, ouvinte: (evento: never) => void, opcoes?: unknown): void;
  removeEventListener?(tipo: string, ouvinte: (evento: never) => void, opcoes?: unknown): void;
  ownerDocument?: { activeElement?: unknown } | null;
  setPointerCapture?(id: number): void;
  getBoundingClientRect?(): { left: number; top: number; width: number; height: number };
  focus?(): void;
}

export interface JanelaCamera {
  addEventListener(tipo: string, ouvinte: (evento: never) => void, opcoes?: unknown): void;
  removeEventListener?(tipo: string, ouvinte: (evento: never) => void, opcoes?: unknown): void;
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.toLowerCase() : '';
}

/** `true` para campos de texto e sliders — onde `WASD` não pode mover a câmera (`UI §6.2/§6.4`). */
export function emCampoEditavel(alvo: unknown): boolean {
  if (alvo === null || typeof alvo !== 'object') return false;
  const elemento = alvo as Record<string, unknown>;
  const tag = texto(elemento.tagName).toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') return true;
  if (elemento.isContentEditable === true) return true;
  const ler = elemento.getAttribute;
  const papel = typeof ler === 'function' ? texto((ler as (nome: string) => unknown).call(elemento, 'role')) : '';
  return papel === 'slider' || papel === 'spinbutton' || papel === 'textbox';
}

/** Tecla normalizada (minúscula); o espaço continua espaço. */
export function teclaDe(evento: Pick<EventoTecla, 'key'>): string {
  const bruta = evento.key ?? '';
  return bruta.toLowerCase();
}
