/**
 * Navegação livre da view Render, no estilo Enscape (W28-C3).
 *
 * Uma única tabela canônica (`NAVEGACAO_ENSCAPE`) descreve os gestos de **verdade** do `input.ts`:
 * botão esquerdo orbita, direito olha, meio desloca, roda e `+`/`−` aproximam, `W/A/S/D` andam,
 * `Q/E` descem/sobem, setas olham, `F` enquadra, `Home` repõe, duplo clique vai ao ponto e os
 * números 1–9 são vistas salvas (Ctrl+1–9 grava). O cartão de dicas (botão "i") lê esta tabela em
 * vez de repetir texto; mudar um gesto aqui muda a dica nos sete idiomas.
 */

export type TipoNavegacao =
  | 'orbita'
  | 'olhar'
  | 'pan'
  | 'roda'
  | 'wasd'
  | 'qe'
  | 'setas'
  | 'zoom'
  | 'velocidade'
  | 'enquadrar'
  | 'inicio'
  | 'ponto'
  | 'vista-salvar'
  | 'vista-ir'
  | 'escapar';

/** Chave i18n da descrição de um gesto (só as que existem no dicionário do render). */
export type ChaveDicaNavegacao =
  | 'rv_dicas_nav_orbita'
  | 'rv_dicas_nav_olhar'
  | 'rv_dicas_nav_pan'
  | 'rv_dicas_nav_roda'
  | 'rv_dicas_nav_wasd'
  | 'rv_dicas_nav_qe'
  | 'rv_dicas_nav_setas'
  | 'rv_dicas_nav_zoom'
  | 'rv_dicas_nav_velocidade'
  | 'rv_dicas_nav_enquadrar'
  | 'rv_dicas_nav_home'
  | 'rv_dicas_nav_ponto'
  | 'rv_dicas_nav_vista_salvar'
  | 'rv_dicas_nav_vista_ir'
  | 'rv_dicas_nav_escapar';

export interface GestoNavegacao {
  tipo: TipoNavegacao;
  /** Teclas físicas na ordem de exibição (modificadores primeiro). */
  teclas: readonly string[];
  /** Botões do rato (0 esquerdo, 1 meio, 2 direito). */
  botoes?: readonly number[];
  /** Descrição curta no idioma ativo. */
  chave: ChaveDicaNavegacao;
}

/** Tabela canônica dos gestos de navegação livre (ordem de leitura do cartão). */
export const NAVEGACAO_ENSCAPE: readonly GestoNavegacao[] = [
  { tipo: 'orbita', teclas: [], botoes: [0], chave: 'rv_dicas_nav_orbita' },
  { tipo: 'olhar', teclas: [], botoes: [2], chave: 'rv_dicas_nav_olhar' },
  { tipo: 'pan', teclas: [], botoes: [1], chave: 'rv_dicas_nav_pan' },
  { tipo: 'roda', teclas: [], chave: 'rv_dicas_nav_roda' },
  { tipo: 'wasd', teclas: ['W', 'A', 'S', 'D'], chave: 'rv_dicas_nav_wasd' },
  { tipo: 'qe', teclas: ['Q', 'E'], chave: 'rv_dicas_nav_qe' },
  { tipo: 'setas', teclas: ['←', '↑', '↓', '→'], chave: 'rv_dicas_nav_setas' },
  { tipo: 'zoom', teclas: ['+', '−'], chave: 'rv_dicas_nav_zoom' },
  { tipo: 'velocidade', teclas: ['Shift', 'Alt'], chave: 'rv_dicas_nav_velocidade' },
  { tipo: 'enquadrar', teclas: ['F'], chave: 'rv_dicas_nav_enquadrar' },
  { tipo: 'inicio', teclas: ['Home'], chave: 'rv_dicas_nav_home' },
  { tipo: 'ponto', teclas: [], botoes: [0], chave: 'rv_dicas_nav_ponto' },
  { tipo: 'vista-salvar', teclas: ['Ctrl', '1…9'], chave: 'rv_dicas_nav_vista_salvar' },
  { tipo: 'vista-ir', teclas: ['1…9'], chave: 'rv_dicas_nav_vista_ir' },
  { tipo: 'escapar', teclas: ['Esc'], chave: 'rv_dicas_nav_escapar' },
];

/** Teclas de navegação que a view consome (as demais seguem para os atalhos globais do app). */
export const TECLAS_NAVEGACAO: ReadonlySet<string> = new Set([
  'w', 's', 'a', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', '+', '-', '=', '_',
  '1', '2', '3', '4', '5', '6', '7', '8', '9', 'f', 'home', 'p', 'g', 'escape', '?',
]);

/** Teclas de ferramenta do editor que nunca podem escapar da view (`UI §6.4`). */
export const TECLAS_FERRAMENTA: ReadonlySet<string> = new Set([
  'w', 'd', 'a', 's', 'q', 'e', 'f', 'p', 'g',
  '1', '2', '3', '4', '5', '6', '7', '8', '9',
]);

/** Teclas que movem a câmera continuamente (WASD + Q/E). */
export const TECLAS_MOVIMENTO: ReadonlySet<string> = new Set(['w', 'a', 's', 'd', 'q', 'e']);

/** `true` para um slot de vista 1–9. */
export function slotDeTecla(tecla: string): number | null {
  if (tecla.length !== 1 || tecla < '1' || tecla > '9') return null;
  return Number(tecla);
}
