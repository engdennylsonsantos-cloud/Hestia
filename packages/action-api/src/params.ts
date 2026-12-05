/** Validação restrita dos parâmetros de uma ação (subconjunto de JSON Schema, ver `ParamSchema`). */

import type { JsonPrimitive, ParamSchema } from './types.ts';

export interface ParamIssue {
  /** Caminho do campo (`''` é a raiz, `a.b` é aninhado, `itens[2]` é item de lista). */
  readonly path: string;
  readonly message: string;
}

const tem = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Confere `value` contra `schema`. Devolve a lista de problemas (vazia = válido). */
export function validateParams(schema: ParamSchema | undefined, value: unknown): ParamIssue[] {
  const problemas: ParamIssue[] = [];
  if (!schema) return problemas;
  validar('', schema, value, problemas);
  return problemas;
}

/** true quando não há problema algum. */
export function paramsOk(schema: ParamSchema | undefined, value: unknown): boolean {
  return validateParams(schema, value).length === 0;
}

function caminho(base: string, chave: string): string {
  return base ? `${base}.${chave}` : chave;
}

function tipoDe(v: unknown): ParamSchema['type'] | 'null' | 'unknown' {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  if (ehObjeto(v)) return 'object';
  return 'unknown';
}

function validar(caminhoAtual: string, schema: ParamSchema, valor: unknown, problemas: ParamIssue[]): void {
  const rotulo = caminhoAtual || '(raiz)';

  if (valor === undefined) {
    problemas.push({ path: caminhoAtual, message: `${rotulo}: valor ausente` });
    return;
  }

  if (schema.type) {
    const tipo = tipoDe(valor);
    if (tipo !== schema.type) {
      problemas.push({ path: caminhoAtual, message: `${rotulo}: esperado ${schema.type}, veio ${tipo}` });
      return;
    }
  }

  if (schema.enum) {
    const aceito = schema.enum.some((opcao) => iguais(opcao, valor));
    if (!aceito) {
      problemas.push({ path: caminhoAtual, message: `${rotulo}: valor fora do enum` });
    }
  }

  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) {
      problemas.push({ path: caminhoAtual, message: `${rotulo}: número não finito` });
      return;
    }
    if (schema.minimum !== undefined && valor < schema.minimum) {
      problemas.push({ path: caminhoAtual, message: `${rotulo}: menor que o mínimo ${schema.minimum}` });
    }
    if (schema.maximum !== undefined && valor > schema.maximum) {
      problemas.push({ path: caminhoAtual, message: `${rotulo}: maior que o máximo ${schema.maximum}` });
    }
  }

  if (typeof valor === 'string') {
    if (schema.minLength !== undefined && valor.length < schema.minLength) {
      problemas.push({ path: caminhoAtual, message: `${rotulo}: texto menor que ${schema.minLength}` });
    }
    if (schema.maxLength !== undefined && valor.length > schema.maxLength) {
      problemas.push({ path: caminhoAtual, message: `${rotulo}: texto maior que ${schema.maxLength}` });
    }
  }

  if (Array.isArray(valor)) {
    if (schema.minItems !== undefined && valor.length < schema.minItems) {
      problemas.push({ path: caminhoAtual, message: `${rotulo}: menos de ${schema.minItems} itens` });
    }
    if (schema.maxItems !== undefined && valor.length > schema.maxItems) {
      problemas.push({ path: caminhoAtual, message: `${rotulo}: mais de ${schema.maxItems} itens` });
    }
    if (schema.items) {
      valor.forEach((item, i) => validar(`${caminhoAtual}[${i}]`, schema.items as ParamSchema, item, problemas));
    }
  }

  if (ehObjeto(valor)) {
    for (const exigido of schema.required ?? []) {
      if (!tem(valor, exigido) || valor[exigido] === undefined) {
        problemas.push({ path: caminho(caminhoAtual, exigido), message: `${rotulo}: campo obrigatório "${exigido}"` });
      }
    }
    const propriedades = schema.properties ?? {};
    for (const chave of Object.keys(valor)) {
      const sub = propriedades[chave];
      if (sub) {
        validar(caminho(caminhoAtual, chave), sub, valor[chave], problemas);
      } else if (schema.properties && schema.additionalProperties !== true) {
        problemas.push({ path: caminho(caminhoAtual, chave), message: `${rotulo}: campo desconhecido "${chave}"` });
      }
    }
  }
}

function iguais(a: JsonPrimitive, b: unknown): boolean {
  if (a === null || b === null) return a === b;
  if (typeof a === 'number' || typeof b === 'number') return typeof a === typeof b && Object.is(a, b);
  return a === b;
}
