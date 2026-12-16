import { describe, expect, it } from 'vitest';
import { validateParams, type ParamIssue } from './params.ts';
import type { ParamSchema } from './types.ts';

const parede: ParamSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 10 },
    height: { type: 'number', minimum: 0.5, maximum: 10 },
    kind: { type: 'string', enum: ['wall', 'beam'] },
    pontos: {
      type: 'array',
      minItems: 2,
      maxItems: 8,
      items: {
        type: 'object',
        properties: { x: { type: 'number' }, y: { type: 'number' } },
        required: ['x', 'y'],
        additionalProperties: false,
      },
    },
  },
  required: ['name', 'height'],
  additionalProperties: false,
};

const caminhos = (issues: ParamIssue[]): string[] => issues.map((i) => i.path);

describe('validateParams', () => {
  it('aceita o objeto completo', () => {
    expect(validateParams(parede, { name: 'P1', height: 2.8, kind: 'wall', pontos: [{ x: 0, y: 0 }, { x: 3, y: 0 }] })).toEqual([]);
  });

  it('recusa campo obrigatório ausente, com caminho', () => {
    const r = validateParams(parede, { name: 'P1' });
    expect(caminhos(r)).toContain('height');
  });

  it('recusa tipo errado sem continuar no ramo', () => {
    const r = validateParams(parede, { name: 7, height: 2.8 });
    expect(r).toHaveLength(1);
    expect(r[0]?.message).toContain('esperado string');
  });

  it('recusa campo desconhecido quando additionalProperties não é true', () => {
    const r = validateParams(parede, { name: 'P1', height: 2.8, cor: 'azul' });
    expect(r.some((i) => i.path === 'cor')).toBe(true);
  });

  it('aceita campo extra quando additionalProperties é true', () => {
    const r = validateParams({ type: 'object', properties: { a: { type: 'number' } }, additionalProperties: true }, { a: 1, b: 2 });
    expect(r).toEqual([]);
  });

  it('recusa valor fora do enum', () => {
    const r = validateParams(parede, { name: 'P1', height: 2.8, kind: 'laje' });
    expect(r.some((i) => i.path === 'kind')).toBe(true);
  });

  it('recusa número fora da faixa e não finito', () => {
    expect(validateParams(parede, { name: 'P1', height: 0.1 })).not.toEqual([]);
    expect(validateParams(parede, { name: 'P1', height: 11 })).not.toEqual([]);
    expect(validateParams(parede, { name: 'P1', height: Number.NaN })).not.toEqual([]);
    expect(validateParams(parede, { name: 'P1', height: Number.POSITIVE_INFINITY })).not.toEqual([]);
  });

  it('confere comprimento de texto', () => {
    expect(validateParams(parede, { name: '', height: 2.8 })).not.toEqual([]);
    expect(validateParams(parede, { name: 'abcdefghijk', height: 2.8 })).not.toEqual([]);
  });

  it('confere itens e limites da lista, com caminho indexado', () => {
    const r = validateParams(parede, { name: 'P1', height: 2.8, pontos: [{ x: 0, y: 0 }, { x: 'a', y: 1 }] });
    expect(caminhos(r)).toContain('pontos[1].x');
    const poucos = validateParams(parede, { name: 'P1', height: 2.8, pontos: [{ x: 0, y: 0 }] });
    expect(poucos.some((i) => i.path === 'pontos')).toBe(true);
  });

  it('aceita null só quando o tipo permite (sem tipo, null passa)', () => {
    expect(validateParams({ type: 'string' }, null).length).toBe(1);
    expect(validateParams({}, null)).toEqual([]);
  });

  it('sem schema, qualquer valor passa', () => {
    expect(validateParams(undefined, { qualquer: 'coisa' })).toEqual([]);
  });
});
