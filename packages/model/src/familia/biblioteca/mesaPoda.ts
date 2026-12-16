import type { Parametro } from '../tipos.ts';

/*
 * Poda de parâmetros das famílias de mesa (0.2.9): a família da mesa comum e as famílias próprias (pedestal, abas) saem da
 * mesma lista de parâmetros. `podarParametros` tira as entradas que não valem para a família e, em cascata, os valores
 * calculados que dependiam delas, de modo que nenhuma fórmula fica com identificador desconhecido.
 */

const FUNCOES_E_LITERAIS = new Set([
  'true', 'false', 'min', 'max', 'clamp', 'abs', 'sqrt', 'floor', 'ceil', 'round', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'pow',
]);

/** Identificadores livres de uma fórmula (sem os textos entre aspas nem os nomes de função). */
export function identificadoresDe(formula: string): string[] {
  const semTexto = formula.replace(/"[^"]*"/g, ' ').replace(/'[^']*'/g, ' ');
  const achados = semTexto.match(/[A-Za-z_][A-Za-z0-9_]*(?!\w)/g) ?? [];
  return [...new Set(achados.filter((x) => !FUNCOES_E_LITERAIS.has(x)))];
}

/** Opções de um parâmetro de enum sem as listadas (o padrão deve continuar válido: confira o resultado). */
export function semOpcoes(p: Parametro, valores: readonly string[]): Parametro {
  if (p.opcoes === undefined) return p;
  return { ...p, opcoes: p.opcoes.filter((o) => !valores.includes(String(o.valor))) };
}

/**
 * Remove os parâmetros `remover`, troca a fórmula dos de `redefinir` e descarta, repetidamente, os calculados cuja fórmula
 * cita um identificador que não existe mais.
 */
export function podarParametros(todos: readonly Parametro[], remover: readonly string[], redefinir: Readonly<Record<string, string>> = {}): Parametro[] {
  let atual = todos.filter((p) => !remover.includes(p.id)).map((p) => (redefinir[p.id] === undefined ? p : { ...p, formula: redefinir[p.id]! }));
  for (;;) {
    const ids = new Set(atual.map((p) => p.id));
    const cai = new Set(atual.filter((p) => p.formula !== undefined && identificadoresDe(p.formula).some((x) => !ids.has(x))).map((p) => p.id));
    if (cai.size === 0) return atual;
    atual = atual.filter((p) => !cai.has(p.id));
  }
}
